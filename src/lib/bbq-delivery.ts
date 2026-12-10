/**
 * BBQ island delivery fee (David 2026-12-09: "When we have a barbecue island being built and it's in any type of quote,
 * we need to add a $600 delivery fee, no matter what.")
 *
 * Every quote option with a BBQ island gets one "BBQ island delivery" line, however the island got there: the 3D BBQ
 * builder, the drawing's Kitchen tool, a price book island line, or ArcSite. Fire pits alone don't count. The amount is
 * Settings > BBQ island designer (bbq.price.delivery, $600). A price book item named like "BBQ island delivery" is linked
 * when there is one (its name and description are used), but the Settings amount is the price.
 *
 * The line carries designKey "bbqdelivery", so: the out-of-town extra leaves it alone, a drawing re-quote doesn't wipe it,
 * and once the island is gone from an option, the fee we added is taken off again. Signed and Jobber quotes are left alone.
 */
import "server-only";
import { Prisma } from "@prisma/client";
import { db } from "./db";
import { getSetting } from "./settings";
import { isIslandBase } from "./bbq-design";

export const DELIVERY_KEY = "bbqdelivery";
/** A delivery line, ours or one a rep or ArcSite added */
export const DELIVERY_LINE = /\b(?:bbq|barbe?cue|island|outdoor kitchen)\b.*\bdeliver|\bdeliver.*\b(?:bbq|barbe?cue|island|outdoor kitchen)\b/i;
/** A line that's a BBQ island being built (not a door/grill for one, not tearing one out, not the delivery fee) */
export const isIslandLine = (name: string) => isIslandBase(name) && !DELIVERY_LINE.test(name) && !/\b(?:remov|demo|haul|repair|tear|relocat)/i.test(name);

type L = { id: string; name: string; isOptional: boolean; designKey: string | null; order: number };

/** Adds / takes off the delivery line on each option of the quote. Returns how many lines changed. */
export async function ensureBbqDelivery(quoteId: string) {
  const q = await db.quote.findUnique({ where: { id: quoteId }, select: { status: true, jobberId: true,
    options: { select: { id: true, lineItems: { select: { id: true, name: true, isOptional: true, designKey: true, order: true } } } } } });
  if (!q || q.jobberId || ["approved", "converted", "archived"].includes(q.status)) return 0;
  const want = (ls: L[]) => {
    const islands = ls.filter((l) => isIslandLine(l.name));
    return islands.length ? { optional: islands.every((l) => l.isOptional) } : null;
  };
  const todo = q.options.map((o) => ({ o, w: want(o.lineItems), have: o.lineItems.filter((l) => DELIVERY_LINE.test(l.name)) }));
  const ours = (t: (typeof todo)[number]) => t.have.filter((l) => l.designKey === DELIVERY_KEY);
  const off = (t: (typeof todo)[number]) => (t.w ? ours(t).filter((l) => l.isOptional !== t.w!.optional) : []);
  if (!todo.some((t) => (t.w && !t.have.length) || (!t.w && ours(t).length) || off(t).length)) return 0;

  const [price, cost, items] = await Promise.all([getSetting("bbq.price.delivery"), getSetting("bbq.cost.delivery"),
    db.product.findMany({ where: { active: true, name: { contains: "deliver", mode: "insensitive" } }, orderBy: { updatedAt: "desc" }, select: { id: true, name: true, description: true, section: true } })]);
  const item = items.find((p) => DELIVERY_LINE.test(p.name)) ?? null;
  const line = { productId: item?.id ?? null, name: item?.name ?? "BBQ island delivery", description: item?.description || "Delivery of your outdoor kitchen island to the job site.",
    unit: "EACH" as const, quantity: 1, unitPrice: new Prisma.Decimal(Number(price) || 0), unitCost: new Prisma.Decimal(Number(cost) || 0), section: item?.section ?? "Outdoor kitchen", designKey: DELIVERY_KEY };

  const ops: Prisma.PrismaPromise<unknown>[] = [];
  for (const t of todo) {
    const { o, w, have } = t;
    if (w && !have.length) ops.push(db.quoteLineItem.create({ data: { ...line, isOptional: w.optional, optionId: o.id, order: Math.max(-1, ...o.lineItems.map((l) => l.order)) + 1 } }));
    else if (!w) for (const l of ours(t)) ops.push(db.quoteLineItem.delete({ where: { id: l.id } }));
    // an optional island made required (or the other way): the fee follows it
    else for (const l of off(t)) ops.push(db.quoteLineItem.update({ where: { id: l.id }, data: { isOptional: w.optional } }));
  }
  if (ops.length) await db.$transaction(ops);
  return ops.length;
}
