"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSession, requireAccess } from "@/lib/auth";
import { db } from "@/lib/db";
import { can } from "@/lib/permissions";
import { ownAppointment, ownOpportunity } from "@/lib/scope";
import { qualifyingFromForm, qualifyingLine } from "@/lib/qualify";
import { saveCheckin, snoozeCheckin, type NoSaleInput } from "@/lib/no-sale";
import { audit } from "@/lib/audit";
import { syncQualifyingNotes } from "@/lib/leads";
import { saveModCall } from "@/lib/mod-call";

/** Customer page › Debrief tab "Qualifying" card: edits the deal's timeline, budget, decision makers… (setters, office, the deal's rep). */
export async function saveQualifyingAction(formData: FormData) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!can(session.perms, "leads", "edit") && !can(session.perms, "scheduling", "edit")) redirect("/");
  const id = String(formData.get("opportunityId") ?? "");
  await ownOpportunity(session, id);
  const data = qualifyingFromForm(formData, { clear: true });
  const o = await db.opportunity.update({ where: { id }, data, select: { customerId: true } });
  const line = qualifyingLine(data);
  await db.activity.create({ data: { type: "note", body: `Qualifying updated${line ? `: ${line}` : " (cleared)"}`, customerId: o.customerId, opportunityId: id, userId: session.user.id } });
  await audit(session.user.id, "opportunity", id, "qualifying", data);
  await syncQualifyingNotes(id);
  revalidatePath(`/customers/${o.customerId}`); revalidatePath("/new-leads"); revalidatePath("/pipeline"); revalidatePath("/calendar");
  redirect(`/customers/${o.customerId}?tab=debrief&qualified=1#qualifying`);
}

/** The rep's check-in after a sales appointment ran: sold, or the no-sale questions. */
export async function saveCheckinAction(appointmentId: string, p: NoSaleInput) {
  const session = await requireAccess("scheduling", "edit");
  await ownAppointment(session, appointmentId, { running: true });
  try { await saveCheckin(appointmentId, p, session.user.id); }
  catch (e) { return { error: (e as Error).message }; }
  const a = await db.appointment.findUnique({ where: { id: appointmentId }, select: { customerId: true } });
  if (a) revalidatePath(`/customers/${a.customerId}`);
  revalidatePath("/"); revalidatePath("/reports"); revalidatePath("/schedule"); revalidatePath("/calendar");
  return { ok: true };
}

/** Closed with a MOD call? Yes + who, or No (src/lib/mod-call.ts). The deal's rep, or managers on the customer page. */
export async function saveModCallAction(opportunityId: string, used: boolean, byId: string | null) {
  const session = await getSession();
  if (!session) return { error: "Please sign in again." };
  if (!can(session.perms, "scheduling", "edit") && !can(session.perms, "leads", "edit")) return { error: "You can't change this." };
  await ownOpportunity(session, opportunityId);
  try {
    await saveModCall(opportunityId, used, byId, session.user.id);
  } catch (e) { return { error: (e as Error).message }; }
  const o = await db.opportunity.findUnique({ where: { id: opportunityId }, select: { customerId: true } });
  if (o) revalidatePath(`/customers/${o.customerId}`);
  revalidatePath("/"); revalidatePath("/reports");
  return { ok: true };
}

/** The one "remind me in 30 min" on the debrief pop-up (David 2026-12-16). */
export async function snoozeCheckinAction(appointmentId: string) {
  const session = await requireAccess("scheduling", "edit");
  await ownAppointment(session, appointmentId, { running: true });
  try { await snoozeCheckin(appointmentId); } catch (e) { return { error: (e as Error).message }; }
  return { ok: true };
}
