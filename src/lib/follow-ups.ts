/**
 * Client follow-ups (David 2026-12-09): a rep picks a client, how (call, text or visit) and a date + time. It's saved as a
 * Task (Task.followUp = the how) for the rep, so it shows on their Calendar, home to-dos and the client's Tasks, and the
 * task reminder (src/lib/task-alerts.ts) pings their phone 15 minutes before. The client's open deal gets it as its next action.
 * The no-sale check-in makes its own follow-up task (src/lib/no-sale.ts); this is the "any time" version.
 */
import { db } from "./db";
import { audit } from "./audit";
import { customerScope } from "./scope";
import { taskWhen } from "./tasks";
import { alertTaskPeople } from "./task-alerts";
import { REP_ROLES } from "./reps";

export const FOLLOW_UP_HOW = { call: "Call", text: "Text", visit: "Visit" } as const;
export type FollowUpHow = keyof typeof FOLLOW_UP_HOW;
export const isFollowUpHow = (v: unknown): v is FollowUpHow => typeof v === "string" && v in FOLLOW_UP_HOW;
export const FOLLOW_UP_ICON: Record<FollowUpHow, string> = { call: "📞", text: "💬", visit: "🏠" };
/** "Follow-up call", for the calendar card's label. */
export const followUpLabel = (how: string | null | undefined) => (isFollowUpHow(how) ? `Follow-up ${FOLLOW_UP_HOW[how].toLowerCase()}` : "Task");

type Session = { user: { id: string; role: { ownRecordsOnly: boolean } } };

export type FollowUpInput = { customerId: string; how: string; day: string; time: string; repId?: string | null; note?: string | null; appointmentId?: string | null };

export async function scheduleFollowUp(s: Session, p: FollowUpInput) {
  if (!p.customerId) throw new Error("Pick the client.");
  if (!isFollowUpHow(p.how)) throw new Error("Pick call, text or visit.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(p.day)) throw new Error("Pick the follow-up date.");
  if (!/^\d{2}:\d{2}$/.test(p.time)) throw new Error("Pick the follow-up time.");
  const dueAt = new Date(`${p.day}T${p.time}:00-07:00`);
  if (dueAt.getTime() < Date.now() - 5 * 60_000) throw new Error("That time has already passed. Pick a later one.");
  const c = await db.customer.findFirst({ where: { id: p.customerId, AND: [customerScope(s)] }, select: { id: true, displayName: true,
    opportunities: { where: { stage: { isWon: false, isLost: false } }, orderBy: { updatedAt: "desc" }, take: 1, select: { id: true } } } });
  if (!c) throw new Error("You can't schedule a follow-up for that client.");
  // Reps (own records only) always schedule for themselves. Managers and the office can put it on a rep.
  let repId = s.user.id;
  if (!s.user.role.ownRecordsOnly && p.repId && p.repId !== s.user.id) {
    const rep = await db.user.findFirst({ where: { id: p.repId, active: true, deletedAt: null, role: { key: { in: REP_ROLES } } }, select: { id: true } });
    if (!rep) throw new Error("That rep can't be picked.");
    repId = rep.id;
  }
  const how = FOLLOW_UP_HOW[p.how];
  const title = `${how} ${c.displayName}`;
  const note = p.note?.trim() || null;
  // Made for someone else: they're on it as a teammate and get the "new task" alert; the reminder goes only to them (task-alerts).
  const task = await db.task.create({ data: { title, notes: note, dueAt, hasTime: true, customerId: c.id, createdById: s.user.id, followUp: p.how,
    assignees: repId !== s.user.id ? { create: [{ userId: repId }] } : undefined } });
  const when = taskWhen(dueAt, true);
  await db.activity.create({ data: { type: "task", customerId: c.id, userId: s.user.id,
    body: `Follow-up scheduled: ${how.toLowerCase()} ${when}${note ? ` · ${note}` : ""}` } });
  if (c.opportunities[0]) await db.opportunity.update({ where: { id: c.opportunities[0].id }, data: { nextActionAt: dueAt, nextActionNote: `Follow-up ${how.toLowerCase()}${note ? `: ${note}` : ""}`.slice(0, 200) } });
  await audit(s.user.id, "task", task.id, "create", { customerId: c.id, followUp: p.how, repId, appointmentId: p.appointmentId ?? null });
  if (repId !== s.user.id) await alertTaskPeople(task.id, [repId], s.user.id);
  return task;
}

/** The client's next open follow-up (for the customer page), only ones this person may see. */
export async function nextFollowUp(s: Session, customerId: string) {
  return db.task.findFirst({ where: { customerId, followUp: { not: null }, completedAt: null,
    ...(s.user.role.ownRecordsOnly ? { OR: [{ createdById: s.user.id }, { assignees: { some: { userId: s.user.id } } }] } : {}) },
    orderBy: { dueAt: "asc" }, select: { id: true, dueAt: true, hasTime: true, followUp: true, assignees: { select: { user: { select: { name: true } } } }, createdBy: { select: { name: true } } } });
}
