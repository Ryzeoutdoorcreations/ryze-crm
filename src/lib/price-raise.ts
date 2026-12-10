/**
 * Price raise (David 2026-12-09): "The sales team wanted to know if we have an inflation button during the quote
 * process so they can inflate the pricing."
 *
 * The rep picks a percent on the quote (Quote.raisePercent, up to Settings quotes.maxRaisePercent) and every line's
 * price goes up by it. The raise is folded into each line's unitPrice, so the proposal, contract, invoices and
 * commission all just see the higher price; QuoteLineItem.raiseUp keeps how much was added per unit so the team sees
 * it and it can come off again. Rules David set:
 *  - The rep earns commission on the raised price (it's part of the gross contract).
 *  - The 15% max concession (discount + GoodLeap fee) and the manager-approval discount limit are measured from the
 *    price BEFORE the raise: discounting the raise back off uses none of it (quote-math offOriginal).
 * Flat fees (Operations & Logistics, BBQ island delivery) aren't raised.
 * Lines added or rebuilt later (price book items, 3D builders, drawings, out-of-town changes) get raised on the next
 * recalculation, so applyRaise runs wherever the stored quote total is worked out. Signed quotes are never touched.
 */
import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { raiseFor } from "./quote-math";
import { OPS_ITEM } from "./site-drawing";

/** Flat fees that stay as they are: Operations & Logistics and the BBQ island delivery fee (designKey "bbqdelivery") */
const NO_RAISE_KEYS = ["bbqdelivery"];
export const skipsRaise = (l: { name: string; designKey: string | null }) => OPS_ITEM.test(l.name) || NO_RAISE_KEYS.includes(l.designKey ?? "");

export const RAISE_LOCKED = ["approved", "converted", "archived"];

/** Brings every line of the quote to its raise percent (0 = takes any raise off). Returns lines changed. */
export async function applyRaise(quoteId: string, pct?: number) {
  const q = await db.quote.findUnique({ where: { id: quoteId }, select: { status: true, raisePercent: true, options: { select: { lineItems: { select: { id: true, name: true, designKey: true, unitPrice: true, raiseUp: true } } } } } });
  if (!q || RAISE_LOCKED.includes(q.status)) return 0;
  const p = pct ?? Number(q.raisePercent ?? 0);
  const ops: Prisma.PrismaPromise<unknown>[] = [];
  for (const l of q.options.flatMap((o) => o.lineItems)) {
    const was = Number(l.raiseUp ?? 0);
    const base = Math.round((Number(l.unitPrice) - was) * 100) / 100;
    const up = base > 0 && !skipsRaise(l) ? raiseFor(base, p) : 0;
    if (up === was && (up !== 0 || l.raiseUp === null)) continue;
    ops.push(db.quoteLineItem.update({ where: { id: l.id }, data: { unitPrice: Math.round((base + up) * 100) / 100, raiseUp: up || null } }));
  }
  if (ops.length) await db.$transaction(ops);
  return ops.length;
}
