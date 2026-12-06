/**
 * A sales appointment for a customer already in RyzeOS: books it on their open deal, or starts a new deal.
 * Shared by the Calendar's + button and Onyx, so both check, save and notify the same way.
 */
import { db } from "./db";
import { customerScope } from "./scope";
import { bookAppointment, leadSourceId } from "./leads";
import { salesStage } from "./sales-flow";
import { audit } from "./audit";
import { PROPERTY_ORDER } from "./properties";

type Who = { user: { id: string; role: { ownRecordsOnly: boolean } } };

export async function bookForCustomer(session: Who, p: { customerId: string; startAt: Date; minutes?: number; repId?: string | null; notes?: string | null; source?: string | null; from?: string }) {
  const c = await db.customer.findFirst({ where: { id: p.customerId, AND: [customerScope(session)] }, include: { properties: { take: 1, orderBy: PROPERTY_ORDER } } });
  if (!c) throw new Error("You can't book for that customer.");
  let opp = await db.opportunity.findFirst({ where: { customerId: c.id, stage: { isWon: false, isLost: false } }, orderBy: { updatedAt: "desc" } });
  if (!opp) {
    // Every new deal needs a lead source (CFO review, 2026-12-04): the customer's, or one picked on the form.
    const picked = await leadSourceId(p.source);
    const sourceId = picked ?? c.leadSourceId;
    if (!sourceId) throw new Error("Pick a lead source: this customer doesn't have one yet.");
    if (!c.leadSourceId) await db.customer.update({ where: { id: c.id }, data: { leadSourceId: sourceId } });
    const stage = await salesStage("new_lead");
    opp = await db.opportunity.create({ data: { title: `${c.displayName} project`, customerId: c.id, propertyId: c.properties[0]?.id ?? null, stageId: stage.id, leadSourceId: sourceId } });
    await db.activity.create({ data: { type: "lead_created", body: `New deal started from ${p.from ?? "the Calendar"} (existing customer)`, customerId: c.id, opportunityId: opp.id, userId: session.user.id } });
    await audit(session.user.id, "opportunity", opp.id, "lead_created", { from: p.from ?? "calendar" });
  }
  else if (!opp.leadSourceId && p.source) await db.opportunity.update({ where: { id: opp.id }, data: { leadSourceId: await leadSourceId(p.source) } });
  // Sales Reps book themselves only; picking the rep is the office's job (David 2026-12-05).
  const appt = await bookAppointment({ opportunityId: opp.id, repId: session.user.role.ownRecordsOnly ? session.user.id : p.repId || null, startAt: p.startAt,
    minutes: p.minutes || 90, notes: p.notes || null }, session.user.id);
  return { appointment: appt, customer: c };
}
