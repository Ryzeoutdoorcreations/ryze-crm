import { can, type PermissionMap } from "./permissions";
import { canEditGalleryStyles } from "./gallery-access";

/** Settings tabs a person can open: everything with Settings access; otherwise Automations, Sale celebrations (Office Staff), Customer messages, Google reviews and Booking (Office Staff and Marketing Manager), Crews, Vendors and Project checklist (Production Manager). */
export function settingsTabsFor(perms: PermissionMap, isOwner = false, roleKey = "") {
  const all = ["/settings/users", "/settings/roles", "/settings/price-book", "/settings/selections", "/settings/pergola", "/settings/bbq", "/settings/presentation", "/settings/crews", "/settings/vendors", "/settings/checklist", "/settings/photos", "/settings/gallery", "/settings/warranty", "/settings/events", "/settings/automations", "/settings/customer-messages", "/settings/reviews", "/settings/booking", "/settings/celebrations", "/settings/contracts", "/settings/integrations", "/settings/ai", "/settings/import"];
  // Onboarding paperwork holds SSNs and bank details: Owners and Admins only.
  const paperwork = isOwner || roleKey === "general_manager" ? ["/settings/onboarding"] : [];
  if (can(perms, "settings")) return isOwner ? [...all, ...paperwork, "/settings/backup", "/settings/jobber"] : [...all, ...paperwork];
  return [...(can(perms, "quotes", "approve") ? ["/settings/price-book", "/settings/selections", "/settings/pergola", "/settings/bbq", "/settings/presentation"] : []), ...(can(perms, "crews", "edit") ? ["/settings/crews"] : []), ...(can(perms, "purchasing", "edit") ? ["/settings/vendors"] : []), ...(can(perms, "projects", "edit") ? ["/settings/checklist", "/settings/photos"] : []), ...(canEditGalleryStyles(perms) ? ["/settings/gallery"] : []), ...(can(perms, "warranty", "edit") ? ["/settings/warranty"] : []), ...(can(perms, "events", "approve") ? ["/settings/events"] : []), ...(can(perms, "automations") ? ["/settings/automations"] : []), ...(can(perms, "automations", "edit") ? ["/settings/celebrations"] : []), ...(can(perms, "automations", "edit") || can(perms, "marketing", "edit") ? ["/settings/customer-messages", "/settings/reviews", "/settings/booking"] : [])];
}
