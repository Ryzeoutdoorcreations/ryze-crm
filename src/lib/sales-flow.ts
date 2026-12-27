import { onJobStage } from "./purchasing";
import { queueJobReview } from "./reviews";
import type { Prisma } from "@prisma/client";
/**
 * Moving deals and projects between stages, in one place, so a drag on the board and an automatic
 * trigger (quote sent, quote approved, deposit paid…) behave the same way: the stage changes, the
 * move is logged on the customer's timeline and in the audit log, and winning a deal creates its
 * project in the production pipeline.
 */
import { db } from "./db";
import { audit } from "./audit";

type Who = { userId?: string | null; reason?: string | null; note?: string };

export const salesStage = (key: string) => db.pipelineStage.findUniqueOrThrow({ where: { pipeline_key: { pipeline: "SALES", key } } });
export const productionStage = (key: string) => db.pipelineStage.findUniqueOrThrow({ where: { pipeline_key: { pipeline: "PRODUCTION", key } } });

/**
 * Moves a deal to a sales stage. With `forwardOnly`, a deal already further along stays where it is
 * (an automatic trigger never pulls a deal backwards). Returns the project when the deal was won.
 */
export async function moveDeal(opportunityId: string, stageId: string, who: Who = {}, forwardOnly = false) {
  const [opp, stage] = await Promise.all([
    db.opportunity.findUniqueOrThrow({ where: { id: opportunityId }, include: { stage: true } }),
    db.pipelineStage.findUniqueOrThrow({ where: { id: stageId } }),
  ]);
  if (stage.pipeline !== "SALES") throw new Error("Not a sales stage");
  if (opp.stageId === stageId) return null;
  // Closed deals only move by hand; automatic triggers skip them.
  if (forwardOnly) {
    if (opp.stage.isWon || opp.stage.isLost) return null;
    // Rehash sits last on the board but isn't further along than Follow-Up: a Rehash deal that gets approved, signed or
    // paid has to move on to Contract Pending, Deposit Pending… like any other.
    const at = opp.stage.key === "rehash" ? (await salesStage("follow_up")).order : opp.stage.order;
    if (at >= stage.order) return null;
  }
  const closing = stage.isWon || stage.isLost;
  await db.$transaction([
    db.opportunity.update({ where: { id: opportunityId }, data: {
      stageId, stageEnteredAt: new Date(), closedAt: closing ? new Date() : null,
      lostReason: stage.isLost ? who.reason || opp.lostReason : null } }),
    db.activity.create({ data: { type: "stage_change",
      body: `${opp.stage.name} → ${stage.name}${who.reason ? ` (${who.reason})` : ""}${who.note ? ` · ${who.note}` : ""}`,
      customerId: opp.customerId, opportunityId, userId: who.userId ?? null } }),
  ]);
  await audit(who.userId ?? null, "opportunity", opportunityId, "stage_change", { from: opp.stage.key, to: stage.key, auto: !!who.note });
  return stage.isWon ? createProjectFromDeal(opportunityId, who.userId ?? null) : null;
}

/** Same as moveDeal, by stage key. Used by automatic triggers, which only move deals forward. */
export async function advanceDeal(opportunityId: string | null | undefined, key: string, note: string, userId: string | null = null) {
  if (!opportunityId) return null;
  const stage = await salesStage(key);
  return moveDeal(opportunityId, stage.id, { userId, note }, true);
}

/**
 * Creates the production project for a won deal: customer, property, the approved quote and its
 * value carry over, and it starts in the first production stage (Scheduled By Rep). A "sold with" automation can start it
 * somewhere else instead (BBQ islands and pergolas go to To Order, src/lib/order-ahead.ts). Does nothing if the deal already has a project.
 */
export async function createProjectFromDeal(opportunityId: string, userId: string | null) {
  const existing = await db.job.findUnique({ where: { opportunityId }, include: { stage: true } });
  if (existing && !existing.stage?.isLost) return existing;
  const opp = await db.opportunity.findUniqueOrThrow({ where: { id: opportunityId },
    include: { quotes: { where: { status: { in: ["approved", "converted"] } }, orderBy: { approvedAt: "desc" }, take: 1 } } });
  const quote = opp.quotes[0] ?? null;
  // Loaded here, not at the top: order-ahead reaches back into this file through the gallery and projects code.
  const special = await import("./order-ahead").then((m) => m.startStageFor(quote?.id)).catch((e) => { console.error("sold-with automation", e); return null; });
  const stage = special?.stage ?? await productionStage("newly_sold");
  const why = special ? ` (${special.why}, order ahead)` : "";
  if (existing) {
    // The deal's project was cancelled (its contract voided) and the deal was won again: bring the project back with the new quote.
    const job = await db.job.update({ where: { id: existing.id }, data: { stageId: stage.id, stageEnteredAt: new Date(), quoteId: quote?.id ?? existing.quoteId,
      title: quote?.title || existing.title, contractValue: quote?.total ?? opp.value, startAt: null } });
    if (quote && quote.status === "approved") await db.quote.update({ where: { id: quote.id }, data: { status: "converted" } });
    await db.activity.create({ data: { type: "project_created", body: `Project #${job.number} reopened in ${stage.name}${why}`, customerId: opp.customerId, opportunityId, jobId: job.id, userId } });
    await audit(userId, "job", job.id, "reopen_from_deal", { opportunityId, quoteId: quote?.id ?? null });
    await import("./pergola").then((m) => m.linkPergolaJob(opportunityId, job.id)).catch((e) => console.error("pergola link", e));
    return job;
  }
  let job;
  try {
    job = await createJobNumbered({ title: quote?.title || opp.title, customerId: opp.customerId,
      propertyId: quote?.propertyId ?? opp.propertyId, quoteId: quote?.id ?? null, opportunityId,
      stageId: stage.id, contractValue: quote?.total ?? opp.value });
  } catch (e) {
    // The same payment can be reported twice at once (the pay page and the gateway): the other one made the project.
    const made = (e as { code?: string }).code === "P2002" ? await db.job.findUnique({ where: { opportunityId }, include: { stage: true } }) : null;
    if (made) return made;
    throw e;
  }
  if (quote && quote.status === "approved") await db.quote.update({ where: { id: quote.id }, data: { status: "converted" } });
  await db.activity.create({ data: { type: "project_created", body: `Project #${job.number} created in ${stage.name}${why}`, customerId: opp.customerId, opportunityId, jobId: job.id, userId } });
  await audit(userId, "job", job.id, "create_from_deal", { opportunityId, quoteId: quote?.id ?? null });
  // A pergola card (and its PO) made at contract signing belongs to this job now.
  await import("./pergola").then((m) => m.linkPergolaJob(opportunityId, job.id)).catch((e) => console.error("pergola link", e));
  return job;
}

/** Creates a job with the next number. Numbers continue after the highest one, including those imported from Jobber. */
export async function createJobNumbered(data: Omit<Prisma.JobUncheckedCreateInput, "number">) {
  for (let attempt = 0; ; attempt++) {
    const last = await db.job.aggregate({ _max: { number: true } });
    try {
      return await db.job.create({ data: { ...data, number: (last._max.number ?? 0) + 1 } });
    } catch (e) {
      // Two jobs created at the same moment can pick the same number; try the next one.
      if (attempt < 3 && (e as { code?: string }).code === "P2002") continue;
      throw e;
    }
  }
}

/** Moves a project to a production stage, logged like a deal move. */
export async function moveProject(jobId: string, stageId: string, who: Who = {}) {
  const [job, stage] = await Promise.all([
    db.job.findUniqueOrThrow({ where: { id: jobId }, include: { stage: true } }),
    db.pipelineStage.findUniqueOrThrow({ where: { id: stageId } }),
  ]);
  if (stage.pipeline !== "PRODUCTION") throw new Error("Not a production stage");
  if (job.stageId === stageId) return;
  await db.$transaction([
    db.job.update({ where: { id: jobId }, data: { stageId, stageEnteredAt: new Date(),
      completedAt: stage.key === "payment_pending" && !job.completedAt ? new Date() : job.completedAt } }),
    db.activity.create({ data: { type: "stage_change", jobId, customerId: job.customerId, userId: who.userId ?? null,
      body: `Project #${job.number}: ${job.stage?.name ?? "No stage"} → ${stage.name}${who.reason ? ` (${who.reason})` : ""}` } }),
    // The reason asked for On Hold / Cancelled also goes in the job's progress notes.
    ...(who.reason?.trim() ? [db.activity.create({ data: { type: "job_note", jobId, customerId: job.customerId, userId: who.userId ?? null,
      body: `Moved to ${stage.name}: ${who.reason.trim()}` } })] : []),
  ]);
  await audit(who.userId ?? null, "job", jobId, "stage_change", { from: job.stage?.key ?? null, to: stage.key });
  // Materials Pending drafts the job's purchase orders (src/lib/purchasing.ts). Never blocks the move.
  await onJobStage(jobId, stage.key, who.userId ?? null).catch((e) => console.error("purchase orders", e));
  // A finished job lines up its Google review request (NiceJob). Closed Out counts too when the job skipped Completed.
  if (stage.key === "payment_pending" || (stage.key === "closed_out" && !job.completedAt && !["repairs", "cancelled"].includes(job.stage?.key ?? "")))
    await queueJobReview(jobId, { userId: who.userId ?? null });
}
