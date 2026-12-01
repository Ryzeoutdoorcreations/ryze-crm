"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAccess } from "@/lib/auth";
import { assertCustomer } from "@/lib/scope";
import { db } from "@/lib/db";
import { pushDealToArcsite, syncProject } from "@/lib/arcsite";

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

/** Pulls every drawing in one of this customer's ArcSite projects now (normally the ArcSite webhook does this on save). */
export async function pullArcsiteProjectAction(f: FormData) {
  const session = await requireAccess("quotes", "create");
  const customerId = String(f.get("customerId") ?? "");
  const projectId = String(f.get("projectId") ?? "");
  await assertCustomer(session, customerId);
  const owns = projectId ? await db.customer.findFirst({ where: { id: customerId, OR: [{ opportunities: { some: { arcsiteProjectId: projectId } } }, { quotes: { some: { arcsiteProjectId: projectId } } }] }, select: { id: true } }) : null;
  let msg = "";
  let quoteId: string | null = null;
  if (!owns) msg = "That ArcSite project isn't linked to this customer.";
  else {
    try {
      const res = await syncProject(projectId);
      const done = res.find((r) => "quoteId" in r && r.quoteId) as { quoteId?: string } | undefined;
      quoteId = done?.quoteId ?? null;
      if (!quoteId) msg = res.map((r) => ("skipped" in r ? r.skipped : "")).filter(Boolean)[0] ?? "Nothing to pull yet.";
    } catch (e) { msg = (e as Error).message; }
  }
  revalidatePath(`/customers/${customerId}`);
  if (quoteId) redirect(`/quotes/${quoteId}`);
  redirect(`/customers/${customerId}?apptError=${encodeURIComponent(msg)}`);
}
