/** Tasks: quick to-dos anyone can add from the Calendar. Arizona is always UTC-7. */
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { audit } from "./audit";
import { addDays, azMidnight, ymd } from "./day-map";
import { alertTaskPeople } from "./task-alerts";

export const taskWhen = (dueAt: Date, hasTime: boolean) => {
  const day = ymd(dueAt), today = ymd(new Date());
  const d = day === today ? "Today" : day === addDays(today, 1) ? "Tomorrow" : day === addDays(today, -1) ? "Yesterday"
    : azMidnight(day).toLocaleDateString("en-US", { timeZone: "America/Phoenix", weekday: "short", month: "short", day: "numeric" });
  return hasTime ? `${d} ${dueAt.toLocaleTimeString("en-US", { timeZone: "America/Phoenix", hour: "numeric", minute: "2-digit" })}` : d;
};

/** Tasks someone created or is on. */
export const mineWhere = (userId: string): Prisma.TaskWhereInput => ({ OR: [{ createdById: userId }, { assignees: { some: { userId } } }] });

export async function createTask(p: { title: string; day: string; time?: string; notes?: string; customerId?: string | null; assigneeIds: string[] }, userId: string) {
  const title = p.title.trim();
  if (!title) throw new Error("Give the task a title.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(p.day)) throw new Error("Pick a due date.");
  const hasTime = /^\d{2}:\d{2}$/.test(p.time ?? "");
  const dueAt = new Date(`${p.day}T${hasTime ? p.time : "12:00"}:00-07:00`);
  const task = await db.task.create({ data: { title, notes: p.notes?.trim() || null, dueAt, hasTime, customerId: p.customerId || null, createdById: userId,
    assignees: { create: [...new Set(p.assigneeIds)].filter((id) => id && id !== userId).map((uid) => ({ userId: uid })) } } });
  if (task.customerId) await db.activity.create({ data: { type: "task", body: `Task added: ${title} (due ${taskWhen(dueAt, hasTime)})`, customerId: task.customerId, userId } });
  await audit(userId, "task", task.id, "create", { customerId: task.customerId, assignees: p.assigneeIds });
  await alertTaskPeople(task.id, [task.createdById, ...p.assigneeIds], userId);
  return task;
}

/** Edits a task's title, due date/time, client, notes and teammates. */
export async function updateTask(taskId: string, p: { title: string; day: string; time?: string; notes?: string; customerId?: string | null; assigneeIds: string[] }, userId: string) {
  const title = p.title.trim();
  if (!title) throw new Error("Give the task a title.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(p.day)) throw new Error("Pick a due date.");
  const hasTime = /^\d{2}:\d{2}$/.test(p.time ?? "");
  const dueAt = new Date(`${p.day}T${hasTime ? p.time : "12:00"}:00-07:00`);
  const cur = await db.task.findUniqueOrThrow({ where: { id: taskId }, include: { assignees: { select: { userId: true } } } });
  const people = [...new Set(p.assigneeIds)].filter((id) => id && id !== cur.createdById);
  const moved = cur.dueAt.getTime() !== dueAt.getTime() || cur.hasTime !== hasTime;
  const task = await db.task.update({ where: { id: taskId }, data: { title, notes: p.notes?.trim() || null, dueAt, hasTime, customerId: p.customerId || null,
    ...(moved ? { remindedAt: null } : {}),
    assignees: { deleteMany: {}, create: people.map((uid) => ({ userId: uid })) } } });
  await audit(userId, "task", task.id, "update", { customerId: task.customerId, assignees: people });
  // Newly added teammates are told they're on it; if the day/time changed, everyone already on it hears that.
  const before = new Set(cur.assignees.map((a) => a.userId));
  await alertTaskPeople(task.id, people.filter((id) => !before.has(id)), userId);
  if (moved) await alertTaskPeople(task.id, [cur.createdById, ...people.filter((id) => before.has(id))], userId, "moved");
  return task;
}

export async function setTaskDone(taskId: string, done: boolean, userId: string) {
  const t = await db.task.update({ where: { id: taskId }, data: done ? { completedAt: new Date(), completedById: userId } : { completedAt: null, completedById: null } });
  if (done && t.customerId) await db.activity.create({ data: { type: "task", body: `Task done: ${t.title}`, customerId: t.customerId, userId } });
  await audit(userId, "task", t.id, done ? "complete" : "reopen");
  return t;
}

export async function deleteTask(taskId: string, userId: string) {
  await db.task.delete({ where: { id: taskId } });
  await audit(userId, "task", taskId, "delete");
}

/**
 * Tasks to draw on a calendar from `from` for `count` days, keyed by Arizona day. Open overdue tasks from before
 * the range are drawn on today (if today is shown) so they don't get lost.
 */
export async function tasksByDay(s: { user: { id: string; role: { ownRecordsOnly: boolean } } }, from: string, count: number, everyone: boolean) {
  const start = azMidnight(from), end = azMidnight(addDays(from, count)), today = ymd(new Date());
  const scope = everyone && !s.user.role.ownRecordsOnly ? {} : mineWhere(s.user.id);
  const showsToday = today >= from && today < addDays(from, count);
  const tasks = await db.task.findMany({
    // AND, not a spread: "mine" is itself an OR, and a second OR key in the same object silently replaced it,
    // so everyone's tasks and follow-ups showed on every person's calendar (Matt, 2026-12-14).
    where: { AND: [scope, { OR: [{ dueAt: { gte: start, lt: end } }, ...(showsToday ? [{ completedAt: null, dueAt: { lt: start } }] : [])] }] },
    orderBy: [{ hasTime: "desc" }, { dueAt: "asc" }], take: 500,
    include: { customer: { select: { id: true, displayName: true } }, createdBy: { select: { id: true, name: true } }, assignees: { include: { user: { select: { id: true, name: true } } } } } });
  const map = new Map<string, typeof tasks>();
  for (const t of tasks) {
    let d = ymd(t.dueAt);
    if (!t.completedAt && d < today && showsToday && d < from) d = today;
    map.set(d, [...(map.get(d) ?? []), t]);
  }
  return map;
}
export type CalendarTask = NonNullable<Awaited<ReturnType<typeof tasksByDay>> extends Map<string, infer V> ? V : never>[number];
