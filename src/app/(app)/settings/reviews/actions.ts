"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { audit } from "@/lib/audit";
import { DELAYS, saveReviewSettings, sendTestReview } from "@/lib/reviews";
import { getSession } from "@/lib/auth";
import { can } from "@/lib/permissions";

/** Owners/Admins (Settings), Office Staff (automations) and the Marketing Manager (marketing edit) run review requests. */
export async function requireReviewsAdmin() {
  const s = await getSession();
  if (!s) redirect("/login");
  if (!can(s.perms, "settings") && !can(s.perms, "automations", "edit") && !can(s.perms, "marketing", "edit")) redirect("/");
  return s;
}

const back = (k: "ok" | "error", m: string) => redirect(`/settings/reviews?${k}=${encodeURIComponent(m)}`);

export async function saveReviewSettingsAction(f: FormData) {
  const s = await requireReviewsAdmin();
  const hours = Number(f.get("delayHours"));
  const value = { enabled: f.get("enabled") === "on", delayHours: DELAYS.some(([h]) => h === hours) ? hours : 2, postFiveStars: f.get("postFiveStars") === "on" };
  await saveReviewSettings(value, s.user.id);
  await audit(s.user.id, "setting", "reviews.nicejob", "update", value);
  revalidatePath("/settings/reviews");
  back("ok", value.enabled ? "Saved. Review requests are on." : "Saved. Review requests are off: nothing goes to NiceJob.");
}

export async function sendTestReviewAction(f: FormData) {
  const s = await requireReviewsAdmin();
  const email = String(f.get("email") ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) back("error", "Type a real email address for the test.");
  const r = await sendTestReview(email, String(f.get("name") ?? "").trim().slice(0, 80), s.user.id);
  await audit(s.user.id, "setting", "reviews.nicejob", "test", { email });
  revalidatePath("/settings/reviews");
  back("ok", r.mode === "push" ? (r.pushed ? `Test sent to Zapier for ${email}. Check NiceJob in a minute.` : "Zapier didn't accept the test. See the list below.")
    : `Test lined up for ${email}. Zapier picks it up on its next check (every 1 to 15 minutes, depending on your Zapier plan).`);
}
