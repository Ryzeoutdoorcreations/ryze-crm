import { db } from "./db";

/** People who run sales appointments. */
export const REP_ROLES = ["sales_rep", "sales_manager", "owner", "general_manager"];

export const listReps = () =>
  db.user.findMany({ where: { active: true, role: { key: { in: REP_ROLES } } }, orderBy: { name: "asc" }, select: { id: true, name: true } });
