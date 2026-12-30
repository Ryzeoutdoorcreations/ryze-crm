"use server";
import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { after } from "next/server";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requireAccess } from "@/lib/auth";
import { clockPingPass } from "@/lib/clock-pass";
import { can } from "@/lib/permissions";
import { setSetting } from "@/lib/settings";
import { tempPassword } from "@/lib/temp-password";
import { sendWelcomeEmail } from "@/lib/welcome-email";
import { startPaperwork } from "@/lib/onboarding";
import { eventDates, splitCost, type EventRepeat, type MonthlyOn } from "@/lib/event-repeat";
import { carryToLater, createEventSeries, deleteEvents, laterInSeries } from "@/lib/event-series";
import { alertEventChange, alertEventTeam, alertSeriesChange } from "@/lib/event-alerts";
import { fillMiles, geocodeHome } from "@/lib/event-miles";
import { eventDays, eventToRepeat, EVENT_STATUS, todayAz, azAt, clockIn, clockOut, eventConfig, geocodeEvent, hasFence, HOME_OMIT, isDay, ping } from "@/lib/events";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const money = (v: string) => { const n = Number(v.replace(/[$,\s]/g, "")); return v === "" || !Number.isFinite(n) || n < 0 ? null : Math.round(n * 100) / 100; };
const DAY = /^\d{4}-\d{2}-\d{2}$/, HHMM = /^\d{2}:\d{2}$/;
const refresh = () => { revalidatePath("/events", "layout"); revalidatePath("/"); };
const go = (path: string, q: Record<string, string>) => redirect(`${path}?${new URLSearchParams(q)}`);
type Pos = { lat: number; lng: number; accuracy: number } | null;
const cleanPos = (p: Pos): Pos => p && Number.isFinite(p.lat) && Number.isFinite(p.lng) && Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180
  ? { lat: p.lat, lng: p.lng, accuracy: Math.max(0, Number(p.accuracy) || 0) } : null;

// ───────────── Clock in / out (called from the phone) ─────────────

export async function clockInAction(eventId: string, pos: Pos): Promise<{ error?: string }> {
  const { user } = await requireAccess("events");
  const staff = await db.eventStaff.findUnique({ where: { userId: user.id }, omit: HOME_OMIT });
  if (!staff?.active) return { error: "You're not on the events team yet. Ask your events manager to add you." };
  try { await clockIn(user.id, eventId, cleanPos(pos)); } catch (e) { return { error: (e as Error).message }; }
  // Today's miles from their home address (on the manager's file), after the phone has its answer.
  after(() => fillMiles({ userId: user.id, days: 1 }).catch((e) => console.error("event miles", e)));
  refresh();
  return {};
}

const milesOf = (v: unknown) => { const n = Number(String(v ?? "").replace(/[^\d.]/g, "")); return String(v ?? "").trim() === "" || !Number.isFinite(n) ? null : Math.min(1000, Math.round(n * 10) / 10); };

/** Brand ambassadors no longer type miles (David 2026-12-10): they're worked out from the home address a manager saves. */
export async function clockOutAction(entryId: string, pos: Pos): Promise<{ error?: string }> {
  const { user } = await requireAccess("events");
  const entry = await db.timeEntry.findFirst({ where: { id: entryId, userId: user.id, clockOutAt: null } });
  if (!entry) return { error: "You're not clocked in." };
  await clockOut(entry.id, user.id, "manual", { pos: cleanPos(pos) });
  refresh();
  return {};
}

/** Where the phone is, every minute or so while the app is open and they're on the clock. */
export async function pingAction(entryId: string, pos: Pos) {
  const { user } = await requireAccess("events");
  const p = cleanPos(pos);
  if (!p) return { clockedOut: false, why: null };
  const r = await ping(user.id, entryId, p);
  if (r.clockedOut) refresh();
  return { clockedOut: r.clockedOut, why: "why" in r ? r.why : null };
}

/**
 * The iPhone/iPad app keeps reporting location while the phone is locked, from native code that has no login cookie.
 * This hands it a pass that only works for pinging this one time entry, for 16 hours.
 */
export async function clockPingPassAction(entryId: string) {
  const { user } = await requireAccess("events");
  const entry = await db.timeEntry.findFirst({ where: { id: entryId, userId: user.id, clockOutAt: null }, select: { id: true } });
  if (!entry) return null;
  return clockPingPass(user.id, entry.id);
}

// ───────────── Events ─────────────

function eventFields(f: FormData) {
  const startDay = str(f, "startDay"), endDay = str(f, "endDay") || startDay;
  const opensAt = str(f, "opensAt") || "09:00", closesAt = str(f, "closesAt") || "17:00";
  if (!str(f, "name")) throw new Error("Give the event a name.");
  if (!DAY.test(startDay) || !DAY.test(endDay)) throw new Error("Pick the event's days.");
  if (endDay < startDay) throw new Error("The last day can't be before the first day.");
  if (!HHMM.test(opensAt) || !HHMM.test(closesAt) || closesAt <= opensAt) throw new Error("Closing time has to be after opening time.");
  const status = str(f, "status") || "planned";
  return {
    name: str(f, "name"), startDay, endDay, opensAt, closesAt, status: status in EVENT_STATUS ? status : "planned",
    venue: str(f, "venue") || null, street: str(f, "street") || null, city: str(f, "city") || null, state: str(f, "state") || "AZ", zip: str(f, "zip") || null,
    radiusFeet: Math.min(10_000, Math.max(200, Math.round(Number(str(f, "radiusFeet")) || 1000))),
    cost: money(str(f, "cost")), notes: str(f, "notes") || null,
  };
}

/** "How often" on a new event: one time, every week, every month, or the days tapped on the calendar. */
function repeatFields(f: FormData): EventRepeat {
  const mode = str(f, "repeat"), until = str(f, "until");
  if (mode === "dates") return { mode, dates: str(f, "dates").split(",") };
  if (mode === "weekly") return { mode, weekdays: f.getAll("weekdays").map(Number), every: Number(str(f, "every")), until };
  if (mode === "monthly") return { mode, on: str(f, "monthlyOn") as MonthlyOn, until };
  return { mode: "once" };
}

export async function saveEventAction(f: FormData) {
  const id = str(f, "id");
  const session = await requireAccess("events", id ? "edit" : "create");
  let saved: { id: string }, said = id ? "Event saved." : "Event added.";
  try {
    const data = eventFields(f);
    const before = id ? await db.event.findUniqueOrThrow({ where: { id } }) : null;
    // "Schedule again": copy the earlier event's contacts, and its spot if the address is the same.
    const copyFrom = !id && str(f, "copyFrom") ? await eventToRepeat(str(f, "copyFrom")) : null;
    const same = (e: { street: string | null; city: string | null; zip: string | null } | null) => !!e && e.street === data.street && e.city === data.city && e.zip === data.zip;
    const moved = before ? !same(before) : !same(copyFrom);
    // A spot set at the venue ("Use my location here") wins until the address changes.
    // Also look again when the last lookup missed (Google now backs up the Census lookup).
    const missed = !!before && !hasFence(before);
    const geo = moved || missed ? await geocodeEvent(data)
      : !before && copyFrom ? { latitude: copyFrom.latitude, longitude: copyFrom.longitude, locationSource: copyFrom.locationSource } : {};
    if (before) {
      const now = await db.event.update({ where: { id }, data: { ...data, ...geo } });
      saved = now;
      // One date of a repeating event, "This date and the later ones": they get what changed here, and keep their own day.
      const later = str(f, "scope") === "following" ? await carryToLater(before, now) : [];
      await audit(session.user.id, "event", id, "update", { name: data.name, ...(later.length ? { laterDates: later.length } : {}) });
      if (later.length) { await alertSeriesChange([{ before, after: now }, ...later], session.user.id); said = `Event saved, and ${later.length} later date${later.length === 1 ? "" : "s"}.`; }
      else await alertEventChange(before, now, session.user.id);
    } else {
      const name = str(f, "contactName");
      const contacts = [...(copyFrom?.contacts ?? []).map(({ name, role, phone, email, notes }) => ({ name, role, phone, email, notes })),
        ...(name ? [{ name, role: str(f, "contactRole") || null, phone: str(f, "contactPhone").replace(/[^\d+]/g, "") || null, email: str(f, "contactEmail") || null, notes: null }] : [])];
      const repeat = repeatFields(f);
      if (repeat.mode === "once") {
        saved = await db.event.create({ data: { ...data, ...geo, createdById: session.user.id, contacts: { create: contacts.map((c, order) => ({ ...c, order })) } } });
        await audit(session.user.id, "event", saved.id, "create", { name: data.name });
      } else {
        const { cost, ...rest } = data;
        const { made, skipped } = await createEventSeries({ ...rest, ...geo, createdById: session.user.id }, eventDates(data.startDay, repeat.mode === "monthly" ? data.endDay : "", repeat),
          (n) => (cost == null ? Array(n).fill(null) : str(f, "costFor") === "total" ? splitCost(cost, n) : Array(n).fill(cost)), contacts);
        saved = made[0];
        await audit(session.user.id, "event", saved.id, "create", { name: data.name, dates: made.map((m) => m.startDay) });
        said = `${made.length} date${made.length === 1 ? "" : "s"} added.${skipped.length ? ` Skipped ${skipped.slice(0, 6).map(eventDays).join("; ")}${skipped.length > 6 ? ` and ${skipped.length - 6} more` : ""}: already on the calendar.` : ""}`;
      }
    }
  } catch (e) {
    return go(id ? `/events/${id}` : "/events/new", { error: (e as Error).message, ...(id ? { edit: "1" } : {}) });
  }
  refresh();
  go(`/events/${saved.id}`, { ok: said });
}

export async function setEventStatusAction(f: FormData) {
  const { user } = await requireAccess("events", "edit");
  const id = str(f, "id"), status = str(f, "status");
  if (!(status in EVENT_STATUS)) throw new Error("Unknown status");
  const before = await db.event.findUniqueOrThrow({ where: { id } });
  const after = await db.event.update({ where: { id }, data: { status } });
  await audit(user.id, "event", id, "status", { status });
  await alertEventChange(before, after, user.id);
  refresh();
}

export async function deleteEventAction(f: FormData) {
  const { user } = await requireAccess("events", "delete");
  const id = str(f, "id");
  if (await db.timeEntry.count({ where: { eventId: id } })) go(`/events/${id}`, { error: "People clocked in at this event, so it can't be deleted (their hours would lose it). Mark it Cancelled instead." });
  const ev = await db.event.findUniqueOrThrow({ where: { id } });
  const later = str(f, "scope") === "following" ? await laterInSeries(ev) : [];
  const { gone, kept } = await deleteEvents([id, ...later.map((e) => e.id)]);
  await alertSeriesChange(gone.map((e) => ({ before: e, after: null, team: e.shifts.map((x) => x.userId) })), user.id);
  await audit(user.id, "event", id, "delete", gone.length > 1 ? { dates: gone.map((e) => e.startDay) } : undefined);
  refresh();
  go("/events", { ok: gone.length > 1 ? `${gone.length} dates deleted.${kept ? ` ${kept} kept: people clocked in there.` : ""}` : "Event deleted." });
}

/** At the venue: put the geofence where the phone is now (handy for fairgrounds and parking lots with no street address). */
export async function setEventSpotAction(eventId: string, pos: Pos): Promise<{ error?: string }> {
  const { user } = await requireAccess("events", "edit");
  const p = cleanPos(pos);
  if (!p) return { error: "Your phone didn't give a location." };
  if (p.accuracy > 300) return { error: `Your phone's location is only accurate to about ${Math.round(p.accuracy * 3.28).toLocaleString()} ft. Step outside or wait a moment and try again.` };
  await db.event.update({ where: { id: eventId }, data: { latitude: p.lat, longitude: p.lng, locationSource: "device" } });
  await audit(user.id, "event", eventId, "set_location", { accuracy: p.accuracy });
  refresh();
  return {};
}

export async function saveContactAction(f: FormData) {
  await requireAccess("events", "edit");
  await requireAccess("events_directory", "edit");
  const eventId = str(f, "eventId"), id = str(f, "id");
  const data = { name: str(f, "name"), role: str(f, "role") || null, phone: str(f, "phone").replace(/[^\d+]/g, "") || null, email: str(f, "email") || null, notes: str(f, "notes") || null };
  if (!data.name) go(`/events/${eventId}`, { error: "A contact needs a name." });
  if (id) await db.eventContact.update({ where: { id }, data });
  else await db.eventContact.create({ data: { ...data, eventId, order: await db.eventContact.count({ where: { eventId } }) } });
  refresh();
  go(`/events/${eventId}`, { ok: "Contact saved." });
}

export async function deleteContactAction(f: FormData) {
  await requireAccess("events", "edit");
  await requireAccess("events_directory", "edit");
  await db.eventContact.delete({ where: { id: str(f, "id") } });
  refresh();
}

/** Who's working the event: one checkbox per team member. */
export async function saveShiftsAction(f: FormData) {
  const { user } = await requireAccess("events", "edit");
  const eventId = str(f, "eventId");
  const picked = f.getAll("userId").map(String);
  const had = (await db.eventShift.findMany({ where: { eventId }, select: { userId: true } })).map((s) => s.userId);
  await db.eventShift.deleteMany({ where: { eventId, userId: { notIn: picked } } });
  for (const userId of picked) await db.eventShift.upsert({ where: { eventId_userId: { eventId, userId } }, update: {}, create: { eventId, userId } });
  await audit(user.id, "event", eventId, "shifts", { count: picked.length });
  const alerts = await alertEventTeam(eventId, picked.filter((id) => !had.includes(id)), had.filter((id) => !picked.includes(id)), user.id);
  refresh();
  go(`/events/${eventId}`, { ok: `Team for this event saved.${alerts ? ` ${alerts}` : ""}` });
}

/** Which event worker gets the bonus for a lead. */
export async function setCreditAction(f: FormData) {
  const { user } = await requireAccess("events", "edit");
  let workerId = str(f, "workerId") || null, workerId2 = str(f, "workerId2") || null;
  const id = str(f, "opportunityId"), back = str(f, "back") || "/events";
  // Only a teammate picked: they're the main one. Same person twice: just once.
  if (!workerId && workerId2) [workerId, workerId2] = [workerId2, null];
  if (workerId2 === workerId) workerId2 = null;
  const eventId = str(f, "eventId");
  const was = await db.opportunity.findUnique({ where: { id }, select: { eventId: true } });
  const to = eventId && eventId !== was?.eventId ? await db.event.findUnique({ where: { id: eventId }, select: { id: true, name: true, startDay: true } }) : null;
  if (to && to.startDay > todayAz()) go(back, { error: `${to.name} hasn't happened yet, so a lead can't come from it.` });
  await db.opportunity.update({ where: { id }, data: { eventWorkerId: workerId, eventWorker2Id: workerId2, ...(to ? { eventId: to.id, campaign: to.name } : {}) } });
  await audit(user.id, "opportunity", id, "event_credit", { workerId, workerId2, ...(to ? { movedTo: to.id } : {}) });
  refresh();
  go(back, { ok: to ? `Lead moved to ${to.name}.` : "Credit saved." });
}

// ───────────── Team ─────────────

export async function addTeamMemberAction(f: FormData) {
  const { user, perms } = await requireAccess("events", "edit");
  const existing = str(f, "userId");
  const rate = can(perms, "events", "approve") ? money(str(f, "hourlyRate")) ?? 0 : 0;
  let userId = existing;
  if (!existing) {
    const name = str(f, "name"), email = str(f, "email").toLowerCase();
    if (!name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) go("/events/team", { error: "Enter their name and a valid email (it's their login)." });
    if (await db.user.findUnique({ where: { email } })) go("/events/team", { error: `${email} already has a login. Pick them from "Someone who already has a login" instead.` });
    const role = await db.role.findUnique({ where: { key: "event_staff" } });
    if (!role) go("/events/team", { error: "The Events Team role is missing. Ask an owner to check Settings › Roles." });
    const password = tempPassword();
    const u = await db.user.create({ data: { name, email, phone: str(f, "phone").replace(/[^\d+]/g, "") || null, roleId: role!.id, passwordHash: await bcrypt.hash(password, 10), mustChangePassword: true } });
    await audit(user.id, "user", u.id, "create", { role: "event_staff", by: "events team page" });
    await startPaperwork(u.id, user.id);
    const sent = await sendWelcomeEmail(u.id, password, user.id);
    // Shown once on the next page, never in the address bar.
    (await cookies()).set("ryze_event_newpw", JSON.stringify({ name, email, password, sent: sent.sent, reason: sent.sent ? null : sent.reason }), { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/events/team", maxAge: 300 });
    userId = u.id;
  }
  await db.eventStaff.upsert({ where: { userId }, update: { active: true }, create: { userId, hourlyRate: rate } });
  await audit(user.id, "event_staff", userId, "add", { rate });
  refresh();
  go("/events/team", { ok: "Added to the events team." });
}

export async function updateStaffAction(f: FormData) {
  const { user } = await requireAccess("events", "approve");
  const userId = str(f, "userId");
  const data = { hourlyRate: money(str(f, "hourlyRate")) ?? 0, ranBonus: money(str(f, "ranBonus")), soldBonus: money(str(f, "soldBonus")), active: str(f, "active") !== "0" };
  await db.eventStaff.update({ where: { userId }, data });
  await audit(user.id, "event_staff", userId, "update", data);
  refresh();
  go(`/events/team/${userId}`, { ok: "Pay saved. New rates apply from their next clock-in." });
}

/** A brand ambassador's home address (managers only), for working out event mileage. Recalculates their recent days. */
export async function saveHomeAction(f: FormData) {
  const { user } = await requireAccess("events", "edit");
  const userId = str(f, "userId"), back = `/events/team/${userId}`;
  const addr = { street: str(f, "street") || null, city: str(f, "city") || null, state: str(f, "state") || "AZ", zip: str(f, "zip") || null };
  const empty = !addr.street && !addr.city && !addr.zip;
  const spot = empty ? null : await geocodeHome(addr);
  if (!empty && !spot) go(back, { error: "Couldn't find that address on the map. Check the street, city and zip." });
  await db.eventStaff.update({ where: { userId }, data: { homeStreet: addr.street, homeCity: addr.city, homeState: empty ? null : addr.state, homeZip: addr.zip,
    homeLat: spot?.lat ?? null, homeLng: spot?.lng ?? null } });
  await audit(user.id, "event_staff", userId, "home_address", { set: !empty }); // the address itself stays out of the audit log
  const n = empty ? 0 : await fillMiles({ userId, redo: true }).catch((e) => { console.error("event miles", e); return 0; });
  refresh();
  go(back, { ok: empty ? "Home address removed." : `Home address saved.${n ? ` Miles worked out for ${n} day${n === 1 ? "" : "s"}.` : ""}` });
}

export async function removeStaffAction(f: FormData) {
  const { user } = await requireAccess("events", "edit");
  const userId = str(f, "userId");
  await db.eventStaff.update({ where: { userId }, data: { active: false } });
  await audit(user.id, "event_staff", userId, "deactivate");
  refresh();
  go("/events/team", { ok: "Taken off the active team. Their past hours stay." });
}

// ───────────── Time entries (manager fixes) ─────────────

const at = (day: string, hhmm: string) => { if (!DAY.test(day) || !HHMM.test(hhmm)) throw new Error("Pick a day and time."); return azAt(day, hhmm); };

export async function saveEntryAction(f: FormData) {
  const { user } = await requireAccess("events", "edit");
  const id = str(f, "id"), userId = str(f, "userId"), back = str(f, "back") || `/events/team/${userId}`;
  try {
    const day = str(f, "day"), inAt = at(day, str(f, "in")), outT = str(f, "out");
    let outAt = outT ? at(day, outT) : null;
    if (outAt && outAt <= inAt) outAt = new Date(outAt.getTime() + 86_400_000); // past midnight
    const eventId = str(f, "eventId") || null, note = str(f, "note") || null, miles = milesOf(str(f, "miles"));
    // Miles left empty are worked out from their home address; typed miles are the manager's and are never recalculated.
    // An unchanged auto number stays auto, unless the event changed (then it's worked out again for the new event).
    const prev = id ? await db.timeEntry.findUniqueOrThrow({ where: { id } }) : null;
    const keepAuto = !!prev && miles != null && miles === prev.miles && (prev.milesSource === "auto" || prev.milesSource === "estimate");
    const milesSource = miles == null ? null : keepAuto ? (prev!.eventId === eventId ? prev!.milesSource : null) : "manager";
    const milesSet = keepAuto && prev!.eventId !== eventId ? null : miles;
    if (id) {
      await db.timeEntry.update({ where: { id }, data: { clockInAt: inAt, clockOutAt: outAt, eventId, note, miles: milesSet, milesSource, flag: null, outReason: outAt ? "manager" : null, editedById: user.id, editedAt: new Date() } });
    } else {
      const staff = await db.eventStaff.findUniqueOrThrow({ where: { userId } });
      await db.timeEntry.create({ data: { userId, eventId, clockInAt: inAt, clockOutAt: outAt, miles, milesSource, outReason: outAt ? "manager" : null, hourlyRate: staff.hourlyRate, note: note ?? "Added by a manager", editedById: user.id, editedAt: new Date() } });
    }
    await audit(user.id, "time_entry", id || userId, id ? "edit" : "add", { in: inAt.toISOString(), out: outAt?.toISOString() ?? null, miles: milesSet, milesSource });
  } catch (e) { go(back, { error: (e as Error).message }); }
  await fillMiles({ userId, days: 60 }).catch((e) => console.error("event miles", e));
  refresh();
  go(back, { ok: "Hours saved." });
}

export async function deleteEntryAction(f: FormData) {
  const { user } = await requireAccess("events", "edit");
  const id = str(f, "id"), back = str(f, "back") || "/events/team";
  await db.timeEntry.delete({ where: { id } });
  await audit(user.id, "time_entry", id, "delete");
  refresh();
  go(back, { ok: "Entry deleted." });
}

export async function clearFlagAction(f: FormData) {
  const { user } = await requireAccess("events", "edit");
  const id = str(f, "id");
  await db.timeEntry.update({ where: { id }, data: { flag: null, editedById: user.id, editedAt: new Date() } });
  refresh();
}

export async function managerClockOutAction(f: FormData) {
  const { user } = await requireAccess("events", "edit");
  await clockOut(str(f, "id"), user.id, "manager");
  refresh();
}

// ───────────── Settings › Events ─────────────

export async function saveEventSettingsAction(f: FormData) {
  const { user } = await requireAccess("events", "approve");
  const cur = await eventConfig();
  await setSetting("events.ranBonus", money(str(f, "ranBonus")) ?? cur.ranBonus, user.id);
  await setSetting("events.soldBonus", money(str(f, "soldBonus")) ?? cur.soldBonus, user.id);
  await setSetting("events.payPeriod", str(f, "payPeriod") === "biweekly" ? "biweekly" : "weekly", user.id);
  const start = str(f, "payPeriodStart");
  await setSetting("events.payPeriodStart", isDay(start) ? start : cur.payPeriodStart, user.id);
  await setSetting("events.closeGraceMinutes", Math.min(240, Math.max(0, Math.round(Number(str(f, "graceMinutes")) || 0))), user.id);
  const rate = Number(str(f, "mileageRate"));
  await setSetting("events.mileageRate", Number.isFinite(rate) && rate >= 0 && str(f, "mileageRate") !== "" ? Math.round(rate * 1000) / 1000 : cur.mileageRate, user.id);
  await setSetting("events.mileageDeductMiles", Math.min(200, Math.max(0, Number(str(f, "deductMiles")) || 0)), user.id);
  await setSetting("events.radiusFeet", Math.min(10_000, Math.max(200, Math.round(Number(str(f, "radiusFeet")) || 1000))), user.id);
  await audit(user.id, "setting", "events", "update");
  refresh();
  revalidatePath("/settings/events");
  go("/settings/events", { ok: "Saved." });
}

/** "Look up the address again" on an event whose address the map couldn't find. */
export async function relocateEventAction(f: FormData) {
  const session = await requireAccess("events", "edit");
  const id = str(f, "id");
  const ev = await db.event.findUniqueOrThrow({ where: { id } });
  const geo = await geocodeEvent(ev);
  if (geo.latitude == null || geo.locationSource === "approx") go(`/events/${id}`, { error: "The map still couldn't find that address. Check it, or tap Use my location here at the venue." });
  await db.event.update({ where: { id }, data: geo });
  await audit(session.user.id, "event", id, "relocated", { source: geo.locationSource });
  refresh();
  go(`/events/${id}`, { ok: "Looked it up again. Check the clock-in pin on the map." });
}
