import { getSession } from "./auth";
import { db } from "./db";
import { APP_REVIEW_EMAIL } from "./app-review";

/** People who run sales appointments. */
export const REP_ROLES = ["sales_rep", "sales_manager", "owner", "general_manager"];

/**
 * Everyone who can run a sales appointment. `sales` marks the Sales Reps, the only ones offered when picking a rep.
 * `me` marks the signed-in person when they're an Owner: they can also pick themselves (see pickableReps).
 */
export const listReps = async () => {
  const [users, session] = await Promise.all([
    db.user.findMany({ where: { active: true, email: { not: APP_REVIEW_EMAIL }, role: { key: { in: REP_ROLES } } }, orderBy: { name: "asc" }, select: { id: true, name: true, role: { select: { key: true } } } }),
    getSession(),
  ]);
  return users.map((u) => ({ id: u.id, name: u.name, sales: u.role.key === "sales_rep", me: u.role.key === "owner" && u.id === session?.user.id }));
};

/** Roles that can swap the rep on an appointment from the customer page: owners, admins, sales managers and the office. */
export const REP_CHANGER_ROLES = ["owner", "general_manager", "sales_manager", "office"];
export const canChangeRep = (roleKey: string) => REP_CHANGER_ROLES.includes(roleKey);
