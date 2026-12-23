import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { ymd } from "@/lib/day-map";
import { taskWhen } from "@/lib/tasks";
import { followUpLabel } from "@/lib/follow-ups";
import { Directions } from "@/components/directions";
import { whenLabel, canEditEvent, canBookTimeOffFor, seriesInfo } from "@/lib/calendar-items";
import { shortDay } from "@/lib/time-off-repeat";
import { taskDoneAction, deleteTaskItemAction, deleteEventAction, deleteTimeOffAction } from "../../../actions";

const KINDS = { task: "Task", event: "Event", timeoff: "Time off" } as const;
const TONE = { task: "bg-amber-500", event: "bg-sky-600", timeoff: "bg-slate-400" } as const;

/** What you see when you tap a task, event or time off on the Calendar. */
export default async function CalendarItemPage({ params }: { params: Promise<{ kind: string; id: string }> }) {
  const session = await requireAccess("scheduling");
  const { user, perms } = session;
  const { kind, id } = await params;
  if (!(kind in KINDS)) notFound();
  const k = kind as keyof typeof KINDS;

  let title = "", when = "", day = ymd(new Date()), rows: [string, React.ReactNode][] = [], canEdit = false, canDelete = false;
  let kindLabel = "";
  let series: Awaited<ReturnType<typeof seriesInfo>> = null;
  let doneForm: React.ReactNode = null, deleteAction: (f: FormData) => Promise<void> = deleteTaskItemAction;

  if (k === "task") {
    const t = await db.task.findUnique({ where: { id }, include: { customer: { select: { id: true, displayName: true, phone: true, billingStreet1: true, billingCity: true, billingZip: true } }, createdBy: { select: { id: true, name: true } }, assignees: { include: { user: { select: { id: true, name: true } } } } } });
    if (!t) notFound();
    const onIt = t.createdById === user.id || t.assignees.some((a) => a.userId === user.id);
    if (user.role.ownRecordsOnly && !onIt) notFound();
    title = t.title; when = `Due ${taskWhen(t.dueAt, t.hasTime)}`; day = ymd(t.dueAt);
    const overdue = !t.completedAt && day < ymd(new Date());
    rows = [
      ["Status", t.completedAt ? <span className="font-medium text-green-700">Done {taskWhen(t.completedAt, true)}</span> : overdue ? <span className="font-medium text-red-700">Overdue</span> : "Open"],
      ...(t.customer ? [["Customer", can(perms, "customers") ? <Link href={`/customers/${t.customer.id}`} className="text-violet-700 hover:underline">{t.customer.displayName}</Link> : t.customer.displayName] as [string, React.ReactNode]] : []),
      ["Made by", t.createdBy.name],
      ...(t.assignees.length ? [["Also on it", t.assignees.map((a) => a.user.name).join(", ")] as [string, React.ReactNode]] : []),
      ...(t.notes ? [["Notes", <span key="n" className="whitespace-pre-wrap">{t.notes}</span>] as [string, React.ReactNode]] : []),
    ];
    canEdit = true; canDelete = !user.role.ownRecordsOnly || t.createdById === user.id;
    if (t.followUp) kindLabel = followUpLabel(t.followUp);
    // A follow-up: call / text / directions right here, so the rep can do it from the reminder.
    const c = t.customer, addr = c ? [c.billingStreet1, c.billingCity, c.billingZip].filter(Boolean).join(", ") : "";
    const btn = "flex flex-1 items-center justify-center gap-2 rounded-xl border border-violet-200 bg-violet-50 px-3 py-3 text-base font-semibold text-violet-800 active:bg-violet-100";
    doneForm = (
      <>
      {t.followUp && c && !t.completedAt && (c.phone || addr) && (
        <div className="mb-2 flex gap-2">
          {c.phone && <a href={`tel:${c.phone}`} className={btn}>📞 Call</a>}
          {c.phone && (t.followUp === "text" && can(perms, "ai")
            // A text follow-up: Onyx drafts it from the client's notes in RyzeOS Texts; the rep reads it and taps Send.
            ? <Link href={`/texts/${c.id}?draft=1`} className={btn}>✨ Text</Link>
            : <a href={`sms:${c.phone}`} className={btn}>💬 Text</a>)}
          {t.followUp === "visit" && addr && <Directions address={addr} className={btn}>🏠 Directions</Directions>}
        </div>
      )}
      <form action={taskDoneAction}>
        <input type="hidden" name="id" value={t.id} /><input type="hidden" name="done" value={t.completedAt ? "0" : "1"} />
        <button className={`w-full rounded-xl px-4 py-3 text-base font-semibold ${t.completedAt ? "border border-slate-300 bg-white text-slate-700" : "bg-green-600 text-white"}`}>{t.completedAt ? "Mark not done" : "✓ Mark done"}</button>
      </form>
      </>
    );
  } else if (k === "event") {
    const e = await db.calendarEvent.findUnique({ where: { id }, include: { people: { select: { id: true, name: true } }, createdBy: { select: { name: true } }, meeting: { select: { id: true } } } });
    if (!e) notFound();
    if (e.meeting) redirect(`/meetings/${e.meeting.id}`);
    if (user.role.ownRecordsOnly && e.people.length && !e.people.some((p) => p.id === user.id) && e.createdById !== user.id) notFound();
    title = e.title; when = whenLabel(e); day = ymd(e.startAt);
    rows = [
      ["Who", e.people.length ? e.people.map((p) => p.name).join(", ") : "Whole team"],
      ...(e.location ? [["Where", /^https?:\/\//.test(e.location) ? <a href={e.location} target="_blank" rel="noreferrer" className="break-all text-violet-700 hover:underline">{e.location}</a> : e.location] as [string, React.ReactNode]] : []),
      ["Added by", e.createdBy.name],
      ...(e.notes ? [["Notes", <span key="n" className="whitespace-pre-wrap">{e.notes}</span>] as [string, React.ReactNode]] : []),
    ];
    canEdit = canDelete = canEditEvent(session, e.createdById);
    deleteAction = deleteEventAction;
  } else {
    const o = await db.timeOff.findUnique({ where: { id }, include: { user: { select: { name: true } }, createdBy: { select: { id: true, name: true } } } });
    if (!o) notFound();
    if (user.role.ownRecordsOnly && o.userId !== user.id) notFound();
    const google = o.source === "google";
    series = google ? null : await seriesInfo(o.seriesId, o.userId, o.startAt);
    title = google ? `${o.user.name} is busy` : `${o.user.name} is off`; when = whenLabel(o); day = ymd(o.startAt);
    rows = google ? [
      ["From", "Their own Google Calendar (only the time shows, never the details)"],
      ["Open slots", "Nobody can book them over it. To change it, they change it in Google Calendar; RyzeOS catches up within 5 minutes."],
    ] : [
      ...(series ? [["Repeats", `Day ${series.index + 1} of ${series.count} booked together (${shortDay(series.first)} – ${shortDay(series.last)})`] as [string, React.ReactNode]] : []),
      ...(o.reason ? [["Reason", o.reason] as [string, React.ReactNode]] : []),
      ["Booked by", o.createdBy.name],
      ["Open slots", "Takes this person out of Open slots and online booking if they're a sales rep"],
    ];
    canEdit = canDelete = !google && canBookTimeOffFor(session, o.userId);
    deleteAction = deleteTimeOffAction;
  }

  return (
    <div className="mx-auto max-w-xl space-y-4 pb-24">
      <Link href={`/schedule?day=${day}`} className="text-sm text-violet-700 hover:underline">← Calendar</Link>
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="flex gap-3 p-4">
          <span className={`w-1.5 shrink-0 self-stretch rounded-full ${TONE[k]}`} />
          <div className="min-w-0 space-y-1">
            <p className="text-sm font-medium uppercase tracking-wide text-slate-500">{kindLabel || (title.endsWith(" is busy") ? "Busy" : KINDS[k])}</p>
            <h1 className="text-2xl font-bold leading-tight text-slate-900">{title}</h1>
            <p className="text-base text-slate-700">{when}</p>
          </div>
        </div>
        <dl className="divide-y divide-slate-100 border-t border-slate-100">
          {rows.map(([label, value]) => (
            <div key={label} className="grid grid-cols-[7rem_1fr] gap-3 px-4 py-3 text-sm">
              <dt className="text-slate-500">{label}</dt><dd className="min-w-0 text-slate-900">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
      {doneForm}
      {(canEdit || canDelete) && (
        <div className="flex gap-2">
          {canEdit && <Link href={`/schedule/new?type=${k}&id=${id}&day=${day}`} className="flex-1 self-start rounded-xl border border-slate-300 bg-white px-4 py-3 text-center text-base font-medium text-slate-800">Edit</Link>}
          {canDelete && (
            <details className="group flex-1">
              <summary className="cursor-pointer list-none rounded-xl border border-red-200 bg-white px-4 py-3 text-center text-base font-medium text-red-700 group-open:hidden">Delete</summary>
              {series ? (
                // Time off booked for several days: delete just this one, this and later, or all of them.
                <div className="space-y-2">
                  {([["one", "Delete just this day"], ...(series.later > 1 && series.later < series.count ? [["following", `This and later days (${series.later})`]] : []), ["all", `All ${series.count} days`]] as [string, string][]).map(([scope, label]) => (
                    <form key={scope} action={deleteAction}>
                      <input type="hidden" name="id" value={id} /><input type="hidden" name="scope" value={scope} />
                      <button className="w-full rounded-xl bg-red-600 px-4 py-3 text-base font-semibold text-white">{label}</button>
                    </form>
                  ))}
                </div>
              ) : (
                <form action={deleteAction}>
                  <input type="hidden" name="id" value={id} />
                  <button className="w-full rounded-xl bg-red-600 px-4 py-3 text-base font-semibold text-white">Yes, delete it</button>
                </form>
              )}
            </details>
          )}
        </div>
      )}
    </div>
  );
}
