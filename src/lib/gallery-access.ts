import { can, type PermissionMap } from "./permissions";

/** Sales, office and marketing people see the Gallery; setters, the events team and field crews don't. */
export const canSeeGallery = (p: PermissionMap) => can(p, "customers") || can(p, "pipeline") || can(p, "production") || can(p, "quotes") || can(p, "marketing");
/** Managers (and the Marketing Manager, who curates it): pick styles, hide jobs and photos, pick the cover photo. Nobody deletes photos here. */
export const canManageGallery = (p: PermissionMap) => can(p, "production", "edit") || can(p, "quotes", "approve") || can(p, "customers", "delete") || can(p, "marketing", "edit");
/** Edit the style list in Settings > Gallery. */
export const canEditGalleryStyles = (p: PermissionMap) => can(p, "settings") || can(p, "projects", "edit") || can(p, "quotes", "approve") || can(p, "marketing", "edit");
