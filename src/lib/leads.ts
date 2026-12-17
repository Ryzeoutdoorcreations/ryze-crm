/**
 * Leads and appointments: the front of the sales pipeline.
 *   new lead (form, event tablet, website/Meta/Google via the lead webhook) → New Lead
 *   first call/text logged → Contact Attempted
 *   appointment booked → Appointment Scheduled, confirmed → Appointment Confirmed, ran → Appointment Ran
 */
import { pushAppointmentToSiroQuietly } from "./siro";
import { pushAppointmentToArcsiteQuietly } from "./arcsite";
import { db } from "./db";
import { appointmentBookedMessage, appointmentMovedMessage, repIntroMessage } from "./customer-messages";
import { audit } from "./audit";
import { advanceDeal, moveDeal, salesStage } from "./sales-flow";
import { claimTexts } from "./customer-texts";
import { alertRepAboutAppointment } from "./rep-alerts";
import { notify } from "./notifications";
import { alertAppointmentBooked } from "./booking-alerts";
import { withQualifyingNote, type Qualifying } from "./qualify";

export type LeadInput = {
  firstName?: string; lastName?: string; name?: string; phone?: string; email?: string;
  /** Optional second number (spouse, work…) and whose it is */
  phone2?: string; phone2Label?: string;
  street?: string; city?: string; state?: string; zip?: string;
  source?: string; campaign?: string; notes?: string;
  /** Timeline, budget, decision makers… from the lead form (src/lib/qualify.ts) */
  qualifying?: Qualifying;
};

const clean = (s?: string | null) => (s ?? "").replace(/\s+/g, " ").trim() || null;
const digits = (p?: string | null) => (p ?? "").replace(/\D/g, "").slice(-10);

/** Where a lead came from. Unknown names become new sources so nothing is lost. */
export async function leadSourceId(name?: string | null) {
  const n = clean(name);
  if (!n) return null;
  const aliases: Record<string, string> = { event: "Events", events: "Events", facebook: "Meta", instagram: "Meta", meta: "Meta", "google lsa": "Google LSA", lsa: "Google LSA", google: "Google LSA", website: "Website", web: "Website", referral: "Referral" };
  const canonical = aliases[n.toLowerCase()] ?? n;
  const existing = await db.leadSource.findFirst({ where: { name: { equals: canonical, mode: "insensitive" } } });
  if (existing) return existing.id;
  return (await db.leadSource.create({ data: { name: canonical, channel: "other" } })).id;
}

/**
 * Adds a lead. A person already in the CRM (same phone or email) is matched instead of duplicated:
 * if they already have an open deal, the new inquiry is logged on it; otherwise a new deal starts.
 */
export async function createLead(input: LeadInput, userId: string | null, opts: { practice?: boolean } = {}) {
  const first = clean(input.firstName), last = clean(input.lastName);
  const displayName = clean(input.name) ?? (clean([first, last].filter(Boolean).join(" ")) || null);
  const phone = digits(input.phone) || null;
  const email = clean(input.email)?.toLowerCase() ?? null;
  const phone2Raw = digits(input.phone2) || null;
  const phone2 = phone2Raw && phone2Raw !== phone ? phone2Raw : null;
  const phone2Label = phone2 ? clean(input.phone2Label)?.slice(0, 40) ?? null : null;
  if (!displayName && !phone && !email) throw new Error("A lead needs at least a name, phone or email.");

  // A person entering a lead must say where it came from (CFO review, 2026-12-04: blank sources break cost per lead).
  // Lead links (website, Meta, HighLevel, online booking) always pass one, with their own fallback.
  if (userId && !clean(input.source)) throw new Error("Pick a lead source: where did this lead come from?");
  const sourceId = await leadSourceId(input.source);
  // Training practice leads are always their own test customer: never matched to a real one, never sent anything.
  const sameContact = !opts.practice && (phone || email) ? await db.customer.findMany({
    // Either number on the lead matches either number on file (2nd phone, David 2026-12-08).
    where: { mergedIntoId: null, isTest: false, OR: [...[phone, phone2].filter((n): n is string => !!n).flatMap((n) => [{ phone: { endsWith: n } }, { phone2: { endsWith: n } }]),
      ...(email ? [{ email }] : [])] },
    orderBy: { updatedAt: "desc" }, take: 20 }) : [];
  const same = sameContact[0] ?? null;
  // Same phone or email is only the same person when the name agrees too (or no name was given). A different name
  // (a spouse, a shared office line, or a test with your own number) gets its own customer, with a note pointing at the other.
  const norm = (v?: string | null) => (v ?? "").toLowerCase().replace(/[^a-z]/g, "");
  const nameAgrees = (c: (typeof sameContact)[number]) => !displayName || norm(c.displayName) === norm(displayName)
    || (!!first && norm(c.firstName) === norm(first) && (!last || !c.lastName || norm(c.lastName) === norm(last)));
  const match = sameContact.find(nameAgrees) ?? null;
  const customer = match ?? await db.customer.create({ data: {
    displayName: displayName ?? phone ?? phone2 ?? email!, firstName: first, lastName: last, phone: phone ?? phone2, phone2: phone ? phone2 : null, phone2Label: phone ? phone2Label : null, email, leadSourceId: sourceId,
    billingStreet1: clean(input.street), billingCity: clean(input.city), billingState: clean(input.state) ?? "AZ", billingZip: clean(input.zip),
    ...(opts.practice ? { isTest: true, tags: ["training"] } : {}) } });
  if (!match && (phone ?? phone2) && !opts.practice) await claimTexts(customer.id, (phone ?? phone2)!);
  // A matched customer with no second number on file picks up the new one (unless it's already their main number).
  if (match && phone2 && !match.phone2 && digits(match.phone) !== phone2)
    await db.customer.update({ where: { id: match.id }, data: { phone2, phone2Label } });
  if (match && !match.leadSourceId && sourceId) await db.customer.update({ where: { id: match.id }, data: { leadSourceId: sourceId } });
  if (same && !match) await db.activity.create({ data: { type: "note", body: `Same ${[same.phone, same.phone2].some((n) => n && [phone, phone2].some((m) => m && n.endsWith(m))) ? "phone number" : "email"} as existing customer ${same.displayName}. Added as a separate customer because the name is different.`,
    customerId: customer.id, userId } });

  let propertyId: string | null = null;
  if (clean(input.street)) {
    const prop = await db.property.findFirst({ where: { customerId: customer.id, street1: { equals: clean(input.street)!, mode: "insensitive" } } })
      ?? await db.property.create({ data: { customerId: customer.id, street1: clean(input.street), city: clean(input.city), state: clean(input.state) ?? "AZ", zip: clean(input.zip) } });
    propertyId = prop.id;
  }

  const open = await db.opportunity.findFirst({ where: { customerId: customer.id, stage: { isWon: false, isLost: false } }, orderBy: { updatedAt: "desc" } });
  const what = [clean(input.source), clean(input.campaign)].filter(Boolean).join(" · ") || "manual entry";
  const qual = input.qualifying && Object.keys(input.qualifying).length ? input.qualifying : null;
  if (open) {
    // Newer answers from this inquiry update the open deal; questions left blank keep what it had.
    if (qual) { await db.opportunity.update({ where: { id: open.id }, data: qual }); await syncQualifyingNotes(open.id); }
    if (!open.campaign && clean(input.campaign)) await db.opportunity.update({ where: { id: open.id }, data: { campaign: clean(input.campaign) } });
    await db.activity.create({ data: { type: "lead_repeat", body: `New inquiry from an existing customer (${what})${input.notes ? `: ${clean(input.notes)}` : ""}`, customerId: customer.id, opportunityId: open.id, userId } });
    await audit(userId, "opportunity", open.id, "lead_repeat", { source: input.source ?? null });
    return { customer, opportunity: open, duplicate: true };
  }
  const stage = await salesStage("new_lead");
  const opportunity = await db.opportunity.create({ data: {
    title: `${customer.displayName} project`, customerId: customer.id, propertyId, stageId: stage.id, leadSourceId: sourceId ?? customer.leadSourceId,
    campaign: clean(input.campaign), ...(qual ?? {}) } });
  await db.activity.create({ data: { type: "lead_created", body: `New lead (${what})${input.notes ? `: ${clean(input.notes)}` : ""}`, customerId: customer.id, opportunityId: opportunity.id, userId } });
  await audit(userId, "opportunity", opportunity.id, "lead_created", { source: input.source ?? null, matchedCustomer: !!match });
  return { customer, opportunity, duplicate: false };
}

export const CONTACT_OUTCOMES = {
  no_answer: "Called, no answer",
  voicemail: "Called, left voicemail",
  texted: "Sent a text",
  emailed: "Sent an email",
  talked: "Talked, follow up later",
} as const;
export type ContactOutcome = keyof typeof CONTACT_OUTCOMES;

/** Logs a call, text or email to a lead and moves a New Lead to Contact Attempted. */
export async function logContact(opportunityId: string, outcome: ContactOutcome, note: string | null, userId: string) {
  const opp = await db.opportunity.findUniqueOrThrow({ where: { id: opportunityId } });
  await db.activity.create({ data: { type: "contact_attempt", body: `${CONTACT_OUTCOMES[outcome]}${note ? `: ${note}` : ""}`, customerId: opp.customerId, opportunityId, userId } });
  await db.opportunity.update({ where: { id: opportunityId }, data: { firstContactAt: opp.firstContactAt ?? new Date(), setterId: opp.setterId ?? userId } });
  await advanceDeal(opportunityId, "contact_attempted", CONTACT_OUTCOMES[outcome].toLowerCase(), userId);
}

/**
 * Every call and text counts as a try (Ron + David, 2026-12-10). Before this only a logged outcome (the list's buttons, or a
 * card moved to Attempting) counted, so tapping 📞 Call or texting a lead added nothing.
 *   - Tapping 📞 Call on a lead logs "Called" right away; the "How did it go?" sheet then fills in the outcome on that same try.
 *   - A text a person sends to a lead (RyzeOS Texts, or typed in GoHighLevel) logs "Sent a text". Several texts within
 *     TEXT_BURST_MINUTES are one try, so a back-and-forth isn't counted as ten. Automatic texts (confirmations etc.) don't count.
 * Only leads still being worked (New lead / Contact attempted) get tries.
 */
export const CALL_TAPPED = "Called";
const TEXT_BURST_MINUTES = 30;
const WORKING = ["new_lead", "contact_attempted"];

/** Lead pipeline columns (src/app/(app)/new-leads/page.tsx): the latest call was "Talked, follow up later", or the lead was put back in Follow up (appointment cancelled, or moved by hand). */
export const isFollowUp = (a?: { type: string; body: string | null }) => !!a && (a.type === "follow_up" || !!a.body?.startsWith(CONTACT_OUTCOMES.talked));
/** A plain "Called" (outcome skipped) or a text doesn't say whether they talked, so the column follows the latest try that does. Activities newest first. */
export const decides = (acts: { type: string; body: string | null }[]) => acts.find((a) => !(a.type === "contact_attempt" && (a.body === CALL_TAPPED || a.body?.startsWith(CONTACT_OUTCOMES.texted))));

/** The open lead being worked for a customer, if any. */
export async function workingLead(customerId: string) {
  return db.opportunity.findFirst({ where: { customerId, stage: { key: { in: WORKING } } }, orderBy: { createdAt: "desc" }, select: { id: true } });
}

/** 📞 Call tapped on a lead: logs a try now (the outcome is filled in afterwards, if they say). */
export async function logCallTap(p: { opportunityId?: string | null; customerId?: string | null }, userId: string) {
  const opp = p.opportunityId
    ? await db.opportunity.findFirst({ where: { id: p.opportunityId, stage: { key: { in: WORKING } } }, select: { id: true } })
    : p.customerId ? await workingLead(p.customerId) : null;
  if (!opp) return false;
  // A double tap (or the phone retrying) within a minute is one call.
  const just = await db.activity.findFirst({ where: { opportunityId: opp.id, type: "contact_attempt", userId, body: CALL_TAPPED, occurredAt: { gte: new Date(Date.now() - 60_000) } } });
  if (just) return true;
  await logContactBody(opp.id, CALL_TAPPED, CALL_TAPPED.toLowerCase(), userId);
  return true;
}

/** After a tapped call: what happened. Fills in the "Called" try from the last couple of hours, or logs a new one. */
export async function setCallOutcome(opportunityId: string, outcome: ContactOutcome, userId: string) {
  const tap = await db.activity.findFirst({ where: { opportunityId, type: "contact_attempt", userId, body: CALL_TAPPED, occurredAt: { gte: new Date(Date.now() - 2 * 3600_000) } }, orderBy: { occurredAt: "desc" } });
  if (!tap) return logContact(opportunityId, outcome, null, userId);
  await db.activity.update({ where: { id: tap.id }, data: { body: CONTACT_OUTCOMES[outcome] } });
}

/** A person texted this customer: counts as a try on their open lead (one per burst of texts). */
export async function countTextAsTry(customerId: string | null | undefined, userId: string | null, at = new Date()) {
  if (!customerId) return false;
  const opp = await workingLead(customerId);
  if (!opp) return false;
  const recent = await db.activity.findFirst({ where: { opportunityId: opp.id, type: "contact_attempt", body: { startsWith: CONTACT_OUTCOMES.texted },
    occurredAt: { gte: new Date(at.getTime() - TEXT_BURST_MINUTES * 60_000), lte: new Date(at.getTime() + TEXT_BURST_MINUTES * 60_000) } } });
  if (recent) return false;
  await logContactBody(opp.id, CONTACT_OUTCOMES.texted, "sent a text", userId, at);
  return true;
}

async function logContactBody(opportunityId: string, body: string, note: string, userId: string | null, at = new Date()) {
  const opp = await db.opportunity.findUniqueOrThrow({ where: { id: opportunityId } });
  await db.activity.create({ data: { type: "contact_attempt", body, customerId: opp.customerId, opportunityId, userId, occurredAt: at } });
  await db.opportunity.update({ where: { id: opportunityId }, data: { firstContactAt: opp.firstContactAt ?? at, setterId: opp.setterId ?? userId } });
  await advanceDeal(opportunityId, "contact_attempted", note, userId);
}

/**
 * "Bad data" on the after-call sheet (Ron, 2026-12-11): wrong or disconnected number, fake name or info. The call still counts
 * as a try (marked "Called, bad data") and the lead closes to Not interested with the reason "Bad data", which the
 * Reports › Lead quality tab counts by lead source and ad.
 */
export const BAD_DATA = "Bad data";
export async function markBadData(opportunityId: string, userId: string) {
  const body = `Called, ${BAD_DATA.toLowerCase()}`;
  const tap = await db.activity.findFirst({ where: { opportunityId, type: "contact_attempt", userId, body: CALL_TAPPED, occurredAt: { gte: new Date(Date.now() - 2 * 3600_000) } }, orderBy: { occurredAt: "desc" } });
  if (tap) await db.activity.update({ where: { id: tap.id }, data: { body } });
  else await logContactBody(opportunityId, body, body.toLowerCase(), userId);
  await markLeadLost(opportunityId, BAD_DATA, userId);
}

export async function markLeadLost(opportunityId: string, reason: string, userId: string) {
  const stage = await salesStage("closed_lost");
  await moveDeal(opportunityId, stage.id, { userId, reason: reason || "Not interested" });
}

/**
 * The customer this rep already has an open appointment with at that time (running it or shadowing on it), or null.
 * Only a heads-up: a rep can be booked on more than one appointment at the same time (David 2026-12-14).
 */
export async function repDoubleBooked(repId: string, startAt: Date, endAt: Date, exceptId?: string) {
  const other = await db.appointment.findFirst({ where: { OR: [{ assignedToId: repId }, { shadows: { some: { id: repId } } }], status: { in: ["scheduled", "confirmed"] }, customer: { isTest: false }, startAt: { lt: endAt }, endAt: { gt: startAt },
    ...(exceptId ? { NOT: { id: exceptId } } : {}) }, select: { customer: { select: { displayName: true } } }, orderBy: { startAt: "asc" } });
  return other?.customer.displayName ?? null;
}

/**
 * Throws if the rep has time off (or a Google Calendar busy block) overlapping this time. Other appointments at the
 * same time don't block: the same rep can be booked on several appointments in one slot (see repDoubleBooked).
 */
export async function checkClash(repId: string, startAt: Date, endAt: Date, exceptId?: string, who = "That rep") {
  void exceptId;
  const off = await db.timeOff.findFirst({ where: { userId: repId, startAt: { lt: endAt }, endAt: { gt: startAt } }, select: { reason: true, source: true }, orderBy: { source: { sort: "asc", nulls: "first" } } });
  if (off) {
    const name = who === "That rep" ? (await db.user.findUnique({ where: { id: repId }, select: { name: true } }))?.name ?? who : who;
    if (off.source === "google") throw new Error(`${name} is busy then (on their Google Calendar).`);
    throw new Error(`${name} has time off then${off.reason ? ` (${off.reason})` : ""}.`);
  }
}

/** Shadows on an appointment, checked for clashes; the primary rep is never also a shadow. */
async function checkShadows(appointmentId: string, primaryId: string | null, startAt: Date, endAt: Date) {
  const a = await db.appointment.findUniqueOrThrow({ where: { id: appointmentId }, select: { shadows: { select: { id: true, name: true } } } });
  for (const sh of a.shadows) if (sh.id !== primaryId) await checkClash(sh.id, startAt, endAt, appointmentId, sh.name);
  return a.shadows;
}

/**
 * Sets the reps shadowing (riding along on) an appointment. They see it on their calendar and the customer's
 * page, but the appointment, the deal and any credit (sits, close rate, commission) stay with the main rep.
 */
export async function setAppointmentShadows(appointmentId: string, shadowIds: string[], userId: string) {
  const a = await db.appointment.findUniqueOrThrow({ where: { id: appointmentId }, include: { shadows: { select: { id: true } } } });
  const ids = [...new Set(shadowIds.filter((id) => id && id !== a.assignedToId))];
  const before = a.shadows.map((s) => s.id);
  const added = ids.filter((id) => !before.includes(id)), removed = before.filter((id) => !ids.includes(id));
  if (!added.length && !removed.length) return a;
  const names = new Map((await db.user.findMany({ where: { id: { in: [...added, ...removed] } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
  for (const id of added) await checkClash(id, a.startAt, a.endAt, a.id, names.get(id) ?? "That rep");
  const updated = await db.appointment.update({ where: { id: a.id }, data: { shadows: { set: ids.map((id) => ({ id })) } } });
  const parts = [added.length ? `${added.map((id) => names.get(id)).join(" and ")} shadowing` : null, removed.length ? `${removed.map((id) => names.get(id)).join(" and ")} no longer shadowing` : null];
  await db.activity.create({ data: { type: "appointment", body: `${parts.filter(Boolean).join("; ")} on the ${azTime(a.startAt)} appointment`, customerId: a.customerId, opportunityId: a.opportunityId, userId } });
  await audit(userId, "appointment", a.id, "shadows", { from: before, to: ids });
  return updated;
}

const azTime = (d: Date) => d.toLocaleString("en-US", { timeZone: "America/Phoenix", dateStyle: "medium", timeStyle: "short" });

/**
 * Books a sales appointment and moves the deal to Appointment Scheduled. The rep can be left empty and
 * assigned later (Ryze assigns reps the night before).
 */
export async function bookAppointment(p: { opportunityId: string; repId?: string | null; startAt: Date; minutes: number; notes?: string | null }, userId: string | null) {
  const opp = await db.opportunity.findUniqueOrThrow({ where: { id: p.opportunityId } });
  const endAt = new Date(p.startAt.getTime() + p.minutes * 60_000);
  const repId = p.repId || null;
  if (repId) await checkClash(repId, p.startAt, endAt);
  const also = repId ? await repDoubleBooked(repId, p.startAt, endAt) : null;
  const appt = await db.appointment.create({ data: { type: "sales", startAt: p.startAt, endAt, customerId: opp.customerId, opportunityId: opp.id,
    assignedToId: repId, notes: withQualifyingNote(p.notes, opp) } });
  await db.opportunity.update({ where: { id: opp.id }, data: { ownerId: opp.ownerId ?? repId, setterId: opp.setterId ?? userId, firstContactAt: opp.firstContactAt ?? new Date() } });
  const rep = repId ? await db.user.findUnique({ where: { id: repId }, select: { name: true } }) : null;
  await db.activity.create({ data: { type: "appointment", body: `Appointment booked for ${azTime(p.startAt)}${rep ? ` with ${rep.name}` : ", rep to be assigned"}${also ? ` (${rep?.name ?? "the rep"} also has ${also} then)` : ""}`,
    customerId: opp.customerId, opportunityId: opp.id, userId } });
  await audit(userId, "appointment", appt.id, "book", { repId, startAt: p.startAt.toISOString() });
  await advanceDeal(opp.id, "appt_scheduled", "appointment booked", userId);
  await pushAppointmentToSiroQuietly(appt.id);
  await pushAppointmentToArcsiteQuietly(appt.id);
  await appointmentBookedMessage(appt.id, userId);
  if (repId) await repIntroMessage(appt.id, userId);
  if (repId) await alertRepAboutAppointment(appt.id, repId, userId);
  await alertAppointmentBooked(appt.id, userId);
  return appt;
}

const QUAL_SELECT = { qualTimeline: true, qualBudget: true, qualDecisionMakers: true, qualProjects: true, qualHomeowner: true, qualFinancing: true } as const;

/**
 * Rewrites the "Qualifying:" line in the notes of a deal's upcoming sales appointments after its qualifying answers change
 * (src/lib/qualify.ts withQualifyingNote). Ran, no-show and cancelled ones keep what they had then.
 */
export async function syncQualifyingNotes(opportunityId: string) {
  const opp = await db.opportunity.findUnique({ where: { id: opportunityId }, select: QUAL_SELECT });
  if (!opp) return 0;
  const appts = await db.appointment.findMany({ where: { opportunityId, type: "sales", status: { in: ["scheduled", "confirmed"] } }, select: { id: true, notes: true } });
  let n = 0;
  for (const a of appts) {
    const notes = withQualifyingNote(a.notes, opp);
    if (notes === (a.notes ?? null)) continue;
    await db.appointment.update({ where: { id: a.id }, data: { notes } });
    await pushAppointmentToSiroQuietly(a.id);
    n++;
  }
  return n;
}

/** Assigns (or changes, or clears) the rep on an appointment. The deal's owner follows the rep. */
export async function assignAppointmentRep(appointmentId: string, repId: string | null, userId: string) {
  const a = await db.appointment.findUniqueOrThrow({ where: { id: appointmentId } });
  if ((a.assignedToId ?? null) === repId) return a;
  if (repId) await checkClash(repId, a.startAt, a.endAt, a.id);
  const also = repId ? await repDoubleBooked(repId, a.startAt, a.endAt, a.id) : null;
  const updated = await db.appointment.update({ where: { id: a.id }, data: { assignedToId: repId, ...(repId ? { shadows: { disconnect: { id: repId } } } : {}) } });
  if (a.opportunityId && repId) await db.opportunity.update({ where: { id: a.opportunityId }, data: { ownerId: repId } });
  const rep = repId ? await db.user.findUnique({ where: { id: repId }, select: { name: true } }) : null;
  await db.activity.create({ data: { type: "appointment", body: rep ? `${rep.name} assigned to the ${azTime(a.startAt)} appointment${also ? ` (also has ${also} then)` : ""}` : `Rep removed from the ${azTime(a.startAt)} appointment`,
    customerId: a.customerId, opportunityId: a.opportunityId, userId } });
  await audit(userId, "appointment", a.id, "assign", { from: a.assignedToId, to: repId });
  await pushAppointmentToSiroQuietly(a.id);
  if (repId) await pushAppointmentToArcsiteQuietly(a.id);
  if (repId) await repIntroMessage(a.id, userId);
  if (repId) await alertRepAboutAppointment(a.id, repId, userId);
  return updated;
}

export const APPOINTMENT_STATUS = { scheduled: "Scheduled", confirmed: "Confirmed", ran: "Ran", no_show: "No-show", cancelled: "Cancelled" } as const;

/** Confirm, ran, no-show or cancel. Confirmed and ran move the deal along. */
export async function setAppointmentStatus(appointmentId: string, status: keyof typeof APPOINTMENT_STATUS, userId: string | null, opts: { note?: string } = {}) {
  // A real confirmation (customer or office) takes off the "Unconfirmed issued" tag; ran / no-show / cancel keep it for reports.
  const a = await db.appointment.update({ where: { id: appointmentId }, data: { status, ...(status === "confirmed" || status === "scheduled" ? { unconfirmedIssued: false } : {}) } });
  await db.activity.create({ data: { type: "appointment", body: opts.note ?? `Appointment ${APPOINTMENT_STATUS[status].toLowerCase()}`, customerId: a.customerId, opportunityId: a.opportunityId, userId } });
  await audit(userId, "appointment", a.id, "status", { status });
  if (status === "confirmed") await advanceDeal(a.opportunityId, "appt_confirmed", "appointment confirmed", userId);
  if (status === "ran") await advanceDeal(a.opportunityId, "appt_ran", "appointment ran", userId);
  if (status === "cancelled" && a.opportunityId) await backToFollowUpIfNoAppointment(a.opportunityId, "Appointment cancelled", userId);
  await pushAppointmentToSiroQuietly(a.id);
  return a;
}

/**
 * "Unconfirmed Issued" (David + Ron, 2026-12-09): the customer never confirmed, but the office is still sending the rep.
 * It goes to the rep and the Sales pipeline like a confirmed appointment (status "confirmed", deal to Appointment Confirmed),
 * tagged so everyone can see it wasn't confirmed and reports can count how those turn out.
 */
export async function issueUnconfirmed(appointmentId: string, userId: string | null) {
  const a = await db.appointment.update({ where: { id: appointmentId }, data: { status: "confirmed", unconfirmedIssued: true } });
  await db.activity.create({ data: { type: "appointment", body: "Unconfirmed issued: the customer didn't confirm, but the rep is still going", customerId: a.customerId, opportunityId: a.opportunityId, userId } });
  await audit(userId, "appointment", a.id, "status", { status: "confirmed", unconfirmedIssued: true });
  await advanceDeal(a.opportunityId, "appt_confirmed", "unconfirmed issued", userId);
  await pushAppointmentToSiroQuietly(a.id);
  return a;
}

/** The words and pill colour for an appointment's status, with "Unconfirmed issued" shown instead of Confirmed when it's tagged. */
export const statusWords = (a: { status: string; unconfirmedIssued?: boolean }) =>
  a.status === "confirmed" && a.unconfirmedIssued ? "Unconfirmed issued" : APPOINTMENT_STATUS[a.status as keyof typeof APPOINTMENT_STATUS] ?? a.status;
export const UNCONFIRMED_PILL = "bg-amber-100 text-amber-900 ring-1 ring-amber-300";

/** Status buttons (customer page, calendar, offline queue) can also send "unconfirmed" for Unconfirmed issued. */
export const STATUS_WORDS = { ...APPOINTMENT_STATUS, unconfirmed: "Unconfirmed issued" } as const;
export async function setAppointmentStatusOrIssue(appointmentId: string, status: string, userId: string | null) {
  if (status === "unconfirmed") return issueUnconfirmed(appointmentId, userId);
  if (!(status in APPOINTMENT_STATUS)) throw new Error("Unknown status");
  return setAppointmentStatus(appointmentId, status as keyof typeof APPOINTMENT_STATUS, userId);
}

/** Stages a deal is in while it has a sales appointment coming up: Booked and Confirmed on the Lead pipeline. */
const BOOKED_STAGES = ["appt_scheduled", "appt_confirmed"];

/**
 * Puts a lead back in Follow up on the Lead pipeline (David, 2026-12-08). The deal goes back to Contact Attempted and a
 * "follow_up" activity on its timeline is what files it under Follow up (src/app/(app)/new-leads/page.tsx).
 */
export async function moveLeadToFollowUp(opportunityId: string, why: string, userId: string | null) {
  const stage = await salesStage("contact_attempted");
  await moveDeal(opportunityId, stage.id, { userId, reason: why });
  const opp = await db.opportunity.findUniqueOrThrow({ where: { id: opportunityId }, select: { customerId: true } });
  await db.activity.create({ data: { type: "follow_up", body: `Follow up: ${why.charAt(0).toLowerCase()}${why.slice(1)}`, customerId: opp.customerId, opportunityId, userId } });
}

/**
 * When an appointment is cancelled, a lead that was Booked or Confirmed goes back to Follow up so a setter calls them to
 * rebook (David, 2026-12-08). Only when the deal has no other upcoming appointment.
 */
export async function backToFollowUpIfNoAppointment(opportunityId: string, why: string, userId: string | null) {
  const opp = await db.opportunity.findUnique({ where: { id: opportunityId }, select: { stage: { select: { key: true } },
    _count: { select: { appointments: { where: { status: { in: ["scheduled", "confirmed"] } } } } } } });
  if (!opp || !BOOKED_STAGES.includes(opp.stage.key) || opp._count.appointments) return false;
  await moveLeadToFollowUp(opportunityId, why, userId);
  return true;
}

/**
 * Leads whose appointment was cancelled before this was automatic (or outside RyzeOS) still sit in Booked or Confirmed:
 * finds them and puts them back in Follow up. Only recent ones (appointment in the last 30 days or later), so old history stays put.
 */
export async function sweepCancelledLeads() {
  const since = new Date(Date.now() - 30 * 86_400_000);
  const stuck = await db.opportunity.findMany({ where: { stage: { key: { in: BOOKED_STAGES } }, customer: { isTest: false },
    appointments: { some: { status: "cancelled", startAt: { gte: since } }, none: { status: { in: ["scheduled", "confirmed", "ran", "no_show"] } } } },
    select: { id: true }, take: 50 });
  for (const o of stuck) await backToFollowUpIfNoAppointment(o.id, "Appointment cancelled", null).catch((e) => console.error("lead sweep", e));
  return stuck.length;
}

export type LeadColumnTarget = "attempting" | "follow_up" | "booked" | "lost";

/**
 * Moves a lead by hand on the Lead pipeline, from any column. Moving a Booked or Confirmed lead back (Attempting, Follow up,
 * Not interested) cancels its upcoming appointment, so the calendar and the board agree. A Confirmed lead moved to Booked
 * goes back to waiting for the office to confirm.
 */
export async function moveLeadByHand(opportunityId: string, to: LeadColumnTarget, userId: string, reason?: string) {
  const opp = await db.opportunity.findUniqueOrThrow({ where: { id: opportunityId }, include: { stage: true,
    appointments: { where: { status: { in: ["scheduled", "confirmed"] } }, select: { id: true, status: true } } } });
  if (opp.stage.isWon) throw new Error("This deal is already sold.");
  if (to === "booked") {
    const appt = opp.appointments.find((a) => a.status === "confirmed") ?? opp.appointments[0];
    if (!appt) throw new Error("Book an appointment first: a lead needs one to be Booked.");
    if (appt.status === "confirmed") {
      await db.appointment.update({ where: { id: appt.id }, data: { status: "scheduled", unconfirmedIssued: false } });
      await db.activity.create({ data: { type: "appointment", body: "Appointment back to not confirmed (moved to Booked on the Lead pipeline)", customerId: opp.customerId, opportunityId, userId } });
    }
    await moveDeal(opportunityId, (await salesStage("appt_scheduled")).id, { userId, reason: "moved by hand" });
    return;
  }
  // Cancel first; with the flag set, setAppointmentStatus doesn't also file it under Follow up.
  for (const a of opp.appointments) await setAppointmentStatusQuiet(a.id, userId, to === "lost" ? "Appointment cancelled (lead not interested)" : "Appointment cancelled (lead moved back on the Lead pipeline)");
  if (to === "lost") return markLeadLost(opportunityId, reason ?? "", userId);
  if (to === "follow_up") return moveLeadToFollowUp(opportunityId, opp.appointments.length ? "Appointment cancelled" : "Moved to Follow up", userId);
  // Attempting
  const stage = await salesStage("contact_attempted");
  await moveDeal(opportunityId, stage.id, { userId, reason: "moved by hand" });
  // Not a call, so not counted as a try; being the newest board activity files it under Attempting.
  await db.activity.create({ data: { type: "lead_moved", body: `Moved to Attempting${opp.appointments.length ? " (appointment cancelled)" : ""}`, customerId: opp.customerId, opportunityId, userId } });
}

/** Lead stages: the deal is still on the Lead pipeline, not the Sales pipeline (src/app/(app)/pipeline/page.tsx). */
export const LEAD_PIPELINE_STAGES = ["new_lead", "contact_attempted", "appt_scheduled"];

/** Sales stages a lead can be sent straight to from the Lead pipeline: every open Sales pipeline stage. */
export const salesStagesForLeads = () => db.pipelineStage.findMany({ where: { pipeline: "SALES", key: { notIn: LEAD_PIPELINE_STAGES }, isWon: false, isLost: false },
  orderBy: { order: "asc" }, select: { key: true, name: true } });

/**
 * Sends a lead straight to the Sales pipeline (Ron + David, 2026-12-10): a rep is already working it, so it skips Booked and
 * Confirmed. Picks the sales stage and, optionally, the rep, who then owns the deal (and the client, if it had no rep yet)
 * and gets a phone alert. An upcoming appointment, if any, is left as it is.
 */
export async function sendLeadToSales(opportunityId: string, stageKey: string, repId: string | null, userId: string) {
  const [opp, stage] = await Promise.all([
    db.opportunity.findUniqueOrThrow({ where: { id: opportunityId }, include: { stage: true, customer: { select: { id: true, displayName: true, assignedToId: true, isTest: true } } } }),
    db.pipelineStage.findUnique({ where: { pipeline_key: { pipeline: "SALES", key: stageKey } } }),
  ]);
  if (!stage || stage.isWon || stage.isLost || LEAD_PIPELINE_STAGES.includes(stage.key)) throw new Error("Pick a Sales pipeline stage.");
  if (opp.stage.isWon) throw new Error("This deal is already sold.");
  let rep: { id: string; name: string } | null = null;
  if (repId) {
    rep = await db.user.findFirst({ where: { id: repId, active: true, deletedAt: null }, select: { id: true, name: true } });
    if (!rep) throw new Error("That rep isn't active.");
    await db.opportunity.update({ where: { id: opportunityId }, data: { ownerId: rep.id } });
    if (!opp.customer.assignedToId) await db.customer.update({ where: { id: opp.customer.id }, data: { assignedToId: rep.id } });
  }
  await moveDeal(opportunityId, stage.id, { userId, reason: `sent from the Lead pipeline${rep ? `, rep ${rep.name}` : ""}` });
  await audit(userId, "opportunity", opportunityId, "send_to_sales", { stage: stage.key, from: opp.stage.key, repId: rep?.id ?? null, prevOwner: opp.ownerId });
  if (rep && rep.id !== userId && !opp.customer.isTest) {
    await notify([rep.id], "lead", { title: `💼 New deal for you: ${opp.customer.displayName}`, body: `${opp.customer.displayName} is in your Sales pipeline (${stage.name}).`,
      url: `/customers/${opp.customer.id}`, tag: `deal-${opportunityId}` }).catch((e) => console.error("send to sales alert", e));
  }
  return stage;
}

/** Delete one appointment for good, keeping the customer (David 2026-12-16): Owner and Admin only. */
export const canDeleteAppointment = (roleKey: string | null | undefined) => roleKey === "owner" || roleKey === "general_manager";

/**
 * Deletes one appointment and keeps the customer and their deal (David 2026-12-16). Nothing goes to the customer. Siro
 * hears it as cancelled first, any Siro recording stays (unlinked), a copy goes to the audit log, the customer's timeline
 * says it was deleted, and the lead goes back to Follow up like a cancel when it has no other upcoming appointment.
 */
export async function deleteAppointment(appointmentId: string, userId: string) {
  const a = await db.appointment.findUniqueOrThrow({ where: { id: appointmentId }, include: { assignedTo: { select: { name: true } }, shadows: { select: { id: true } } } });
  if (a.status !== "cancelled") {
    await db.appointment.update({ where: { id: a.id }, data: { status: "cancelled" } });
    await pushAppointmentToSiroQuietly(a.id);
  }
  const when = a.startAt.toLocaleString("en-US", { timeZone: "America/Phoenix", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  await db.$transaction([
    db.callRecording.updateMany({ where: { appointmentId: a.id }, data: { appointmentId: null } }),
    db.appointment.delete({ where: { id: a.id } }),
    db.activity.create({ data: { type: "appointment", body: `Appointment deleted (was ${when}${a.assignedTo ? `, ${a.assignedTo.name}` : ""})`, customerId: a.customerId, opportunityId: a.opportunityId, userId } }),
  ]);
  const { assignedTo: _rep, ...copy } = a;
  await audit(userId, "appointment", a.id, "delete", { ...copy, repName: _rep?.name ?? null, shadows: a.shadows.map((s) => s.id) });
  if (a.opportunityId) await backToFollowUpIfNoAppointment(a.opportunityId, "Appointment deleted", userId);
  return a;
}

/** Cancels an appointment without the automatic move to Follow up (the caller decides where the lead goes). */
async function setAppointmentStatusQuiet(appointmentId: string, userId: string, note: string) {
  const a = await db.appointment.update({ where: { id: appointmentId }, data: { status: "cancelled" } });
  await db.activity.create({ data: { type: "appointment", body: note, customerId: a.customerId, opportunityId: a.opportunityId, userId } });
  await audit(userId, "appointment", a.id, "status", { status: "cancelled" });
  await pushAppointmentToSiroQuietly(a.id);
}

/**
 * Changes only an appointment's notes, in place (Ron 2026-12-16: "we need a way to edit appt notes without having to create the appt
 * again"). Any status, so the office can fix notes on a ran appointment too. The "Qualifying:" line stays on top by itself.
 */
export async function setAppointmentNotes(appointmentId: string, notes: string | null, userId: string | null) {
  const a = await db.appointment.findUniqueOrThrow({ where: { id: appointmentId }, select: { id: true, type: true, opportunityId: true, notes: true } });
  let next = notes?.trim() || null;
  if (a.type === "sales" && a.opportunityId) {
    const q = await db.opportunity.findUnique({ where: { id: a.opportunityId }, select: QUAL_SELECT });
    if (q) next = withQualifyingNote(next, q);
  }
  if ((next ?? null) === (a.notes ?? null)) return;
  await db.appointment.update({ where: { id: a.id }, data: { notes: next } });
  await audit(userId, "appointment", a.id, "notes", { from: a.notes, to: next });
}

/**
 * Moves an appointment to a new start time (same length), and optionally to another rep (`repId`: a user id,
 * or null for "No rep yet"; undefined keeps the rep). Used by drag and drop on the calendar.
 */
export async function rescheduleAppointment(appointmentId: string, startAt: Date, repId: string | null | undefined, userId: string | null, opts: { minutes?: number; notes?: string | null; note?: string } = {}) {
  const a = await db.appointment.findUniqueOrThrow({ where: { id: appointmentId } });
  if (!["scheduled", "confirmed"].includes(a.status)) throw new Error("Only upcoming appointments can be moved.");
  // New notes keep the "Qualifying:" line on top (the edit box leaves it out; it follows the deal's answers).
  if (opts.notes !== undefined && a.type === "sales" && a.opportunityId) {
    const q = await db.opportunity.findUnique({ where: { id: a.opportunityId }, select: QUAL_SELECT });
    if (q) opts = { ...opts, notes: withQualifyingNote(opts.notes, q) };
  }
  const endAt = new Date(startAt.getTime() + (opts.minutes ? opts.minutes * 60_000 : a.endAt.getTime() - a.startAt.getTime()));
  const rep = repId === undefined ? a.assignedToId : repId;
  if (rep) await checkClash(rep, startAt, endAt, a.id);
  if (startAt.getTime() !== a.startAt.getTime() || endAt.getTime() !== a.endAt.getTime()) await checkShadows(a.id, rep, startAt, endAt);
  const updated = await db.appointment.update({ where: { id: a.id }, data: { startAt, endAt, assignedToId: rep, ...(rep ? { shadows: { disconnect: { id: rep } } } : {}), ...(opts.notes !== undefined ? { notes: opts.notes } : {}) } });
  if (a.opportunityId && rep && rep !== a.assignedToId) await db.opportunity.update({ where: { id: a.opportunityId }, data: { ownerId: rep } });
  const repName = rep !== a.assignedToId ? (rep ? (await db.user.findUnique({ where: { id: rep }, select: { name: true } }))?.name : "no rep yet") : null;
  const moved = startAt.getTime() !== a.startAt.getTime();
  await db.activity.create({ data: { type: "appointment", customerId: a.customerId, opportunityId: a.opportunityId, userId,
    body: [opts.note ?? (moved ? `Appointment moved from ${azTime(a.startAt)} to ${azTime(startAt)}` : null), repName ? `assigned to ${repName}` : null].filter(Boolean).join(", ") || "Appointment updated" } });
  await audit(userId, "appointment", a.id, "reschedule", { from: a.startAt.toISOString(), to: startAt.toISOString(), repFrom: a.assignedToId, repTo: rep });
  await pushAppointmentToSiroQuietly(a.id);
  if (rep && rep !== a.assignedToId) await pushAppointmentToArcsiteQuietly(a.id);
  if (moved) await appointmentMovedMessage(a.id, userId);
  if (rep && rep !== a.assignedToId) await repIntroMessage(a.id, userId);
  if (rep && rep !== a.assignedToId) await alertRepAboutAppointment(a.id, rep, userId);
  else if (rep && moved) await alertRepAboutAppointment(a.id, rep, userId, "moved");
  return updated;
}

/**
 * A quote made for a customer means their sales appointment ran (David, 2026-12-09): the appointment that has started (or
 * starts within the hour, for a rep who opens the quote as they walk in) and isn't marked yet goes to Ran on its own.
 * Only sales appointments from the last 3 days, on the quote's deal (or the customer's, if the quote has no deal).
 * Never throws: the quote is already saved.
 */
export async function markRanFromQuote(q: { customerId: string; opportunityId?: string | null; number?: number | null }, userId: string | null) {
  try {
    const now = Date.now();
    const a = await db.appointment.findFirst({
      where: { type: "sales", status: { in: ["scheduled", "confirmed"] }, startAt: { gte: new Date(now - 3 * 86_400_000), lte: new Date(now + 60 * 60_000) },
        ...(q.opportunityId ? { OR: [{ opportunityId: q.opportunityId }, { customerId: q.customerId, opportunityId: null }] } : { customerId: q.customerId }) },
      orderBy: { startAt: "desc" }, select: { id: true } });
    if (!a) return null;
    return await setAppointmentStatus(a.id, "ran", userId, { note: `Appointment ran (quote${q.number ? ` #${q.number}` : ""} created)` });
  } catch (e) { console.error("mark ran from quote", e); return null; }
}
