/**
 * Job deductions: the project manager logs them on the job page while the work is in progress
 * ("Turf short 40 sq ft"), and picks who pays for it: the sales rep (comes off their commission)
 * or the subcontractor crew (comes off their pay). Commission and sub-pay reports subtract the open ones.
 */
import { db } from "./db";
import type { Scope } from "./contracts";
import { isOutOfTown, loadLinks, rateFor, toRateRow } from "./install-rates";

export const CHARGE_TO = { rep: "Sales rep commission", sub: "Subcontractor pay" } as const;
export type ChargeTo = keyof typeof CHARGE_TO;

export type AdjustLine = { name: string; quantity: number; unit: string; unitPrice: number };
/** A contract line plus each crew's install rate for it (from that crew's rate sheet), for the deduction form. */
export type DeductLine = AdjustLine & { installRates: Record<string, number> };

const UNIT: Record<string, string> = { EACH: "ea", SQFT: "sq ft", LINFT: "lin ft", HOUR: "hr" };

/**
 * The contract's lines, with a real per-unit price. ArcSite lines are often billed as 1 × the total with the
 * true quantity in qtyNote ("82.37 lin ft"), so those are turned back into quantity × price per unit.
 */
export function scopeLines(scope: unknown): AdjustLine[] {
  const s = scope as Scope | null;
  if (!s?.items) return [];
  return s.items.map((i) => {
    const m = i.qtyNote?.match(/([\d,.]+)\s*(.*)/);
    const noteQty = m ? Number(m[1].replace(/,/g, "")) : 0;
    if (noteQty > 0 && Number(i.quantity) === 1)
      return { name: i.name, quantity: noteQty, unit: m![2].trim() || UNIT[i.unit] || "", unitPrice: Math.round((i.total / noteQty) * 100) / 100 };
    return { name: i.name, quantity: Number(i.quantity), unit: UNIT[i.unit] ?? i.unit, unitPrice: Number(i.unitPrice) };
  });
}

/** Lines of signed change orders, in the same shape as contract lines. */
export const changeOrderAdjustLines = (lines: { name: string; quantity: unknown; unit: string; unitPrice: unknown }[]): AdjustLine[] =>
  lines.map((l) => ({ name: l.name, quantity: Number(l.quantity), unit: UNIT[l.unit] ?? l.unit, unitPrice: Number(l.unitPrice) }));

/** Everything the deductions card on a job needs: the lines, who can be charged, and what's logged so far. */
export async function jobAdjustments(jobId: string) {
  const job = await db.job.findUniqueOrThrow({ where: { id: jobId }, select: {
    opportunity: { select: { owner: { select: { id: true, name: true } } } },
    property: { select: { city: true } },
    quote: { select: { approvedOptionId: true, contract: { select: { scope: true } }, options: { select: { id: true, selected: true, lineItems: { select: { name: true, productId: true } } } } } },
    changeOrders: { where: { status: "approved", appliedAt: { not: null } }, select: { lines: { select: { name: true, quantity: true, unit: true, unitPrice: true, productId: true } } } },
    visits: { select: { assignments: { select: { crewMember: { select: { id: true, name: true } } } } } },
  } });
  const [allCrews, rateRows, links] = await Promise.all([
    db.crewMember.findMany({ where: { rateSheetId: { not: null } }, select: { id: true, rateSheetId: true, rateSheet: { select: { outOfTownCities: true } } } }),
    db.installRate.findMany(),
    loadLinks(),
  ]);
  const rates = rateRows.map(toRateRow);
  const opt = job.quote?.options.find((o) => o.id === job.quote?.approvedOptionId) ?? job.quote?.options.find((o) => o.selected);
  const coLines = job.changeOrders.flatMap((co) => co.lines);
  const productOf = new Map([...(opt?.lineItems ?? []), ...coLines].map((l) => [l.name.trim().toLowerCase(), l.productId]));
  const list = await db.jobAdjustment.findMany({ where: { jobId }, orderBy: { createdAt: "desc" } });
  const userIds = [...new Set(list.flatMap((a) => [a.repId, a.createdById]).filter(Boolean) as string[])];
  const crewIds = [...new Set(list.map((a) => a.crewMemberId).filter(Boolean) as string[])];
  const [users, crewRows] = await Promise.all([
    userIds.length ? db.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } }) : [],
    crewIds.length ? db.crewMember.findMany({ where: { id: { in: crewIds } }, select: { id: true, name: true } }) : [],
  ]);
  const name = new Map([...users, ...crewRows].map((u) => [u.id, u.name]));
  const crews = new Map(job.visits.flatMap((v) => v.assignments.map((a) => [a.crewMember.id, a.crewMember.name] as const)));
  const open = list.filter((a) => a.status === "open");
  return {
    rep: job.opportunity?.owner ?? null,
    crews: [...crews].map(([id, n]) => ({ id, name: n })),
    lines: [...scopeLines(job.quote?.contract?.scope), ...changeOrderAdjustLines(coLines)].map((l): DeductLine => ({ ...l, installRates: Object.fromEntries(allCrews.flatMap((c) => {
      const hit = rateFor(rates.filter((x) => x.sheetId === c.rateSheetId), { name: l.name, productId: productOf.get(l.name.trim().toLowerCase()) ?? null, quantity: l.quantity },
        isOutOfTown(c.rateSheet?.outOfTownCities ?? "", job.property?.city), links);
      return hit ? [[c.id, hit.rate]] : [];
    })) })),
    items: list.map((a) => ({ ...a, quantity: a.quantity === null ? null : Number(a.quantity), amount: Number(a.amount),
      chargedName: a.chargeTo === "rep" ? name.get(a.repId ?? "") : name.get(a.crewMemberId ?? ""), byName: name.get(a.createdById ?? "") })),
    repTotal: open.filter((a) => a.chargeTo === "rep").reduce((s, a) => s + Number(a.amount), 0),
    subTotal: open.filter((a) => a.chargeTo === "sub").reduce((s, a) => s + Number(a.amount), 0),
  };
}
