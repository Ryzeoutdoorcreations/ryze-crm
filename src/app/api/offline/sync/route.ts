/**
 * Saves made on a phone (often with no signal, sent later by src/lib/offline/sync.ts): notes, job notes,
 * appointment Ran/No-show/etc., the MOD call answer, crew checklist ticks and site drawing saves. Each carries an id from the phone;
 * a second send of the same id (the answer got lost on a weak signal) is skipped instead of saved twice.
 * Photos and videos go to /api/photos as usual.
 */
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { can, canConfirmAppointments, CONFIRM_STATUSES } from "@/lib/permissions";
import { audit } from "@/lib/audit";
import { assertCustomer, ownAppointment, ownJob, ownOpportunity } from "@/lib/scope";
import { setAppointmentStatusOrIssue, STATUS_WORDS } from "@/lib/leads";
import { saveModCall } from "@/lib/mod-call";
import { setStep } from "@/lib/projects";
import { autoSendUpdates } from "@/lib/customer-updates";
import { cleanDrawing } from "@/lib/site-drawing";
import { startAppointment, StartError, startVia } from "@/lib/appointment-start";
import { syncDrawingQuote } from "@/lib/site-drawings";

const WEEK = 7 * 86_400_000;
const text = (v: unknown, max = 8000) => (typeof v === "string" ? v.trim().slice(0, max) : "");

class Refused extends Error { constructor(msg: string, public status = 400) { super(msg); } }

export async function POST(req: Request) {
  const s = await getSession();
  if (!s) return Response.json({ error: "Sign in again to upload." }, { status: 401 });
  const body = await req.json().catch(() => null) as { id?: unknown; kind?: unknown; payload?: Record<string, unknown>; at?: unknown } | null;
  const id = text(body?.id, 80), kind = text(body?.kind, 30), p = body?.payload ?? {};
  if (!id || !kind) return Response.json({ error: "Nothing to save." }, { status: 400 });
  // When it was written on the phone (kept for notes, so the timeline shows the real time); never in the future.
  const atMs = Number(body?.at);
  const at = Number.isFinite(atMs) && atMs > Date.now() - WEEK && atMs <= Date.now() ? new Date(atMs) : new Date();

  if (await db.offlineReceipt.findUnique({ where: { id }, select: { id: true } })) return Response.json({ ok: true, duplicate: true });
  const need = (module: Parameters<typeof can>[1], action: Parameters<typeof can>[2]) => {
    if (!can(s.perms, module, action)) throw new Refused("You don't have access to save this anymore.", 403);
  };

  try {
    let out: Record<string, unknown> = {};
    if (kind === "note") {
      need("customers", "edit");
      const customerId = text(p.customerId, 40), note = text(p.body);
      if (!note) throw new Refused("The note was empty.");
      await assertCustomer(s, customerId);
      const a = await db.activity.create({ data: { type: "note", body: note, customerId, userId: s.user.id, occurredAt: at } });
      await audit(s.user.id, "activity", a.id, "create", { customerId, offline: true });
      revalidatePath(`/customers/${customerId}`);
    } else if (kind === "job_note") {
      need("production", "edit");
      const jobId = text(p.jobId, 40), note = text(p.body);
      if (!note) throw new Refused("The note was empty.");
      await ownJob(s, jobId);
      const job = await db.job.findUnique({ where: { id: jobId }, select: { customerId: true } });
      if (!job) throw new Refused("That job was deleted.", 404);
      const a = await db.activity.create({ data: { type: "job_note", body: note, jobId, customerId: job.customerId, userId: s.user.id, occurredAt: at } });
      await audit(s.user.id, "activity", a.id, "create", { jobId, offline: true });
      revalidatePath(`/jobs/${jobId}`); revalidatePath(`/customers/${job.customerId}`);
    } else if (kind === "appt_status") {
      need("scheduling", "edit");
      const appointmentId = text(p.appointmentId, 40), status = text(p.status, 20);
      if (!(status in STATUS_WORDS)) throw new Refused("Unknown status.");
      if (CONFIRM_STATUSES.includes(status) && !canConfirmAppointments(s.perms, s.user.role.key)) throw new Refused("Only the office confirms appointments.", 403);
      await ownAppointment(s, appointmentId, { running: true });
      if (!(await db.appointment.count({ where: { id: appointmentId } }))) throw new Refused("That appointment was deleted.", 404);
      await setAppointmentStatusOrIssue(appointmentId, status, s.user.id);
      for (const path of ["/leads", "/new-leads", "/pipeline", "/calendar", "/schedule"]) revalidatePath(path);
      revalidatePath("/customers", "layout");
    } else if (kind === "appt_start") {
      need("scheduling", "edit");
      const appointmentId = text(p.appointmentId, 40);
      // Sent right away: the server's clock, so a phone set to the wrong time can't change it. Saved with no signal and
      // uploaded later: when it was tapped on the phone, marked as such for managers.
      const late = Date.now() - at.getTime() > 120_000;
      const pos = typeof p.lat === "number" && typeof p.lng === "number" ? { lat: p.lat, lng: p.lng } : null;
      try { out = { ...(await startAppointment(appointmentId, s.user.id, late ? at : new Date(), late, pos, startVia(p.via))) }; }
      catch (e) { if (e instanceof StartError) throw new Refused(e.message); throw e; }
      for (const path of ["/schedule", "/calendar", "/reports"]) revalidatePath(path);
      revalidatePath("/customers", "layout");
    } else if (kind === "mod_call") {
      // Closed with a MOD call? Yes + who, or No (src/lib/mod-call.ts). The deal's rep, or managers on the customer page.
      if (!can(s.perms, "scheduling", "edit")) need("leads", "edit");
      const opportunityId = text(p.opportunityId, 40);
      if (typeof p.used !== "boolean") throw new Refused("Did you close it with a MOD call?");
      await ownOpportunity(s, opportunityId);
      const o = await db.opportunity.findUnique({ where: { id: opportunityId }, select: { customerId: true } });
      if (!o) throw new Refused("That deal was deleted.", 404);
      await saveModCall(opportunityId, p.used, text(p.byId, 40) || null, s.user.id);
      revalidatePath(`/customers/${o.customerId}`); revalidatePath("/"); revalidatePath("/reports");
    } else if (kind === "step") {
      const jobId = text(p.jobId, 40), stepId = text(p.stepId, 40), done = p.done === true;
      const moved = await setStep(s, jobId, stepId, done);
      if (done) await autoSendUpdates(jobId, s.user.id);
      for (const path of [`/jobs/${jobId}`, "/crew", "/projects", "/production", "/jobs"]) revalidatePath(path);
      out = { moved };
    } else if (kind === "drawing") {
      need("quotes", "create");
      const drawingId = text(p.drawingId, 40);
      const d = await db.siteDrawing.findUnique({ where: { id: drawingId }, select: { customerId: true, data: true } });
      if (!d) throw new Refused("That drawing was deleted.", 404);
      await assertCustomer(s, d.customerId);
      await db.siteDrawing.update({ where: { id: drawingId }, data: { name: text(p.name, 80) || "Design", data: cleanDrawing(p.data), updatedById: s.user.id } });
      // its draft quote follows the edit, the same as a save with signal
      await syncDrawingQuote(drawingId, d.data, s.user.id).then((n) => { if (n !== null) revalidatePath("/quotes", "layout"); })
        .catch((e) => console.error(`[offline drawing ${drawingId}] quote sync failed`, e));
      revalidatePath(`/drawings/${drawingId}`);
    } else {
      throw new Refused("This app is out of date. Close and reopen it.");
    }
    await db.offlineReceipt.create({ data: { id, userId: s.user.id, kind } }).catch(() => {}); // a twin send got there first
    return Response.json({ ok: true, ...out });
  } catch (e) {
    const digest = String((e as { digest?: unknown }).digest ?? "");
    if (digest.includes("404")) return Response.json({ error: "It's not there anymore, or you no longer have access." }, { status: 404 });
    if (e instanceof Refused) return Response.json({ error: e.message }, { status: e.status });
    console.error("offline sync", kind, e);
    // a database hiccup: the phone keeps it and tries again in a bit
    if (String((e as Error).name ?? "").startsWith("Prisma")) return Response.json({ error: "The server was busy. It will try again." }, { status: 503 });
    // the step and other checks throw plain messages meant for people
    return Response.json({ error: (e as Error).message || "Didn't save." }, { status: 400 });
  }
}
