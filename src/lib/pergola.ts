/**
 * Pergola install pipeline (David, 2026-12-02). When a customer signs a contract that has a pergola on it:
 *  1. a card is made here in "Site visit needed (contact client)",
 *  2. the pergola's purchase order is drafted (price book items switched to "Order on purchase orders" with their
 *     vendor; if none is, a PO with the pergola lines and no vendor yet), and
 *  3. the pergola installer(s) get a notification.
 * The installer then moves it through: site visit scheduled → install date scheduled → in production → completed.
 * Picking a site visit or install date moves the card forward by itself.
 *
 * It runs beside the production pipeline: the project still gets its usual production job (turf, pavers…), and the
 * pergola is left off that job's own purchase orders so nothing is ordered twice.
 * Who sees what: Settings > Roles, area "Pergola installs". Without Approve, people only see installs assigned to them
 * (and ones nobody is assigned to yet), with the customer's name, phone, address, photos and the pergola work order. Never prices.
 */
import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { ensureOps } from "./out-of-town";
import { applyRaise } from "./price-raise";
import { audit } from "./audit";
import { can, type PermissionMap } from "./permissions";
import { galleryStyles, stylesIn, type GalleryStyle } from "./gallery";
import { getSetting } from "./settings";
import { applyDiscount, optionTotals } from "./quote-math";
import { designComplete, missingItems, parseColors, parseList, allPergolaLines, pergolasOf, pergolaImageSource, type PergolaChoices, type PergolaCosts, type PergolaDesign, type PergolaPrices } from "./pergola-design";
import { jobAddress, planFromLines, quoteWorkLines, type DraftLine, type WorkLine } from "./purchasing";
import { PROPERTY_ORDER } from "@/lib/properties";
import { chosenOption } from "./option-designs";

export const PERGOLA_STAGES = [
  { key: "site_visit", name: "Site visit needed", hint: "Contact the client to set up a site visit", color: "#d97706" },
  { key: "visit_scheduled", name: "Site visit scheduled", hint: "The installer booked the site visit", color: "#2563eb" },
  { key: "install_scheduled", name: "Install date scheduled", hint: "The installer booked the install day", color: "#7c3aed" },
  { key: "in_production", name: "In production", hint: "Being built / installed", color: "#0891b2" },
  { key: "completed", name: "Install completed", hint: "Done", color: "#16a34a" },
] as const;
export type PergolaStage = (typeof PERGOLA_STAGES)[number]["key"] | "cancelled";
export const stageInfo = (key: string) => PERGOLA_STAGES.find((s) => s.key === key);
const stageIndex = (key: string) => PERGOLA_STAGES.findIndex((s) => s.key === key);
export const isPergolaStage = (key: string): key is PergolaStage => stageIndex(key) >= 0;

/** "Remove existing pergola" and the like are not a pergola to build. */
const NOT_NEW = /\b(remov\w*|demo\w*|haul\w*|tear[- ]?out|repair\w*|relocat\w*)\b/i;
const LABOR = /\b(install\w*|labor|labour)\b/i;
/** A work order line for a pergola (same words as the Gallery's "Pergolas" style, Settings > Gallery). */
export function isPergolaLine(l: { name: string; section: string | null }, styles: GalleryStyle[]) {
  const text = [l.section, l.name].filter(Boolean).join(" ");
  return !NOT_NEW.test(text) && stylesIn(text, styles).includes("pergolas");
}

// ───────────── Who can see what ─────────────

type Session = { user: { id: string }; perms: PermissionMap };
/** Managers (Approve) see every install and pick the installer; everyone else sees theirs and the unassigned ones. */
export const managesPergolas = (p: PermissionMap) => can(p, "pergola", "approve");
export const pergolaScope = (s: Session): Prisma.PergolaInstallWhereInput =>
  managesPergolas(s.perms) ? {} : { OR: [{ installerId: s.user.id }, { installerId: null }] };
export async function canSeePergola(s: Session, id: string) {
  if (!can(s.perms, "pergola")) return false;
  return (await db.pergolaInstall.count({ where: { id, ...pergolaScope(s) } })) > 0;
}
/** For photos: this person works a (not cancelled) pergola install for this customer. */
export async function pergolaCustomer(s: Session, customerId: string) {
  if (!can(s.perms, "pergola")) return false;
  return (await db.pergolaInstall.count({ where: { customerId, stage: { not: "cancelled" }, ...pergolaScope(s) } })) > 0;
}

/** People who should hear about a new pergola install: everyone whose role can work the pergola board but doesn't manage it. */
async function installers() {
  const roles = await db.role.findMany({ select: { id: true, permissions: true } });
  const ids = roles.filter((r) => { const p = r.permissions as PermissionMap; return can(p, "pergola", "edit") && !can(p, "pergola", "approve"); }).map((r) => r.id);
  if (!ids.length) return [];
  return (await db.user.findMany({ where: { roleId: { in: ids }, active: true, deletedAt: null }, select: { id: true } })).map((u) => u.id);
}

// ───────────── Contract signed ─────────────

/**
 * A contract was signed: if it has a pergola, put it on the pergola board and draft its PO. Safe to call twice.
 * Returns the install, or null when the contract has no pergola.
 */
export async function startPergolaInstall(contractId: string, userId: string | null = null) {
  const c = await db.contract.findUnique({ where: { id: contractId }, select: { id: true, number: true, status: true, quoteId: true, customerId: true, opportunityId: true,
    customer: { select: { displayName: true, isTest: true } }, pergolaInstall: { select: { id: true, stage: true } } } });
  // Training practice customers never reach the pergola board, its purchase order or the installers.
  if (!c || c.status !== "signed" || c.customer.isTest) return null;
  const [styles, lines] = await Promise.all([galleryStyles(), quoteWorkLines(c.quoteId)]);
  const pergola = lines.filter((l) => isPergolaLine(l, styles));
  if (!pergola.length) return null;
  const job = c.opportunityId ? await db.job.findUnique({ where: { opportunityId: c.opportunityId }, select: { id: true } }) : null;
  // What's being built (labor lines left out of the short list when there's anything else).
  const built = pergola.filter((l) => !l.service && !LABOR.test(l.name));
  const items = [...new Set((built.length ? built : pergola).map((l) => l.name))];

  let install;
  if (c.pergolaInstall) {
    // Signed again after a void: back on the board from the start.
    if (c.pergolaInstall.stage !== "cancelled") return c.pergolaInstall;
    install = await db.pergolaInstall.update({ where: { id: c.pergolaInstall.id }, data: { stage: "site_visit", stageEnteredAt: new Date(), items, jobId: job?.id ?? null,
      siteVisitAt: null, installAt: null, completedAt: null } });
  } else {
    install = await db.pergolaInstall.create({ data: { customerId: c.customerId, contractId: c.id, jobId: job?.id ?? null, items } });
  }
  const pos = await draftPergolaPo(install.id, pergola, userId).catch((e) => { console.error("pergola PO", e); return 0; });
  await db.activity.create({ data: { type: "job_note", customerId: c.customerId, opportunityId: c.opportunityId, jobId: job?.id ?? null, userId,
    body: `Pergola install #${install.number} added to the pergola pipeline (contract #${c.number})${pos ? `, pergola purchase order drafted` : ""}` } });
  await audit(userId, "pergola_install", install.id, "create", { contractId: c.id, items, purchaseOrders: pos });
  const { notify } = await import("./notifications");
  await notify(await installers(), "pergola", { title: "New pergola install", body: `${c.customer.displayName}: ${items.join(", ")}. Contact the client to set up the site visit.`,
    url: `/pergolas/${install.id}` }, { alert: "pergola_new", actorId: userId }).catch((e) => console.error("pergola notify", e));
  return install;
}

/**
 * Drafts the pergola's PO from its work order lines. Items switched to "Order on purchase orders" go to their vendor;
 * if none of the pergola lines is (the price book isn't set up for it yet), one PO with the pergola lines and no vendor
 * is made so the PM only has to pick the vendor. Install/labor lines are never ordered. Returns how many POs were made.
 */
export async function draftPergolaPo(installId: string, lines: WorkLine[], userId: string | null) {
  const install = await db.pergolaInstall.findUniqueOrThrow({ where: { id: installId }, select: { jobId: true, customerId: true,
    customer: { select: { displayName: true, billingStreet1: true, billingStreet2: true, billingCity: true, billingState: true, billingZip: true,
      properties: { take: 1, orderBy: PROPERTY_ORDER, select: { street1: true, street2: true, city: true, state: true, zip: true } } } } } });
  if (await db.purchaseOrder.count({ where: { pergolaInstallId: installId, status: { not: "draft" } } })) return 0; // already ordered
  let { drafts } = await planFromLines(lines);
  if (!drafts.some((d) => d.lines.length)) {
    const fallback: DraftLine[] = lines.filter((l) => !l.service && !LABOR.test(l.name))
      .map((l) => ({ name: l.name, quantity: Math.round(l.quantity * 100) / 100, unit: l.unit, unitCost: 0, source: "product", note: l.picks.join(" · ") || null }));
    drafts = [{ vendorId: null, lines: fallback.length ? fallback : lines.map((l) => ({ name: l.name, quantity: Math.round(l.quantity * 100) / 100, unit: l.unit, unitCost: 0, source: "product" as const, note: l.picks.join(" · ") || null })) }];
  }
  const deliverTo = install.jobId ? await jobAddress(install.jobId)
    : [install.customer.displayName, address(customerSite(install.customer))].filter(Boolean).join(" · ") || null;
  const todo = drafts.filter((d) => d.lines.length);
  await db.$transaction([
    db.purchaseOrder.deleteMany({ where: { pergolaInstallId: installId, status: "draft" } }),
    ...todo.map((d) => db.purchaseOrder.create({ data: { jobId: install.jobId, pergolaInstallId: installId, vendorId: d.vendorId, deliverTo, createdById: userId,
      notes: "Pergola (pergola install pipeline)", lines: { create: d.lines.map((l, i) => ({ ...l, order: i })) } } })),
  ]);
  return todo.length;
}

/** The deal was won and its project made: the pergola card and its POs belong to that job from now on. */
export async function linkPergolaJob(opportunityId: string, jobId: string) {
  const installs = await db.pergolaInstall.findMany({ where: { contract: { opportunityId }, jobId: null }, select: { id: true } });
  if (!installs.length) return;
  const ids = installs.map((i) => i.id);
  await db.$transaction([
    db.pergolaInstall.updateMany({ where: { id: { in: ids } }, data: { jobId } }),
    db.purchaseOrder.updateMany({ where: { pergolaInstallId: { in: ids }, jobId: null }, data: { jobId } }),
  ]);
}

/** The contract was voided: the card leaves the board and its unsent PO drafts go. Sent POs stay (cancel them with the vendor). */
export async function cancelPergolaInstall(contractId: string, userId: string | null) {
  const i = await db.pergolaInstall.findUnique({ where: { contractId }, select: { id: true, stage: true } });
  if (!i || i.stage === "cancelled") return;
  await db.$transaction([
    db.pergolaInstall.update({ where: { id: i.id }, data: { stage: "cancelled", stageEnteredAt: new Date() } }),
    db.purchaseOrder.deleteMany({ where: { pergolaInstallId: i.id, status: "draft" } }),
  ]);
  await audit(userId, "pergola_install", i.id, "cancel", { contractId });
}

// ───────────── Moving through the stages ─────────────

/** Moves an install to a stage (logged on the customer's timeline). Completing it stamps the date. */
export async function movePergola(id: string, stage: string, userId: string | null, why?: string) {
  if (!isPergolaStage(stage) || stage === "cancelled") throw new Error("Unknown stage");
  const i = await db.pergolaInstall.findUniqueOrThrow({ where: { id }, select: { stage: true, customerId: true, jobId: true, number: true, completedAt: true } });
  if (i.stage === stage) return;
  if (i.stage === "cancelled") throw new Error("This install was cancelled (its contract was voided).");
  await db.$transaction([
    db.pergolaInstall.update({ where: { id }, data: { stage, stageEnteredAt: new Date(), completedAt: stage === "completed" ? i.completedAt ?? new Date() : null } }),
    db.activity.create({ data: { type: "stage_change", customerId: i.customerId, jobId: i.jobId, userId,
      body: `Pergola install #${i.number}: ${stageInfo(i.stage)?.name ?? i.stage} → ${stageInfo(stage)!.name}${why ? ` (${why})` : ""}` } }),
  ]);
  await audit(userId, "pergola_install", id, "stage_change", { from: i.stage, to: stage });
}

/** Only ever forward: booking a date never pulls a card back from a later stage. */
async function advanceTo(id: string, stage: PergolaStage, userId: string, why: string) {
  const i = await db.pergolaInstall.findUniqueOrThrow({ where: { id }, select: { stage: true } });
  if (stageIndex(i.stage) < stageIndex(stage)) await movePergola(id, stage, userId, why);
}

const AZ_DAY = (d: Date) => d.toLocaleString("en-US", { timeZone: "America/Phoenix", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/** The installer booked (or cleared) the site visit. Booking moves the card to "Site visit scheduled". */
export async function setSiteVisit(id: string, at: Date | null, userId: string) {
  const i = await db.pergolaInstall.update({ where: { id }, data: { siteVisitAt: at }, select: { customerId: true, jobId: true, number: true } });
  await db.activity.create({ data: { type: "job_note", customerId: i.customerId, jobId: i.jobId, userId,
    body: at ? `Pergola site visit booked for ${AZ_DAY(at)}` : "Pergola site visit date cleared" } });
  if (at) await advanceTo(id, "visit_scheduled", userId, "site visit booked");
}

/** The installer booked (or cleared) the install day. Booking moves the card to "Install date scheduled". */
export async function setInstallDate(id: string, at: Date | null, userId: string) {
  const i = await db.pergolaInstall.update({ where: { id }, data: { installAt: at }, select: { customerId: true, jobId: true, number: true } });
  await db.activity.create({ data: { type: "job_note", customerId: i.customerId, jobId: i.jobId, userId,
    body: at ? `Pergola install booked for ${AZ_DAY(at)}` : "Pergola install date cleared" } });
  if (at) await advanceTo(id, "install_scheduled", userId, "install date booked");
}

// ───────────── What the screens show ─────────────

/** The contract's pergola lines for the installer: name, quantity, size and color picks. No prices. */
export async function pergolaWorkOrder(contractId: string | null) {
  if (!contractId) return [];
  const c = await db.contract.findUnique({ where: { id: contractId }, select: { quoteId: true, scope: true } });
  if (!c) return [];
  const styles = await galleryStyles();
  const lines = (await quoteWorkLines(c.quoteId)).filter((l) => isPergolaLine(l, styles));
  if (lines.length) return lines.map((l) => ({ id: l.id, name: l.name, quantity: l.quantity, unit: l.unit, description: l.description || null, picks: l.picks }));
  // A contract without a quote behind it: fall back to its own scope (prices left out).
  const scope = (c.scope ?? {}) as { items?: { name: string; description: string | null; quantity: number; unit: string }[] };
  return (scope.items ?? []).filter((l) => isPergolaLine({ name: l.name, section: null }, styles))
    .map((l, n) => ({ id: String(n), name: l.name, quantity: Number(l.quantity), unit: String(l.unit).toLowerCase(), description: l.description, picks: [] as string[] }));
}

export const address = (p: { street1: string | null; street2?: string | null; city: string | null; state: string | null; zip: string | null } | null | undefined) =>
  p ? [p.street1, p.street2, [p.city, p.state].filter(Boolean).join(", "), p.zip].filter(Boolean).join(", ") : "";

/** The job site: the customer's first property, else their billing address. */
export function customerSite(c: { billingStreet1: string | null; billingStreet2: string | null; billingCity: string | null; billingState: string | null; billingZip: string | null;
  properties?: { street1: string | null; street2: string | null; city: string | null; state: string | null; zip: string | null }[] }) {
  return c.properties?.[0] ?? { street1: c.billingStreet1, street2: c.billingStreet2, city: c.billingCity, state: c.billingState, zip: c.billingZip };
}

// ───────────── 3D pergola designer (2026-12-03) ─────────────

/** The color, fan and light lists from Settings > Pergola designer. */
export async function pergolaChoices(): Promise<PergolaChoices> {
  const [p, r, tc, c, f, l] = await Promise.all([getSetting("pergola.postColors"), getSetting("pergola.rafterColors"), getSetting("pergola.coverColors"),
    getSetting("pergola.ceilingColors"), getSetting("pergola.fans"), getSetting("pergola.lights")]);
  return { postColors: parseColors(p), rafterColors: parseColors(r), coverColors: parseColors(tc), ceilingColors: parseColors(c), fans: parseList(f), lights: parseList(l) };
}

/** Does any option on this quote have a pergola line (Settings > Gallery "Pergolas" words)? */
export async function quoteHasPergola(quoteId: string) {
  const [styles, lines] = await Promise.all([galleryStyles(), db.quoteLineItem.findMany({ where: { option: { quoteId } }, select: { name: true, section: true } })]);
  return lines.some((l) => isPergolaLine(l, styles));
}

/** Does this option have a pergola line? */
export async function optionHasPergola(optionId: string) {
  const [styles, lines] = await Promise.all([galleryStyles(), db.quoteLineItem.findMany({ where: { optionId }, select: { name: true, section: true } })]);
  return lines.some((l) => isPergolaLine(l, styles));
}

/**
 * Why a pergola quote can't go to the client yet, or null when it can. Every option with a pergola line (or a started
 * design) needs its own finished 3D design (each option has its own, David 2026-12-15).
 */
export async function pergolaSendBlock(quoteId: string) {
  const [styles, options] = await Promise.all([galleryStyles(), db.quoteOption.findMany({ where: { quoteId }, orderBy: { order: "asc" },
    select: { name: true, pergolaDesign: true, lineItems: { select: { name: true, section: true, designKey: true } } } })]);
  for (const o of options) {
    // A design nobody gave a size yet (an accidental tap in the 3D designer or the drawing's Pergola tool, David 2026-12-19)
    // doesn't hold the quote up unless the quote also sells a pergola some other way (a price book or ArcSite line).
    const sized = (d: PergolaDesign) => !!(d.width && d.depth);
    const list = pergolasOf(o.pergolaDesign);
    const sold = o.lineItems.some((l) => l.designKey !== DESIGN_KEY && isPergolaLine(l, styles));
    if (!list.some(sized) && !sold) continue;
    const open = (list.length ? list : [null]).map((d, n) => ({ n, d })).find((x) => !designComplete(x.d) && (!x.d || sized(x.d) || sold));
    if (!open) continue;
    const where = options.length > 1 ? ` on ${o.name}` : "";
    return `This quote has a pergola${where}. Finish the 3D pergola design${list.length > 1 ? ` for pergola ${open.n + 1}` : ""}${where} first (still needed: ${missingItems(open.d).join(", ")}), or tap Remove design on its 🏗️ card below the description to take it off.`;
  }
  return null;
}

/** The pergola design for an install's contract (the option the customer approved), for the installer's work order. */
export async function pergolaDesignFor(contractId: string | null) {
  if (!contractId) return null;
  const c = await db.contract.findUnique({ where: { id: contractId }, select: { quote: { select: { id: true, approvedOptionId: true,
    options: { orderBy: { order: "asc" }, select: { id: true, selected: true, pergolaDesign: true } },
    images: { where: { source: { startsWith: "pergola3d" } }, select: { id: true, source: true, optionId: true, createdAt: true }, orderBy: { createdAt: "desc" } } } } } });
  const opt = c?.quote ? chosenOption(c.quote.options, c.quote.approvedOptionId, "pergola") : null;
  if (!c?.quote || !opt?.pergolaDesign) return null;
  const imgs = c.quote.images.filter((x) => x.optionId === opt.id);
  // every pergola on the option (David 2026-12-05: more than one); `design` / `imageId` stay pergola 1's
  const all = pergolasOf(opt.pergolaDesign).map((design, n) => { const im = imgs.find((x) => x.source === pergolaImageSource(n));
    return { design, imageId: im?.id ?? null, imageAt: im?.createdAt.getTime() ?? 0 }; });
  return { ...all[0], all, optionId: opt.id };
}

// ───────────── Pergola prices on the quote (David, 2026-12-03) ─────────────
const PRICE_KEYS = ["perSqft", "attached", "post", "fan", "light", "privacyPerSqft", "permit"] as const;
export async function pergolaPrices(): Promise<PergolaPrices> {
  const vals = await Promise.all(PRICE_KEYS.map((k) => getSetting(`pergola.price.${k}`)));
  return Object.fromEntries(PRICE_KEYS.map((k, i) => [k, Number(vals[i]) || 0])) as PergolaPrices;
}
const COST_KEYS = ["perSqft", "attached", "post", "fan", "light", "privacyPerSqft"] as const;
export async function pergolaCosts(): Promise<PergolaCosts> {
  const vals = await Promise.all(COST_KEYS.map((k) => getSetting(`pergola.cost.${k}`)));
  return Object.fromEntries(COST_KEYS.map((k, i) => [k, Number(vals[i]) || 0])) as PergolaCosts;
}

/**
 * Writes the design's lines onto its option so the rep doesn't type anything: pergola by the sq ft, attached charge, posts,
 * fans, lights, privacy wall, and the permit choice. They're rebuilt on every design save; the rep's other lines are left
 * alone, and other options (each with their own design) aren't touched.
 */
export async function syncPergolaLines(quoteId: string, design: PergolaDesign | PergolaDesign[], optionId: string) {
  const [prices, costs] = await Promise.all([pergolaPrices(), pergolaCosts()]);
  const lines = allPergolaLines(Array.isArray(design) ? design : [design], prices, costs);
  const base = await db.quoteLineItem.aggregate({ where: { optionId, designKey: null }, _max: { order: true } });
  const start = (base._max.order ?? -1) + 1;
  await db.$transaction([
    db.quoteLineItem.deleteMany({ where: { optionId, designKey: DESIGN_KEY } }),
    db.quoteLineItem.createMany({ data: lines.map((l) => ({ ...l, order: start + l.order, optionId, designKey: DESIGN_KEY })) }),
  ]);
  // Operations & Logistics once per quote, in-town or out-of-town (David 2026-12-09: designer-only quotes had none)
  await ensureOps(quoteId).catch((e) => console.error("ops line", e));
  // the rep's price raise covers the rebuilt lines too (src/lib/price-raise.ts)
  await applyRaise(quoteId);
  // Same as recalc() in quotes/actions: stored total = the largest option minus the discount, and the deal's value follows.
  const q = await db.quote.findUniqueOrThrow({ where: { id: quoteId }, include: { options: { include: { lineItems: true } } } });
  const { total } = applyDiscount(Math.max(0, ...q.options.map((o) => optionTotals(o.lineItems).price)), Number(q.discount));
  await db.quote.update({ where: { id: quoteId }, data: { total } });
  if (q.opportunityId && !["converted", "approved"].includes(q.status)) await db.opportunity.update({ where: { id: q.opportunityId }, data: { value: total } });
}
const DESIGN_KEY = "pergola3d";
