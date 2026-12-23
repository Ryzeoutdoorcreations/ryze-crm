"use server";
/** What the Calendar's + button books: a sales appointment for an existing customer, a task, an event or time off. */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAccess } from "@/lib/auth";
import { db } from "@/lib/db";
import { customerScope } from "@/lib/scope";
import { bookForCustomer } from "@/lib/book-customer";
import { createTask, updateTask, setTaskDone, deleteTask } from "@/lib/tasks";
import { scheduleFollowUp } from "@/lib/follow-ups";
import { PROPERTY_ORDER } from "@/lib/properties";
import { saveCalendarEvent, deleteCalendarEvent, bookTimeOff, updateTimeOff, deleteTimeOff, canEditEvent, canBookTimeOffFor, type SeriesScope } from "@/lib/calendar-items";
import type { Repeat } from "@/lib/time-off-repeat";
import { ymd } from "@/lib/day-map";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const back = (f: FormData, err: string) => {
  const to = str(f, "back") || "/schedule";
  redirect(`${to}${to.includes("?") ? "&" : "?"}error=${encodeURIComponent(err)}`);
};
const done = (day: string) => {
  revalidatePath("/schedule"); revalidatePath("/slots"); revalidatePath("/production/calendar");
  redirect(`/schedule?day=${day}`);
};
const dayOf = (f: FormData) => (/^\d{4}-\d{2}-\d{2}$/.test(str(f, "day")) ? str(f, "day") : "");
const isNext = (e: unknown) => typeof e === "object" && e !== null && "digest" in e && String((e as { digest: unknown }).digest).startsWith("NEXT_");

/** Sales appointment for a customer already in RyzeOS: books it on their open deal, or starts a new deal. */
export async function bookCustomerAppointmentAction(f: FormData) {
  const session = await requireAccess("scheduling", "create");
  const customerId = str(f, "customerId"), day = dayOf(f), time = str(f, "time");
  const fromCustomer = str(f, "from") === "customer";
  let apptId = "";
  try {
    if (!customerId) throw new Error("Pick the customer.");
    if (!day || !time) throw new Error("Pick a date and time.");
    const { customer: c, appointment } = await bookForCustomer(session, { customerId, startAt: new Date(`${day}T${time}:00-07:00`), minutes: Number(str(f, "minutes")) || 90,
      repId: str(f, "repId") || null, notes: str(f, "notes") || null, source: str(f, "source") || null,
      propertyId: str(f, "propertyId") || null, newDeal: str(f, "deal") === "new", from: fromCustomer ? "the customer page" : undefined });
    apptId = appointment.id;
    revalidatePath(`/customers/${c.id}`); revalidatePath("/new-leads"); revalidatePath("/pipeline");
  } catch (e) {
    if (isNext(e)) throw e;
    back(f, (e as Error).message);
  }
  // Booked from the customer's page: go back there, with the new appointment open at the top.
  if (fromCustomer) { revalidatePath("/schedule"); revalidatePath("/slots"); redirect(`/customers/${customerId}?appt=${apptId}&booked=1#appointments`); }
  done(day);
}

/** A client follow-up (call, text or visit) at a date + time, for the rep (David 2026-12-09). Saved as a task. */
export async function scheduleFollowUpAction(f: FormData) {
  const s = await requireAccess("scheduling");
  const customerId = str(f, "customerId"), day = dayOf(f);
  try {
    await scheduleFollowUp(s, { customerId, how: str(f, "how"), day, time: str(f, "time"), repId: str(f, "repId") || null, note: str(f, "note"), appointmentId: str(f, "appointmentId") || null });
    revalidatePath(`/customers/${customerId}`); revalidatePath("/pipeline"); revalidatePath("/");
  } catch (e) {
    if (isNext(e)) throw e;
    back(f, (e as Error).message);
  }
  if (str(f, "from") === "customer") { revalidatePath("/schedule"); redirect(`/customers/${customerId}?followup=1#follow-up`); }
  // Set from a Lead pipeline card: back to the board, where the card now shows the call-back time.
  if (str(f, "from") === "leads") { revalidatePath("/schedule"); revalidatePath("/new-leads"); redirect("/new-leads"); }
  done(day);
}

const people = (f: FormData) => f.getAll("people").map(String).filter(Boolean);
const when = (f: FormData) => ({ day: dayOf(f), endDay: str(f, "endDay"), allDay: f.get("allDay") === "1", start: str(f, "start"), end: str(f, "end") });

// ───────── Tasks ─────────

async function taskYouCanTouch(id: string) {
  const s = await requireAccess("scheduling");
  const t = await db.task.findUnique({ where: { id }, include: { assignees: { select: { userId: true } } } });
  if (!t) throw new Error("That task is gone.");
  if (s.user.role.ownRecordsOnly && t.createdById !== s.user.id && !t.assignees.some((a) => a.userId === s.user.id)) throw new Error("That isn't your task.");
  return { s, t };
}

export async function saveTaskAction(f: FormData) {
  const s = await requireAccess("scheduling");
  const id = str(f, "id"), day = dayOf(f);
  try {
    const customerId = str(f, "customerId") || null;
    if (customerId && !(await db.customer.count({ where: { id: customerId, AND: [customerScope(s)] } }))) throw new Error("You can't add tasks for that client.");
    const p = { title: str(f, "title"), day, time: str(f, "time"), notes: str(f, "notes"), customerId, assigneeIds: people(f) };
    if (id) { await taskYouCanTouch(id); await updateTask(id, p, s.user.id); } else await createTask(p, s.user.id);
    if (customerId) revalidatePath(`/customers/${customerId}`);
  } catch (e) {
    if (isNext(e)) throw e;
    back(f, (e as Error).message);
  }
  done(day);
}

export async function taskDoneAction(f: FormData) {
  const { s, t } = await taskYouCanTouch(str(f, "id"));
  await setTaskDone(t.id, str(f, "done") === "1", s.user.id);
  revalidatePath("/schedule"); revalidatePath(`/schedule/item/task/${t.id}`);
  if (t.customerId) revalidatePath(`/customers/${t.customerId}`);
}

export async function deleteTaskItemAction(f: FormData) {
  const { s, t } = await taskYouCanTouch(str(f, "id"));
  if (s.user.role.ownRecordsOnly && t.createdById !== s.user.id) throw new Error("Only the person who made it can delete it.");
  const day = t.dueAt.toLocaleDateString("en-CA", { timeZone: "America/Phoenix" });
  await deleteTask(t.id, s.user.id);
  done(day);
}

// ───────── Events ─────────

export async function saveEventAction(f: FormData) {
  const s = await requireAccess("scheduling", "create");
  const id = str(f, "id"), w = when(f);
  try {
    if (id) {
      const ev = await db.calendarEvent.findFirst({ where: { id, meeting: null } }); // video meetings are changed on their own screen
      if (!ev || !(canEditEvent(s, ev.createdById))) throw new Error("You can't change that event.");
    }
    await saveCalendarEvent({ title: str(f, "title"), ...w, location: str(f, "location"), notes: str(f, "notes"), peopleIds: people(f) }, s.user.id, id || undefined);
  } catch (e) {
    if (isNext(e)) throw e;
    back(f, (e as Error).message);
  }
  done(w.day);
}

export async function deleteEventAction(f: FormData) {
  const s = await requireAccess("scheduling");
  const ev = await db.calendarEvent.findFirst({ where: { id: str(f, "id"), meeting: null } });
  if (!ev || !(canEditEvent(s, ev.createdById))) throw new Error("You can't delete that event.");
  await deleteCalendarEvent(ev.id, s.user.id);
  done(ev.startAt.toLocaleDateString("en-CA", { timeZone: "America/Phoenix" }));
}

// ───────── Time off ─────────

/** How often, from the time off form: one time, several picked days, or every week on set weekdays until an end date. */
function repeatFrom(f: FormData): Repeat {
  const mode = str(f, "repeat");
  if (mode === "dates") return { mode, dates: str(f, "dates").split(",").map((d) => d.trim()).filter(Boolean) };
  if (mode === "weekly") return { mode, weekdays: f.getAll("weekdays").map((x) => Number(x)).filter((n) => Number.isInteger(n)), every: Number(str(f, "every")) || 1, until: str(f, "until") };
  return { mode: "once" };
}
const scopeOf = (f: FormData): SeriesScope => (["following", "all"].includes(str(f, "scope")) ? (str(f, "scope") as SeriesScope) : "one");

export async function saveTimeOffAction(f: FormData) {
  const s = await requireAccess("scheduling");
  const id = str(f, "id"), w = when(f), userId = str(f, "userId") || s.user.id;
  let goTo = w.day;
  try {
    if (!(canBookTimeOffFor(s, userId))) throw new Error("You can only book your own time off.");
    if (id) {
      const cur = await db.timeOff.findUnique({ where: { id } });
      if (!cur || !(canBookTimeOffFor(s, cur.userId))) throw new Error("You can't change that time off.");
      if (cur.source === "google") throw new Error("That busy time comes from Google Calendar. Change it there.");
      const scope = scopeOf(f);
      // Changing the whole series keeps each day's own date, so the calendar opens on the day being edited.
      if (scope !== "one" && cur.seriesId) {
        goTo = ymd(cur.startAt);
        await updateTimeOff(id, { userId, ...w, day: goTo, endDay: goTo, reason: str(f, "reason") }, scope, s.user.id);
      } else {
        await updateTimeOff(id, { userId, ...w, reason: str(f, "reason") }, "one", s.user.id);
      }
    } else {
      const repeat = repeatFrom(f);
      goTo = await bookTimeOff({ userId, ...w, reason: str(f, "reason") }, repeat, s.user.id);
    }
  } catch (e) {
    if (isNext(e)) throw e;
    back(f, (e as Error).message);
  }
  done(goTo);
}

export async function deleteTimeOffAction(f: FormData) {
  const s = await requireAccess("scheduling");
  const t = await db.timeOff.findUnique({ where: { id: str(f, "id") } });
  if (!t || !(canBookTimeOffFor(s, t.userId))) throw new Error("You can't delete that time off.");
  if (t.source === "google") throw new Error("That busy time comes from Google Calendar. Change it there.");
  await deleteTimeOff(t.id, s.user.id, scopeOf(f));
  done(ymd(t.startAt));
}

/** Customer search for the sales appointment form: name, phone, email or street. */
export async function searchCalendarCustomersAction(q: string) {
  const s = await requireAccess("scheduling");
  const term = q.trim();
  if (term.length < 2) return [];
  const rows = await db.customer.findMany({ where: { isTest: false, mergedIntoId: null, AND: [customerScope(s)], OR: [
    { displayName: { contains: term, mode: "insensitive" } }, { phone: { contains: term.replace(/\D/g, "") || term } }, { phone2: { contains: term.replace(/\D/g, "") || term } },
    { email: { contains: term, mode: "insensitive" } }, { billingStreet1: { contains: term, mode: "insensitive" } },
    { properties: { some: { street1: { contains: term, mode: "insensitive" } } } }] },
    orderBy: { updatedAt: "desc" }, take: 10,
    select: { id: true, displayName: true, billingStreet1: true, billingCity: true, billingZip: true, properties: { take: 1, orderBy: PROPERTY_ORDER, select: { street1: true, city: true, zip: true } } } });
  return rows.map((c) => {
    const p = c.properties[0];
    const street = p?.street1 || c.billingStreet1 || "", city = p?.city || c.billingCity || "", zip = p?.zip || c.billingZip || "";
    return { id: c.id, name: c.displayName, street, city, zip };
  });
}
