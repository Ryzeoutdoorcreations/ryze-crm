import { can, type PermissionMap } from "./permissions";

/** Settings tabs a person can open: everything with Settings access; otherwise Automations (Office Staff), Crews and Vendors (Production Manager). */
export function settingsTabsFor(perms: PermissionMap) {
  const all = ["/settings/users", "/settings/roles", "/settings/price-book", "/settings/selections", "/settings/presentation", "/settings/crews", "/settings/vendors", "/settings/automations", "/settings/contracts", "/settings/integrations", "/settings/ai", "/settings/import"];
  if (can(perms, "settings")) return all;
  return [...(can(perms, "quotes", "approve") ? ["/settings/price-book", "/settings/selections", "/settings/presentation"] : []), ...(can(perms, "crews", "edit") ? ["/settings/crews"] : []), ...(can(perms, "purchasing", "edit") ? ["/settings/vendors"] : []), ...(can(perms, "automations") ? ["/settings/automations"] : [])];
}
