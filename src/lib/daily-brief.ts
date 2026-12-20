import "server-only";
/**
 * Daily brief (David 2026-12-11): every morning at 7 AM Arizona, owners and managers get one phone alert with what needs
 * attention today, and /brief shows the whole thing:
 *   - Yesterday: new leads, tries, booked, ran, sold.
 *   - Leads nobody has touched (New, no call or text yet) and leads going cold (Attempting, no try in 2+ days).
 *   - Tries yesterday by person (every 📞 Call tap and text counts, PR #282), so it's clear who's behind.
 *   - Deals at risk: open Sales pipeline deals past their stage's "stale after" days, or with an overdue follow-up.
 *   - Missing no-sale check-ins and overdue follow-ups, by rep.
 *   - Customer texts nobody has answered for 2+ hours.
 * Onyx (Claude Haiku) adds a short "focus today" on top, once a day (kept in Setting brief.summary:<day>), within the AI budget.
 * Who gets the alert: Settings › Notifications › "🌅 Daily brief" (Owner, Admins and Sales Managers to start). The time and
 * on/off switch are on the brief page (setting brief.config).
 */
import { db } from "./db";
import { audit } from "./audit";
import { notify } from "./notifications";
import { checkinsDueWhere } from "./no-sale";
import { LEAD_PIPELINE_STAGES } from "./leads";
import { azMidnight, addDays } from "./day-map";
import { mergePermissions, type PermissionMap } from "./permissions";
import { canSeeBrief } from "./nav";
import { client, guard, record, textOf } from "./academy-roleplay";
import { QUICK_MODEL } from "./ai/assistant";

const AZ = "America/Phoenix";
const DAY = 86_400_000;
const KEY = "brief.config";
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
/** No brief after this: a "morning" brief at 2 PM helps nobody. */
const CUTOFF = "12:00";
/** A new lead not called or texted after this long counts as untouched. */
const UNTOUCHED_MIN = 15;
/** Attempting leads with no try in this many days are going cold. */
const COLD_DAYS = 2;
/** Roles that get the brief out of the box (and anyone whose role opens Settings, like David's own role). */
export const BRIEF_ROLES = ["owner", "general_manager", "sales_manager"];

export type BriefConfig = { on: boolean; at: string };
export const DEFAULT_BRIEF: BriefConfig = { on: true, at: "07:00" };
const normalize = (v: Partial<BriefConfig> | null | undefined): BriefConfig => ({
  on: v?.on !== false, at: typeof v?.at === "string" && HHMM.test(v.at) ? v.at : DEFAULT_BRIEF.at });
export const briefConfig = async () => normalize((await db.setting.findUnique({ where: { key: KEY } }))?.value as Partial<BriefConfig> | undefined);
export async function saveBriefConfig(c: Partial<BriefConfig>, userId: string) {
  const value = normalize(c);
  await db.setting.upsert({ where: { key: KEY }, update: { value, updatedById: userId }, create: { key: KEY, value, updatedById: userId } });
  await audit(userId, "setting", KEY, "update", value);
  return value;
}

const todayAz = (now = new Date()) => now.toLocaleDateString("en-CA", { timeZone: AZ });
const sinceDays = (d: Date | null | undefined, now: Date) => (d ? Math.floor((now.getTime() - d.getTime()) / DAY) : null);
const ageWords = (min: number) => (min < 60 ? `${min} min` : min < 48 * 60 ? `${Math.floor(min / 60)} h` : `${Math.floor(min / 1440)} days`);

export type BriefItem = { id: string; customerId: string; name: string; note: string; rep?: string | null; value?: number | null };
export type Brief = Awaited<ReturnType<typeof buildBrief>>;

/** Everything on the brief, for `day` (Arizona date, default today). Counts cover the whole company (it's a manager screen). */
export async function buildBrief(now = new Date()) {
  const day = todayAz(now);
  const dayStart = azMidnight(day), yStart = azMidnight(addDays(day, -1));
  const notTest = { customer: { isTest: false } };

  const [newLeads, booked, ran, sold, triesY, untouched, attempting, staleDeals, checkins, overdueTasks, unanswered, onyxTexts, people] = await Promise.all([
    db.opportunity.count({ where: { ...notTest, createdAt: { gte: yStart, lt: dayStart }, jobberRequestId: null } }),
    db.appointment.count({ where: { ...notTest, type: "sales", createdAt: { gte: yStart, lt: dayStart } } }),
    db.appointment.count({ where: { ...notTest, type: "sales", status: "ran", startAt: { gte: yStart, lt: dayStart } } }),
    // sold = deposit came in yesterday (David 2026-12-20)
    db.contract.findMany({ where: { ...notTest, depositInAt: { gte: yStart, lt: dayStart }, status: "signed" }, select: { total: true } }),
    db.activity.groupBy({ by: ["userId"], where: { type: "contact_attempt", occurredAt: { gte: yStart, lt: dayStart }, ...notTest }, _count: true }),
    // New leads nobody has called or texted yet.
    db.opportunity.findMany({ where: { ...notTest, stage: { key: "new_lead" }, createdAt: { lt: new Date(now.getTime() - UNTOUCHED_MIN * 60_000), gte: new Date(now.getTime() - 30 * DAY) },
      activities: { none: { type: "contact_attempt" } } }, orderBy: { createdAt: "asc" }, take: 50,
      select: { id: true, customerId: true, createdAt: true, customer: { select: { displayName: true } }, leadSource: { select: { name: true } } } }),
    // Attempting / Follow up leads, to find the ones going cold.
    db.opportunity.findMany({ where: { ...notTest, stage: { key: "contact_attempted" }, createdAt: { gte: new Date(now.getTime() - 45 * DAY) } }, take: 300,
      select: { id: true, customerId: true, customer: { select: { displayName: true } }, setter: { select: { name: true } },
        activities: { where: { type: { in: ["contact_attempt", "follow_up", "lead_moved"] } }, orderBy: { occurredAt: "desc" }, select: { type: true, occurredAt: true } } } }),
    // Open Sales pipeline deals: at risk when past their stage's stale days or their follow-up is overdue.
    db.opportunity.findMany({ where: { ...notTest, stage: { isWon: false, isLost: false, key: { notIn: LEAD_PIPELINE_STAGES } } }, take: 500,
      select: { id: true, customerId: true, value: true, stageEnteredAt: true, nextActionAt: true, customer: { select: { displayName: true } }, owner: { select: { name: true } },
        stage: { select: { name: true, staleAfterDays: true } }, activities: { where: { userId: { not: null } }, orderBy: { occurredAt: "desc" }, take: 1, select: { occurredAt: true } } } }),
    db.appointment.findMany({ where: checkinsDueWhere(), orderBy: { startAt: "asc" }, take: 100,
      select: { id: true, customerId: true, startAt: true, customer: { select: { displayName: true } }, assignedTo: { select: { name: true } } } }),
    db.task.findMany({ where: { completedAt: null, dueAt: { lt: dayStart, gte: new Date(now.getTime() - 30 * DAY) }, customerId: { not: null }, customer: { isTest: false },
      OR: [{ followUp: { not: null } }, { title: { startsWith: "Follow up with" } }] }, orderBy: { dueAt: "asc" }, take: 100,
      select: { id: true, customerId: true, dueAt: true, followUp: true, customer: { select: { displayName: true } }, createdBy: { select: { name: true } }, assignees: { select: { user: { select: { name: true } } } } } }),
    db.textMessage.findMany({ where: { direction: "in", readAt: null, sentAt: { lt: new Date(now.getTime() - 2 * 3_600_000), gte: new Date(now.getTime() - 7 * DAY) },
      customer: { isTest: false, mergedIntoId: null } }, orderBy: { sentAt: "asc" }, distinct: ["customerId"], take: 30,
      select: { id: true, customerId: true, sentAt: true, body: true, customer: { select: { displayName: true } } } }),
    db.activity.count({ where: { type: "text", body: { startsWith: "✨ Follow-up text sent" }, occurredAt: { gte: yStart, lt: dayStart } } }),
    // Everyone who works leads (setters, office) so a person with zero tries still shows.
    db.user.findMany({ where: { active: true, deletedAt: null, role: { key: { in: ["setter", "office"] } } }, select: { id: true, name: true } }),
  ]);

  const cold: BriefItem[] = attempting.flatMap((o) => {
    const last = o.activities[0]?.occurredAt;
    const d = sinceDays(last, now);
    if (d == null || d < COLD_DAYS) return [];
    const tries = o.activities.filter((a) => a.type === "contact_attempt").length;
    return [{ id: o.id, customerId: o.customerId, name: o.customer.displayName, note: `${tries} ${tries === 1 ? "try" : "tries"}, last ${d} days ago`, rep: o.setter?.name ?? null, d }];
  }).sort((a, b) => b.d - a.d);

  const atRisk: BriefItem[] = staleDeals.flatMap((o) => {
    const inStage = sinceDays(o.stageEnteredAt, now) ?? 0;
    const idle = sinceDays(o.activities[0]?.occurredAt ?? o.stageEnteredAt, now) ?? 0;
    const overdue = o.nextActionAt && o.nextActionAt < dayStart;
    const stale = o.stage.staleAfterDays != null && inStage > o.stage.staleAfterDays && idle >= Math.min(o.stage.staleAfterDays, 3);
    if (!overdue && !stale) return [];
    const why = [overdue ? `follow-up overdue since ${o.nextActionAt!.toLocaleDateString("en-US", { timeZone: AZ, month: "short", day: "numeric" })}` : null,
      `${o.stage.name} ${inStage} days`, idle ? `no activity ${idle} days` : null].filter(Boolean).join(" · ");
    return [{ id: o.id, customerId: o.customerId, name: o.customer.displayName, note: why, rep: o.owner?.name ?? "No rep", value: Number(o.value) || null, idle }];
  }).sort((a, b) => (b.value ?? 0) - (a.value ?? 0) || b.idle - a.idle);

  const names = new Map<string, string>();
  const triedIds = triesY.map((t) => t.userId).filter((x): x is string => !!x);
  for (const u of triedIds.length ? await db.user.findMany({ where: { id: { in: triedIds } }, select: { id: true, name: true } }) : []) names.set(u.id, u.name);
  for (const p of people) names.set(p.id, p.name);
  const triesBy = new Map<string, number>(people.map((p) => [p.id, 0]));
  for (const t of triesY) if (t.userId) triesBy.set(t.userId, t._count);
  const triesByPerson = [...triesBy.entries()].map(([id, n]) => ({ id, name: names.get(id) ?? "Someone", tries: n })).sort((a, b) => b.tries - a.tries);

  const byRep = <T extends { rep?: string | null }>(xs: T[]) => {
    const m = new Map<string, number>();
    for (const x of xs) m.set(x.rep ?? "No rep", (m.get(x.rep ?? "No rep") ?? 0) + 1);
    return [...m.entries()].map(([rep, n]) => ({ rep, n })).sort((a, b) => b.n - a.n);
  };
  const checkinItems: BriefItem[] = checkins.map((a) => ({ id: a.id, customerId: a.customerId, name: a.customer.displayName,
    note: `ran ${a.startAt.toLocaleDateString("en-US", { timeZone: AZ, month: "short", day: "numeric" })}`, rep: a.assignedTo?.name ?? "No rep" }));
  const overdueItems: BriefItem[] = overdueTasks.map((t) => ({ id: t.id, customerId: t.customerId!, name: t.customer!.displayName,
    note: `${t.followUp ? `${t.followUp} ` : ""}follow-up due ${t.dueAt.toLocaleDateString("en-US", { timeZone: AZ, month: "short", day: "numeric" })}`, rep: t.assignees[0]?.user.name ?? t.createdBy.name }));

  return {
    day, generatedAt: now.toISOString(),
    yesterday: { leads: newLeads, tries: triesY.reduce((n, t) => n + t._count, 0), booked, ran, sold: sold.length, soldValue: sold.reduce((n, c) => n + Number(c.total ?? 0), 0), onyxTexts },
    untouched: untouched.map((o) => ({ id: o.id, customerId: o.customerId, name: o.customer.displayName,
      note: `${o.leadSource?.name ?? "No source"} · waiting ${ageWords(Math.floor((now.getTime() - o.createdAt.getTime()) / 60_000))}` })) as BriefItem[],
    cold, triesByPerson, atRisk, atRiskValue: atRisk.reduce((n, x) => n + (x.value ?? 0), 0),
    checkins: checkinItems, checkinsByRep: byRep(checkinItems),
    overdue: overdueItems, overdueByRep: byRep(overdueItems),
    unanswered: unanswered.map((m) => ({ id: m.id, customerId: m.customerId!, name: m.customer?.displayName ?? "Customer",
      note: `${ageWords(Math.floor((now.getTime() - m.sentAt.getTime()) / 60_000))} ago: ${m.body.slice(0, 80)}` })) as BriefItem[],
  };
}

/** The headline numbers as one line, for the phone alert and the AI. */
export function briefHeadline(b: Brief) {
  const parts = [
    b.untouched.length ? `${b.untouched.length} untouched lead${b.untouched.length === 1 ? "" : "s"}` : null,
    b.cold.length ? `${b.cold.length} going cold` : null,
    b.atRisk.length ? `${b.atRisk.length} deal${b.atRisk.length === 1 ? "" : "s"} at risk` : null,
    b.checkins.length ? `${b.checkins.length} check-in${b.checkins.length === 1 ? "" : "s"} missing` : null,
    b.overdue.length ? `${b.overdue.length} overdue follow-up${b.overdue.length === 1 ? "" : "s"}` : null,
    b.unanswered.length ? `${b.unanswered.length} unanswered text${b.unanswered.length === 1 ? "" : "s"}` : null,
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : "All caught up";
}

const usd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

/** The brief as plain text for Onyx: numbers and the top few names in each list (no phone numbers or addresses). */
function briefForAi(b: Brief) {
  const top = (xs: BriefItem[], n = 5) => xs.slice(0, n).map((x) => `  - ${x.name}: ${x.note}${x.rep ? ` (rep ${x.rep})` : ""}${x.value ? `, ${usd(x.value)}` : ""}`).join("\n");
  const y = b.yesterday;
  return [
    `Yesterday: ${y.leads} new leads, ${y.tries} call/text tries, ${y.booked} appointments booked, ${y.ran} ran, ${y.sold} sold (${usd(y.soldValue)}), ${y.onyxTexts} Onyx follow-up texts sent.`,
    `Tries yesterday by person: ${b.triesByPerson.map((p) => `${p.name} ${p.tries}`).join(", ") || "none"}.`,
    `Untouched new leads: ${b.untouched.length}\n${top(b.untouched)}`,
    `Leads going cold (no try in ${COLD_DAYS}+ days): ${b.cold.length}\n${top(b.cold)}`,
    `Deals at risk: ${b.atRisk.length} worth ${usd(b.atRiskValue)}\n${top(b.atRisk)}`,
    `Missing no-sale check-ins: ${b.checkins.length} (${b.checkinsByRep.map((r) => `${r.rep} ${r.n}`).join(", ") || "none"})`,
    `Overdue follow-ups: ${b.overdue.length} (${b.overdueByRep.map((r) => `${r.rep} ${r.n}`).join(", ") || "none"})`,
    `Customer texts unanswered 2+ hours: ${b.unanswered.length}`,
  ].join("\n");
}

const SUMMARY_SYSTEM = `You are Onyx, the assistant in RyzeOS, the CRM of Ryze Outdoor Creations (artificial turf, pavers, pergolas, BBQ islands in Arizona). Write the "Focus today" part of the owner's 7 AM daily brief.
- 2 to 4 short bullet lines starting with "• ". Each one names a specific action and who should do it (use the names given).
- Most money or most urgent first: untouched leads (speed to lead), deals at risk with the biggest value, missing check-ins, people behind on tries.
- Plain words, no headings, no emoji, under 450 characters total. Only use facts in the data. If everything is caught up, say so in one line.`;

/**
 * Onyx's "focus today", made once per day and kept. Returns the text, or why it couldn't be written (AI switched off, over the
 * monthly budget, or the exact error from Anthropic), so the brief page can say what's wrong instead of guessing. The brief
 * works without it.
 */
export async function briefSummary(b: Brief, userId: string | null, opts: { refresh?: boolean } = {}): Promise<{ text?: string; error?: string }> {
  const key = `brief.summary:${b.day}`;
  if (!opts.refresh) {
    const kept = (await db.setting.findUnique({ where: { key } }))?.value as { text?: string } | undefined;
    if (kept?.text) return { text: kept.text };
  }
  const blocked = await guard();
  if (blocked) return { error: blocked };
  try {
    const msg = await client().messages.create({ model: QUICK_MODEL, max_tokens: 1200, thinking: { type: "disabled" }, system: SUMMARY_SYSTEM, messages: [{ role: "user", content: briefForAi(b) }] });
    await record(userId, msg);
    const text = textOf(msg).trim();
    // Haiku 5.5 thinks by default and could spend the whole allowance thinking (empty answer, stop "max_tokens"), so thinking is off here.
    if (!text) { console.error("brief summary empty", msg.stop_reason, JSON.stringify(msg.content).slice(0, 300)); return { error: `Onyx sent back an empty answer (${msg.stop_reason}). Tap Try again.` }; }
    await db.setting.upsert({ where: { key }, update: { value: { text, at: new Date().toISOString() } }, create: { key, value: { text, at: new Date().toISOString() } } });
    return { text };
  } catch (e) {
    console.error("brief summary failed", e);
    const err = e as { status?: number; message?: string; name?: string };
    return { error: `Onyx couldn't write the summary: ${err.status ? `${err.status} ` : ""}${(err.message ?? err.name ?? "unknown error").slice(0, 200)}` };
  }
}

/** Who gets the brief by default: Owner, Admins, Sales Managers, plus anyone whose role opens Settings, as long as they can open /brief. */
export async function briefAudience() {
  const users = await db.user.findMany({ where: { active: true, deletedAt: null }, select: { id: true, permissionOverrides: true, role: { select: { key: true, permissions: true, ownRecordsOnly: true } } } });
  return users.filter((u) => {
    const p = mergePermissions(u.role.permissions as PermissionMap, u.permissionOverrides as PermissionMap | null);
    return canSeeBrief(p, u.role.ownRecordsOnly) && (BRIEF_ROLES.includes(u.role.key) || !!p.settings?.length);
  }).map((u) => u.id);
}

/** Sends the brief alert to `ids` (or the normal audience). */
export async function sendBrief(now = new Date(), opts: { only?: string[] } = {}) {
  const b = await buildBrief(now);
  const summary = (await briefSummary(b, null)).text ?? null;
  const head = briefHeadline(b);
  const y = b.yesterday;
  const ids = opts.only ?? (await briefAudience());
  await notify(ids, "brief", {
    title: `🌅 Daily brief: ${head}`.slice(0, 120),
    body: [summary, `Yesterday: ${y.leads} leads · ${y.booked} booked · ${y.ran} ran · ${y.sold} sold${y.soldValue ? ` (${usd(y.soldValue)})` : ""}`].filter(Boolean).join("\n"),
    url: "/brief", tag: `brief-${b.day}`,
  }, opts.only ? {} : { alert: "daily_brief" });
  return ids.length;
}

/** Every 15 minutes: sends the day's brief once, from the set time (7 AM) until noon. The day is claimed first so two runs can't both send. */
export async function sweepDailyBrief(now = new Date()) {
  const cfg = await briefConfig();
  if (!cfg.on) return 0;
  const hhmm = now.toLocaleTimeString("en-GB", { timeZone: AZ, hour: "2-digit", minute: "2-digit", hour12: false });
  if (hhmm < cfg.at || hhmm >= CUTOFF) return 0;
  const claimed = await db.setting.create({ data: { key: `${KEY}.sent:${todayAz(now)}`, value: { at: now.toISOString() } } }).then(() => true, () => false);
  if (!claimed) return 0;
  return sendBrief(now);
}
