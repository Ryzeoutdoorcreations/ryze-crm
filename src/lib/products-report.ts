/**
 * Reports › Products sold (David 2026-12-16): how many of each price book item were sold, quantity only, in the item's own
 * unit (no sq ft / lin ft conversion).
 * - A sale = a signed contract, on the day it was signed (the same rule as the Sales report and leaderboard, `counted`):
 *   voided or cancelled sales drop off, test customers and Jobber history never count.
 * - The lines counted are the ones the customer signed for: the approved option's lines, leaving out optional upgrades
 *   they didn't take (the same lines the contract is made from, src/lib/contracts.ts).
 * - Signed change orders on those jobs count too, on the day the customer approved them.
 * - ArcSite lines billed as 1 × the total carry their real quantity in qtyNote ("82.37 lin ft"); that quantity is used.
 * - Lines not linked to a price book item are listed apart, by name, so nothing goes missing.
 */
import type { PricingUnit } from "@prisma/client";
import { db } from "./db";
import { counted } from "./leaderboard";
import type { ReportPeriod } from "./reports";

const r2 = (v: number) => Math.round(v * 100) / 100;

export const UNIT_WORD: Record<PricingUnit, string> = { EACH: "each", SQFT: "sq ft", LINFT: "lin ft", HOUR: "hours" };

export type ProductRow = {
  /** Price book item id, or null for lines not linked to one. */
  id: string | null; name: string; section: string | null; unit: string; quantity: number;
  /** How many sales (contracts + change orders) it was on. */
  sales: number; active: boolean;
};

type Line = { productId: string | null; name: string; quantity: unknown; unit: PricingUnit; qtyNote?: string | null };

/** The line's real quantity (ArcSite's "1 × total" lines keep the true number in qtyNote). */
export function lineQuantity(l: Line): number {
  const q = Number(l.quantity);
  const m = l.qtyNote?.match(/([\d,]*\.?\d+)/);
  const note = m ? Number(m[1].replace(/,/g, "")) : 0;
  return q === 1 && note > 0 ? note : q;
}

export async function productsSoldReport(p: ReportPeriod, repId?: string) {
  const deal = counted(p.span).opportunity;
  const repWhere = repId ? { ownerId: repId } : {};
  const [contracts, changeOrders] = await Promise.all([
    db.contract.findMany({ where: { ...counted(p.span), opportunity: { ...deal, ...repWhere } },
      select: { id: true, quote: { select: { approvedOptionId: true, options: { select: { id: true, selected: true,
        lineItems: { where: { isOptional: false }, select: { productId: true, name: true, quantity: true, unit: true, qtyNote: true } } } } } } } }),
    // Signed add-ons on jobs whose sale still counts.
    db.changeOrder.findMany({ where: { status: "approved", appliedAt: { not: null }, approvedAt: p.span,
      job: { is: { jobberId: null, customer: { isTest: false }, NOT: { stage: { is: { key: "cancelled" } } },
        quote: { is: { contract: { is: { status: "signed" } } } }, opportunity: { is: { stage: { isLost: false }, ...repWhere } } } } },
      select: { id: true, lines: { select: { productId: true, name: true, quantity: true, unit: true } } } }),
  ]);

  const sales: { id: string; lines: Line[] }[] = [
    ...contracts.map((c) => {
      const q = c.quote;
      const opt = q.options.find((o) => o.id === q.approvedOptionId) ?? q.options.find((o) => o.selected);
      return { id: c.id, lines: opt?.lineItems ?? [] };
    }),
    ...changeOrders.map((co) => ({ id: co.id, lines: co.lines })),
  ];

  const ids = [...new Set(sales.flatMap((s) => s.lines.map((l) => l.productId)).filter((x): x is string => !!x))];
  const products = ids.length ? await db.product.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, unit: true, section: true, active: true } }) : [];
  const byId = new Map(products.map((x) => [x.id, x]));

  const rows = new Map<string, ProductRow & { seen: Set<string> }>();
  for (const s of sales) {
    for (const l of s.lines) {
      const qty = lineQuantity(l);
      if (!qty) continue;
      const prod = l.productId ? byId.get(l.productId) : undefined;
      // Unlinked lines are grouped by name and unit.
      const key = prod ? prod.id : `name:${l.name.trim().toLowerCase()}|${l.unit}`;
      const row = rows.get(key) ?? { id: prod?.id ?? null, name: prod?.name ?? l.name.trim(), section: prod?.section ?? null,
        unit: UNIT_WORD[prod?.unit ?? l.unit], quantity: 0, sales: 0, active: prod?.active ?? true, seen: new Set<string>() };
      row.quantity = r2(row.quantity + qty);
      if (!row.seen.has(s.id)) { row.seen.add(s.id); row.sales++; }
      rows.set(key, row);
    }
  }
  const all = [...rows.values()].map(({ seen, ...r }) => (void seen, r)).sort((a, b) => b.sales - a.sales || b.quantity - a.quantity || a.name.localeCompare(b.name));
  const linked = all.filter((r) => r.id), unlinked = all.filter((r) => !r.id);
  return { linked, unlinked, contracts: contracts.length, changeOrders: changeOrders.length, products: linked.length };
}

/** Sales reps to pick from on the report (anyone who owns a deal with a sale that counts). */
export async function productReportReps(p: ReportPeriod) {
  const owners = await db.contract.findMany({ where: counted(p.span), select: { opportunity: { select: { owner: { select: { id: true, name: true } } } } } });
  const m = new Map<string, string>();
  for (const o of owners) if (o.opportunity?.owner) m.set(o.opportunity.owner.id, o.opportunity.owner.name);
  return [...m].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
}
