import Link from "next/link";
import { TimeSelect } from "./time-select";
import { AddressPicker } from "@/components/address-picker";
import { PROPERTY_ORDER, addressOption } from "@/lib/properties";
import { ShadowPicker } from "./shadow-picker";
import { RepChanger } from "./rep-changer";
import { OnMyWay } from "./on-my-way";
import { StartAppointment } from "./start-appointment";
import { canStartNow, lateTone, lateWords, mapLink, milesFromHouse, NOT_AT_HOUSE_MI, skippedStart, startVia, VIA_WORDS } from "@/lib/appointment-start";
import { messageSettings, onMyWayOpen, onMyWaySent } from "@/lib/customer-messages";
import { textingReady } from "@/lib/texting";
import { db } from "@/lib/db";
import { siroReady } from "@/lib/siro";
import { siroRecordUrl } from "@/lib/siro-match";
import { getSetting } from "@/lib/settings";
import { listReps } from "@/lib/reps";
import { pickableReps } from "@/lib/rep-pick";
import { regionOf } from "@/lib/geo";
import { STATUS_WORDS, UNCONFIRMED_PILL, statusWords } from "@/lib/leads";
import { deleteAppointmentAction, updateAppointmentAction, updateAppointmentNotesAction } from "@/app/(app)/leads/actions";
import { TrashPop } from "./quick-delete-pop";
import { AppointmentStatusButtons } from "@/components/offline/appointment-status-buttons";
import { splitQualifyingNote, withoutQualifyingNote } from "@/lib/qualify";
import { CONFIRM_STATUSES } from "@/lib/permissions";

const TZ = "America/Phoenix";
const azDate = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: TZ });
const input = "rounded-md border border-slate-300 px-2 py-1.5 text-sm block";
const STATUS_STYLE: Record<string, string> = { scheduled: "bg-sky-100 text-sky-800", confirmed: "bg-teal-100 text-teal-800", ran: "bg-green-100 text-green-800", no_show: "bg-amber-100 text-amber-800", cancelled: "bg-slate-200 text-slate-600" };
const NEXT: Record<string, [keyof typeof STATUS_WORDS, string][]> = {
  scheduled: [["confirmed", "Confirm"], ["unconfirmed", "Unconfirmed issued"], ["ran", "Ran"], ["no_show", "No-show"], ["cancelled", "Cancel"]],
  confirmed: [["ran", "Ran"], ["no_show", "No-show"], ["cancelled", "Cancel"]],
  no_show: [["scheduled", "Reopen"]], cancelled: [["scheduled", "Reopen"]], ran: [],
};
/** An "Unconfirmed issued" appointment can still be confirmed if the customer answers later. */
const nextFor = (a: { status: string; unconfirmedIssued: boolean }) => a.status === "confirmed" && a.unconfirmedIssued ? [["confirmed", "Confirm"] as [keyof typeof STATUS_WORDS, string], ...NEXT.confirmed] : NEXT[a.status] ?? [];

/**
 * The customer's sales appointments at the top of their page: upcoming ones (and the one opened from the
 * calendar, `focusId`), with details and an edit form for day, time, length, rep and notes.
 */
export async function CustomerAppointments({ followHref, customerId, focusId, canEdit: canEditAny, canConfirm = false, canPickRep, canChangeRep = false, canDelete = false, userId, back, saved, booked, deleted, error }:
  { followHref?: string | null; customerId: string; focusId?: string; canEdit: boolean; canConfirm?: boolean; canPickRep: boolean; canChangeRep?: boolean; canDelete?: boolean; userId?: string; back: string; saved?: boolean; booked?: boolean; deleted?: boolean; error?: string }) {
  const [appts, reps] = await Promise.all([
    db.appointment.findMany({
      where: { customerId, OR: [{ status: { in: ["scheduled", "confirmed"] } }, ...(focusId ? [{ id: focusId }] : [])] },
      orderBy: { startAt: "asc" }, take: 5,
      include: { assignedTo: { select: { name: true } }, shadows: { select: { id: true, name: true }, orderBy: { name: "asc" } }, opportunity: { select: { id: true, propertyId: true, stage: { select: { name: true } }, property: { select: { street1: true, city: true, latitude: true, longitude: true } } } },
        customer: { select: { displayName: true, billingStreet1: true, billingCity: true, properties: { orderBy: PROPERTY_ORDER, select: { id: true, name: true, street1: true, city: true } } } } },
    }),
    canEditAny ? listReps() : Promise.resolve([]),
  ]);
  const deletedNote = deleted && <p className="rounded-md bg-green-50 border border-green-200 px-4 py-2 text-sm text-green-900">Appointment deleted. The customer and their deal are still here.</p>;
  if (!appts.length) return deletedNote ? <section id="appointments">{deletedNote}</section> : null;
  const confirmedBy = await whoConfirmed(appts.filter((a) => a.status === "confirmed").map((a) => a.id));
  const busy = canChangeRep ? await busyReps(appts.filter((a) => a.status === "scheduled" || a.status === "confirmed")) : {};
  const [omwSent, omwChannel, siroOn, siroConn] = await Promise.all([onMyWaySent(appts.map((a) => a.id)), messageSettings().then((m) => m.on_my_way.channel), siroReady(),
    getSetting("siro.integrationConnectionId")]);
  const omwNote = omwChannel === "email" ? "The customer gets an email." : !(await textingReady()) && omwChannel !== "off"
    ? (omwChannel === "text" ? "Texts start once GoHighLevel is connected, so nothing goes out yet. Switch it to email in Settings > Customer messages." : "Goes by email for now. Texts start once GoHighLevel is connected.")
    : null;
  return (
    <section id="appointments" className="space-y-3">
      {booked && <p className="rounded-md bg-green-50 border border-green-200 px-4 py-2 text-sm text-green-900">Appointment booked. It&apos;s on the Calendar now.</p>}
      {deletedNote}
      {saved && <p className="rounded-md bg-green-50 border border-green-200 px-4 py-2 text-sm text-green-900">Appointment saved.</p>}
      {error && <p className="rounded-md bg-red-50 border border-red-200 px-4 py-2 text-sm text-red-800">{error}</p>}
      {appts.map((a) => {
        const day = a.startAt.toLocaleDateString("en-CA", { timeZone: TZ });
        const hhmm = a.startAt.toLocaleTimeString("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false });
        const minutes = Math.round((a.endAt.getTime() - a.startAt.getTime()) / 60_000);
        const addr = a.opportunity?.property?.street1 || a.opportunity?.property?.city ? a.opportunity!.property! : { street1: a.customer.billingStreet1, city: a.customer.billingCity };
        // A rep limited to their own records who is only shadowing can see it, not change it.
        const canEdit = canEditAny && (canPickRep || a.assignedToId === userId);
        const editable = canEdit && (a.status === "scheduled" || a.status === "confirmed");
        const sent = omwSent[a.id] ?? [];
        const sentLine = sent.length ? `On my way sent ${sent.map((m) => `${m.sentAt.toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" })}${azDate(m.sentAt) === azDate(new Date()) ? "" : ` ${m.sentAt.toLocaleDateString("en-US", { timeZone: TZ, month: "short", day: "numeric" })}`} (${m.channels})`).join(", ")}` : null;
        return (
          <div key={a.id} className={`rounded-xl border-2 p-4 space-y-3 bg-white ${a.id === focusId ? "border-violet-500" : "border-teal-200"}`}>
            <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
              <span className="text-xs font-semibold uppercase tracking-wide text-teal-700">Sales appointment</span>
              <span className="text-lg font-semibold text-slate-900">
                {a.startAt.toLocaleString("en-US", { timeZone: TZ, weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" })}
                <span className="text-slate-500 font-normal"> – {a.endAt.toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" })}</span>
              </span>
              <span className={`text-xs rounded px-2 py-0.5 ${a.status === "confirmed" && a.unconfirmedIssued ? UNCONFIRMED_PILL : STATUS_STYLE[a.status] ?? ""}`}>{a.status === "confirmed" && a.unconfirmedIssued ? "⚠ " : ""}{statusWords(a)}</span>
              {/* Delete just this appointment, customer stays (David 2026-12-16): Owner/Admin. */}
              {canDelete && (
                <span className="-my-2 ml-auto"><TrashPop label="Delete appointment">
                  <form action={deleteAppointmentAction} className="confirm-pop-panel rounded-2xl border border-slate-200 bg-white p-5 text-left text-sm shadow-xl">
                    <input type="hidden" name="appointmentId" value={a.id} />
                    <p className="font-medium text-slate-900">Delete this appointment?</p>
                    <p className="mt-1 text-slate-500">{a.startAt.toLocaleString("en-US", { timeZone: TZ, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}{a.assignedTo ? ` with ${a.assignedTo.name}` : ""}. It comes off the Calendar for good. {a.customer.displayName} and their deal stay, and nothing is sent to them. If the lead was Booked or Confirmed, it goes back to Follow up.</p>
                    <button className="mt-3 w-full rounded-lg bg-red-600 px-4 py-2.5 text-sm font-medium text-white">Yes, delete appointment</button>
                  </form>
                </TrashPop></span>
              )}
            </div>
            <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
              <div><dt className="inline text-slate-500">Rep: </dt><dd className={`inline ${a.assignedTo ? "" : "text-amber-700"}`}>{a.assignedTo?.name ?? "No rep yet"}</dd>
                {editable && canChangeRep && reps.length > 0 && (
                  <RepChanger appointmentId={a.id} current={a.assignedToId && a.assignedTo ? { id: a.assignedToId, name: a.assignedTo.name } : null}
                    when={a.startAt.toLocaleString("en-US", { timeZone: TZ, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
                    reps={pickableReps(reps, a.assignedToId).map((r) => ({ id: r.id, name: r.name, me: r.me, busy: busy[a.id]?.[r.id] ?? null }))} />)}</div>
              {a.shadows.length > 0 && !(editable && canPickRep) && <div><dt className="inline text-slate-500">Shadowing: </dt><dd className="inline">{a.shadows.map((s) => s.name).join(", ")}</dd></div>}
              <div><dt className="inline text-slate-500">Where: </dt><dd className="inline">{[addr.street1, addr.city].filter(Boolean).join(", ") || "No address"}{addr.city ? ` · ${regionOf(addr.city)}` : ""}</dd></div>
              {confirmedBy[a.id] && <div className="sm:col-span-2 text-xs text-slate-500">{a.unconfirmedIssued ? "Issued unconfirmed" : "Confirmed"} by {confirmedBy[a.id]}</div>}
              {a.opportunity && <div><dt className="inline text-slate-500">Deal: </dt><dd className="inline">{a.opportunity.stage.name}</dd></div>}
              {splitQualifyingNote(a.notes).qualifying && <div className="sm:col-span-2 rounded-md bg-violet-50 px-2 py-1"><dt className="inline font-medium text-violet-800">Qualifying: </dt><dd className="inline text-violet-950">{splitQualifyingNote(a.notes).qualifying}</dd></div>}
              {splitQualifyingNote(a.notes).rest && !canEdit && <div className="sm:col-span-2"><dt className="inline text-slate-500">Notes: </dt><dd className="inline whitespace-pre-wrap">{splitQualifyingNote(a.notes).rest}</dd></div>}
            </dl>
            {/* Notes edit in place (Ron 2026-12-16), no re-booking. The rep sees them here, on the Calendar and in their alerts. */}
            {canEdit && (
              <details className="group rounded-lg bg-slate-50 px-3 py-2 text-sm">
                <summary className="flex cursor-pointer list-none items-start gap-2 [&::-webkit-details-marker]:hidden">
                  <span className="min-w-0 flex-1">
                    <span className="text-slate-500">Appointment notes: </span>
                    {splitQualifyingNote(a.notes).rest ? <span className="whitespace-pre-wrap text-slate-900">{splitQualifyingNote(a.notes).rest}</span> : <span className="text-slate-400">None yet</span>}
                  </span>
                  <span className="shrink-0 rounded-md border border-violet-200 bg-white px-2.5 py-1 text-xs font-medium text-violet-700 group-open:hidden">✏️ {splitQualifyingNote(a.notes).rest ? "Edit" : "Add"}</span>
                </summary>
                <form action={updateAppointmentNotesAction} className="mt-2 space-y-2">
                  <input type="hidden" name="appointmentId" value={a.id} /><input type="hidden" name="back" value={back} />
                  <textarea name="notes" rows={3} defaultValue={withoutQualifyingNote(a.notes) ?? ""} placeholder="Gate code, text when 30 min away, what they want…"
                    className="block w-full rounded-md border border-slate-300 px-3 py-2 text-base sm:text-sm" />
                  {splitQualifyingNote(a.notes).qualifying && <p className="text-xs text-slate-500">The qualifying answers stay on top by themselves. Change them in the Qualifying card.</p>}
                  <button className="w-full rounded-md bg-violet-700 px-4 py-2 text-sm font-medium text-white sm:w-auto">Save notes</button>
                </form>
              </details>
            )}
            {editable && a.opportunity && (
              <AddressPicker kind="opportunity" id={a.opportunity.id} value={a.opportunity.propertyId} label="Which address is this appointment at?" className="max-w-md"
                options={a.customer.properties.map((p) => ({ id: p.id, label: addressOption(p) }))} />)}
            {editable && canPickRep && (
              <div className="flex flex-wrap items-center gap-2 text-sm"><span className="text-slate-500">Shadowing:</span>
                <ShadowPicker appointmentId={a.id} primaryId={a.assignedToId} shadows={a.shadows} reps={reps} /></div>
            )}
            {canEdit && omwChannel !== "off" && onMyWayOpen(a) && !a.startedAt ? <OnMyWay appointmentId={a.id} last={sentLine} note={omwNote} />
              : sentLine && <p className="text-sm text-slate-600">🚗 {sentLine}</p>}
            {a.startedAt ? (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg bg-slate-50 px-3 py-2 text-sm">
                <span className="font-medium text-slate-900">▶ Started {a.startedAt.toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" })}</span>
                <span className={`rounded px-2 py-0.5 text-xs font-semibold ${lateTone(a.startAt, a.startedAt)}`}>{lateWords(a.startAt, a.startedAt)}</span>
                {a.startedOffline && <span className="text-xs text-slate-500">saved with no signal (phone&apos;s time)</span>}
                {canPickRep && a.startedVia && <span className={`text-xs ${skippedStart(a.startedVia) ? "font-medium text-amber-800" : "text-slate-500"}`}>{VIA_WORDS[startVia(a.startedVia)]}</span>}
                {canPickRep && (a.startedLat != null && a.startedLng != null ? (() => {
                  const mi = milesFromHouse(a, a.opportunity?.property);
                  return <>{mi != null && mi > NOT_AT_HOUSE_MI && <span className="rounded bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-800">⚠ Not at the house</span>}
                    <a href={mapLink(a.startedLat, a.startedLng)} target="_blank" rel="noreferrer" className="text-xs text-violet-700 underline">
                    📍 {mi == null ? "Where they started" : mi < 0.1 ? "At the house" : `${mi.toFixed(1)} mi from the house`}</a></>;
                })() : <span className="rounded bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-800">⚠ No location (phone location was off)</span>)}
              </div>
            ) : canEdit && a.assignedToId === userId && canStartNow(a) ? (
              <StartAppointment appointmentId={a.id} customer={a.customer.displayName} booked={a.startAt.toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" })} />
            ) : canPickRep && a.status === "ran" ? <p className="text-sm text-slate-500">▶ The rep didn&apos;t tap Start appointment on this one.</p> : null}
            {siroOn && (a.status === "scheduled" || a.status === "confirmed") && (
              <a href={siroRecordUrl({ id: a.id, title: `${a.type === "sales" ? "Sales appointment" : "Appointment"}: ${a.customer.displayName}` }, siroConn)}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-red-600 px-4 py-3 text-base font-semibold text-white shadow-sm hover:bg-red-700 sm:w-auto sm:inline-flex">
                <span className="inline-block h-3 w-3 rounded-full bg-white" />Start recording in Siro</a>
            )}
            {followHref && (canEditAny || a.assignedToId === userId) && (
              <Link href={`${followHref}&appt=${a.id}`} className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-800 hover:bg-rose-100">⏰ Schedule follow-up</Link>
            )}
            {canEdit && (
              <div className="flex flex-wrap gap-2">
                <AppointmentStatusButtons appointmentId={a.id} customer={a.customer.displayName} done={STATUS_WORDS}
                  buttons={nextFor(a).filter(([s]) => canConfirm || !CONFIRM_STATUSES.includes(s)).map(([s, label]) => ({ status: s, label,
                    className: `rounded-md border px-2.5 py-1 text-xs ${s === "cancelled" || s === "no_show" ? "border-slate-300 text-slate-600" : s === "unconfirmed" ? "border-amber-400 bg-amber-50 text-amber-900" : "border-teal-300 text-teal-800 hover:bg-teal-50"}` }))} />
              </div>
            )}
            {editable && (
              <details open={a.id === focusId}>
                <summary className="cursor-pointer text-sm font-medium text-violet-700">Change day, time or rep</summary>
                <form action={updateAppointmentAction} className="mt-2 flex flex-wrap items-end gap-2">
                  <input type="hidden" name="appointmentId" value={a.id} /><input type="hidden" name="back" value={back} />
                  <label className="text-xs text-slate-600">Date<input type="date" name="date" defaultValue={day} required className={input} /></label>
                  <label className="text-xs text-slate-600">Time<TimeSelect name="time" defaultValue={hhmm} required className={input} /></label>
                  <label className="text-xs text-slate-600">Length<select name="minutes" defaultValue={String(minutes)} className={input}>
                    {[...new Set([60, 90, 120, minutes])].sort((x, y) => x - y).map((m) => <option key={m} value={m}>{m % 60 ? `${(m / 60).toFixed(1)} hr` : `${m / 60} hr`}</option>)}</select></label>
                  {canPickRep && (
                    <label className="text-xs text-slate-600">Rep<select name="repId" defaultValue={a.assignedToId ?? ""} className={input}>
                      <option value="">No rep yet</option>{pickableReps(reps, a.assignedToId).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
                  )}
                  <button className="rounded-md bg-violet-700 px-3 py-1.5 text-sm font-medium text-white">Save</button>
                </form>
              </details>
            )}
          </div>
        );
      })}
    </section>
  );
}

/**
 * Who confirmed each confirmed appointment (Ron + Arash, 2026-12-11: "how does this have a confirm tag?"), from the audit log:
 * a person's name and when, or the customer themselves when they tapped Confirm on the confirmation text (no user).
 */
async function whoConfirmed(ids: string[]): Promise<Record<string, string>> {
  if (!ids.length) return {};
  const logs = await db.auditLog.findMany({ where: { entity: "appointment", entityId: { in: ids }, action: "status" }, orderBy: { createdAt: "desc" },
    select: { entityId: true, userId: true, changes: true, createdAt: true, user: { select: { name: true } } } });
  const out: Record<string, string> = {};
  for (const l of logs) {
    if (out[l.entityId] || (l.changes as { status?: string } | null)?.status !== "confirmed") continue;
    const when = l.createdAt.toLocaleString("en-US", { timeZone: TZ, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
    out[l.entityId] = `${l.userId ? l.user?.name ?? "a team member" : "the customer (confirmation text)"} · ${when}`;
  }
  return out;
}

/** For each appointment, the reps who are off then (can't pick) or already booked then (can still pick, heads-up only), with a short reason. */
async function busyReps(appts: { id: string; startAt: Date; endAt: Date }[]) {
  const out: Record<string, Record<string, string>> = {};
  if (!appts.length) return out;
  const from = new Date(Math.min(...appts.map((a) => a.startAt.getTime()))), to = new Date(Math.max(...appts.map((a) => a.endAt.getTime())));
  const [others, off] = await Promise.all([
    db.appointment.findMany({ where: { status: { in: ["scheduled", "confirmed"] }, customer: { isTest: false }, startAt: { lt: to }, endAt: { gt: from }, NOT: { id: { in: appts.map((a) => a.id) } } },
      select: { startAt: true, endAt: true, assignedToId: true, shadows: { select: { id: true } }, customer: { select: { displayName: true } } } }),
    db.timeOff.findMany({ where: { startAt: { lt: to }, endAt: { gt: from } }, select: { userId: true, startAt: true, endAt: true, source: true } }),
  ]);
  for (const a of appts) {
    const m: Record<string, string> = (out[a.id] = {});
    const overlaps = (x: { startAt: Date; endAt: Date }) => x.startAt < a.endAt && x.endAt > a.startAt;
    for (const t of off) if (overlaps(t) && (!m[t.userId] || !t.source)) m[t.userId] = t.source === "google" ? "Busy (Google Calendar)" : "Time off";
    for (const o of others) if (overlaps(o)) for (const id of [o.assignedToId, ...o.shadows.map((s) => s.id)]) if (id && !m[id]) m[id] = `Also has ${o.customer.displayName}`;
  }
  return out;
}
