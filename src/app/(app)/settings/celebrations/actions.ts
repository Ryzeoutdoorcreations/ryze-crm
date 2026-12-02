"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { audit } from "@/lib/audit";
import { getSession } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { setSetting } from "@/lib/settings";

/** Owners/Admins (Settings) and Office Staff (automations) turn sale celebrations on and off. */
export async function requireCelebrationsAdmin() {
  const s = await getSession();
  if (!s) redirect("/login");
  if (!can(s.perms, "settings") && !can(s.perms, "automations", "edit")) redirect("/");
  return s;
}

export async function saveCelebrationsAction(f: FormData) {
  const s = await requireCelebrationsAdmin();
  const on = f.get("enabled") === "on";
  await setSetting("celebrations.enabled", on ? 1 : 0, s.user.id);
  await audit(s.user.id, "setting", "celebrations.enabled", "update", { enabled: on });
  revalidatePath("/settings/celebrations");
  redirect(`/settings/celebrations?ok=${encodeURIComponent(on ? "Saved. Every signed contract gets a celebration in #show-me-the-money." : "Saved. Sale celebrations are off.")}`);
}
