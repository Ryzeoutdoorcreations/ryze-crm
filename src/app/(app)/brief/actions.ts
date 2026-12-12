"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { canSeeBrief } from "@/lib/nav";
import { briefSummary, buildBrief, saveBriefConfig, sendBrief } from "@/lib/daily-brief";

async function session() {
  const s = await getSession();
  if (!s) redirect("/login");
  if (!canSeeBrief(s.perms, s.user.role.ownRecordsOnly)) redirect("/");
  return s;
}

/** Onyx's "Focus today" (made once a day and kept; refresh = write it again from the latest numbers). */
export async function briefSummaryAction(refresh = false): Promise<{ text?: string; error?: string }> {
  const s = await session();
  if (!can(s.perms, "ai")) return { error: "Onyx isn't turned on for your role." };
  const text = await briefSummary(await buildBrief(), s.user.id, { refresh });
  return text ? { text } : { error: "Onyx couldn't write the summary (AI off, over this month's budget, or busy). The numbers below are all there." };
}

/** Time and on/off for the 7 AM alert. Owners/Admins (Settings access) only. */
export async function saveBriefConfigAction(form: FormData) {
  const s = await session();
  if (!can(s.perms, "settings", "edit")) redirect("/brief");
  await saveBriefConfig({ on: form.get("on") === "on", at: String(form.get("at") ?? "") }, s.user.id);
  revalidatePath("/brief");
  redirect("/brief?saved=1");
}

/** Sends the brief to this person's phone now. */
export async function sendBriefTestAction() {
  const s = await session();
  await sendBrief(new Date(), { only: [s.user.id] });
  redirect("/brief?sent=1");
}
