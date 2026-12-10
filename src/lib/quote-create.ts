import "server-only";
import { db } from "./db";
import { audit } from "./audit";
import { getSetting } from "./settings";
import { PROPERTY_ORDER } from "./properties";
import { markRanFromQuote } from "./leads";

/**
 * Makes a new draft quote for a customer (Option A, no lines), on their open deal; a customer with no open deal gets one
 * at Appointment Ran. Used by "New quote" and by linking a Ryze Design Tool pergola to a client.
 */
export async function createDraftQuote(userId: string, customerId: string, title?: string | null) {
  const customer = await db.customer.findUniqueOrThrow({ where: { id: customerId }, include: { properties: { take: 1, orderBy: PROPERTY_ORDER },
    opportunities: { where: { stage: { isWon: false, isLost: false } }, orderBy: { updatedAt: "desc" }, take: 1 } } });
  const last = await db.quote.aggregate({ _max: { number: true } });
  const expiryDays = await getSetting("quotes.expiryDays");
  const name = title || `${customer.displayName} project`;
  let opportunityId = customer.opportunities[0]?.id;
  if (!opportunityId) {
    const stage = await db.pipelineStage.findUniqueOrThrow({ where: { pipeline_key: { pipeline: "SALES", key: "appt_ran" } } });
    const opp = await db.opportunity.create({ data: { title: name, customerId, propertyId: customer.properties[0]?.id, stageId: stage.id,
      ownerId: userId, leadSourceId: customer.leadSourceId } });
    await db.activity.create({ data: { type: "stage_change", body: `New deal at ${stage.name} (quote started)`, customerId, opportunityId: opp.id, userId } });
    opportunityId = opp.id;
  }
  const q = await db.quote.create({ data: {
    number: (last._max.number ?? 0) + 1, title: name, status: "draft",
    customerId, propertyId: customer.properties[0]?.id, opportunityId, createdById: userId,
    expiresAt: new Date(Date.now() + expiryDays * 86_400_000), options: { create: { name: "Option A", order: 0 } } } });
  await audit(userId, "quote", q.id, "create", { number: q.number });
  // A quote made for the customer means their appointment ran (David, 2026-12-09).
  await markRanFromQuote(q, userId);
  return q;
}
