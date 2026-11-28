"use server";
import { revalidatePath } from "next/cache";
import { requireAccess } from "@/lib/auth";
import { moveDeal } from "@/lib/sales-flow";

export async function moveOpportunity(opportunityId: string, stageId: string, reason?: string) {
  const { user } = await requireAccess("pipeline", "edit");
  const project = await moveDeal(opportunityId, stageId, { userId: user.id, reason });
  revalidatePath("/pipeline");
  if (project) revalidatePath("/production");
}
