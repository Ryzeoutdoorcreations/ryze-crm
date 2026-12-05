import Link from "next/link";
import { CONFIRM_TYPES, RESPONSE_LABEL, tomorrowConfirmations } from "@/lib/appointment-confirm";
import { hhmmLabel } from "@/lib/events";
import { textingReady } from "@/lib/texting";
import { emailReady } from "@/lib/email";
import { runConfirmationsNow, saveConfirmations } from "./actions";

const TZ = "America/Phoenix";
const input = "rounded-md border border-slate-300 bg-white px-2 py-1.5 text-base sm:text-sm";
const at = (d: Date) => d.toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" });
const when = (d: Date) => d.toLocaleString("en-US", { timeZone: TZ, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/** Settings › Automations: the day-before "please confirm" texts/emails and how tomorrow's appointments stand. */
export async function ConfirmationsSection({ canEdit }: { canEdit: boolean }) {
  const { date, cfg, rows, movedAway } = await tomorrowConfirmations();
  const texting = (await textingReady()), email = (await emailReady());
  const dayName = new Date(`${date}T12:00:00-07:00`).toLocaleDateString("en-US", { timeZone: TZ, weekday: "long", month: "long", day: "numeric" });
  const counts = { confirmed: 0, waiting: 0, notSent: 0, other: 0 };
  const status = rows.map((r) => {
    const c = r.confirmation && r.confirmation.startAt.getTime() === r.startAt.getTime() ? r.confirmation : null;
    if (r.status === "confirmed") { counts.confirmed++; return { tone: "green", text: c?.response === "confirmed" ? `Confirmed by customer ${at(c.respondedAt!)}` : c?.response === "rescheduled" ? "Picked this time themselves" : "Confirmed" }; }
    if (c?.response) { counts.other++; return { tone: "amber", text: RESPONSE_LABEL[c.response] ?? c.response }; }
    if (c?.firstSentAt) { counts.waiting++; return { tone: "slate", text: `No answer yet · sent ${at(c.firstSentAt)}${c.resentAt ? ` and ${at(c.resentAt)}` : ""}` }; }
    counts.notSent++; return { tone: "slate", text: `Not sent yet (goes at ${hhmmLabel(cfg.sendAt)})` };
  });
  const toneCls: Record<string, string> = { green: "bg-green-100 text-green-800", amber: "bg-amber-100 text-amber-900", slate: "bg-slate-100 text-slate-700" };

  return (
    <section id="confirmations" className="scroll-mt-20 space-y-3">
      <h2 className="pt-2 text-lg font-semibold text-slate-900">Confirm appointments the day before</h2>
      <p className="text-sm text-slate-600">The day before each appointment, the customer gets a text and an email with a link where they tap <b>Confirm</b> or <b>Reschedule</b>.
        Confirm marks the appointment Confirmed (the lead moves to Confirmed). Reschedule shows open times from the <Link href="/slots" className="text-violet-700 hover:underline">Open slots</Link> board,
        or they can ask us to call. The office gets a 🔔 when someone reschedules. Appointments the office already confirmed are skipped.</p>
      <p className="text-sm text-slate-600">Texting (HighLevel): <b className={texting ? "text-green-700" : "text-red-700"}>{texting ? "connected" : "not connected, so only the email goes for now"}</b>
        {" "}· Email: <b className={email ? "text-green-700" : "text-red-700"}>{email ? "connected" : "not connected"}</b> ·{" "}
        <Link href="/settings/customer-messages#appt_confirm" className="text-violet-700 hover:underline">Edit the wording</Link></p>

      <form action={saveConfirmations} className="bg-white rounded-xl border border-slate-200 p-4 space-y-4">
        <fieldset disabled={!canEdit} className="space-y-4 min-w-0">
          <label className="flex items-center gap-2 font-medium text-slate-900"><input type="checkbox" name="enabled" defaultChecked={cfg.enabled} className="h-5 w-5" /> Send day-before confirmations</label>
          <div className="grid gap-3 sm:grid-cols-3 text-sm text-slate-700">
            <label className="block">First message (day before)<input type="time" name="sendAt" defaultValue={cfg.sendAt} step={900} className={`${input} mt-1 block w-full`} /></label>
            <label className="block">If no answer by<input type="time" name="answerBy" defaultValue={cfg.answerBy} step={900} className={`${input} mt-1 block w-full`} /></label>
            <label className="block">Send it again at<input type="time" name="resendAt" defaultValue={cfg.resendAt} step={900} className={`${input} mt-1 block w-full`} /></label>
          </div>
          <p className="text-xs text-slate-500">Arizona time, checked every 15 minutes. Appointments booked after the first message went out still get one, until 8 PM.</p>
          <div className="text-sm text-slate-700"><p className="mb-1.5">Which appointments</p>
            <div className="flex flex-wrap gap-2">{Object.entries(CONFIRM_TYPES).map(([k, l]) => (
              <label key={k} className="flex items-center gap-1.5 rounded-full border border-slate-300 px-3 py-1.5"><input type="checkbox" name="types" value={k} defaultChecked={cfg.types.includes(k)} /> {l}</label>))}</div></div>
          <div className="text-sm text-slate-700 space-y-1.5"><p>When a customer picks a new open time</p>
            <label className="flex items-start gap-2"><input type="radio" name="onPick" value="move" defaultChecked={cfg.onPick === "move"} className="mt-1" /><span>Move the appointment there right away (keeps the rep if they&apos;re free, otherwise it needs a rep) and tell the office</span></label>
            <label className="flex items-start gap-2"><input type="radio" name="onPick" value="office" defaultChecked={cfg.onPick === "office"} className="mt-1" /><span>Don&apos;t move it: send the request to the office to move and call them</span></label></div>
        </fieldset>
        {canEdit && <div className="flex flex-wrap gap-2">
          <button className="rounded-md bg-violet-700 px-4 py-2 text-sm font-medium text-white">Save</button>
          <button formAction={runConfirmationsNow} className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm text-slate-700">Send what&apos;s due now</button>
        </div>}
      </form>

      <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="font-semibold text-slate-900">Tomorrow, {dayName}</p>
          <p className="text-xs text-slate-500">{counts.confirmed} confirmed · {counts.waiting} waiting · {counts.other} need the office · {counts.notSent} not sent yet</p>
        </div>
        <ul className="divide-y divide-slate-100">
          {rows.map((r, i) => (
            <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
              <span className="w-16 shrink-0 font-medium text-slate-900">{at(r.startAt)}</span>
              <Link href={`/customers/${r.customer.id}`} className="min-w-0 grow truncate text-violet-700 hover:underline">{r.customer.displayName}</Link>
              <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${toneCls[status[i].tone]}`}>{status[i].text}</span>
            </li>
          ))}
          {movedAway.map((m) => (
            <li key={m.appointment.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
              <span className="w-16 shrink-0 text-slate-400 line-through">{at(m.startAt)}</span>
              <Link href={`/customers/${m.appointment.customer.id}`} className="min-w-0 grow truncate text-violet-700 hover:underline">{m.appointment.customer.displayName}</Link>
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">{RESPONSE_LABEL[m.response!]}{m.newStartAt ? `: ${when(m.newStartAt)}` : ""}</span>
            </li>
          ))}
          {!rows.length && !movedAway.length && <li className="py-4 text-center text-sm text-slate-500">No appointments tomorrow.</li>}
        </ul>
      </div>
    </section>
  );
}
