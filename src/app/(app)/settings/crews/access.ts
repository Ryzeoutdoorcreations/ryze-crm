import { getSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { can } from "@/lib/permissions";

/** Crews are managed by anyone with Settings access or who can edit crews (Production Manager). */
export async function requireCrewAdmin() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!can(session.perms, "settings") && !can(session.perms, "crews", "edit")) redirect("/");
  return session;
}
