"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireCommandCenter } from "@/lib/command-center/access";
import { freezeWeek, lastSnapshotTime } from "@/lib/apex/snapshot";

/** Freeze last Tuesday's 5 PM scorecard now, if the scheduled run hasn't (it never overwrites a frozen week). */
export async function freezeNowAction() {
  const { user } = await requireCommandCenter();
  const r = await freezeWeek(lastSnapshotTime(), user.id);
  revalidatePath("/command-center/apex");
  redirect(`/command-center/apex?frozen=${r.already ? "already" : r.created}`);
}
