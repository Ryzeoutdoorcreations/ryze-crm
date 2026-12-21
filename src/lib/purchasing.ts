/**
 * Purchase orders (module: purchasing). When a job reaches the "Materials Pending" stage, the CRM drafts one purchase
 * order per vendor from the job's work order:
 *  - products: every work order line whose name or section matches a vendor's "supplies" words (turf → the turf vendor)
 *  - base materials: Settings > Vendors & materials recipes, e.g. "1 ton of base rock for every 80 sq ft of turf, +10% waste",
 *    worked out from the matching lines' square feet (or linear feet / each)
 * The project manager checks quantities, sends each PO to its vendor, and once every PO is sent the job moves to
 * "Materials ordered" by itself.
 */
import { randomBytes } from "crypto";
import { db } from "./db";
import { INFILL_KINDS, INFILL_PER_BAG, POLY_SAND, POLY_SAND_BRANDS } from "./purchasing-defaults";
import { drawOf, isFillItem, overOf, palletOf, rollSpec, rollsText, withOverage } from "./site-drawing";

export const PO_STATUS = { draft: "Draft", sent: "Sent", received: "Delivered", will_call: "Ready for will call", issue: "Short / damaged", cancelled: "Cancelled" } as const;
/** Ordered (sent or further along), and materials in hand. */
export const PO_ORDERED = ["sent", "received", "will_call", "issue"];
export const PO_IN_HAND = ["received", "will_call"];
export type PoStatus = keyof typeof PO_STATUS;
export const PO_STYLE: Record<string, string> = {
  draft: "bg-amber-100 text-amber-900", sent: "bg-blue-100 text-blue-900", received: "bg-green-100 text-green-900", will_call: "bg-teal-100 text-teal-900", issue: "bg-red-100 text-red-800", cancelled: "bg-slate-100 text-slate-500",
};
/** Units offered on recipes and PO lines. */
export const ORDER_UNITS = ["ea", "sq ft", "lin ft", "ton", "cu yd", "bag", "roll", "box", "pallet", "lb", "gal"];
export const PER_UNITS = ["sq ft", "lin ft", "ea"];
export const ROUNDING = { up: "Round up", down: "Round down", nearest: "Nearest" } as const;


const ENUM_UNIT: Record<string, string> = { EACH: "ea", SQFT: "sq ft", LINFT: "lin ft", HOUR: "hr" };

/** "sf", "sqft", "sq. ft", "square feet" → "sq ft"; "lf", "lin ft", "linear feet" → "lin ft"; anything else as typed. */
export function normUnit(u: string): string {
  const s = u.toLowerCase().replace(/[.\s_-]+/g, "");
  if (/^(sf|sqft|sqfeet|squarefeet|squarefoot|ft2|sqf)$/.test(s)) return "sq ft";
  if (/^(lf|linft|linearfeet|linearfoot|lnft|linealfeet|lft)$/.test(s)) return "lin ft";
  if (/^(ea|each|pc|pcs|unit|units|qty)$/.test(s) || !s) return "ea";
  return u.trim();
}

export type WorkLine = { id: string; name: string; description: string; section: string; quantity: number; unit: string; productId: string | null; vendorId: string | null; onPo: boolean; conv: Conversion; picks: string[]; service: boolean;
  /** Set on lines from a signed change order (David 2026-12-02) */
  changeOrderId?: string | null; changeOrderNumber?: number | null;
  /** The price book item's material cost, per quote unit (fills "Cost each" on the PO) */
  cost?: number;
  /** Turf from a site drawing: the 15 ft wide roll lengths to cut */
  rolls?: number[]; rollW?: number;
  /** Pavers (installed + overage): % extra product ordered on top of the installed sq ft */
  over?: number; pallet?: number | null;
  /** The drawing already turned the area into order units ("1 bag per 25 sq ft" in the Design tool), so the quantity isn't sq ft */
  perRule?: boolean;
  /** Fill dirt from a site drawing: how the tons were worked out (sq ft × height → cu yd → tons), for the PO note */
  fillNote?: string };
/** "Order as" on the price book item: 1 `unit` for every `per` of the quote's unit. */
export type Conversion = { unit: string; per: number; op: string; rounding: string } | null;
const toConv = (p: { poUnit: string | null; poPer: unknown; poOp: string; poRounding: string } | null | undefined): Conversion =>
  p?.poUnit && Number(p.poPer) > 0 ? { unit: p.poUnit, per: Number(p.poPer), op: p.poOp, rounding: p.poRounding } : null;

/**
 * The job's work order lines (the approved option, without unpicked add-ons), with the real quantity: ArcSite lines are
 * often 1 × the total with the size in qtyNote ("450.5 sq ft"), so that number is used.
 */
export async function jobWorkLines(jobId: string): Promise<WorkLine[]> {
  const job = await db.job.findUnique({ where: { id: jobId }, select: { quoteId: true } });
  if (!job) return [];
  const [main, cos] = await Promise.all([quoteWorkLines(job.quoteId), changeOrderLines({ jobId })]);
  return [...main, ...cos];
}

/** A quote's work order lines (the approved option), the same way as jobWorkLines. Used before the job exists (pergola PO at signing). */
export async function quoteWorkLines(quoteId: string | null | undefined): Promise<WorkLine[]> {
  const [q] = await Promise.all([
    quoteId ? db.quote.findUnique({ where: { id: quoteId }, select: {
      approvedOptionId: true,
      options: { select: { id: true, selected: true, lineItems: { where: { isOptional: false }, orderBy: { order: "asc" }, select: {
        id: true, name: true, description: true, quantity: true, unit: true, qtyNote: true, section: true, productId: true, turfRolls: true, product: { select: { category: true, materialCost: true, vendorId: true, onPo: true, poUnit: true, poPer: true, poOp: true, poRounding: true, drawing: true } },
        selections: { select: { group: { select: { name: true } }, option: { select: { name: true } } } } } } } } } }) : null,
  ]);
  const option = q?.options.find((o) => o.id === q.approvedOptionId) ?? q?.options.find((o) => o.selected) ?? q?.options[0];
  const main = (option?.lineItems ?? []).map((l) => {
    const m = l.qtyNote?.match(/([\d,]*\.?\d+)\s*(.*)/);
    const noteQty = m ? Number(m[1].replace(/,/g, "")) : 0;
    // fill dirt from a site drawing (David 2026-12-15): the quantity is already tons, the note only shows the working-out
    const fill = isFillItem({ name: l.name, unit: l.unit, drawing: l.product?.drawing ?? null });
    const fromNote = !fill && noteQty > 0 && Number(l.quantity) === 1;
    return {
      id: l.id, name: l.name, description: l.description ?? "", section: l.section ?? "", productId: l.productId, vendorId: l.product?.vendorId ?? null, onPo: l.product?.onPo ?? false, conv: toConv(l.product),
      cost: Number(l.product?.materialCost ?? 0),
      quantity: fromNote ? noteQty : Number(l.quantity),
      unit: fill ? "ton" : normUnit(fromNote ? (m![2] || ENUM_UNIT[l.unit]) : ENUM_UNIT[l.unit] ?? l.unit),
      picks: l.selections.filter((s) => s.option).map((s) => `${s.group.name}: ${s.option!.name}`),
      service: l.product?.category === "service" || l.unit === "HOUR",
      ...(l.unit === "SQFT" && overOf({ name: l.name, unit: "SQFT", drawing: l.product?.drawing ?? null }) !== null ? { over: overOf({ name: l.name, unit: "SQFT", drawing: l.product?.drawing ?? null })!, pallet: palletOf({ name: l.name, unit: "SQFT", drawing: l.product?.drawing ?? null }) } : {}),
      ...(drawOf({ name: l.name, unit: l.unit, drawing: l.product?.drawing ?? null })?.rule === "per" ? { perRule: true } : {}),
      ...(fill && l.qtyNote ? { fillNote: l.qtyNote.replace(/^[\d,.]+\s*tons?\s*·\s*/, "") } : {}),
      ...(l.turfRolls.length ? { rolls: l.turfRolls, rollW: rollSpec({ name: l.name, unit: "SQFT", drawing: l.product?.drawing ?? null }).w } : {}),
    };
  });
  return main;
}

/** Lines of signed change orders added to a job (or one change order), as work order lines. */
export async function changeOrderLines(where: { jobId: string } | { changeOrderId: string }): Promise<WorkLine[]> {
  const cos = await db.changeOrder.findMany({ where: { ...("jobId" in where ? { jobId: where.jobId } : { id: where.changeOrderId }), status: "approved", appliedAt: { not: null } },
    orderBy: { number: "asc" }, select: { id: true, number: true, lines: { orderBy: { order: "asc" }, select: {
      id: true, name: true, description: true, section: true, quantity: true, unit: true, productId: true,
      product: { select: { category: true, materialCost: true, vendorId: true, onPo: true, poUnit: true, poPer: true, poOp: true, poRounding: true } } } } } });
  return cos.flatMap((co) => co.lines.map((l): WorkLine => ({
    id: l.id, name: l.name, description: l.description ?? "", section: l.section ?? "", productId: l.productId, vendorId: l.product?.vendorId ?? null, onPo: l.product?.onPo ?? false,
    conv: toConv(l.product), cost: Number(l.product?.materialCost ?? 0), quantity: Number(l.quantity), unit: normUnit(ENUM_UNIT[l.unit] ?? l.unit), picks: [], service: l.product?.category === "service" || l.unit === "HOUR",
    changeOrderId: co.id, changeOrderNumber: co.number })));
}

/** "turf, putting green" → ["turf", "putting green"] */
export const words = (s: string | null | undefined) => (s ?? "").split(/[,\n;]+/).map((w) => w.trim().toLowerCase()).filter(Boolean);
/** Any word matches the line's name or section, and no "-word" does ("turf, -removal" skips "Turf removal"). */
export const matches = (line: { name: string; section: string }, ws: string[]) => {
  const hay = `${line.name} ${line.section}`.toLowerCase();
  // "turf & install" needs both words in the line ("Artificial Turf Installation").
  const has = (w: string) => w.split("&").map((x) => x.trim()).filter(Boolean).every((x) => hay.includes(x));
  const no = ws.filter((w) => w.startsWith("-")).map((w) => w.slice(1).trim()).filter(Boolean);
  return ws.some((w) => !w.startsWith("-") && has(w)) && !no.some((w) => has(w));
};

/** Not the surface itself: supplies and side work quoted by the sq ft next to turf or pavers (infill, sealer, removal…). */
const NOT_SURFACE = /remov|demo|haul|infill|sand|seal|seam|glue|nail|staple|tape|edging|border|weed|base|deodor|maint|repair|clean|prep|grading|excavat|compact|cup|flag|kit|tool|delivery|permit|logistic|wall|step|curb|cap\b|coping/i;

/**
 * Lines a base material is worked out from. "turf & install" takes the turf installation lines; when the work order has
 * none, it takes the turf lines themselves. Quotes made from a site drawing fold the install labor into one turf line
 * ("Synthetic Turf - Pet Turf", installed sq ft) and one paver line ("Phoenix Paver - Holland"), so there's no
 * "installation" line to match (David 2026-12-14: base wasn't being added to POs for those).
 */
export function baseLines<L extends { name: string; section: string; unit: string; quantity: number }>(lines: L[], ws: string[], perUnit: string): L[] {
  // Items carried over from Jobber are "each" with the square feet typed as the quantity ("Artificial Turf Installation - 1" × 600),
  // so a sq ft rule also counts an "each" line of 25 or more.
  const sized = lines.filter((l) => l.unit === perUnit || (perUnit === "sq ft" && l.unit === "ea" && l.quantity >= 25));
  const no = ws.filter((w) => w.startsWith("-"));
  const hit = new Set(sized.filter((l) => matches(l, ws)));
  for (const w of ws.filter((x) => !x.startsWith("-"))) {
    const parts = w.split("&").map((x) => x.trim()).filter(Boolean);
    if (!parts.some((x) => x.startsWith("install"))) continue;
    if (sized.some((l) => matches(l, [w, ...no]))) continue;
    const kind = parts.filter((x) => !x.startsWith("install"));
    if (!kind.length) continue;
    // The surface line names the kind ("turf", "paver") in its name or section and isn't a supply or side job.
    // Belgard lines don't always say "paver" (e.g. "Belgard Catalina Grana"), so the brand counts as a paver too.
    const kindWords = kind.join(" & ") === "paver" ? ["paver", "belgard"] : [kind.join(" & ")];
    for (const l of sized) if (kindWords.some((k) => matches(l, [k, ...no])) && !NOT_SURFACE.test(l.name)) hit.add(l);
  }
  return [...hit];
}

/** Infill sand lines (Cool Tech, silica, Camofill), bought by the bag from the turf area. */
const INFILL = /infill|camofill|envirofill|zeofill|durafill|(silica|cool ?tech)[^,]*sand/i; // not turf named "… Cool Tech"

/** Round an order quantity up to a whole unit (you can't order 2.3 bags). */
const roundUp = (n: number) => Math.ceil(n - 1e-9);
const fmt = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });

export type DraftLine = { name: string; quantity: number; unit: string; unitCost: number; note: string | null; source: "product" | "material" };
export type Draft = { vendorId: string | null; lines: DraftLine[] };

/** Works out what to order for a job, grouped by vendor (vendorId null = no vendor picked yet). Doesn't save anything. */
export async function planPurchaseOrders(jobId: string, skipChangeOrders: string[] = []): Promise<{ drafts: Draft[]; notOrdered: WorkLine[] }> {
  let lines = (await jobWorkLines(jobId)).filter((l) => !l.changeOrderId || !skipChangeOrders.includes(l.changeOrderId));
  // A job with a pergola install card: the pergola is ordered on its own PO (src/lib/pergola.ts), so it's left out here.
  if (await db.pergolaInstall.count({ where: { jobId, stage: { not: "cancelled" } } })) {
    const { isPergolaLine } = await import("./pergola");
    const styles = await import("./gallery").then((m) => m.galleryStyles());
    lines = lines.filter((l) => l.changeOrderId || !isPergolaLine(l, styles));
  }
  return planFromLines(lines);
}

/** What to order for these work order lines, grouped by vendor. */
export async function planFromLines(lines: WorkLine[]): Promise<{ drafts: Draft[]; notOrdered: WorkLine[] }> {
  const [vendors, materials] = await Promise.all([
    db.vendor.findMany({ where: { active: true }, orderBy: { name: "asc" } }),
    db.baseMaterial.findMany({ where: { active: true }, orderBy: [{ order: "asc" }, { name: "asc" }] }),
  ]);
  // Lines not linked to a price book item use the item with the same name, if there is one.
  const named = await db.product.findMany({ where: { name: { in: lines.filter((l) => !l.productId).map((l) => l.name.trim()), mode: "insensitive" } },
    orderBy: { active: "desc" }, select: { name: true, vendorId: true, onPo: true, poUnit: true, poPer: true, poOp: true, poRounding: true, materialCost: true } });
  const byName = new Map<string, { vendorId: string | null; onPo: boolean; conv: Conversion; cost: number }>();
  for (const p of named) if (!byName.has(p.name.trim().toLowerCase())) byName.set(p.name.trim().toLowerCase(), { vendorId: p.vendorId, onPo: p.onPo, conv: toConv(p), cost: Number(p.materialCost) });
  const byVendor = new Map<string | null, DraftLine[]>();
  const add = (v: string | null, l: DraftLine) => byVendor.set(v, [...(byVendor.get(v) ?? []), l]);
  const notOrdered: WorkLine[] = [];
  // Turf area on the work order, for infill sand (Cool Tech, silica): bags come from the turf's sq ft (David 2026-12-14).
  const turfSqFt = baseLines(lines, ["turf & install", "-remov", "-demo"], "sq ft").reduce((n, l) => n + l.quantity, 0);

  const infillDone = new Set<string>();
  // Polymer sand comes from its own rule (bags per paver sq ft), so a polymer sand line on the quote isn't ordered twice.
  const polyRule = materials.some((m) => POLY_SAND.test(m.name));
  for (const l of lines) {
    // Infill sand (David 2026-12-15): the line's words pick the kind and vendor, bags come from the turf installed.
    const text = `${l.name} ${l.description} ${l.picks.join(" ")}`;
    const kind = (INFILL.test(l.name) || /\binfill\b|t-?cool/i.test(l.name)) ? INFILL_KINDS.find((k) => k.word.test(text)) : undefined;
    const infillArea = turfSqFt > 0 ? turfSqFt : normUnit(l.unit) === "sq ft" ? l.quantity : 0;
    if (kind && infillArea > 0) {
      if (infillDone.has(kind.name)) continue; // two lines of the same infill: one order for the turf area
      infillDone.add(kind.name);
      const v = vendors.find((x) => kind.vendor.test(x.name));
      add(v?.id ?? null, { name: kind.name, quantity: Math.max(1, Math.floor(infillArea / INFILL_PER_BAG + 1e-9)), unit: "bag", unitCost: 0, source: "product",
        note: [l.changeOrderNumber ? `Change order #${l.changeOrderNumber}` : "",
          v ? "" : `Add ${kind.vendorName} in Settings › Vendors & materials.`].filter(Boolean).join(" · ") || null });
      continue;
    }
    if (polyRule && /poly(mer)?\s*sand/i.test(l.name)) { notOrdered.push(l); continue; }
    // Only price book items switched to "Order on PO" are ordered (David 2026-11-29: products only, never installation or labor).
    // Vendor: the one picked on the item, else the vendor whose "supplies" words match, else a PO with no vendor yet.
    const item = l.productId ? { vendorId: l.vendorId, onPo: l.onPo, conv: l.conv, cost: l.cost ?? 0 } : byName.get(l.name.trim().toLowerCase());
    if (!item?.onPo) { notOrdered.push(l); continue; }
    const vendor = item.vendorId ? vendors.find((v) => v.id === item.vendorId) : vendors.find((v) => matches(l, words(v.supplies)));
    // Sold differently than quoted (infill: quoted by the sq ft, bought by the bag): convert, and keep the working-out in the note.
    const c = item.conv;
    // pavers: order the installed area plus the overage
    // Infill quoted as 1 each, or already in bags from the drawing tool: work the bags out from the turf area instead,
    // so it isn't divided twice (25 bags ÷ 25 = 1) or ordered as a single bag.
    const fromTurf = !!c && c.op !== "multiply" && INFILL.test(l.name) && turfSqFt > 0 && (l.unit !== "sq ft" || !!l.perRule);
    const base = fromTurf ? turfSqFt : l.over !== undefined ? withOverage(l.quantity, l.over, l.pallet) : l.quantity;
    const baseUnit = fromTurf ? "sq ft of turf" : l.unit;
    const exact = !c ? base : c.op === "multiply" ? base * c.per : base / c.per;
    let qty = !c ? Math.round(base * 100) / 100 : Math.max(1, c.rounding === "down" ? Math.floor(exact + 1e-9) : c.rounding === "nearest" ? Math.round(exact) : roundUp(exact));
    // Turf from a site drawing comes with a cut list: order what's cut (12 ft off a 15 ft roll), not installed sq ft ÷ 15
    // (David 2026-12-14: 120 sq ft installed ordered 8 lin ft while the cut list said 12 ft). Lin ft = the roll lengths added up.
    let unit = c ? c.unit : l.unit;
    if (l.rolls?.length) {
      const linFt = l.rolls.reduce((n, r) => n + r, 0), rollSqFt = linFt * (l.rollW ?? 15);
      const u = normUnit(unit);
      if (u === "lin ft") qty = linFt;
      else if (/^rolls?$/i.test(u)) qty = l.rolls.length;
      else if (u === "sq ft" || !c) { qty = rollSqFt; unit = "sq ft"; }
    }
    const ovNote = l.over !== undefined && (l.over || l.pallet) ? `${fmt(l.quantity)} ${l.unit} installed${l.over ? ` + ${l.over}%` : ""}${l.pallet ? `, in ${l.pallet} ${l.unit} pallets` : ""} = ${fmt(base)} ${l.unit}${l.pallet ? ` (${fmt(base / l.pallet)} pallet${base / l.pallet === 1 ? "" : "s"})` : ""}` : "";
    const calc = c ? `${ovNote ? `${ovNote}. ` : ""}For ${fmt(base)} ${baseUnit}: ${fmt(base)} ${c.op === "multiply" ? "×" : "÷"} ${fmt(c.per)} = ${fmt(exact)} ${c.unit}, rounded ${c.rounding === "nearest" ? "to nearest" : c.rounding}.` : "";
    // Cost each (David 2026-12-20: PO lines all showed blank cost): the price book material cost, turned into the vendor's unit.
    const unitCost = costEach(item.cost, l.unit, unit, fromTurf ? null : c, l.rollW);
    add(vendor?.id ?? null, { name: l.name, quantity: qty, unit, unitCost, source: "product",
      note: [l.changeOrderNumber ? `Change order #${l.changeOrderNumber}` : "", l.picks.join(" · "), l.rolls?.length ? `Cut list: ${rollsText(l.rolls, l.rollW)}` : l.fillNote || calc || ovNote].filter(Boolean).join(" · ") || null });
  }

  // Turf named for its infill ("Legacy 110 Cool Tech", "… Silica") with no infill line on the quote: order that infill too,
  // 1 bag per 25 sq ft of that turf (David 2026-12-15: T-Cool wasn't being ordered for job #2000368).
  for (const kind of INFILL_KINDS) {
    if (infillDone.has(kind.name)) continue;
    const turf = lines.filter((l) => normUnit(l.unit) === "sq ft" && !INFILL.test(l.name) && !/remov|demo/i.test(l.name)
      && kind.word.test(`${l.name} ${l.description} ${l.picks.join(" ")}`));
    const area = turf.reduce((n, l) => n + l.quantity, 0);
    if (!area) continue;
    const v = vendors.find((x) => kind.vendor.test(x.name));
    add(v?.id ?? null, { name: kind.name, quantity: Math.max(1, Math.floor(area / INFILL_PER_BAG + 1e-9)), unit: "bag", unitCost: 0, source: "product",
      note: v ? null : `Add ${kind.vendorName} in Settings › Vendors & materials.` });
  }

  // Polymer sand goes to the paver's own supplier (David 2026-12-15): Phoenix Paver → No Limit Turf, Belgard → Ewing.
  // A line that doesn't name the brand (e.g. "Paver installation") takes the job's only paver brand, else the rule's vendor.
  const lineText = (l: WorkLine) => `${l.name} ${l.description} ${l.section} ${l.picks.join(" ")}`;
  const brandOf = (l: WorkLine) => POLY_SAND_BRANDS.find((b) => b.word.test(lineText(l)));
  const jobBrands = [...new Set(lines.map(brandOf).filter(Boolean))];
  for (const m of materials) {
    const ws = words(m.matchText);
    const perUnit = normUnit(m.perUnit);
    const allHit = baseLines(lines, ws, perUnit);
    const groups = new Map<string | null, { hit: WorkLine[] }>();
    for (const l of allHit) {
      const b = POLY_SAND.test(m.name) ? brandOf(l) ?? (jobBrands.length === 1 ? jobBrands[0] : undefined) : undefined;
      const vendorId = b ? vendors.find((v) => b.vendor.test(v.name))?.id ?? m.vendorId : m.vendorId;
      const g = groups.get(vendorId) ?? { hit: [] };
      g.hit.push(l); groups.set(vendorId, g);
    }
    for (const [vendorId, { hit }] of groups) {
    const size = hit.reduce((s, l) => s + l.quantity, 0);
    if (!size || Number(m.perQty) <= 0) continue;
    const waste = Number(m.wastePercent);
    const exact = (size / Number(m.perQty)) * Number(m.amount) * (1 + waste / 100);
    // Rounding down can't go below 1 (a small turf job still needs a bag of infill).
    const qty = m.rounding === "down" ? Math.max(1, Math.floor(exact + 1e-9)) : m.rounding === "nearest" ? Math.max(1, Math.round(exact)) : roundUp(exact);
    // Pick the kind off the work order (e.g. silica vs cooling tech infill), from any line's name, description or color picks.
    const variants = (m.variants ?? "").split("\n").map((v) => v.split("=")).filter((v) => v.length === 2 && v[0].trim() && v[1].trim())
      .map(([w, n]) => ({ word: w.trim().toLowerCase(), name: n.trim() }));
    const variant = variants.find((v) => lines.some((l) => lineText(l).toLowerCase().includes(v.word)));
    const kindNote = variants.length && !variant ? ` The work order doesn't say which kind (${variants.map((v) => v.word).join(" or ")}), so check before sending.` : "";
    add(vendorId, { name: variant?.name ?? m.name, quantity: qty, unit: m.orderUnit, unitCost: Number(m.unitCost), source: "material",
      // David 2026-12-15: base and sand lines show just the item and quantity, no working-out.
      note: kindNote.trim() || null });
    }
  }

  await fillLastPaid(byVendor);

  // Vendors in name order, "no vendor" last.
  const order = (id: string | null) => (id === null ? 1e9 : vendors.findIndex((v) => v.id === id));
  const drafts = [...byVendor].sort((a, b) => order(a[0]) - order(b[0])).map(([vendorId, ls]) => ({ vendorId, lines: ls }));
  return { drafts, notOrdered };
}

/**
 * The price book's material cost (per quote unit) as a cost per order unit. 0 when it can't be worked out safely,
 * so the line falls back to what Ryze last paid.
 */
export function costEach(cost: number, quoteUnit: string, orderUnit: string, c: Conversion, rollW?: number): number {
  if (!(cost > 0)) return 0;
  const cents = (n: number) => Math.round(n * 100) / 100;
  const q = normUnit(quoteUnit), o = normUnit(orderUnit);
  if (q === o) return cents(cost);
  if (c && normUnit(c.unit) === o) return cents(c.op === "multiply" ? cost / c.per : cost * c.per);
  // Turf quoted by the sq ft, ordered off a cut list by the lin ft of the roll (15 ft wide).
  if (q === "sq ft" && o === "lin ft") return cents(cost * (rollW ?? 15));
  return 0;
}

/**
 * Lines still without a cost (no price book cost, infill bags, base rock with no cost in Settings › Vendors & materials):
 * use what Ryze last paid for the same item in the same unit on an earlier PO, so a price typed once carries forward.
 */
async function fillLastPaid(byVendor: Map<string | null, DraftLine[]>) {
  const open = [...byVendor.values()].flat().filter((l) => !(l.unitCost > 0));
  if (!open.length) return;
  const names = [...new Set(open.map((l) => l.name.trim()))];
  const paid = await db.purchaseOrderLine.findMany({
    where: { unitCost: { gt: 0 }, OR: names.map((n) => ({ name: { equals: n, mode: "insensitive" as const } })), po: { status: { not: "cancelled" } } },
    orderBy: { po: { createdAt: "desc" } }, select: { name: true, unit: true, unitCost: true }, take: 500 });
  const last = new Map<string, number>();
  for (const p of paid) {
    const k = `${p.name.trim().toLowerCase()}|${normUnit(p.unit)}`;
    if (!last.has(k)) last.set(k, Number(p.unitCost));
  }
  for (const l of open) l.unitCost = last.get(`${l.name.trim().toLowerCase()}|${normUnit(l.unit)}`) ?? 0;
}

/** The job site address, for "Deliver to". */
export async function jobAddress(jobId: string) {
  const job = await db.job.findUnique({ where: { id: jobId }, select: { customer: { select: { displayName: true } },
    property: { select: { street1: true, street2: true, city: true, state: true, zip: true } } } });
  const p = job?.property;
  const addr = p ? [p.street1, p.street2, [p.city, p.state, p.zip].filter(Boolean).join(" ")].filter(Boolean).join(", ") : "";
  return [job?.customer.displayName, addr].filter(Boolean).join(" · ") || null;
}

/**
 * Saves the plan as draft POs. Existing drafts for the job are replaced; sent or received POs are never touched,
 * and their vendors are skipped so nothing is ordered twice. Returns how many drafts were made.
 */
export async function buildPurchaseOrders(jobId: string, userId: string | null): Promise<number> {
  // Change orders that already have their own POs are left to those (so nothing is ordered twice).
  const own = await db.purchaseOrder.findMany({ where: { jobId, changeOrderId: { not: null }, status: { not: "cancelled" } }, select: { changeOrderId: true } });
  const [{ drafts }, existing, deliverTo, job] = await Promise.all([
    planPurchaseOrders(jobId, own.map((p) => p.changeOrderId!)),
    // The pergola's own PO (pergola install pipeline) is never touched or counted here.
    db.purchaseOrder.findMany({ where: { jobId, changeOrderId: null, pergolaInstallId: null }, select: { id: true, status: true, vendorId: true } }),
    jobAddress(jobId),
    db.job.findUniqueOrThrow({ where: { id: jobId }, select: { startAt: true } }),
  ]);
  const ordered = new Set(existing.filter((p) => PO_ORDERED.includes(p.status)).map((p) => p.vendorId));
  const todo = drafts.filter((d) => !ordered.has(d.vendorId) && d.lines.length);
  await db.$transaction([
    db.purchaseOrder.deleteMany({ where: { jobId, status: "draft", changeOrderId: null, pergolaInstallId: null } }),
    ...todo.map((d) => db.purchaseOrder.create({ data: {
      jobId, vendorId: d.vendorId, deliverTo, createdById: userId,
      // Materials go out the day before the install, per Ryze's proposal timeline.
      neededBy: job.startAt ? new Date(job.startAt.getTime() - 86_400_000) : null,
      lines: { create: d.lines.map((l, i) => ({ ...l, order: i })) } } })),
  ]);
  return todo.length;
}

/**
 * A change order signed after the job's POs were made: separate draft POs for just its products (and base rock for its
 * turf/pavers), marked with the change order so the PM sees why. Returns how many were made.
 */
export async function changeOrderPurchaseOrders(changeOrderId: string, userId: string | null): Promise<number> {
  const co = await db.changeOrder.findUniqueOrThrow({ where: { id: changeOrderId }, select: { number: true, jobId: true } });
  if (!co.jobId) return 0;
  const jobId = co.jobId;
  const [{ drafts }, deliverTo, job] = await Promise.all([
    planFromLines(await changeOrderLines({ changeOrderId })), jobAddress(jobId),
    db.job.findUniqueOrThrow({ where: { id: jobId }, select: { startAt: true } }),
  ]);
  const todo = drafts.filter((d) => d.lines.length);
  await db.$transaction([
    db.purchaseOrder.deleteMany({ where: { changeOrderId, status: "draft" } }),
    ...todo.map((d) => db.purchaseOrder.create({ data: {
      jobId, vendorId: d.vendorId, deliverTo, createdById: userId, changeOrderId, notes: `Change order #${co.number}`,
      neededBy: job.startAt && job.startAt.getTime() > Date.now() ? new Date(job.startAt.getTime() - 86_400_000) : null,
      lines: { create: d.lines.map((l, i) => ({ ...l, order: i })) } } })),
  ]);
  return todo.length;
}

/** Called when a job moves stage: reaching Materials Pending drafts the POs (once; the PM can rebuild them on the job page). */
export async function onJobStage(jobId: string, stageKey: string, userId: string | null) {
  if (stageKey !== "materials_pending") return;
  if (await db.purchaseOrder.count({ where: { jobId, pergolaInstallId: null } })) return;
  await buildPurchaseOrders(jobId, userId);
}

/** True when the job has POs and every one that isn't cancelled has gone to its vendor. */
export async function allOrdered(jobId: string) {
  const pos = await db.purchaseOrder.findMany({ where: { jobId, status: { not: "cancelled" }, pergolaInstallId: null }, select: { status: true } });
  return pos.length > 0 && pos.every((p) => PO_ORDERED.includes(p.status));
}

export const poTotal = (lines: { quantity: unknown; unitCost: unknown }[]) =>
  lines.reduce((s, l) => s + Number(l.quantity) * Number(l.unitCost), 0);

/** The note as the vendor sees it: color picks and the PM's notes, without Ryze's working-out ("For 500 sq ft: …"). */
export const vendorNote = (note: string | null) => note?.replace(/(^|\s·\s)For [^·]*$/, "").trim() || null;

/** The email to the vendor as plain text (the emailed PO and the share sheet). */
export function poEmail(po: { number: number; neededBy: Date | null; deliverTo: string | null; notes: string | null;
  vendor: { contactName: string | null } | null; job: { number: number } | null;
  lines: { name: string; quantity: unknown; unit: string; note: string | null }[] }, link: string) {
  const when = po.neededBy ? po.neededBy.toLocaleDateString("en-US", { timeZone: "America/Phoenix", weekday: "short", month: "short", day: "numeric" }) : "as soon as possible";
  const body = [
    `Hi${po.vendor?.contactName ? ` ${po.vendor.contactName.split(" ")[0]}` : ""},`, "",
    `Please fill Ryze Outdoor Creations purchase order #${po.number}${po.job ? ` (job #${po.job.number})` : ""}:`, "",
    ...po.lines.map((l) => `- ${fmt(Number(l.quantity))} ${l.unit}  ${l.name}${vendorNote(l.note) ? ` (${vendorNote(l.note)})` : ""}`), "",
    `Needed by: ${when}`,
    ...(po.deliverTo ? [`Deliver to: ${po.deliverTo}`] : []),
    ...(po.notes ? ["", po.notes] : []), "",
    ...(link ? [`PDF copy of this order: ${link}`, ""] : []),
    "Please reply to confirm. Thank you!", "Ryze Outdoor Creations",
  ].join("\n");
  return { subject: `Ryze purchase order #${po.number}`, body };
}

/** The vendor's no-login link token for a PO, made the first time it's needed. */
export async function poToken(poId: string) {
  const po = await db.purchaseOrder.findUniqueOrThrow({ where: { id: poId }, select: { publicToken: true } });
  if (po.publicToken) return po.publicToken;
  const publicToken = randomBytes(18).toString("base64url");
  await db.purchaseOrder.update({ where: { id: poId }, data: { publicToken } });
  return publicToken;
}
