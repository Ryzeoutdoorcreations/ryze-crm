import { can, type PermissionMap } from "./permissions";

/** Open slots board: brand ambassadors, events managers, setters and anyone else who books leads.
 *  Never Sales Reps ("only their own records"; David 2026-12-05). */
export const canSeeSlots = (p: PermissionMap, ownRecordsOnly = false) =>
  !ownRecordsOnly && (can(p, "events") || can(p, "leads", "create") || can(p, "scheduling", "create"));
/** Set the start times and how many appointments each takes. */
export const canManageSlots = (s: { user: { role: { key: string } }; perms: PermissionMap }) =>
  ["owner", "general_manager", "sales_manager", "events_manager", "office"].includes(s.user.role.key) || can(s.perms, "settings", "edit");
