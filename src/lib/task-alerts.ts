/**
 * Phone alerts for calendar tasks (David 2026-12-06):
 *  1. When someone is put on a task (new task, or added to one later), they get a 🔔 + phone notification right away.
 *     If a task they're already on moves to a new day or time, they're told too. Nobody is told about their own change.
 *  2. A reminder when the task is due, to everyone on it (the person who made it and the teammates on it):
 *     - a task with a time: about 15 minutes before that time (the check runs every 15 minutes);
 *     - an "any time that day" task: at 8 AM Arizona time that morning.
 *     Done tasks get no reminder. Each task is reminded once; changing its date/time sets it up again.
 *
 * Both go through notify() (bell inbox + App Store app push + web push), so nothing new is needed on the phones.
 * The reminder check rides along with the 15-minute appointment-confirmations function.
 */
import "server-only";
import { db } from "./db";
import { notify } from "./notifications";
import { azAt, TZ } from "./events";
import { ymd } from "./day-map";

/** "Any time that day" tasks are reminded at this Arizona time. */
export const ALL_DAY_REMINDER_AT = "08:00";
/** Timed tasks are reminded this long before they're due. */
const LEAD_MS = 15 * 60_000;
/** A reminder that would arrive more than this late (e.g. the check was down) is skipped rather than sent stale. */
const STALE_MS = 2 * 60 * 60_000;

const dayWords = (d: Date) => d.toLocaleDateString("en-US", { timeZone: TZ, weekday: "short", month: "short", day: "numeric" });
const time = (d: Date) => d.toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" });
const due = (t: { dueAt: Date; hasTime: boolean }) => (t.hasTime ? `${dayWords(t.dueAt)}, ${time(t.dueAt)}` : dayWords(t.dueAt));
const url = (id: string) => `/schedule/item/task/${id}`;

/** When a task's reminder should go out. */
export const remindAt = (t: { dueAt: Date; hasTime: boolean }) => (t.hasTime ? new Date(t.dueAt.getTime() - LEAD_MS) : azAt(ymd(t.dueAt), ALL_DAY_REMINDER_AT));

async function activeOnly(ids: string[]) {
  if (!ids.length) return [];
  const people = await db.user.findMany({ where: { id: { in: ids }, active: true, deletedAt: null }, select: { id: true } });
  return people.map((p) => p.id);
}

/**
 * Tells people they've been put on a task (or that a task of theirs moved). Skips the person making the change and
 * finished tasks. Never throws: an alert failing must not stop the task saving.
 */
export async function alertTaskPeople(taskId: string, userIds: string[], byUserId: string, why: "assigned" | "moved" = "assigned") {
  try {
    const ids = await activeOnly([...new Set(userIds)].filter((id) => id && id !== byUserId));
    if (!ids.length) return;
    const t = await db.task.findUnique({ where: { id: taskId },
      select: { id: true, title: true, dueAt: true, hasTime: true, completedAt: true, customer: { select: { displayName: true } }, createdBy: { select: { name: true } } } });
    if (!t || t.completedAt) return;
    const by = (await db.user.findUnique({ where: { id: byUserId }, select: { name: true } }))?.name ?? t.createdBy.name;
    const forWho = t.customer ? ` for ${t.customer.displayName}` : "";
    await notify(ids, "task", why === "assigned"
      ? { title: `✅ New task: ${t.title}`.slice(0, 120), body: `${by} added you to a task${forWho}. Due ${due(t)}.`, url: url(t.id), tag: `task-${t.id}` }
      : { title: `🔁 Task moved: ${t.title}`.slice(0, 120), body: `${by} moved this task${forWho} to ${due(t)}.`, url: url(t.id), tag: `task-${t.id}` }, { alert: "task_assigned" });
  } catch (e) { console.error("task alert failed", e); }
}

/**
 * Sends the reminders that are due. Each task is claimed (remindedAt set) before sending, so two runs at once can't
 * both send it. Returns how many tasks were reminded.
 */
export async function sweepTaskReminders(now = new Date()) {
  const n = now.getTime();
  // Any task whose reminder could be due: timed ones due within the next 15 minutes, all-day ones (stored at noon) from 8 AM.
  const tasks = await db.task.findMany({
    where: { remindedAt: null, completedAt: null, dueAt: { gt: new Date(n - STALE_MS), lte: new Date(n + 5 * 60 * 60_000) } },
    select: { id: true, title: true, dueAt: true, hasTime: true, createdById: true, followUp: true, assignees: { select: { userId: true } }, customer: { select: { displayName: true, isTest: true } } },
    take: 500 });
  let sent = 0;
  for (const t of tasks) {
    const at = remindAt(t).getTime();
    if (at > n || n - at > STALE_MS || t.customer?.isTest) continue;
    const claimed = await db.task.updateMany({ where: { id: t.id, remindedAt: null }, data: { remindedAt: now } });
    if (!claimed.count) continue;
    // A follow-up made for a rep by someone else (office, manager) reminds only the rep (src/lib/follow-ups.ts).
    const ids = await activeOnly(t.followUp && t.assignees.length ? t.assignees.map((a) => a.userId) : [t.createdById, ...t.assignees.map((a) => a.userId)]);
    if (!ids.length) continue;
    const forWho = t.customer ? ` · ${t.customer.displayName}` : "";
    await notify(ids, "task", {
      title: (t.followUp && t.hasTime ? `⏰ Follow-up at ${time(t.dueAt)}: ${t.title}` : t.hasTime ? `⏰ Task due at ${time(t.dueAt)}: ${t.title}` : `⏰ Task due today: ${t.title}`).slice(0, 120),
      body: `${t.hasTime ? `Due ${time(t.dueAt)} today` : "Due any time today"}${forWho}. Tap to open it or mark it done.`,
      url: url(t.id), tag: `task-${t.id}`,
    }, { alert: "task_due" }).catch((e) => console.error("task reminder failed", e));
    sent++;
  }
  return sent;
}
