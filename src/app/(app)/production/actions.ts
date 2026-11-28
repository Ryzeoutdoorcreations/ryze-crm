"use server";
import { revalidatePath } from "next/cache";
import { requireAccess } from "@/lib/auth";
import { moveProject } from "@/lib/sales-flow";

export async function moveJob(jobId: string, stageId: string, reason?: string) {
  const { user } = await requireAccess("production", "edit");
  await moveProject(jobId, stageId, { userId: user.id, reason });
  revalidatePath("/production");
}
