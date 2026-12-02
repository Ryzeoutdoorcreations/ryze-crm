import { can, type PermissionMap } from "./permissions";

/** Who sees change orders: anyone who works with quotes, contracts or jobs. Costs only for those who see costs (canSeeCosts). */
export const canSeeChangeOrders = (p: PermissionMap) => can(p, "quotes") || can(p, "contracts") || can(p, "production");
/** Make and send them: reps and sales (quotes/contracts edit), office, and the PM in the field (production edit). */
export const canEditChangeOrders = (p: PermissionMap) => can(p, "quotes", "edit") || can(p, "contracts", "edit") || can(p, "production", "edit");
/** Void a signed one (takes it back off the invoice): contract or invoice managers. */
export const canVoidChangeOrders = (p: PermissionMap) => can(p, "contracts", "delete") || can(p, "financials", "approve") || can(p, "production", "delete");
