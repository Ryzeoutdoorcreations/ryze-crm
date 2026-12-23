import "server-only";
import bcrypt from "bcryptjs";
import { randomBytes } from "node:crypto";
import { db } from "./db";

/**
 * Removes a login. Their upcoming appointments, assigned customers and open deals are freed up (they show as
 * "No rep yet" / unassigned). Someone with no history is removed completely; someone with history (notes,
 * deals, quotes...) can't sign in again and loses their email, phone and password, but their name stays on
 * those past records. Deals with a signed contract stay theirs even before the job is won, and so do appointments that
 * already happened, so their sales and close rate stay on the leaderboard and in Reports (David 2026-12-23). Used by Settings > Users and by "Delete my account" (Apple's account deletion rule).
 */
export async function removeUser(id: string) {
  await db.$transaction([
    db.appointment.updateMany({ where: { assignedToId: id, status: { in: ["scheduled", "confirmed"] }, startAt: { gte: new Date() } }, data: { assignedToId: null } }),
    db.user.update({ where: { id }, data: { shadowAppointments: { set: [] } } }),
    db.customer.updateMany({ where: { assignedToId: id }, data: { assignedToId: null } }),
    db.opportunity.updateMany({ where: { ownerId: id, stage: { isWon: false, isLost: false }, contracts: { none: { status: "signed" } } }, data: { ownerId: null } }),
    db.job.updateMany({ where: { projectManagerId: id, completedAt: null }, data: { projectManagerId: null } }),
    db.crewMember.updateMany({ where: { userId: id }, data: { userId: null } }),
    db.pushSubscription.deleteMany({ where: { userId: id } }),
    db.deviceToken.deleteMany({ where: { userId: id } }),
    db.faceIdKey.deleteMany({ where: { userId: id } }),
    db.chatBlock.deleteMany({ where: { OR: [{ userId: id }, { blockedId: id }] } }),
    db.userPhoto.deleteMany({ where: { userId: id } }),
  ]);
  const c = (await db.user.findUniqueOrThrow({ where: { id }, select: { _count: { select: {
    activities: true, auditLogs: true, ownedOpportunities: true, setOpportunities: true, appointments: true, managedJobs: true } } } }))._count;
  if (!Object.values(c).some((n) => n > 0)) {
    try { await db.user.delete({ where: { id } }); return; } catch { /* still linked somewhere (chat messages...): fall through */ }
  }
  await db.user.update({ where: { id }, data: { active: false, deletedAt: new Date(), email: `deleted-${id}@removed.invalid`, phone: null,
    passwordHash: await bcrypt.hash(randomBytes(24).toString("hex"), 10), mustChangePassword: false, bio: null, jobTitle: null, photoAt: null } });
}
