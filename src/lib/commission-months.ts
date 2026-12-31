/**
 * Month-end closing ratios for tiered commission: who's on the addendum, each rep's month so far, and locking a finished month.
 * The rules and the math are in src/lib/commission-tiers.ts.
 */
import { Prisma } from "@prisma/client";
import { db } from "./db";
import { getSetting } from "./settings";
import { counted } from "./leaderboard";
import { azDay } from "./payday";
import { addMonths, isMonth, monthLabel, monthOf, monthRange, monthSpan, parseTiers, rateForMonth, type Tier } from "./commission-tiers";

export type TierConfig = { base: number; flat: number; tiers: Tier[]; from: string };
export async function tierConfig(): Promise<TierConfig> {
  const [base, flat, tiers, from] = await Promise.all([getSetting("commissions.baseRatePercent"), getSetting("commissions.ratePercent"), getSetting("commissions.tiers"), getSetting("commissions.tiersFrom")]);
  return { base, flat, tiers: parseTiers(tiers), from: isMonth(from) ? from : "9999-12" };
}

export type Signed = { on: string; source: "paper" | "ryzeos" };
/** The day each rep signed the commission addendum: typed in by an owner, else the day they finished the onboarding packet that holds it. */
export async function addendumDates(): Promise<Map<string, Signed>> {
  const [typed, packets] = await Promise.all([db.commissionAddendum.findMany(), db.onboardingPacket.findMany({ select: { id: true, layout: true } })]);
  const holds = (layout: unknown) => ((layout as { sections?: { id?: string; title?: string }[] } | null)?.sections ?? []).some((s) => s.id === "addendum" || /commission structure/i.test(s.title ?? ""));
  const ids = packets.filter((p) => holds(p.layout)).map((p) => p.id);
  const done = ids.length ? await db.onboardingSubmission.findMany({ where: { packetId: { in: ids }, status: "done", completedAt: { not: null } }, select: { userId: true, completedAt: true }, orderBy: { completedAt: "desc" } }) : [];
  const out = new Map<string, Signed>();
  for (const s of done) out.set(s.userId, { on: azDay(s.completedAt!), source: "ryzeos" }); // ends on their first signing
  for (const t of typed) out.set(t.userId, { on: t.signedOn, source: "paper" });
  return out;
}

export type MonthCount = { sales: number; sits: number };
/**
 * Sales and appointments per rep for a month, counted like the Leaderboard: a sale is a signed contract whose deposit came in
 * that month (not voided, lost or cancelled); an appointment is a sales appointment that already happened, not cancelled or a no-show.
 */
export async function monthCounts(userIds: string[], month: string, now = new Date()): Promise<Map<string, MonthCount>> {
  const span = monthSpan(month), c = counted(span);
  const [sits, contracts] = await Promise.all([
    db.appointment.groupBy({ by: ["assignedToId"], _count: { _all: true }, where: { assignedToId: { in: userIds }, type: "sales", status: { notIn: ["cancelled", "no_show"] },
      startAt: { gte: span.gte, lt: new Date(Math.min(+span.lt, +now)) }, customer: { isTest: false } } }),
    db.contract.findMany({ where: { ...c, opportunity: { ...c.opportunity, ownerId: { in: userIds } } }, select: { opportunity: { select: { ownerId: true } } } }),
  ]);
  return new Map(userIds.map((id) => [id, { sits: sits.find((s) => s.assignedToId === id)?._count._all ?? 0, sales: contracts.filter((x) => x.opportunity?.ownerId === id).length }]));
}

export type LockedMonth = { id: string; userId: string; month: string; sales: number; sits: number; baseRate: number; ratePct: number; lockedAt: Date };
export async function lockedMonths(userIds?: string[]): Promise<Map<string, LockedMonth>> {
  const rows = await db.commissionMonth.findMany({ where: userIds ? { userId: { in: userIds } } : {} });
  return new Map(rows.map((r) => [`${r.userId}|${r.month}`, { ...r, baseRate: Number(r.baseRate), ratePct: Number(r.ratePct) }]));
}

/**
 * Locks every finished month that isn't locked yet, for each rep on the addendum. Runs hourly, so a month locks within the first
 * hour of the 1st (Arizona). Safe to run any number of times. Returns the reps' months it locked.
 */
export async function lockFinishedMonths(now = new Date()) {
  const [cfg, signed] = await Promise.all([tierConfig(), addendumDates()]);
  const last = addMonths(monthOf(now), -1);
  if (cfg.from > last || !signed.size) return [];
  const have = await lockedMonths();
  const out: { userId: string; month: string; ratePct: number; baseRate: number }[] = [];
  for (const month of monthRange(cfg.from, last)) {
    const ids = [...signed].filter(([id, s]) => s.on.slice(0, 7) <= month && !have.has(`${id}|${month}`)).map(([id]) => id);
    if (!ids.length) continue;
    const counts = await monthCounts(ids, month, now);
    for (const userId of ids) {
      const n = counts.get(userId)!, ratePct = rateForMonth(n.sales, n.sits, cfg.base, cfg.tiers);
      const made = await db.commissionMonth.createMany({ data: [{ userId, month, ...n, baseRate: cfg.base, ratePct }], skipDuplicates: true });
      if (made.count) out.push({ userId, month, ratePct, baseRate: cfg.base });
    }
  }
  return out;
}

/** The hourly run: lock finished months, then tell the office which true-ups are ready for the next payday. */
export async function sweepCommissionMonths(now = new Date()) {
  const locked = await lockFinishedMonths(now);
  if (!locked.length) return 0;
  const { repRows } = await import("./payouts");
  const owed = (await repRows()).filter((r) => r.trueUp?.state === "owed" && locked.some((l) => l.month === r.trueUp!.month && l.userId === r.trueUp!.payeeId));
  if (owed.length) {
    const { notify } = await import("./notifications");
    const team = await db.user.findMany({ where: { active: true, deletedAt: null, role: { key: { in: ["owner", "general_manager", "production_manager"] } } }, select: { id: true } });
    const months = [...new Set(locked.map((l) => l.month))].sort(), sum = owed.reduce((s, r) => s + r.trueUp!.amount, 0);
    await notify(team.map((u) => u.id), "payment", { title: `💵 True-ups ready: $${sum.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      body: `${months.map((m) => monthLabel(m, false)).join(", ")} closing ratios are final. ${owed.length} ${owed.length === 1 ? "commission needs" : "commissions need"} a true-up on the next payday.`,
      url: "/payouts?tab=trueup", tag: `trueup-${months.at(-1)}` }, { alert: "true_up_ready" }).catch((e) => console.error("true-up alert", e));
  }
  return locked.length;
}

/** Why a locked month can't be counted again: money was already finalized at its rate. Null = it can. */
export async function recheckBlock(userId: string, month: string): Promise<string | null> {
  const used = await db.payout.count({ where: { repId: userId, kind: { in: ["rep", "rep_trueup"] }, AND: [{ details: { path: ["soldMonth"], equals: month } }, { details: { path: ["monthLocked"], equals: true } }] } });
  return used ? "A commission was already finalized at this month's rate. Reopen it first, then count again." : null;
}

export async function recheckMonth(userId: string, month: string, byId: string) {
  const cfg = await tierConfig(), n = (await monthCounts([userId], month)).get(userId)!;
  const ratePct = rateForMonth(n.sales, n.sits, cfg.base, cfg.tiers);
  await db.commissionMonth.update({ where: { userId_month: { userId, month } }, data: { ...n, baseRate: cfg.base, ratePct, lockedAt: new Date(), recheckedById: byId } });
  return { ...n, ratePct };
}

export const isDuplicate = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";
