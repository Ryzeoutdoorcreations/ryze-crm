import "server-only";
/**
 * Apex scorecards: live rolling-30-day view and the official weekly snapshot frozen Tuesday 5 PM Arizona (Apex manual v1.0).
 * Ranks only official (non-provisional) scores. The frozen rows are never changed; corrections are added as new rows.
 * Internal only: no notifications, no rep-facing screens, no PIPs (high-impact personnel decisions stay off per David 2026-12-20).
 */
import type { Prisma } from "@prisma/client";
import { db } from "../db";
import { audit } from "../audit";
import { apexInputs, type RepData } from "./inputs";
import { POLICY_VERSION, scorecard, type Scorecard } from "./score";

export type RepCard = RepData & { card: Scorecard; rank: number | null };

export async function liveScorecards(asOf = new Date()): Promise<RepCard[]> {
  const reps = await apexInputs(asOf);
  const cards = reps.map((r) => ({ ...r, card: scorecard(r.inputs), rank: null as number | null }));
  const official = cards.filter((c) => c.card.total != null).sort((a, b) => b.card.total! - a.card.total! || a.name.localeCompare(b.name));
  official.forEach((c, i) => { c.rank = i > 0 && official[i - 1].card.total === c.card.total ? official[i - 1].rank : i + 1; });
  return cards.sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999) || b.card.earned - a.card.earned || a.name.localeCompare(b.name));
}

/** The most recent Tuesday 5 PM Arizona (= Wednesday 00:00 UTC; Arizona has no daylight saving) at or before `now`. */
export function lastSnapshotTime(now = new Date()) {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const back = (d.getUTCDay() - 3 + 7) % 7; // days since Wednesday (UTC)
  const wed = new Date(d.getTime() - back * 86_400_000);
  return wed <= now ? wed : new Date(wed.getTime() - 7 * 86_400_000);
}

/** Freezes the week ending at `weekEnding` once. A second call for the same week does nothing. */
export async function freezeWeek(weekEnding = lastSnapshotTime(), userId: string | null = null) {
  const existing = await db.apexSnapshot.count({ where: { weekEnding, correctionOfId: null } });
  if (existing) return { created: 0, already: true };
  const cards = await liveScorecards(weekEnding);
  if (!cards.length) return { created: 0, already: false };
  await db.apexSnapshot.createMany({ data: cards.map((c) => ({
    weekEnding, repId: c.id, repName: c.name, policyVersion: POLICY_VERSION, total: c.card.total, earned: c.card.earned, measurable: c.card.measurable,
    provisional: c.card.provisional, scoreClass: c.card.scoreClass, rank: c.rank, createdById: userId,
    data: { inputs: c.inputs, card: c.card, discount: c.discount, notes: c.notes } as unknown as Prisma.InputJsonValue })) });
  await audit(userId, "apex_snapshot", weekEnding.toISOString(), "freeze", { reps: cards.length, policy: POLICY_VERSION });
  return { created: cards.length, already: false };
}

export async function snapshotWeeks(limit = 8) {
  const weeks = await db.apexSnapshot.findMany({ where: { correctionOfId: null }, distinct: ["weekEnding"], orderBy: { weekEnding: "desc" }, take: limit, select: { weekEnding: true } });
  return weeks.map((w) => w.weekEnding);
}

export async function snapshotRows(weekEnding: Date) {
  const rows = await db.apexSnapshot.findMany({ where: { weekEnding }, orderBy: [{ rank: "asc" }, { repName: "asc" }] });
  const originals = rows.filter((r) => !r.correctionOfId);
  return originals.map((o) => ({ ...o, corrections: rows.filter((r) => r.correctionOfId === o.id) }));
}
