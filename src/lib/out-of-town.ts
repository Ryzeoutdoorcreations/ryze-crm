/**
 * Out-of-town prices (David 2026-12-09): "when we have out-of-town jobs, our entire product list pretty much goes up by
 * $1 a square foot on turf, pavers, block walls for linear footage, and so forth."
 *
 * A job is out of town by the same test that picks the out-of-town Operations & Logistics item (the areas drawn in
 * Price book › Operations & Logistics, else the miles cutoff; src/lib/ops-logistics.ts). On an out-of-town quote every
 * price book line goes up: by the setting town.sqft per sq ft, town.linft per linear ft (block walls: per ft of wall),
 * unless the item sets its own amount (Product.drawing.townUp, 0 = never). The extra is folded into the line's price,
 * so customers never see a separate line; QuoteLineItem.townUp keeps how much was added per unit (0 = the rep typed
 * the price, leave it alone), so reps see an
 * "Out of town" note and it can be taken off again. Lines from the 3D pergola / BBQ builders and ArcSite quotes
 * (ArcSite prices win) are left alone.
 */
import "server-only";
import { Prisma } from "@prisma/client";
import { db } from "./db";
import { PROPERTY_ORDER } from "./properties";
import { getSetting } from "./settings";
import { opsItems, outOfTownAt } from "./ops-logistics";
import { applyDiscount, optionTotals } from "./quote-math";
import { applyRaise } from "./price-raise";
import { blockOf, cleanProductDraw, OPS_FALLBACK, OPS_ITEM } from "./site-drawing";

export type TownRates = { on: boolean; sqft: number; linft: number };
export async function townRates(): Promise<TownRates> {
  const [on, sqft, linft] = await Promise.all([getSetting("town.on"), getSetting("town.sqft"), getSetting("town.linft")]);
  return { on: Number(on) !== 0, sqft: Math.max(0, Number(sqft) || 0), linft: Math.max(0, Number(linft) || 0) };
}

type P = { name: string; unit: string; drawing?: unknown } | null | undefined;
/**
 * What an item goes up by out of town, per its own unit (per ft of wall for block walls). The item's own amount wins;
 * otherwise sq ft items get town.sqft, linear ft items and block walls town.linft, everything else nothing.
 */
export function townUpFor(p: P, r: TownRates): number {
  if (!p || !r.on || OPS_ITEM.test(p.name)) return 0;
  const own = cleanProductDraw(p.drawing)?.townUp;
  if (own !== undefined) return own;
  if (blockOf(p)) return r.linft;
  return p.unit === "SQFT" ? r.sqft : p.unit === "LINFT" ? r.linft : 0;
}

/** "40 ft of wall, 2 ft tall (6 layers) · 252 blocks" → 40 */
export const wallFtOf = (note: string | null | undefined) => { const m = note?.match(/([\d,]+(?:\.\d+)?) ft of wall/); return m ? Number(m[1].replace(/,/g, "")) : null; };

/** The extra per unit of the quote line: the item's amount, or for a block wall (sold by the block) the per-ft amount spread over the blocks */
export function lineTownUp(p: P, line: { quantity: number; qtyNote?: string | null }, r: TownRates, wallFt?: number | null) {
  const up = townUpFor(p, r);
  if (!up) return 0;
  if (blockOf(p)) {
    const ft = wallFt ?? wallFtOf(line.qtyNote);
    return ft && line.quantity > 0 ? Math.round(((up * ft) / line.quantity) * 100) / 100 : 0;
  }
  return Math.round(up * 100) / 100;
}

/** The address a quote is for: its job address, else the client's main one, else the billing address */
export async function quoteAddress(quoteId: string) {
  const q = await db.quote.findUniqueOrThrow({ where: { id: quoteId }, select: { property: true, customer: { select: { billingStreet1: true, billingCity: true, billingState: true, billingZip: true, properties: { take: 1, orderBy: PROPERTY_ORDER } } } } });
  const prop = q.property ?? q.customer.properties[0];
  return prop?.street1 || prop?.city ? { street: prop.street1, city: prop.city, state: prop.state, zip: prop.zip }
    : { street: q.customer.billingStreet1, city: q.customer.billingCity, state: q.customer.billingState, zip: q.customer.billingZip };
}

/** Is this quote's job out of town? (by its address; a site drawing's map centre when the address can't be found) */
export async function quoteOutOfTown(quoteId: string) {
  const drawing = await db.siteDrawing.findFirst({ where: { quoteId }, select: { data: true }, orderBy: { updatedAt: "desc" } });
  const c = (drawing?.data as { center?: unknown } | null)?.center;
  const center = Array.isArray(c) && c.length === 2 && c.every((n) => typeof n === "number") ? (c as [number, number]) : null;
  return (await outOfTownAt(await quoteAddress(quoteId), center)).far;
}

/**
 * Puts the out-of-town extra on (or takes it off) every price book line of the quote and remembers the choice on
 * Quote.outOfTown. Lines already carrying the extra are re-priced to the current amount. Returns lines changed.
 */
export async function applyTownPricing(quoteId: string, far: boolean, rates?: TownRates) {
  const q = await db.quote.findUniqueOrThrow({ where: { id: quoteId }, select: { arcsiteProjectId: true, options: { select: { lineItems: { include: { product: { select: { name: true, unit: true, drawing: true } } } } } } } });
  if (q.arcsiteProjectId) return 0; // ArcSite prices win
  const r = rates ?? (await townRates());
  const ops: Prisma.PrismaPromise<unknown>[] = [];
  for (const l of q.options.flatMap((o) => o.lineItems)) {
    if (l.designKey) continue; // the 3D builders write their own prices
    if (l.townUp !== null && Number(l.townUp) === 0) continue; // the rep typed this price by hand
    const was = l.townUp ? Number(l.townUp) : 0;
    const up = far && l.product ? lineTownUp(l.product, { quantity: Number(l.quantity), qtyNote: l.qtyNote }, r) : 0;
    if (up === was) continue;
    ops.push(db.quoteLineItem.update({ where: { id: l.id }, data: { unitPrice: Math.max(0, Math.round((Number(l.unitPrice) - was + up) * 100) / 100), townUp: up ? up : null } }));
  }
  ops.push(db.quote.update({ where: { id: quoteId }, data: { outOfTown: far } }));
  await db.$transaction(ops);
  return ops.length - 1 + (await ensureOps(quoteId, far));
}

/** Out of town? The quote's saved choice, else worked out from its address (and saved). */
export async function quoteIsFar(quoteId: string) {
  const q = await db.quote.findUniqueOrThrow({ where: { id: quoteId }, select: { outOfTown: true } });
  if (q.outOfTown !== null) return q.outOfTown;
  const far = await quoteOutOfTown(quoteId).catch(() => false);
  await db.quote.update({ where: { id: quoteId }, data: { outOfTown: far } });
  return far;
}

/** The job address changed: work out in/out of town again and re-price the quote (not once it's signed) */
export async function retownQuote(quoteId: string) {
  const q = await db.quote.findUniqueOrThrow({ where: { id: quoteId }, select: { status: true, arcsiteProjectId: true } });
  if (q.arcsiteProjectId || ["approved", "converted", "archived"].includes(q.status)) return;
  const n = await applyTownPricing(quoteId, await quoteOutOfTown(quoteId).catch(() => false));
  if (!n) return;
  await applyRaise(quoteId);
  const full = await db.quote.findUniqueOrThrow({ where: { id: quoteId }, include: { options: { include: { lineItems: true } } } });
  const { total } = applyDiscount(Math.max(0, ...full.options.map((o) => optionTotals(o.lineItems).price)), Number(full.discount));
  await db.quote.update({ where: { id: quoteId }, data: { total } });
  if (full.opportunityId) await db.opportunity.update({ where: { id: full.opportunityId }, data: { value: total } });
}

/**
 * Operations & Logistics on every quote, however it was made (David 2026-12-09: a pergola-designer-only quote for an
 * out-of-town client had none). Each option with items gets one, the in-town or out-of-town item; an auto-picked one
 * that's the wrong one for the address is swapped. Signed, ArcSite and Jobber quotes are left alone.
 */
export async function ensureOps(quoteId: string, far?: boolean) {
  const q = await db.quote.findUniqueOrThrow({ where: { id: quoteId }, select: { status: true, arcsiteProjectId: true, jobberId: true, options: { select: { id: true, lineItems: { select: { id: true, name: true, productId: true, unitPrice: true, raiseUp: true, order: true } } } } } });
  if (q.arcsiteProjectId || q.jobberId || ["approved", "converted", "archived"].includes(q.status)) return 0;
  const used = q.options.filter((o) => o.lineItems.some((l) => !OPS_ITEM.test(l.name)));
  if (!used.length) return 0;
  far ??= await quoteIsFar(quoteId);
  const { near, far: farItem } = await opsItems();
  const want = (far && farItem) || near;
  const line = want ? { productId: want.id, name: want.name, description: want.description, unit: want.unit, unitPrice: want.price, unitCost: want.materialCost.add(want.laborCost), section: want.section }
    : { productId: null, name: OPS_FALLBACK.name, description: OPS_FALLBACK.description, unit: "EACH" as const, unitPrice: new Prisma.Decimal(OPS_FALLBACK.price), unitCost: new Prisma.Decimal(0), section: null };
  const ops: Prisma.PrismaPromise<unknown>[] = [];
  for (const o of used) {
    const have = o.lineItems.find((l) => OPS_ITEM.test(l.name));
    if (!have) ops.push(db.quoteLineItem.create({ data: { ...line, optionId: o.id, quantity: 1, order: Math.max(-1, ...o.lineItems.map((l) => l.order)) + 1 } }));
    // swap only the auto-picked items at their price book price, never a price the rep typed
    else if (want && farItem && near && have.productId !== want.id && [near.id, farItem.id].includes(have.productId ?? "")
      && Math.round((Number(have.unitPrice) - Number(have.raiseUp ?? 0)) * 100) / 100 === Number((have.productId === near.id ? near : farItem).price))
      ops.push(db.quoteLineItem.update({ where: { id: have.id }, data: { ...line, raiseUp: null } })); // the price raise goes back on at the next recalculation
  }
  if (ops.length) await db.$transaction(ops);
  return ops.length;
}
