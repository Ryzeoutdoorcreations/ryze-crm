import { can } from "@/lib/permissions";
import type { getSession } from "@/lib/auth";

type Session = NonNullable<Awaited<ReturnType<typeof getSession>>>;
/** Mailer lists: anyone with Marketing (Owner, Admin, Office Staff, Marketing Manager, Sales Manager to look). */
export const canSeeMailers = (s: Session) => can(s.perms, "marketing");
/** Pull, upload, edit and mark mailed: Marketing "Add"/"Edit". */
export const canEditMailers = (s: Session) => can(s.perms, "marketing", "create") || can(s.perms, "marketing", "edit");
