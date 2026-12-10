/**
 * 3D BBQ island & fire pit builder, the database side (David, 2026-12-03). See src/lib/bbq-design.ts for the design itself.
 *  - The grill, doors, drawers and other accessories are the price book's outdoor kitchen items (names starting
 *    "BBQ Kitchen-", or in a BBQ / outdoor kitchen section). Their own price, cost and photo are used.
 *  - Colors, countertop styles and the island / stone / bar / fire pit prices are in Settings > BBQ island designer.
 *  - Saving a design rewrites its quote lines (QuoteLineItem.designKey "bbq3d"); the rep's other lines are left alone.
 *  - A quote with a BBQ design can't be sent or presented until the design checklist is done.
 */
import "server-only";
import { db } from "./db";
import { ensureOps } from "./out-of-town";
import { ensureBbqDelivery } from "./bbq-delivery";
import { applyRaise } from "./price-raise";
import { getSetting } from "./settings";
import { applyDiscount, optionTotals } from "./quote-math";
import {
  BLACKSTONE, DEFAULT_BBQ_COSTS, DEFAULT_BBQ_PRICES, itemShape, parseKindOverrides, bbqComplete, bbqLines, bbqMissing, cleanBbq, isFirepitKit, isIslandBase, isKitchenProduct, parseColors, parseList,
  type Accessory, type BbqChoices, type BbqCosts, type BbqDesign, type BbqPrices,
} from "./bbq-design";

export const BBQ_KEY = "bbq3d";

export async function bbqChoices(): Promise<BbqChoices> {
  const [s, c, st, sn] = await Promise.all([getSetting("bbq.counterStyles"), getSetting("bbq.counterColors"), getSetting("bbq.stuccoColors"), getSetting("bbq.stoneColors")]);
  return { counterStyles: parseList(String(s)), counterColors: parseColors(String(c)), stuccoColors: parseColors(String(st)), stoneColors: parseColors(String(sn)) };
}
const PRICE_KEYS = Object.keys(DEFAULT_BBQ_PRICES) as (keyof BbqPrices)[];
const COST_KEYS = Object.keys(DEFAULT_BBQ_COSTS) as (keyof BbqCosts)[];
export async function bbqPrices(): Promise<BbqPrices> {
  const vals = await Promise.all(PRICE_KEYS.map((k) => getSetting(`bbq.price.${k}`)));
  return Object.fromEntries(PRICE_KEYS.map((k, i) => [k, Number(vals[i]) || 0])) as BbqPrices;
}
export async function bbqCosts(): Promise<BbqCosts> {
  const vals = await Promise.all(COST_KEYS.map((k) => getSetting(`bbq.cost.${k}`)));
  return Object.fromEntries(COST_KEYS.map((k, i) => [k, Number(vals[i]) || 0])) as BbqCosts;
}

/**
 * The price book's outdoor kitchen items. `withCost: false` (what the designer screen gets) leaves the cost out, since
 * Sales Reps see prices but not costs. Also returns the island item, which the island quote lines link to. (Fire pit items aren't accessories: David builds
 * fire pits like the islands.)
 */
/** Ids saved in bbq.addedProducts / bbq.removedProducts (one per line). */
export const idList = (v: unknown) => new Set(String(v ?? "").split(/[\s,]+/).filter(Boolean));
export async function bbqListEdits() {
  const [a, r, t] = await Promise.all([getSetting("bbq.addedProducts"), getSetting("bbq.removedProducts"), getSetting("bbq.itemTypes")]);
  return { added: idList(a), removed: idList(r), types: parseKindOverrides(t) };
}
export async function kitchenProducts(withCost = true) {
  const [rows, edits] = await Promise.all([db.product.findMany({ where: { active: true }, orderBy: { name: "asc" },
    select: { id: true, name: true, description: true, section: true, price: true, materialCost: true, laborCost: true, imageMime: true } }), bbqListEdits()]);
  const kitchen = rows.filter((p) => isKitchenProduct(p) || edits.added.has(p.id));
  // Items added by hand are always accessories; removed ones never show.
  const accessories: Accessory[] = kitchen.filter((p) => !edits.removed.has(p.id) && (edits.added.has(p.id) || (!isIslandBase(p.name) && !isFirepitKit(p.name)))).map((p) => ({
    id: p.id, name: p.name, description: p.description, price: Number(p.price), cost: withCost ? Number(p.materialCost) + Number(p.laborCost) : 0, hasImage: !!p.imageMime, ...itemShape(p.name, edits.types[p.id]),
  }));
  // The Blackstone griddle is built in (Ryze doesn't sell it): always there, never priced.
  accessories.push(BLACKSTONE);
  const island = kitchen.find((p) => isIslandBase(p.name)) ?? null;
  return { accessories, islandProductId: island?.id ?? null };
}
export const accessoryMap = (list: Accessory[]) => new Map(list.map((a) => [a.id, a]));

/** Why a quote with a BBQ design can't go to the client yet, or null when it can. */
export async function bbqSendBlock(quoteId: string) {
  const q = await db.quote.findUnique({ where: { id: quoteId }, select: { bbqDesign: true } });
  if (!q?.bbqDesign) return null;
  const d = cleanBbq(q.bbqDesign);
  const { accessories } = await kitchenProducts(false);
  const acc = accessoryMap(accessories);
  if (bbqComplete(d, acc)) return null;
  return `This quote has a BBQ island / fire pit design. Finish it first (still needed: ${bbqMissing(d, acc).join(", ")}).`;
}

/**
 * Writes the design's lines onto the quote: islands by the linear foot, stacked stone, bar seating, each price book item,
 * gas line, fire pits, and the permit choice. They go on the option that already has them (else the first option) and are
 * rebuilt on every save.
 */
/** `prefer`: the option the lines go in (the site drawing's own option when built inside the drawing). */
export async function syncBbqLines(quoteId: string, design: BbqDesign, prefer?: string | null) {
  const [prices, costs, kp] = await Promise.all([bbqPrices(), bbqCosts(), kitchenProducts(true)]);
  const lines = bbqLines(design, prices, costs, accessoryMap(kp.accessories), kp.islandProductId);
  const options = await db.quoteOption.findMany({ where: { quoteId }, orderBy: { order: "asc" }, select: { id: true, lineItems: { where: { designKey: BBQ_KEY }, select: { id: true }, take: 1 } } });
  let optionId = (prefer && options.some((o) => o.id === prefer) ? prefer : null) ?? options.find((o) => o.lineItems.length)?.id ?? options[0]?.id;
  if (!optionId) optionId = (await db.quoteOption.create({ data: { quoteId, name: "Option A", order: 0, selected: true } })).id;
  const base = await db.quoteLineItem.aggregate({ where: { optionId, OR: [{ designKey: null }, { designKey: { not: BBQ_KEY } }] }, _max: { order: true } });
  const start = (base._max.order ?? -1) + 1;
  await db.$transaction([
    db.quoteLineItem.deleteMany({ where: { option: { quoteId }, designKey: BBQ_KEY } }),
    db.quoteLineItem.createMany({ data: lines.map((l) => ({ ...l, order: start + l.order, optionId: optionId!, designKey: BBQ_KEY })) }),
  ]);
  // Operations & Logistics once per quote, in-town or out-of-town (David 2026-12-09: designer-only quotes had none)
  await ensureOps(quoteId).catch((e) => console.error("ops line", e));
  // BBQ island delivery fee once per option with an island (David 2026-12-09)
  await ensureBbqDelivery(quoteId).catch((e) => console.error("bbq delivery line", e));
  // the rep's price raise covers the rebuilt lines too (src/lib/price-raise.ts)
  await applyRaise(quoteId);
  // Same as recalc() in quotes/actions: stored total = the largest option minus the discount, and the deal's value follows.
  const q = await db.quote.findUniqueOrThrow({ where: { id: quoteId }, include: { options: { include: { lineItems: true } } } });
  const { total } = applyDiscount(Math.max(0, ...q.options.map((o) => optionTotals(o.lineItems).price)), Number(q.discount));
  await db.quote.update({ where: { id: quoteId }, data: { total } });
  if (q.opportunityId && !["converted", "approved"].includes(q.status)) await db.opportunity.update({ where: { id: q.opportunityId }, data: { value: total } });
}
