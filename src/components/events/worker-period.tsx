import Link from "next/link";
import { usd } from "@/lib/format";
import { db } from "@/lib/db";
import { shortDate } from "@/components/simple-list";
import { ClockPinsMap, type ClockPin } from "./clock-pins-map";
import { OUT_REASON, feetBetween, creditPartner, creditShare, dealBonus, hoursLabel, hoursOf, payReport, timeLabel, todayAz, type PayPeriod } from "@/lib/events";
import { clearFlagAction, deleteEntryAction, saveEntryAction } from "@/app/(app)/events/actions";

const card = "rounded-xl border border-slate-200 bg-white p-4 sm:p-5";
const input = "mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-base sm:text-sm";
const hhmm = (d: Date) => d.toLocaleTimeString("en-GB", { timeZone: "America/Phoenix", hour: "2-digit", minute: "2-digit" });

/** Period picker: this pay period, the last one, and so on. */
export function PeriodPicker({ base, period, extra = {} }: { base: string; period: PayPeriod; extra?: Record<string, string> }) {
  const href = (o: number) => `${base}?${new URLSearchParams({ ...extra, ...(o ? { p: String(o) } : {}) })}`;
  return (
    <div className="flex items-center gap-2">
      <Link href={href(period.offset - 1)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" aria-label="Earlier pay period">‹</Link>
      <div className="min-w-0 flex-1 text-center">
        <p className="font-semibold text-slate-900">{period.label}</p>
        <p className="text-xs text-slate-500">{shortDate(new Date(`${period.from}T12:00:00-07:00`))} – {shortDate(new Date(`${period.to}T12:00:00-07:00`))}</p>
      </div>
      {period.offset < 0 ? <Link href={href(period.offset + 1)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" aria-label="Later pay period">›</Link>
        : <span className="rounded-lg border border-slate-100 px-3 py-2 text-sm text-slate-300">›</span>}
    </div>
  );
}

type Ev = { id: string; name: string };

/**
 * One brand ambassador's pay period: totals, every clock-in (with mileage), and the bonuses.
 * `manage` lets a manager fix times and miles. Brand ambassadors can't change miles (David 2026-12-10): they're worked out
 * from the home address on file (lib/event-miles.ts).
 */
export async function WorkerPeriod({ userId, period, manage, showPay, back, events }: { userId: string; period: PayPeriod; manage: boolean; showPay: boolean; back: string; events: Ev[] }) {
  const { rows, entries, deals, inPeriod, before, cfg } = await payReport(period, { userId });
  const r = rows[0];
  if (!r) return <p className="text-sm text-slate-500">Not on the events team.</p>;
  const myDeals = deals.filter((d) => creditShare(d, userId) > 0);
  const today = todayAz();
  const home = manage ? await db.eventStaff.findUnique({ where: { userId }, select: { homeLat: true } }) : null;
  const MILES_NOTE: Record<string, string> = { auto: " (auto)", estimate: " (estimate)", manager: " (set by manager)" };
  return (
    <div className="space-y-4">
      <section className={card}>
        <div className="grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
          {[["Hours", hoursLabel(r.hours)], ["Miles paid", `${r.paidMiles.toLocaleString()} mi`], ["Ran / sold", `${r.ran} / ${r.sold}`], ...(showPay ? [["Total pay", usd(r.total, 2)]] : [["Leads", String(r.leads)]])].map(([l, v]) => (
            <div key={l} className="rounded-lg bg-slate-50 px-2 py-2"><p className="text-lg font-bold tabular-nums text-slate-900">{v}</p><p className="text-xs text-slate-500">{l}</p></div>))}
        </div>
        {showPay && (
          <table className="mt-3 w-full text-sm"><tbody className="divide-y divide-slate-100">
            <tr><td className="py-1.5 text-slate-600">Hours · {hoursLabel(r.hours)} at {usd(r.hourlyRate, 2)}/hr</td><td className="py-1.5 text-right tabular-nums">{usd(r.hourlyPay, 2)}</td></tr>
            <tr><td className="py-1.5 text-slate-600">Mileage · {r.miles.toLocaleString()} mi − {cfg.deductMiles} mi a day = {r.paidMiles.toLocaleString()} mi × ${cfg.mileageRate}</td><td className="py-1.5 text-right tabular-nums">{usd(r.mileagePay, 2)}</td></tr>
            <tr><td className="py-1.5 text-slate-600">Bonuses · {r.ran} ran × {usd(r.ranBonus)}, {r.sold} sold × {usd(r.soldBonus)}{r.shared ? ` (${r.shared} split 50/50 with a teammate)` : ""}</td><td className="py-1.5 text-right tabular-nums">{usd(r.bonus, 2)}</td></tr>
            <tr className="font-semibold"><td className="py-1.5">Total</td><td className="py-1.5 text-right tabular-nums">{usd(r.total, 2)}</td></tr>
          </tbody></table>
        )}
        {r.missingMiles > 0 && <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">{r.missingMiles} day{r.missingMiles === 1 ? " has" : "s have"} no miles yet.{" "}
          {!manage ? "They're added from your home address. If one stays empty, ask your events manager."
            : home?.homeLat == null ? "Add their home address above and miles fill in for them." : "The event may not have a map spot yet. Type the miles under Fix this entry."}</p>}
      </section>

      <section className={card}>
        <h2 className="font-semibold text-slate-900">Hours and miles <span className="font-normal text-slate-400">{entries.length}</span></h2>
        {!entries.length && <p className="mt-1 text-sm text-slate-500">No clock-ins this pay period.</p>}
        <ul className="mt-1 divide-y divide-slate-100">{entries.map((e) => (
          <li key={e.id} className="py-3">
            <div className="flex items-baseline gap-2">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium text-slate-900">{shortDate(e.clockInAt)} · {e.event?.name ?? "No event"}</span>
                <span className="block text-sm text-slate-500">{timeLabel(e.clockInAt)} – {e.clockOutAt ? timeLabel(e.clockOutAt) : "on the clock"}{e.outReason ? ` · ${OUT_REASON[e.outReason] ?? e.outReason}` : ""}{e.miles != null ? ` · ${e.miles} mi round trip${MILES_NOTE[e.milesSource ?? ""] ?? ""}` : ""}</span>
              </span>
              <span className="shrink-0 font-semibold tabular-nums text-slate-900">{hoursLabel(hoursOf(e))}</span>
            </div>
            {e.flag && <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-amber-800">⚠︎ {e.flag}
              {manage && <form action={clearFlagAction}><input type="hidden" name="id" value={e.id} /><button className="rounded border border-amber-300 px-1.5 py-0.5 font-medium">Looks right</button></form>}</p>}
            {e.note && <p className="mt-1 text-xs text-slate-500">{e.note}</p>}
            <EntryPins e={e} />
            {manage && (
              <details className="mt-1 text-sm"><summary className="cursor-pointer text-violet-700">Fix this entry</summary>
                <form action={saveEntryAction} className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <input type="hidden" name="id" value={e.id} /><input type="hidden" name="userId" value={userId} /><input type="hidden" name="back" value={back} />
                  <label className="text-xs text-slate-600">Day<input type="date" name="day" defaultValue={todayAz(e.clockInAt)} className={input} /></label>
                  <label className="text-xs text-slate-600">Clock in<input type="time" name="in" defaultValue={hhmm(e.clockInAt)} className={input} /></label>
                  <label className="text-xs text-slate-600">Clock out<input type="time" name="out" defaultValue={e.clockOutAt ? hhmm(e.clockOutAt) : ""} className={input} /></label>
                  <label className="text-xs text-slate-600">Miles (empty = auto)<input name="miles" inputMode="decimal" defaultValue={e.miles ?? ""} className={input} /></label>
                  <label className="col-span-2 text-xs text-slate-600">Event<select name="eventId" defaultValue={e.eventId ?? ""} className={input}><option value="">No event</option>
                    {[...events, ...(e.event && !events.some((x) => x.id === e.event!.id) ? [e.event] : [])].map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
                  <label className="col-span-2 text-xs text-slate-600">Note<input name="note" defaultValue={e.note ?? ""} placeholder="Why it changed" className={input} /></label>
                  <button className="col-span-2 justify-self-start rounded-lg bg-violet-700 px-4 py-2 font-medium text-white sm:col-span-4">Save</button>
                </form>
                <form action={deleteEntryAction} className="mt-2"><input type="hidden" name="id" value={e.id} /><input type="hidden" name="back" value={back} /><button className="text-xs text-red-700">Delete this entry</button></form>
              </details>
            )}
          </li>))}</ul>
        {manage && (
          <details className="mt-2"><summary className="cursor-pointer text-sm font-medium text-violet-700">+ Add hours they forgot to clock</summary>
            <form action={saveEntryAction} className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
              <input type="hidden" name="userId" value={userId} /><input type="hidden" name="back" value={back} />
              <label className="text-xs text-slate-600">Day<input type="date" name="day" required defaultValue={today} className={input} /></label>
              <label className="text-xs text-slate-600">Clock in<input type="time" name="in" required className={input} /></label>
              <label className="text-xs text-slate-600">Clock out<input type="time" name="out" required className={input} /></label>
              <label className="text-xs text-slate-600">Miles (empty = auto)<input name="miles" inputMode="decimal" className={input} /></label>
              <label className="col-span-2 text-xs text-slate-600">Event<select name="eventId" className={input}><option value="">No event</option>{events.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
              <label className="col-span-2 text-xs text-slate-600">Note<input name="note" placeholder="e.g. phone died" className={input} /></label>
              <button className="col-span-2 justify-self-start rounded-lg bg-violet-700 px-4 py-2 text-sm font-medium text-white sm:col-span-4">Add hours</button>
            </form>
          </details>
        )}
      </section>

      <section className={card}>
        <h2 className="font-semibold text-slate-900">Bonuses</h2>
        <p className="text-xs text-slate-500">One or the other per lead: {usd(r.ranBonus)} when the appointment runs, or {usd(r.soldBonus)} when it sells. If a lead that already paid the ran bonus sells later, the rest ({usd(Math.max(0, r.soldBonus - r.ranBonus))}) is paid then. When two brand ambassadors set a lead together, they split it 50/50.</p>
        {!myDeals.length && <p className="mt-1 text-sm text-slate-500">No leads, ran or sold appointments this pay period.</p>}
        <ul className="mt-1 divide-y divide-slate-100">{myDeals.map((d) => {
          const b = dealBonus(d, inPeriod, before, r, creditShare(d, userId));
          const partner = creditPartner(d, userId);
          return (
            <li key={d.id} className="flex items-baseline gap-2 py-2.5 text-sm">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium text-slate-900">{d.customer.displayName}</span>
                <span className="block truncate text-slate-500">{d.event?.name ?? "Event"} · {b?.kind === "sold" ? `sold ${shortDate(d.soldAt)}${b.topUp ? " (ran bonus paid earlier)" : ""}` : b?.kind === "ran" ? `ran ${shortDate(d.ranAt)}` : `booked ${shortDate(d.createdAt)} · ${d.stage.name}`}</span>
                {partner && <span className="block truncate text-xs font-medium text-violet-700">🤝 Split 50/50 with {partner.name}</span>}
              </span>
              <span className="shrink-0 font-semibold tabular-nums text-slate-900">{b ? usd(b.amount) : "—"}</span>
            </li>);
        })}</ul>
      </section>
    </div>
  );
}

const away = (ft: number | null) => ft == null ? "" : ft >= 5280 ? ` · ${(ft / 5280).toFixed(1)} mi from the event address` : ` · ${ft.toLocaleString()} ft from the event address`;

/** Where the phone was at clock-in and clock-out, on a map next to the event's address. */
function EntryPins({ e }: { e: { inLat: number | null; inLng: number | null; outLat: number | null; outLng: number | null; event: { name: string; latitude: number | null; longitude: number | null } | null } }) {
  const evPin = e.event?.latitude != null && e.event.longitude != null ? { lat: e.event.latitude, lng: e.event.longitude } : null;
  const inPin = e.inLat != null && e.inLng != null ? { lat: e.inLat, lng: e.inLng } : null;
  const outPin = e.outLat != null && e.outLng != null ? { lat: e.outLat, lng: e.outLng } : null;
  if (!inPin && !outPin) return <p className="mt-1 text-xs text-slate-400">📍 No location pins (the phone didn&apos;t share its location).</p>;
  const ft = (p: { lat: number; lng: number } | null) => p && evPin ? feetBetween(p, evPin) : null;
  const pins: ClockPin[] = [
    ...(evPin ? [{ ...evPin, kind: "event" as const, title: e.event?.name ?? "Event" }] : []),
    ...(inPin ? [{ ...inPin, kind: "in" as const, title: "Clocked in here" }] : []),
    ...(outPin ? [{ ...outPin, kind: "out" as const, title: "Clocked out here" }] : []),
  ];
  return (
    <details className="mt-1 text-sm">
      <summary className="cursor-pointer text-violet-700">📍 Clock-in / out map</summary>
      <p className="mt-1 text-xs text-slate-600">
        {inPin ? <>In: <a className="text-violet-700 underline" target="_blank" rel="noreferrer" href={`https://www.google.com/maps/search/?api=1&query=${inPin.lat},${inPin.lng}`}>open in Maps</a>{away(ft(inPin))}</> : "In: no pin"}
        <br />
        {outPin ? <>Out: <a className="text-violet-700 underline" target="_blank" rel="noreferrer" href={`https://www.google.com/maps/search/?api=1&query=${outPin.lat},${outPin.lng}`}>open in Maps</a>{away(ft(outPin))}</> : "Out: no pin"}
      </p>
      <div className="mt-2"><ClockPinsMap pins={pins} height={220} /></div>
    </details>
  );
}
