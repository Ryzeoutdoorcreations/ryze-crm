/**
 * Reports › MOD calls (David 2026-12-16): of the sales signed in the period, how many the rep closed with a MOD
 * (manager on duty) call, the revenue from those, and who took the calls. A sale = a signed contract at its full total,
 * on the day it was signed (the same rule as the Sales report and leaderboard). Test customers never count.
 */
import { db } from "./db";
import { counted } from "./leaderboard";
import type { ReportPeriod } from "./reports";
import { modPeople } from "./mod-call";

const r2 = (v: number) => Math.round(v * 100) / 100;
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0);

export type ModRow = { id: string; name: string; sales: number; revenue: number; avgSale: number };
export type ModRepRow = { id: string; name: string; sales: number; mod: number; modRevenue: number; modShare: number; notAnswered: number };

export async function modCallReport(p: ReportPeriod) {
  const [contracts, managers] = await Promise.all([db.contract.findMany({ where: counted(p.span), orderBy: { depositInAt: "desc" },
    select: { id: true, total: true, signedAt: true, depositInAt: true, customerId: true, customer: { select: { displayName: true } },
      opportunity: { select: { id: true, modCall: true, modCallBy: { select: { id: true, name: true } }, owner: { select: { id: true, name: true } } } } } }), modPeople()]);
  const all = contracts.map((c) => ({ ...c, total: Number(c.total), mod: c.opportunity?.modCall ?? null }));
  const withMod = all.filter((c) => c.mod === true), without = all.filter((c) => c.mod === false), blank = all.filter((c) => c.mod === null);
  const rev = (xs: typeof all) => r2(xs.reduce((a, c) => a + c.total, 0));

  // Every MOD manager gets a row, even with no MOD calls in the period (David 2026-12-16).
  const people = new Map<string, ModRow>(managers.map((m) => [m.id, { id: m.id, name: m.name, sales: 0, revenue: 0, avgSale: 0 }]));
  for (const c of withMod) {
    const by = c.opportunity?.modCallBy;
    const key = by?.id ?? "none";
    const row = people.get(key) ?? { id: key, name: by?.name ?? "Not picked", sales: 0, revenue: 0, avgSale: 0 };
    row.sales++; row.revenue = r2(row.revenue + c.total);
    people.set(key, row);
  }
  const byPerson = [...people.values()].map((x) => ({ ...x, avgSale: x.sales ? r2(x.revenue / x.sales) : 0 })).sort((a, b) => b.revenue - a.revenue);

  const reps = new Map<string, ModRepRow>();
  for (const c of all) {
    const o = c.opportunity?.owner;
    const key = o?.id ?? "none";
    const row = reps.get(key) ?? { id: key, name: o?.name ?? "No rep", sales: 0, mod: 0, modRevenue: 0, modShare: 0, notAnswered: 0 };
    row.sales++;
    if (c.mod === true) { row.mod++; row.modRevenue = r2(row.modRevenue + c.total); }
    if (c.mod === null) row.notAnswered++;
    reps.set(key, row);
  }
  const byRep = [...reps.values()].map((x) => ({ ...x, modShare: pct(x.mod, x.sales) })).sort((a, b) => b.mod - a.mod || b.sales - a.sales);

  return {
    total: {
      sales: all.length, revenue: rev(all),
      mod: withMod.length, modRevenue: rev(withMod), modShare: pct(withMod.length, all.length), modRevenueShare: pct(rev(withMod), rev(all)),
      modAvg: withMod.length ? r2(rev(withMod) / withMod.length) : 0,
      noMod: without.length, noModRevenue: rev(without), noModAvg: without.length ? r2(rev(without) / without.length) : 0,
      notAnswered: blank.length, notAnsweredRevenue: rev(blank),
    },
    byPerson, byRep,
    list: all.map((c) => ({ id: c.id, customerId: c.customerId, customer: c.customer.displayName, signedAt: c.depositInAt ?? c.signedAt!, total: c.total,
      rep: c.opportunity?.owner?.name ?? "No rep", mod: c.mod, modBy: c.opportunity?.modCallBy?.name ?? null })),
  };
}
