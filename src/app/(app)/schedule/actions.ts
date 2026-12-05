"use server";
/** What the Calendar's + button books: a sales appointment for an existing customer, a task, an event or time off. */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAccess } from "@/lib/auth";
import { db } from "@/lib/db";
import { customerScope } from "@/lib/scope";
import { bookAppointment, leadSourceId } from "@/lib/leads";
import { salesStage } from "@/lib/sales-flow";
import { audit } from "@/lib/audit";
import { createTask, updateTask, setTaskDone, deleteTask } from "@/lib/tasks";
import { saveCalendarEvent, deleteCalendarEvent, saveTimeOff, deleteTimeOff, canEditEvent, canBookTimeOffFor } from "@/lib/calendar-items";
import { PROPERTY_ORDER } from "@/lib/properties";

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
  try {
    if (!customerId) throw new Error("Pick the customer.");
    if (!day || !time) throw new Error("Pick a date and time.");
    const c = await db.customer.findFirst({ where: { id: customerId, AND: [customerScope(session)] }, include: { properties: { take: 1, orderBy: PROPERTY_ORDER } } });
    if (!c) throw new Error("You can't book for that customer.");
    let opp = await db.opportunity.findFirst({ where: { customerId: c.id, stage: { isWon: false, isLost: false } }, orderBy: { updatedAt: "desc" } });
    if (!opp) {
      // Every new deal needs a lead source (CFO review, 2026-12-04): the customer's, or one picked on the form.
      const picked = await leadSourceId(str(f, "source"));
      const sourceId = picked ?? c.leadSourceId;
      if (!sourceId) throw new Error("Pick a lead source: this customer doesn't have one yet.");
      if (!c.leadSourceId) await db.customer.update({ where: { id: c.id }, data: { leadSourceId: sourceId } });
      const stage = await salesStage("new_lead");
      opp = await db.opportunity.create({ data: { title: `${c.displayName} project`, customerId: c.id, propertyId: c.properties[0]?.id ?? null, stageId: stage.id, leadSourceId: sourceId } });
      await db.activity.create({ data: { type: "lead_created", body: "New deal started from the Calendar (existing customer)", customerId: c.id, opportunityId: opp.id, userId: session.user.id } });
      await audit(session.user.id, "opportunity", opp.id, "lead_created", { from: "calendar" });
    }
    else if (!opp.leadSourceId && str(f, "source")) await db.opportunity.update({ where: { id: opp.id }, data: { leadSourceId: await leadSourceId(str(f, "source")) } });
    await bookAppointment({ opportunityId: opp.id, repId: session.user.role.ownRecordsOnly ? session.user.id : str(f, "repId") || null, startAt: new Date(`${day}T${time}:00-07:00`),
      minutes: Number(str(f, "minutes")) || 90, notes: str(f, "notes") || null }, session.user.id);
    revalidatePath(`/customers/${c.id}`);
  } catch (e) {
    if (isNext(e)) throw e;
    back(f, (e as Error).message);
  }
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
      const ev = await db.calendarEvent.findUnique({ where: { id } });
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
  const ev = await db.calendarEvent.findUnique({ where: { id: str(f, "id") } });
  if (!ev || !(canEditEvent(s, ev.createdById))) throw new Error("You can't delete that event.");
  await deleteCalendarEvent(ev.id, s.user.id);
  done(ev.startAt.toLocaleDateString("en-CA", { timeZone: "America/Phoenix" }));
}

// ───────── Time off ─────────

export async function saveTimeOffAction(f: FormData) {
  const s = await requireAccess("scheduling");
  const id = str(f, "id"), w = when(f), userId = str(f, "userId") || s.user.id;
  try {
    if (!(canBookTimeOffFor(s, userId))) throw new Error("You can only book your own time off.");
    if (id) {
      const cur = await db.timeOff.findUnique({ where: { id } });
      if (!cur || !(canBookTimeOffFor(s, cur.userId))) throw new Error("You can't change that time off.");
    }
    await saveTimeOff({ userId, ...w, reason: str(f, "reason") }, s.user.id, id || undefined);
  } catch (e) {
    if (isNext(e)) throw e;
    back(f, (e as Error).message);
  }
  done(w.day);
}

export async function deleteTimeOffAction(f: FormData) {
  const s = await requireAccess("scheduling");
  const t = await db.timeOff.findUnique({ where: { id: str(f, "id") } });
  if (!t || !(canBookTimeOffFor(s, t.userId))) throw new Error("You can't delete that time off.");
  await deleteTimeOff(t.id, s.user.id);
  done(t.startAt.toLocaleDateString("en-CA", { timeZone: "America/Phoenix" }));
}

/** Customer search for the sales appointment form: name, phone, email or street. */
export async function searchCalendarCustomersAction(q: string) {
  const s = await requireAccess("scheduling");
  const term = q.trim();
  if (term.length < 2) return [];
  const rows = await db.customer.findMany({ where: { isTest: false, mergedIntoId: null, AND: [customerScope(s)], OR: [
    { displayName: { contains: term, mode: "insensitive" } }, { phone: { contains: term.replace(/\D/g, "") || term } },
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
