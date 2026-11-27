"use server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { audit } from "@/lib/audit";

export async function moveOpportunity(opportunityId: string, stageId: string, lostReason?: string) {
  const { user } = await requireAccess("pipeline", "edit");
  const [opp, stage] = await Promise.all([
    db.opportunity.findUniqueOrThrow({ where: { id: opportunityId }, include: { stage: true } }),
    db.pipelineStage.findUniqueOrThrow({ where: { id: stageId } }),
  ]);
  if (opp.stageId === stageId) return;
  if (stage.pipeline !== "SALES") throw new Error("Not a sales stage");
  const closing = stage.isWon || stage.isLost;
  await db.$transaction([
    db.opportunity.update({ where: { id: opportunityId }, data: {
      stageId, stageEnteredAt: new Date(), closedAt: closing ? new Date() : null,
      lostReason: stage.isLost ? lostReason || opp.lostReason : null } }),
    db.activity.create({ data: { type: "stage_change", body: `${opp.stage.name} → ${stage.name}${lostReason ? ` (${lostReason})` : ""}`,
      customerId: opp.customerId, opportunityId, userId: user.id } }),
  ]);
  await audit(user.id, "opportunity", opportunityId, "stage_change", { from: opp.stage.key, to: stage.key });
  revalidatePath("/pipeline");
}
