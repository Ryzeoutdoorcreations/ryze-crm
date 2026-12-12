/**
 * ArcSite → CRM. When a rep saves a design in ArcSite, ArcSite sends a drawing webhook and we build (or refresh)
 * a draft quote here: one quote per ArcSite project, one option per drawing, line items copied from the drawing.
 * Netlify env: ARCSITE_API_TOKEN (Admin → Developers → API tokens) and ARCSITE_WEBHOOK_SECRET (the webhook's secret).
 * Docs: https://dev.arcsite.com
 */
import { guessOnPo, guessOrderAs } from "./purchasing-defaults";
import { unitFrom } from "./product-import";
import { createHmac, timingSafeEqual } from "node:crypto";
import { Prisma, type PricingUnit } from "@prisma/client";
import { db } from "./db";
import { ensureBbqDelivery } from "./bbq-delivery";
import { audit } from "./audit";
import { integrationOn, switchedOffMessage } from "./integration-switch";
import { getSetting } from "./settings";
import { salesStage } from "./sales-flow";
import { optionTotals, applyDiscount } from "./quote-math";
import { PROPERTY_ORDER } from "@/lib/properties";

const BASE = (process.env.ARCSITE_BASE_URL ?? "https://api.arcsite.com/v1").replace(/\/$/, "");
const token = () => (process.env.ARCSITE_API_TOKEN ?? "").trim();
const secret = () => (process.env.ARCSITE_WEBHOOK_SECRET ?? "").trim();
export const arcsiteKeysSet = () => !!token();
/** Keys set and not switched off in Settings > Integrations. */
export const arcsiteReady = async () => arcsiteKeysSet() && await integrationOn("arcsite");

type Address = { street?: string | null; city?: string | null; state?: string | null; zip_code?: string | null } | null;
export type ArcProject = { id: string; name?: string | null; job_number?: string | null;
  customer?: { name?: string | null; phone?: string | null; second_phone?: string | null; email?: string | null; second_email?: string | null; address?: Address } | null;
  work_site_address?: Address; sales_rep?: { name?: string | null; email?: string | null; phone?: string | null } | null };
export type ArcDrawing = { id: string; project_id: string; name?: string | null; png_url?: string | null; pdf_url?: string | null };
type ArcLine = { name?: string | null; description?: string | null; quantity?: number | null; total?: number | null; price?: number | null; cost?: number | null; unit?: string | null; sku?: string | null; product_id?: string | null };
export type ArcLineItems = { line_items?: ArcLine[]; subtotal?: number; discount?: number | null; discount_description?: string | null;
  markup?: number | null; markup_description?: string | null; taxes?: { name?: string | null; total?: number | null }[]; total?: number };

class ArcsiteError extends Error { constructor(msg: string, public status: number) { super(msg); } }

async function api<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  if (!token()) throw new Error("ARCSITE_API_TOKEN isn't set in Netlify.");
  if (!(await integrationOn("arcsite"))) throw new Error(switchedOffMessage("arcsite"));
  const res = await fetch(`${BASE}${path}`, { method, headers: { Authorization: `Bearer ${token()}`, Accept: "application/json", ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined, cache: "no-store" });
  if (!res.ok) {
    const err = await res.json().catch(() => ({} as { message?: string }));
    const why = res.status === 401 ? "the API token was rejected" : res.status === 403 ? "that belongs to another ArcSite company" : res.status === 404 ? "not found" : res.status === 429 ? "too many requests, try again next hour" : `error ${res.status}`;
    throw new ArcsiteError(`ArcSite: ${why}${err.message ? ` (${err.message})` : ""}`, res.status);
  }
  return res.json() as Promise<T>;
}

/** ArcSite-Signature: t=<timestamp>,v=<hex HMAC-SHA256 of "t.body">. */
export function arcsiteSignatureOk(header: string | null, raw: string) {
  if (!secret() || !header) return false;
  const parts = Object.fromEntries(header.split(",").map((p) => { const i = p.indexOf("="); return [p.slice(0, i).trim(), p.slice(i + 1).trim()]; }));
  if (!parts.t || !parts.v) return false;
  const want = createHmac("sha256", secret()).update(`${parts.t}.${raw}`).digest("hex");
  const a = Buffer.from(want), b = Buffer.from(parts.v);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function arcsiteStatus() {
  const keys = { ARCSITE_API_TOKEN: !!token(), ARCSITE_WEBHOOK_SECRET: !!secret() };
  if (!token()) return { keys, ok: null as boolean | null, error: null as string | null };
  try { await api("/projects?per_page=1"); return { keys, ok: true, error: null }; }
  catch (e) { return { keys, ok: false, error: (e as Error).message }; }
}

const clean = (s?: string | null) => (s ?? "").trim() || null;
const digits = (s?: string | null) => (s ?? "").replace(/\D/g, "").slice(-10);
const r2 = (n: number) => Math.round(n * 100) / 100;

function unitFor(u?: string | null): PricingUnit {
  const s = (u ?? "").toLowerCase().replace(/[^a-z]/g, "");
  if (/^(sqft|sqfeet|sqfoot|squarefeet|squarefoot|sf|ft2)$/.test(s)) return "SQFT";
  if (/^(ft|feet|foot|lf|linft|linearfeet|linearfoot)$/.test(s)) return "LINFT";
  if (/^(hr|hrs|hour|hours)$/.test(s)) return "HOUR";
  return "EACH";
}

/** Turns ArcSite's line items (plus its discount, markup and taxes) into CRM lines whose sum equals ArcSite's total. */
export function linesFromArcsite(li: ArcLineItems) {
  const lines: { name: string; description: string | null; quantity: number; unit: PricingUnit; unitPrice: number; unitCost: number; order: number; qtyNote?: string | null; sku?: string | null; arcProductId?: string | null; arcDesc?: string | null }[] = [];
  const LABEL: Record<PricingUnit, string> = { SQFT: "sq ft", LINFT: "lin ft", HOUR: "hr", EACH: "" };
  for (const l of li.line_items ?? []) {
    // ArcSite's line "total" (what the customer pays, after per-item adjustments) and "cost" are both for the
    // WHOLE line (cost = unit cost × quantity), so per-unit amounts are those divided by the quantity.
    const total = Number(l.total ?? 0), qty = Number(l.quantity ?? 0), unit = unitFor(l.unit), lineCost = Number(l.cost ?? 0);
    const known = unit !== "EACH" || /^(ea|each|pcs?|units?)?$/i.test((l.unit ?? "").trim());
    // Our quantities keep 2 decimals; when that would change the price, bill it as 1 × the line total instead.
    const q2 = r2(qty), price = qty ? total / qty : total;
    const exact = q2 > 0 && Math.abs(r2(q2 * r2(price)) - r2(total)) < 0.01;
    // The customer always sees how much they get: when the line is billed as 1 × the total, qtyNote carries the real amount.
    const n = r2(qty).toLocaleString("en-US");
    const qtyNote = !exact && qty && qty !== 1 ? (known ? (LABEL[unit] ? `${n} ${LABEL[unit]}` : `Qty ${n}`) : `${n} ${clean(l.unit) ?? ""}`.trim())
      : exact && !known && l.unit ? `${n} ${clean(l.unit)}` : null;
    const desc = clean(l.description);
    lines.push({ name: clean(l.name) ?? "Item", description: desc, qtyNote, order: lines.length, sku: clean(l.sku), arcProductId: clean(l.product_id), arcDesc: clean(l.description),
      ...(exact ? { quantity: q2, unit, unitPrice: r2(price), unitCost: q2 ? r2(lineCost / q2) : 0 }
        : { quantity: 1, unit: "EACH" as PricingUnit, unitPrice: r2(total), unitCost: r2(lineCost) }) });
  }
  const extra = (name: string, amount: number) => { if (amount) lines.push({ name, description: null, quantity: 1, unit: "EACH", unitPrice: r2(amount), unitCost: 0, order: lines.length }); };
  extra(clean(li.discount_description) ?? "Discount", -Math.abs(Number(li.discount ?? 0)));
  extra(clean(li.markup_description) ?? "Markup", Number(li.markup ?? 0));
  for (const t of li.taxes ?? []) extra(clean(t.name) ?? "Tax", Number(t.total ?? 0));
  return lines;
}

/**
 * Links ArcSite lines to the CRM price book by SKU (or ArcSite product id): the quote line gets the price book item, so the
 * customer's proposal shows its photo, customer description, section and choice group, and margins use its real cost.
 * The price stays ArcSite's unless Settings say the price book wins ("arcsite.priceSource" = "pricebook").
 */
export async function withPriceBook(lines: ReturnType<typeof linesFromArcsite>) {
  const skus = [...new Set(lines.map((l) => l.sku).filter(Boolean))] as string[];
  const ids = [...new Set(lines.map((l) => l.arcProductId).filter(Boolean))] as string[];
  const names = [...new Set(lines.map((l) => l.name))];
  const products = await db.product.findMany({ where: { OR: [{ sku: { in: skus, mode: "insensitive" } }, { arcsiteProductId: { in: ids } }, { name: { in: names, mode: "insensitive" } }] }, omit: { imageData: true } });
  const priceBookWins = String(await getSetting("arcsite.priceSource")) === "pricebook";
  // A price book item with no customer description learns it from the first ArcSite design that has one.
  const learned = new Set<string>();
  for (const l of lines) {
    const p = products.find((x) => (l.sku && x.sku?.toLowerCase() === l.sku.toLowerCase()) || (l.arcProductId && x.arcsiteProductId === l.arcProductId) || x.name.toLowerCase() === l.name.toLowerCase());
    if (p && !p.description && l.arcDesc && !learned.has(p.id)) { learned.add(p.id); p.description = l.arcDesc; await db.product.update({ where: { id: p.id }, data: { description: l.arcDesc } }); }
  }
  return lines.map(({ sku, arcProductId, arcDesc: _d, ...l }) => {
    // SKU first, then the ArcSite product id, then the exact product name (so items match even without SKUs).
    const p = products.find((x) => sku && x.sku?.toLowerCase() === sku.toLowerCase()) ?? products.find((x) => arcProductId && x.arcsiteProductId === arcProductId)
      ?? products.find((x) => x.active && x.name.toLowerCase() === l.name.toLowerCase());
    if (!p) return { ...l, productId: null as string | null, section: null as string | null, choiceGroup: null as string | null };
    const cost = Number(p.materialCost) + Number(p.laborCost);
    const sameUnit = p.unit === l.unit;
    return { ...l, productId: p.id, section: p.section, choiceGroup: p.choiceGroup,
      description: p.description || l.description,
      // ArcSite's own cost for this drawing wins; the price book's cost only fills in when ArcSite has none.
      unitCost: l.unitCost > 0 ? l.unitCost : cost > 0 && sameUnit ? cost : 0,
      unitPrice: priceBookWins && sameUnit && Number(p.price) > 0 ? Number(p.price) : l.unitPrice };
  });
}

/**
 * For a line whose price book item is in a choice group (e.g. "Turf type"), adds the group's other active items as
 * alternatives the customer can switch to on their proposal (same quantity, price book price).
 */
export async function withAlternatives(lines: Awaited<ReturnType<typeof withPriceBook>>) {
  const groups = [...new Set(lines.map((l) => l.choiceGroup).filter(Boolean))] as string[];
  if (!groups.length) return lines;
  const alts = await db.product.findMany({ where: { choiceGroup: { in: groups }, active: true }, orderBy: { price: "asc" }, omit: { imageData: true } });
  const out: typeof lines = [];
  for (const l of lines) {
    out.push(l);
    if (!l.choiceGroup || lines.some((x) => x !== l && x.choiceGroup === l.choiceGroup && out.includes(x))) continue;
    for (const p of alts.filter((a) => a.choiceGroup === l.choiceGroup && a.id !== l.productId && a.unit === l.unit && Number(a.price) > 0))
      out.push({ ...l, productId: p.id, name: p.name, description: p.description, unitPrice: Number(p.price), unitCost: Number(p.materialCost) + Number(p.laborCost), isOptional: true } as typeof l);
  }
  return out.map((l, i) => ({ ...l, order: i }));
}

/** Copies ArcSite's product list into the price book: links existing items by SKU, adds missing ones (inactive, no price yet). */
export async function importArcsiteProducts() {
  let matched = 0, created = 0, skipped = 0;
  for (let page = 1; page <= 50; page++) {
    const list = await api<{ id: string; name?: string; sku?: string; description?: string; desc?: string; notes?: string; product_description?: string; cost?: number | null; price?: number | null; unit_price?: number | null; unit?: string | null }[]>(`/products?page=${page}&per_page=100`);
    for (const ap of list) {
      const sku = clean(ap.sku), name = clean(ap.name), about = clean(ap.description) ?? clean(ap.product_description) ?? clean(ap.desc) ?? clean(ap.notes);
      if (!name && !sku) { skipped++; continue; }
      // Linked by ArcSite's own product id, so SKUs are optional; falls back to SKU, then exact name.
      const existing = await db.product.findFirst({ where: { OR: [{ arcsiteProductId: ap.id }, ...(sku ? [{ sku: { equals: sku, mode: "insensitive" as const } }] : []),
        ...(name ? [{ name: { equals: name, mode: "insensitive" as const } }] : [])] }, orderBy: { updatedAt: "desc" } });
      const price = Number(ap.price ?? ap.unit_price ?? 0) || 0;
      if (existing) {
        await db.product.update({ where: { id: existing.id }, data: { arcsiteProductId: ap.id, sku: existing.sku ?? sku, description: existing.description || about } });
        matched++;
      } else {
        await db.product.create({ data: { name: name ?? sku!, sku, arcsiteProductId: ap.id, description: about, category: "product",
          unit: ap.unit ? unitFrom(ap.unit) ?? "EACH" : "EACH", price, materialCost: Number(ap.cost ?? 0) || 0, active: true, onPo: guessOnPo(name ?? sku!, "product"), ...guessOrderAs(name ?? sku!) } });
        created++;
      }
    }
    if (list.length < 100) break;
  }
  return { matched, created, skipped };
}

/** Finds the customer by email or phone, or creates them (with the work site as their property). */
async function customerFor(p: ArcProject) {
  const c = p.customer ?? {};
  const emails = [c.email, c.second_email].map((e) => clean(e)?.toLowerCase()).filter(Boolean) as string[];
  const phones = [c.phone, c.second_phone].map(digits).filter((d) => d.length === 10);
  const name = clean(c.name) ?? clean(p.name) ?? "ArcSite customer";
  let customer = emails.length || phones.length ? await db.customer.findFirst({ where: { mergedIntoId: null, isTest: false,
    OR: [...emails.map((email) => ({ email: { equals: email, mode: "insensitive" as const } })), ...phones.map((ph) => ({ phone: { endsWith: ph } }))] },
    orderBy: { updatedAt: "desc" } }) : null;
  const billing = c.address ?? p.work_site_address ?? null;
  if (!customer) {
    const [firstName, ...rest] = name.split(/\s+/);
    customer = await db.customer.create({ data: { displayName: name, firstName, lastName: rest.join(" ") || null, email: emails[0] ?? null, phone: phones[0] ?? null,
      billingStreet1: clean(billing?.street), billingCity: clean(billing?.city), billingState: clean(billing?.state) ?? "AZ", billingZip: clean(billing?.zip_code) } });
  }
  const site = p.work_site_address?.street ? p.work_site_address : billing;
  let propertyId: string | null = null;
  if (clean(site?.street)) {
    const prop = await db.property.findFirst({ where: { customerId: customer.id, street1: { equals: clean(site!.street)!, mode: "insensitive" } } })
      ?? await db.property.create({ data: { customerId: customer.id, street1: clean(site!.street), city: clean(site!.city), state: clean(site!.state) ?? "AZ", zip: clean(site!.zip_code) } });
    propertyId = prop.id;
  }
  return { customer, propertyId };
}

const repFor = async (p: ArcProject) => {
  const email = clean(p.sales_rep?.email);
  return email ? db.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } }, select: { id: true } }) : null;
};

/** Creates the CRM quote for an ArcSite project, or returns the one already made. */
async function quoteForProject(p: ArcProject) {
  const existing = await db.quote.findUnique({ where: { arcsiteProjectId: p.id } });
  if (existing?.status === "draft") return { quote: existing, created: false };
  let revisionOf: number | null = null;
  if (existing) {
    // The project's quote was already sent or signed, so a new or changed drawing becomes a NEW draft quote (a revision)
    // instead of being skipped. The old quote stays as it is, just no longer linked to the project.
    await db.quote.updateMany({ where: { id: existing.id, arcsiteProjectId: p.id }, data: { arcsiteProjectId: null } });
    revisionOf = existing.number;
  }
  // A project the CRM made when the appointment was booked belongs to that deal and customer (while the deal is still open).
  const linkedAny = await db.opportunity.findUnique({ where: { arcsiteProjectId: p.id }, include: { customer: true, stage: true } });
  const linked = linkedAny && !linkedAny.stage.isWon && !linkedAny.stage.isLost ? linkedAny : null;
  const known = linked ?? linkedAny;
  const [{ customer, propertyId }, rep] = await Promise.all([known ? { customer: known.customer, propertyId: known.propertyId } : customerFor(p), repFor(p)]);
  const title = clean(p.name) ?? `${customer.displayName} project`;
  let opp = linked ?? await db.opportunity.findFirst({ where: { customerId: customer.id, stage: { isWon: false, isLost: false } }, orderBy: { updatedAt: "desc" } });
  if (!opp) {
    const stage = await salesStage("appt_ran");
    opp = await db.opportunity.create({ data: { title, customerId: customer.id, propertyId, stageId: stage.id, ownerId: rep?.id ?? null, leadSourceId: customer.leadSourceId } });
    await db.activity.create({ data: { type: "stage_change", body: `New deal at ${stage.name} (design pushed from ArcSite)`, customerId: customer.id, opportunityId: opp.id, userId: rep?.id ?? null } });
  } else if (!opp.ownerId && rep) await db.opportunity.update({ where: { id: opp.id }, data: { ownerId: rep.id } });
  const expiryDays = await getSetting("quotes.expiryDays");
  for (let attempt = 0; ; attempt++) {
    const last = await db.quote.aggregate({ _max: { number: true } });
    try {
      const quote = await db.quote.create({ data: { number: (last._max.number ?? 0) + 1, title, status: "draft", customerId: customer.id, propertyId: propertyId ?? opp.propertyId,
        opportunityId: opp.id, createdById: rep?.id ?? null, arcsiteProjectId: p.id, notes: p.job_number ? `ArcSite job #${p.job_number}` : null,
        expiresAt: new Date(Date.now() + expiryDays * 86_400_000) } });
      await db.activity.create({ data: { type: "note", body: `Quote #${quote.number} created from the ArcSite design "${title}"${revisionOf ? ` (a new version of quote #${revisionOf}, which was already sent)` : ""}`, customerId: customer.id, opportunityId: opp.id, userId: rep?.id ?? null } });
      await audit(rep?.id ?? null, "quote", quote.id, "create_from_arcsite", { arcsiteProjectId: p.id });
      // Loaded here, not at the top: leads.ts imports this file. A quote made for the customer means their appointment ran.
      await import("./leads").then((m) => m.markRanFromQuote(quote, rep?.id ?? null));
      return { quote, created: true };
    } catch (e) {
      if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") || attempt > 4) throw e;
      // Another delivery for the same project may have just created it.
      const raced = await db.quote.findUnique({ where: { arcsiteProjectId: p.id } });
      if (raced) return { quote: raced, created: false };
    }
  }
}

/** Pulls one ArcSite drawing into its project's quote as an option. Safe to repeat (ArcSite retries deliveries). */
export async function syncDrawing(drawingId: string) {
  const d = await api<ArcDrawing>(`/drawings/${encodeURIComponent(drawingId)}`);
  const li = await api<ArcLineItems>(`/drawings/${encodeURIComponent(drawingId)}/line_items`);
  const lines = await withAlternatives(await withPriceBook(linesFromArcsite(li)));
  if (!lines.length) return { skipped: "The design has no priced items yet." };
  const p = await api<ArcProject>(`/projects/${encodeURIComponent(d.project_id)}`);
  const { quote, created } = await quoteForProject(p);
  const name = clean(d.name) ?? "ArcSite design";
  if (quote.status !== "draft") {
    // Don't change a quote the customer may already be looking at; tell the team instead.
    await db.activity.create({ data: { type: "note", body: `ArcSite design "${name}" changed after quote #${quote.number} was ${quote.status}. The quote was not changed; update it by hand if needed.`,
      customerId: quote.customerId, opportunityId: quote.opportunityId } });
    return { quoteId: quote.id, skipped: `Quote #${quote.number} is already ${quote.status}.` };
  }
  const count = await db.quoteOption.count({ where: { quoteId: quote.id } });
  const option = await db.quoteOption.findFirst({ where: { quoteId: quote.id, arcsiteDrawingId: d.id } })
    ?? await db.quoteOption.create({ data: { quoteId: quote.id, name, order: count, arcsiteDrawingId: d.id } });
  await db.$transaction([
    db.quoteLineItem.deleteMany({ where: { optionId: option.id } }),
    db.quoteOption.update({ where: { id: option.id }, data: { name } }),
    db.quoteLineItem.createMany({ data: lines.map((l) => ({ ...l, optionId: option.id })) }),
  ]);
  // BBQ island delivery fee once per option with an island (David 2026-12-09)
  await ensureBbqDelivery(quote.id).catch((e) => console.error("bbq delivery line", e));
  const opts = await db.quoteOption.findMany({ where: { quoteId: quote.id }, include: { lineItems: true } });
  const best = Math.max(0, ...opts.map((o) => optionTotals(o.lineItems).price));
  const { total } = applyDiscount(best, Number(quote.discount));
  await db.quote.update({ where: { id: quote.id }, data: { total } });
  if (quote.opportunityId) await db.opportunity.update({ where: { id: quote.opportunityId }, data: { value: total } });
  if (!created) await audit(null, "quote", quote.id, "arcsite_sync", { drawingId: d.id, lines: lines.length, total });
  await saveDrawingImage(quote.id, option.id, d).catch((e) => console.error("ArcSite image", d.id, (e as Error).message));
  return { quoteId: quote.id, created, total };
}

/** Keeps a copy of the drawing's picture and PDF for the quote (ArcSite's own links expire after 24 hours).
 * ArcSite leaves png_url empty for drawings made from an uploaded PDF, and pdf_url can be null for a minute while it renders. */
async function saveDrawingImage(quoteId: string, optionId: string, d: ArcDrawing) {
  const grab = async (url: string | null | undefined, ok: (mime: string) => boolean, max: number) => {
    if (!url) return null;
    const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(8000) });
    if (!res.ok) { console.error("ArcSite file", d.id, res.status); return null; }
    const mime = res.headers.get("content-type")?.split(";")[0] || "";
    const data = Buffer.from(await res.arrayBuffer());
    const kind = mime && mime !== "application/octet-stream" ? mime : url.split("?")[0].toLowerCase().endsWith(".pdf") ? "application/pdf" : "image/png";
    return data.length && data.length <= max && ok(kind) ? { mime: kind, data } : null;
  };
  const [png, pdf] = await Promise.all([
    grab(d.png_url, (m) => m.startsWith("image/"), 6_000_000).catch((e) => { console.error("ArcSite png", d.id, (e as Error).message); return null; }),
    grab(d.pdf_url, (m) => m === "application/pdf", 12_000_000).catch((e) => { console.error("ArcSite pdf", d.id, (e as Error).message); return null; }),
  ]);
  for (const [source, file] of [[`arcsite:${d.id}`, png], [`arcsitepdf:${d.id}`, pdf]] as const) {
    if (!file) continue;
    await db.$transaction([
      db.quoteImage.deleteMany({ where: { quoteId, source } }),
      db.quoteImage.create({ data: { quoteId, optionId, source, mime: file.mime, data: file.data } }),
    ]);
  }
}

/** Every drawing in a project (for the "Pull from ArcSite" button). */
export async function syncProject(projectId: string) {
  const drawings = await api<{ id: string }[]>(`/projects/${encodeURIComponent(projectId)}/drawings?per_page=100`);
  if (!drawings.length) throw new Error("That ArcSite project has no drawings yet.");
  const results = [];
  for (const d of drawings) results.push(await syncDrawing(d.id));
  return results;
}

export async function handleArcsiteEvent(event: string, data: Record<string, unknown>) {
  if ((event === "drawing.created" || event === "drawing.updated") && typeof data.id === "string") return syncDrawing(data.id);
  if (event === "proposal.status_changed" && typeof data.project_id === "string") {
    const q = await db.quote.findUnique({ where: { arcsiteProjectId: data.project_id } });
    if (q) await db.activity.create({ data: { type: "note", body: `ArcSite proposal "${String(data.name ?? "")}" is now ${String(data.status ?? "").toLowerCase().replace(/_/g, " ")}${data.total ? ` ($${data.total})` : ""}.`,
      customerId: q.customerId, opportunityId: q.opportunityId } });
    return { noted: !!q };
  }
  return { ignored: event };
}

/**
 * CRM → ArcSite. When a sales appointment is booked (or its rep assigned), the deal gets an ArcSite project with the
 * customer's name, phone, email and address filled in, owned by the rep, so the rep finds it in ArcSite ready to draw.
 * Drawings saved in it come back to this same deal. Projects are owned by the rep when the rep's CRM email is an
 * ArcSite user, otherwise by the "project owner" set in Settings > Integrations.
 */
export async function pushAppointmentToArcsite(appointmentId: string) {
  const a = await db.appointment.findUniqueOrThrow({ where: { id: appointmentId }, select: { type: true, status: true, opportunityId: true, assignedToId: true } });
  if (a.type !== "sales" || a.status === "cancelled" || !a.opportunityId) return { skipped: "not a booked sales appointment" };
  return pushDealToArcsite(a.opportunityId, a.assignedToId);
}

/** Creates (or hands to the rep) the ArcSite project for a deal. `repId` is the CRM user who will design it. */
export async function pushDealToArcsite(opportunityId: string, repId: string | null) {
  const o = await db.opportunity.findUniqueOrThrow({ where: { id: opportunityId }, include: { property: true,
    customer: { include: { properties: { take: 1, orderBy: PROPERTY_ORDER } } } } });
  const rep = repId ? await db.user.findUnique({ where: { id: repId }, select: { email: true, name: true } }) : null;
  const a = { assignedTo: rep, customer: o.customer };
  const fallback = (await getSetting("arcsite.projectOwner")).trim();
  const repEmail = a.assignedTo?.email?.trim() || null;

  if (o.arcsiteProjectId) {
    // Already there: hand it to the newly assigned rep.
    if (!repEmail) return { projectId: o.arcsiteProjectId };
    try {
      await api(`/projects/${encodeURIComponent(o.arcsiteProjectId)}/transfer_owner`, "POST", { owner: repEmail });
      await api(`/projects/${encodeURIComponent(o.arcsiteProjectId)}`, "PATCH", { operator: repEmail, sales_rep: repEmail });
    } catch (e) { if (!(e instanceof ArcsiteError && e.status === 404)) throw e; }
    return { projectId: o.arcsiteProjectId };
  }
  if (!repEmail && !fallback) return { skipped: "no rep yet and no default ArcSite owner" };

  const c = a.customer, prop = o.property ?? c.properties[0] ?? null;
  const addr = (street?: string | null, city?: string | null, state?: string | null, zip?: string | null) =>
    street ? { street, city: city ?? null, state: state ?? "AZ", zip_code: zip ?? null } : null;
  const site = addr(prop?.street1, prop?.city, prop?.state, prop?.zip) ?? addr(c.billingStreet1, c.billingCity, c.billingState, c.billingZip);
  const email = (v?: string | null) => (v && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.trim()) ? v.trim() : null);
  const base = [c.displayName, site?.street].filter(Boolean).join(" - ").replace(/[:/\\]/g, " ").replace(/^\.+/, "").slice(0, 180).trim() || "Ryze customer";
  const body = { job_number: `CRM-${o.id.slice(-8).toUpperCase()}`, tags: ["RyzeOS"], work_site_address: site,
    customer: { name: c.displayName, phone: c.phone || null, email: email(c.email), address: addr(c.billingStreet1, c.billingCity, c.billingState, c.billingZip) ?? site } };
  const owners = [...new Set([repEmail, fallback].filter(Boolean) as string[])];
  let made: ArcProject | null = null, lastErr: Error | null = null;
  outer: for (const owner of owners) {
    for (let n = 0; n < 4; n++) {
      const name = n === 0 ? base : `${base} (${n + 1})`;
      try {
        made = await api<ArcProject>("/projects", "POST", { ...body, name, owner, ...(repEmail && owner === repEmail ? { sales_rep: repEmail } : a.assignedTo ? { sales_rep: { name: a.assignedTo.name, email: repEmail } } : {}) });
        break outer;
      } catch (e) {
        lastErr = e as Error;
        if (e instanceof ArcsiteError && e.status === 400 && /exist/i.test(e.message)) continue; // name taken: try "(2)"
        if (e instanceof ArcsiteError && e.status === 404) continue outer; // not an ArcSite user: try the default owner
        throw e;
      }
    }
  }
  if (!made) {
    await db.activity.create({ data: { type: "note", body: `Couldn't create the ArcSite project: ${repEmail ? `${a.assignedTo?.name ?? repEmail} isn't an ArcSite user` : "no ArcSite owner"}${fallback ? "" : " and no default ArcSite owner is set (Settings > Integrations)"}. ${lastErr?.message ?? ""}`.trim(),
      customerId: c.id, opportunityId: o.id } });
    return { skipped: lastErr?.message ?? "no owner" };
  }
  await db.opportunity.update({ where: { id: o.id }, data: { arcsiteProjectId: made.id } });
  await db.activity.create({ data: { type: "note", body: `ArcSite project "${made.name ?? base}" created with the customer's details${repEmail ? ` for ${a.assignedTo?.name ?? repEmail}` : ""}`, customerId: c.id, opportunityId: o.id } });
  await audit(null, "opportunity", o.id, "arcsite_project_created", { projectId: made.id });
  return { projectId: made.id };
}

/** Never lets ArcSite being down or not set up break booking. */
export async function pushAppointmentToArcsiteQuietly(appointmentId: string) {
  if (!(await arcsiteReady())) return;
  // Practice appointments from training (test customers) stay inside RyzeOS.
  if (await db.appointment.count({ where: { id: appointmentId, customer: { isTest: true } } })) return;
  try { await pushAppointmentToArcsite(appointmentId); } catch (e) { console.error("ArcSite project push failed", appointmentId, (e as Error).message); }
}

