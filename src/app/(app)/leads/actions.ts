"use server";
import { addDay, eventKey, todayAz } from "@/lib/events";
import { audit } from "@/lib/audit";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAccess } from "@/lib/auth";
import { db } from "@/lib/db";
import { can, canConfirmAppointments, CONFIRM_STATUSES } from "@/lib/permissions";
import { customerScope, ownAppointment, ownOpportunity } from "@/lib/scope";
import { canChangeRep } from "@/lib/reps";
import { onMyWayMessage } from "@/lib/customer-messages";
import { activeRun, notePracticeCustomer } from "@/lib/tutorial-runs";
import { qualifyingFromForm } from "@/lib/qualify";
import { assignAppointmentRep, setAppointmentShadows, rescheduleAppointment, setAppointmentNotes, bookAppointment, createLead, logContact, markLeadLost, moveLeadByHand, setAppointmentStatus, setAppointmentStatusOrIssue, deleteAppointment, canDeleteAppointment, issueUnconfirmed, setCallOutcome, markBadData, sendLeadToSales, CONTACT_OUTCOMES, type ContactOutcome } from "@/lib/leads";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const refresh = () => { revalidatePath("/leads"); revalidatePath("/new-leads"); revalidatePath("/pipeline"); revalidatePath("/calendar"); revalidatePath("/schedule"); revalidatePath("/customers", "layout"); };

function leadFrom(f: FormData) {
  return { firstName: str(f, "firstName"), lastName: str(f, "lastName"), phone: str(f, "phone"), phone2: str(f, "phone2"), phone2Label: str(f, "phone2Label"), email: str(f, "email"), street: str(f, "street"),
    city: str(f, "city"), zip: str(f, "zip"), source: str(f, "source"), campaign: str(f, "campaign"), notes: str(f, "notes"),
    qualifying: qualifyingFromForm(f) };
}

const fmtAz = (d: Date) => d.toLocaleString("en-US", { timeZone: "America/Phoenix", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/**
 * Books the appointment filled in on a lead form, if a time was picked. Returns a line for the confirmation,
 * or an error line: the lead itself is already saved either way.
 */
async function bookFromLeadForm(f: FormData, opportunityId: string, session: Awaited<ReturnType<typeof requireAccess>>, practice = false) {
  const date = str(f, "apptDate"), time = str(f, "apptTime");
  if (!time) return {};
  if (!can(session.perms, "scheduling", "create")) return { error: "The lead is saved, but your role can't book appointments." };
  try {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("Pick a date.");
    const startAt = new Date(`${date}T${time}:00-07:00`);
    // Practice (training) appointments never go on a real rep's calendar.
    const appt = await bookAppointment({ opportunityId, repId: practice ? null : session.user.role.ownRecordsOnly ? session.user.id : str(f, "apptRepId"), startAt, minutes: Number(str(f, "apptMinutes")) || 90, notes: str(f, "apptNotes") || null }, session.user.id);
    return { booked: `${fmtAz(appt.startAt)}`, day: date };
  } catch (e) {
    return { error: `The lead is saved, but the appointment wasn't booked: ${(e as Error).message} ${session.user.role.ownRecordsOnly ? "You can book it from their customer page." : "You can book it from the Lead pipeline."}` };
  }
}

/**
 * Sales Reps booking a new lead (David 2026-12-05): a new lead becomes theirs (customer + deal). Someone already in RyzeOS who
 * isn't theirs stays with whoever has them: nothing is booked, and the rep is told to ask the office. Returns that message.
 */
async function claimForRep(session: Awaited<ReturnType<typeof requireAccess>>, res: { duplicate?: boolean; customer: { id: string }; opportunity: { id: string } }) {
  if (!session.user.role.ownRecordsOnly) return null;
  const me = session.user.id;
  if (res.duplicate) {
    const mine = await db.customer.count({ where: { id: res.customer.id, ...customerScope(session) } });
    return mine ? null : "This person is already in RyzeOS with another rep. Ask the office to book them.";
  }
  await db.customer.updateMany({ where: { id: res.customer.id, assignedToId: null }, data: { assignedToId: me } });
  await db.opportunity.updateMany({ where: { id: res.opportunity.id, ownerId: null }, data: { ownerId: me } });
  return null;
}

/** Training: a form sent from practice mode, by someone whose walkthrough is running, makes a practice (test) customer. */
async function practiceRun(f: FormData, userId: string) {
  return str(f, "practice") === "1" ? activeRun(userId) : null;
}

export async function addLead(formData: FormData) {
  const session = await requireAccess("leads", "create");
  const practice = await practiceRun(formData, session.user.id);
  if (practice) {
    let res;
    try { res = await createLead(leadFrom(formData), session.user.id, { practice: true }); }
    catch (e) { redirect(`/leads?practice=1&error=${encodeURIComponent((e as Error).message)}`); }
    await notePracticeCustomer(practice.id, res.customer.id);
    const appt = await bookFromLeadForm(formData, res.opportunity.id, session, true);
    const q = new URLSearchParams({ practice: "1", added: "new", name: res.customer.displayName });
    if (appt.booked) q.set("booked", appt.booked);
    if (appt.error) q.set("error", appt.error);
    redirect(`/leads?${q}`);
  }
  // Events leads: which event, and the brand ambassador who booked it (gets the ran / sold bonus).
  let ev: { id: string; name: string; startDay: string } | null = null;
  if (str(formData, "eventId") === NEW_EVENT) {
    try { ev = await eventFromLeadForm(formData, session); }
    catch (e) { redirect(`/leads?error=${encodeURIComponent((e as Error).message)}`); }
  } else if (str(formData, "eventId")) ev = await db.event.findUnique({ where: { id: str(formData, "eventId") }, select: { id: true, name: true, startDay: true } });
  if (ev && ev.startDay > todayAz()) redirect(`/leads?error=${encodeURIComponent(`${ev.name} hasn't happened yet, so a lead can't come from it. Pick the event they signed up at.`)}`);
  const credit = await eventCredit(formData);
  const lead = leadFrom(formData);
  let res;
  try { res = await createLead(ev ? { ...lead, campaign: ev.name } : lead, session.user.id); }
  catch (e) { redirect(`/leads?error=${encodeURIComponent((e as Error).message)}`); }
  const taken = await claimForRep(session, res);
  if (taken) redirect(`/leads?error=${encodeURIComponent(taken)}`);
  if (!res.duplicate && (ev || credit.workerId)) {
    await db.opportunity.update({ where: { id: res.opportunity.id }, data: { eventId: ev?.id ?? null, eventWorkerId: credit.workerId, eventWorker2Id: credit.workerId2, setterId: credit.workerId ?? undefined } });
    revalidatePath("/events", "layout");
  }
  const appt = await bookFromLeadForm(formData, res.opportunity.id, session);
  refresh();
  const q = new URLSearchParams({ added: res.duplicate ? "existing" : "new", name: res.customer.displayName });
  if (appt.booked) q.set("booked", appt.booked);
  if (appt.error) q.set("error", appt.error);
  redirect(`/leads?${q}`);
}

/** The "+ Add an event" choice in the Which event? list on Book New Lead. */
const NEW_EVENT = "__new";

/**
 * "+ Add an event" on Book New Lead (Ron, 2026-12-09: the office needs to add an event that isn't listed yet, right on the form).
 * Makes a one-day event with just a name, the day and where it is; the rest can be filled in on the Events page.
 * Leads only come from events that have happened, so the day is today or up to 60 days back, never ahead.
 * Picking a name that's already on the list for that day uses that event instead of making a second one.
 */
async function eventFromLeadForm(f: FormData, session: Awaited<ReturnType<typeof requireAccess>>) {
  if (!can(session.perms, "events", "create") && !can(session.perms, "leads")) throw new Error("Your role can't add events. Pick one from the list, or ask the office to add it.");
  const name = str(f, "newEventName"), today = todayAz(), day = str(f, "newEventDay") || today, where = str(f, "newEventWhere");
  if (!name) throw new Error("Type the new event's name.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error("Pick the day of the new event.");
  if (day > today) throw new Error("A lead can only come from an event that has happened, so the new event's day can't be in the future.");
  if (day < addDay(today, -60)) throw new Error("That day is more than 60 days ago. Add older events on the Events page.");
  const same = (await db.event.findMany({ where: { startDay: { lte: day }, endDay: { gte: day }, status: { not: "cancelled" } }, select: { id: true, name: true, startDay: true } }))
    .find((e) => eventKey(e.name) === eventKey(name));
  if (same) return same;
  const ev = await db.event.create({ data: { name, startDay: day, endDay: day, status: "confirmed", venue: where || null, notes: "Added from Book New Lead.", createdById: session.user.id }, select: { id: true, name: true, startDay: true } });
  await audit(session.user.id, "event", ev.id, "create", { name, by: "Book New Lead" });
  revalidatePath("/events", "layout");
  return ev;
}

/** The brand ambassador(s) credited on an events lead: "workerId", plus "workerId2" when two teamed up (David 2026-12-09, bonus split 50/50). */
async function eventCredit(formData: FormData) {
  const ids = [...new Set([str(formData, "workerId"), str(formData, "workerId2")].filter(Boolean))];
  const staff = ids.length ? await db.eventStaff.findMany({ where: { userId: { in: ids } }, select: { userId: true } }) : [];
  const [first, second] = ids.filter((id) => staff.some((s) => s.userId === id));
  return { workerId: first ?? null, workerId2: second ?? null };
}

/**
 * Event tablet: same lead, then straight back to an empty form for the next person.
 * The lead is tied to the event, and credited to the brand ambassador who booked it (David, 2026-11-29: they get the ran or sold bonus).
 */
export async function addEventLead(formData: FormData) {
  const session = await requireAccess("leads", "create");
  const practice = await practiceRun(formData, session.user.id);
  if (practice) {
    let res;
    try { res = await createLead({ ...leadFrom(formData), campaign: "Practice event", source: "Events" }, session.user.id, { practice: true }); }
    catch (e) { redirect(`/leads/event?practice=1&error=${encodeURIComponent((e as Error).message)}`); }
    await notePracticeCustomer(practice.id, res.customer.id);
    const appt = await bookFromLeadForm(formData, res.opportunity.id, session, true);
    const q = new URLSearchParams({ practice: "1", saved: res.customer.displayName });
    if (appt.booked) q.set("booked", appt.booked);
    if (appt.error) q.set("error", appt.error);
    redirect(`/leads/event?${q}`);
  }
  const eventId = str(formData, "eventId");
  const ev = eventId ? await db.event.findUnique({ where: { id: eventId }, select: { id: true, name: true, startDay: true } }) : null;
  if (ev && ev.startDay > todayAz()) redirect(`/leads/event?error=${encodeURIComponent(`${ev.name} hasn't happened yet, so a lead can't come from it. Pick the event they signed up at.`)}`);
  const event = ev?.name ?? str(formData, "campaign");
  const credit = await eventCredit(formData);
  // Keep the event and both ambassadors picked for the next sign-up at the booth.
  const keep = { ...(ev ? { eventId: ev.id } : { event }), ...(credit.workerId ? { workerId: credit.workerId } : {}), ...(credit.workerId2 ? { workerId2: credit.workerId2 } : {}) };
  let res;
  try { res = await createLead({ ...leadFrom(formData), campaign: event, source: "Events" }, session.user.id); }
  catch (e) { redirect(`/leads/event?${new URLSearchParams({ ...keep, error: (e as Error).message })}`); }
  const taken = await claimForRep(session, res);
  if (taken) redirect(`/leads/event?${new URLSearchParams({ ...keep, error: taken })}`);
  // A brand-new deal gets the event and the credit. An existing customer's open deal keeps whoever it already had.
  if (!res.duplicate) await db.opportunity.update({ where: { id: res.opportunity.id }, data: { eventId: ev?.id ?? null, eventWorkerId: credit.workerId, eventWorker2Id: credit.workerId2, setterId: credit.workerId ?? undefined } });
  const appt = await bookFromLeadForm(formData, res.opportunity.id, session);
  refresh();
  revalidatePath("/events", "layout");
  const q = new URLSearchParams({ ...keep, saved: res.customer.displayName, ...(res.duplicate ? { dup: "1" } : {}) });
  if (appt.booked) q.set("booked", appt.booked);
  if (appt.error) q.set("error", appt.error);
  redirect(`/leads/event?${q}`);
}

export async function logContactAction(formData: FormData) {
  const { user } = await requireAccess("leads", "edit");
  const outcome = str(formData, "outcome") as ContactOutcome;
  if (!(outcome in CONTACT_OUTCOMES)) throw new Error("Unknown outcome");
  await logContact(str(formData, "opportunityId"), outcome, str(formData, "note") || null, user.id);
  refresh();
}

/** Lead pipeline board: a call or text made outside RyzeOS, logged by hand. Counts as a try (and moves the card like the list's buttons). */
export async function logTryAction(opportunityId: string, outcome: string) {
  const { user } = await requireAccess("leads", "edit");
  if (!(outcome in CONTACT_OUTCOMES)) throw new Error("Unknown outcome");
  await logContact(opportunityId, outcome as ContactOutcome, null, user.id);
  refresh();
}

/** After tapping 📞 Call: how it went. Fills in the try the tap logged (src/lib/leads.ts). */
export async function callOutcomeAction(opportunityId: string, outcome: string) {
  const { user } = await requireAccess("leads", "edit");
  if (outcome === "bad_data") { await markBadData(opportunityId, user.id); refresh(); return; }
  if (!(outcome in CONTACT_OUTCOMES)) throw new Error("Unknown outcome");
  await setCallOutcome(opportunityId, outcome as ContactOutcome, user.id);
  refresh();
}

export async function lostAction(formData: FormData) {
  const { user } = await requireAccess("leads", "edit");
  await markLeadLost(str(formData, "opportunityId"), str(formData, "reason"), user.id);
  refresh();
}

export async function bookAction(formData: FormData) {
  const session = await requireAccess("scheduling", "create");
  const { user } = session;
  await ownOpportunity(session, str(formData, "opportunityId"));
  const date = str(formData, "date"), time = str(formData, "time");
  const back = str(formData, "back") || "/leads";
  try {
    if (!date || !time) throw new Error("Pick a date and time.");
    // Arizona has no daylight saving time, so its offset is always -07:00.
    // Sales Reps book their own appointments only; picking the rep is the office's job (David 2026-12-05).
    await bookAppointment({ opportunityId: str(formData, "opportunityId"), repId: session.user.role.ownRecordsOnly ? user.id : str(formData, "repId"), startAt: new Date(`${date}T${time}:00-07:00`),
      minutes: Number(str(formData, "minutes")) || 90, notes: str(formData, "notes") || null }, user.id);
  } catch (e) {
    redirect(`${back}${back.includes("?") ? "&" : "?"}error=${encodeURIComponent((e as Error).message)}`);
  }
  refresh();
  redirect(session.user.role.ownRecordsOnly ? `/schedule?day=${date}` : `/calendar?day=${date}`);
}

export async function appointmentStatusAction(formData: FormData) {
  const session = await requireAccess("scheduling", "edit");
  const { user } = session;
  if (CONFIRM_STATUSES.includes(str(formData, "status")) && !canConfirmAppointments(session.perms, user.role.key)) throw new Error(NO_CONFIRM);
  await ownAppointment(session, str(formData, "appointmentId"), { running: true });
  await setAppointmentStatusOrIssue(str(formData, "appointmentId"), str(formData, "status"), user.id);
  refresh();
}

export async function assignRepAction(_prev: { error?: string; ok?: boolean } | null, formData: FormData) {
  const session = await requireAccess("scheduling", "edit");
  const { user } = session;
  // Reassigning appointments is for the people who run the schedule, not for reps limited to their own.
  if (session.user.role.ownRecordsOnly) return { error: "Ask the office to change the rep." };
  try { await assignAppointmentRep(str(formData, "appointmentId"), str(formData, "repId") || null, user.id); }
  catch (e) { return { error: (e as Error).message }; }
  refresh();
  return { ok: true };
}

/** "Change rep" on the customer page's appointment card: owners, admins, sales managers and the office only. */
export async function changeRepAction(appointmentId: string, repId: string | null) {
  const session = await requireAccess("scheduling", "edit");
  if (!canChangeRep(session.user.role.key)) return { error: "Only owners, admins, managers and the office can change the rep." };
  try { await assignAppointmentRep(appointmentId, repId || null, session.user.id); }
  catch (e) { return { error: (e as Error).message }; }
  refresh();
  return { ok: true };
}

/** Sets the reps shadowing an appointment. Office / managers only, like changing the rep. */
export async function setShadowsAction(appointmentId: string, shadowIds: string[]) {
  const session = await requireAccess("scheduling", "edit");
  if (session.user.role.ownRecordsOnly) return { error: "Ask the office to change who's shadowing." };
  try { await setAppointmentShadows(appointmentId, shadowIds, session.user.id); }
  catch (e) { return { error: (e as Error).message }; }
  refresh();
  return { ok: true };
}

/** Drag and drop on the calendar. `repId`: undefined keeps the rep, "none" clears it. */
export async function moveAppointmentAction(appointmentId: string, startIso: string, repId?: string) {
  const session = await requireAccess("scheduling", "edit");
  await ownAppointment(session, appointmentId, { running: true });
  if (session.user.role.ownRecordsOnly && repId !== undefined) return { error: "Ask the office to change the rep." };
  try {
    const start = new Date(startIso);
    if (Number.isNaN(start.getTime())) throw new Error("Bad time");
    await rescheduleAppointment(appointmentId, start, repId === undefined ? undefined : repId === "none" ? null : repId, session.user.id);
  } catch (e) { return { error: (e as Error).message }; }
  refresh();
  return { ok: true };
}

/** Edit an appointment from the customer's page: day, time, length, rep and notes. */
export async function updateAppointmentAction(formData: FormData) {
  const session = await requireAccess("scheduling", "edit");
  const id = str(formData, "appointmentId"), back = str(formData, "back") || "/schedule";
  await ownAppointment(session, id, { running: true });
  const date = str(formData, "date"), time = str(formData, "time");
  const sep = back.includes("?") ? "&" : "?";
  try {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) throw new Error("Pick a date and time.");
    const rep = session.user.role.ownRecordsOnly || !formData.has("repId") ? undefined : str(formData, "repId") || null;
    await rescheduleAppointment(id, new Date(`${date}T${time}:00-07:00`), rep, session.user.id,
      { minutes: Number(str(formData, "minutes")) || undefined, notes: formData.has("notes") ? str(formData, "notes") || null : undefined });
  } catch (e) {
    redirect(`${back}${sep}apptError=${encodeURIComponent((e as Error).message)}`);
  }
  refresh();
  redirect(`${back}${sep}apptSaved=1`);
}

/** Customer page appointment card: ✏️ Edit notes. Saves only the notes, so nothing else about the appointment changes. */
export async function updateAppointmentNotesAction(formData: FormData) {
  const session = await requireAccess("scheduling", "edit");
  const id = str(formData, "appointmentId"), back = str(formData, "back") || "/schedule";
  await ownAppointment(session, id, { running: true });
  const sep = back.includes("?") ? "&" : "?";
  await setAppointmentNotes(id, str(formData, "notes") || null, session.user.id);
  refresh();
  redirect(`${back}${sep}apptSaved=1#appointments`);
}

/** 🗑 Delete appointment on the customer page (David 2026-12-16): Owner/Admin, the customer stays. */
export async function deleteAppointmentAction(formData: FormData) {
  const session = await requireAccess("scheduling", "edit");
  const id = str(formData, "appointmentId");
  if (!canDeleteAppointment(session.user.role.key)) throw new Error("Only the Owner or an Admin can delete an appointment.");
  const a = await deleteAppointment(id, session.user.id);
  refresh();
  redirect(`/customers/${a.customerId}?apptDeleted=1#appointments`);
}

/** Lead pipeline board: a card dragged to Attempting, Follow up or Not interested. Booked opens the booking form instead. */
export async function moveLeadAction(opportunityId: string, to: string, reason?: string) {
  const session = await requireAccess("leads", "edit");
  if (!["attempting", "follow_up", "booked", "lost"].includes(to)) throw new Error("Leads can only be moved to Attempting, Follow up, Booked or Not interested.");
  const opp = await db.opportunity.findUniqueOrThrow({ where: { id: opportunityId }, select: { stage: { select: { key: true } } } });
  const working = ["new_lead", "contact_attempted"].includes(opp.stage.key);
  // A lead still being worked: the move logs the call, like the buttons in the list.
  if (working && to === "attempting") await logContact(opportunityId, "no_answer", null, session.user.id);
  else if (working && to === "follow_up") await logContact(opportunityId, "talked", null, session.user.id);
  else if (working && to === "lost") await markLeadLost(opportunityId, reason ?? "", session.user.id);
  else {
    // Out of Booked or Confirmed (changes the appointment), or reopening a Not interested lead.
    if (["appt_scheduled", "appt_confirmed"].includes(opp.stage.key) && !can(session.perms, "scheduling", "edit")) throw new Error("Your role can't change appointments.");
    await moveLeadByHand(opportunityId, to as "attempting" | "follow_up" | "booked" | "lost", session.user.id, reason);
  }
  refresh();
}

/** Lead pipeline: send a lead a rep is already working straight to the Sales pipeline, at the stage picked, optionally with a rep. */
export async function sendLeadToSalesAction(opportunityId: string, stageKey: string, repId: string | null) {
  const session = await requireAccess("pipeline", "edit");
  if (!can(session.perms, "leads", "edit")) throw new Error("Your role can't move leads.");
  await ownOpportunity(session, opportunityId);
  await sendLeadToSales(opportunityId, stageKey, repId || null, session.user.id);
  refresh();
}

const NO_CONFIRM = "Only the office confirms appointments with the customer. The events team books them; they stay Booked until the office confirms.";

/** Lead pipeline: office staff confirmed the appointment with the customer. The deal moves to Appointment Confirmed (Sales pipeline, ready for a rep). */
export async function confirmLeadAction(appointmentId: string) {
  const session = await requireAccess("scheduling", "edit");
  if (!canConfirmAppointments(session.perms, session.user.role.key)) throw new Error(NO_CONFIRM);
  await ownAppointment(session, appointmentId, { running: true });
  await setAppointmentStatus(appointmentId, "confirmed", session.user.id);
  refresh();
}

/** Lead pipeline: the customer never confirmed, but the rep is still going ("Unconfirmed issued"). Goes to the Sales pipeline like Confirmed, tagged. */
export async function issueUnconfirmedLeadAction(appointmentId: string) {
  const session = await requireAccess("scheduling", "edit");
  if (!canConfirmAppointments(session.perms, session.user.role.key)) throw new Error(NO_CONFIRM);
  await ownAppointment(session, appointmentId, { running: true });
  await issueUnconfirmed(appointmentId, session.user.id);
  refresh();
}

/** "On my way": tells the customer the rep is coming, with an ETA. Only the assigned rep (or someone who runs the schedule). */
export async function onMyWayAction(appointmentId: string, minutes: number, again: boolean) {
  const session = await requireAccess("scheduling", "edit");
  await ownAppointment(session, appointmentId, { running: true });
  const r = await onMyWayMessage(appointmentId, minutes, session.user.id, again);
  if (r.ok) refresh();
  return r;
}
