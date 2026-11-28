/** Tasks: quick to-dos anyone can add from the Calendar. Arizona is always UTC-7. */
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { audit } from "./audit";
import { addDays, azMidnight, ymd } from "./day-map";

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
