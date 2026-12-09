/**
 * The 🔔 bell in the top bar (David, 2026-12-01): every phone/iPad notification RyzeOS sends also lands in the
 * inbox of each person it was meant for, so it can be found later even if they never turned notifications on.
 * Team chat (💬) and customer texts (📱) keep their own counters in the top bar and don't go in here twice.
 */
import "server-only";
import { db } from "./db";
import { logReport, pushTo, type PushPayload } from "./push";

export type NotificationKind = "lead" | "text_reminder" | "quote" | "job_complete" | "approval" | "approval_decision" | "service_request" | "message_report" | "change_order" | "social" | "pergola" | "onboarding" | "appointment" | "task" | "payment" | "event";

const KEEP_DAYS = 90;

/** Saves the notification for each person, then sends it to their phone, iPad and computer like before. */
export async function notify(userIds: string[], kind: NotificationKind, payload: PushPayload) {
  const ids = [...new Set(userIds.filter(Boolean))];
  if (!ids.length) return;
  await db.notification.createMany({ data: ids.map((userId) => ({ userId, kind, title: payload.title.slice(0, 200), body: payload.body.slice(0, 500), url: payload.url })) })
    .catch((e) => console.error("notification save failed", e));
  const report = await pushTo(ids, () => payload).catch((e) => { console.error("push failed", e); return null; });
  if (report) await logReport(ids, kind, payload.title, report);
  // Keep the inbox tidy: drop anything older than 90 days now and then.
  if (Math.random() < 0.05) await db.notification.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - KEEP_DAYS * 86_400_000) } } }).catch(() => {});
}

/**
 * Who decides manager approvals (discounts and "sign today" savings over the limit, skipping the deposit):
 * the Owner, Admins and Sales Managers (David, 2026-12-01: Admins get them too), never the person asking.
 */
export const APPROVER_ROLES = ["owner", "general_manager", "sales_manager"];
export async function approvers(exceptUserId?: string) {
  const people = await db.user.findMany({ where: { active: true, deletedAt: null, role: { key: { in: APPROVER_ROLES } } }, select: { id: true } });
  return people.map((u) => u.id).filter((id) => id !== exceptUserId);
}

export async function unreadCount(userId: string) {
  return db.notification.count({ where: { userId, readAt: null } });
}

export async function recentNotifications(userId: string, take = 50) {
  return db.notification.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take,
    select: { id: true, kind: true, title: true, body: true, url: true, readAt: true, createdAt: true } });
}

/** Opening a page clears the notifications that point at it (so tapping the phone notification counts too). */
export async function markReadForPath(userId: string, path: string) {
  if (!path.startsWith("/")) return 0;
  const r = await db.notification.updateMany({ where: { userId, readAt: null, url: path }, data: { readAt: new Date() } });
  return r.count;
}

export async function markRead(userId: string, ids: string[] | "all") {
  await db.notification.updateMany({ where: { userId, readAt: null, ...(ids === "all" ? {} : { id: { in: ids } }) }, data: { readAt: new Date() } });
}
