import { getSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { can } from "@/lib/permissions";

/** Vendors and base materials are managed by anyone with Settings access or who can edit purchasing (Production Manager). */
export async function requireVendorAdmin() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!can(session.perms, "settings") && !can(session.perms, "purchasing", "edit")) redirect("/");
  return session;
}
