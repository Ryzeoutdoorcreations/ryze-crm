"use server";
import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { customerScope } from "@/lib/scope";
import { createTask, deleteTask, setTaskDone } from "@/lib/tasks";

async function who() {
  const s = await getSession();
  if (!s) throw new Error("Please sign in again.");
  return s;
}
const refresh = (customerId?: string | null) => { revalidatePath("/schedule"); revalidatePath("/production/calendar"); if (customerId) revalidatePath(`/customers/${customerId}`); };

/** Only the person who made a task, someone on it, or a manager (not own-records-only) can change it. */
async function canTouch(taskId: string) {
  const s = await who();
  const t = await db.task.findUnique({ where: { id: taskId }, include: { assignees: { select: { userId: true } } } });
  if (!t) throw new Error("That task is gone.");
  if (s.user.role.ownRecordsOnly && t.createdById !== s.user.id && !t.assignees.some((a) => a.userId === s.user.id)) throw new Error("That isn't your task.");
  return { s, t };
}

export async function searchTaskCustomersAction(q: string) {
  const s = await who();
  const term = q.trim();
  if (term.length < 2) return [];
  const rows = await db.customer.findMany({ where: { isTest: false, AND: [customerScope(s)], OR: [
    { displayName: { contains: term, mode: "insensitive" } }, { phone: { contains: term.replace(/\D/g, "") || term } }, { phone2: { contains: term.replace(/\D/g, "") || term } },
    { email: { contains: term, mode: "insensitive" } }, { properties: { some: { street1: { contains: term, mode: "insensitive" } } } }] },
    orderBy: { displayName: "asc" }, take: 10, select: { id: true, displayName: true, billingCity: true } });
  return rows.map((c) => ({ id: c.id, name: c.displayName, where: c.billingCity ?? "" }));
}

export async function createTaskAction(p: { title: string; day: string; time?: string; notes?: string; customerId?: string | null; assigneeIds: string[] }): Promise<{ error?: string }> {
  try {
    const s = await who();
    if (p.customerId) {
      const ok = await db.customer.count({ where: { id: p.customerId, AND: [customerScope(s)] } });
      if (!ok) return { error: "You can't add tasks for that client." };
    }
    const t = await createTask(p, s.user.id);
    refresh(t.customerId);
    return {};
  } catch (e) { return { error: (e as Error).message }; }
}

export async function toggleTaskAction(f: FormData) {
  const { s, t } = await canTouch(String(f.get("taskId")));
  await setTaskDone(t.id, String(f.get("done")) === "1", s.user.id);
  refresh(t.customerId);
}

export async function deleteTaskAction(f: FormData) {
  const { s, t } = await canTouch(String(f.get("taskId")));
  if (s.user.role.ownRecordsOnly && t.createdById !== s.user.id) throw new Error("Only the person who made it can delete it.");
  await deleteTask(t.id, s.user.id);
  refresh(t.customerId);
}
