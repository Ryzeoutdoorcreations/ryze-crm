"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAccess } from "@/lib/auth";
import { assertCustomer } from "@/lib/scope";
import { db } from "@/lib/db";
import { pushDealToArcsite } from "@/lib/arcsite";

/** Makes the ArcSite project for the customer's open deal now (normally done when the appointment is booked). */
export async function createArcsiteProjectAction(f: FormData) {
  const session = await requireAccess("quotes", "create");
  const customerId = String(f.get("customerId") ?? "");
  await assertCustomer(session, customerId);
  const opp = await db.opportunity.findFirst({ where: { customerId, stage: { isLost: false } }, orderBy: { updatedAt: "desc" } });
  let msg = "";
  if (!opp) msg = "This customer has no open deal.";
  else {
    const appt = await db.appointment.findFirst({ where: { opportunityId: opp.id, assignedToId: { not: null } }, orderBy: { startAt: "desc" }, select: { assignedToId: true } });
    try {
      const r = await pushDealToArcsite(opp.id, appt?.assignedToId ?? opp.ownerId ?? session.user.id);
      if ("skipped" in r && r.skipped) msg = `ArcSite project not created: ${r.skipped}`;
    } catch (e) { msg = (e as Error).message; }
  }
  revalidatePath(`/customers/${customerId}`);
  if (msg) redirect(`/customers/${customerId}?apptError=${encodeURIComponent(msg)}`);
}
