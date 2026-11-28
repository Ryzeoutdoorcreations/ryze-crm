import { can, type PermissionMap } from "./permissions";

/** Settings tabs a person can open: everything with Settings access, or just Automations (Office Staff). */
export function settingsTabsFor(perms: PermissionMap) {
  const all = ["/settings/users", "/settings/roles", "/settings/automations", "/settings/contracts", "/settings/import"];
  if (can(perms, "settings")) return all;
  return can(perms, "automations") ? ["/settings/automations"] : [];
}
