import Link from "next/link";
import { requireAccess } from "@/lib/auth";
import { eventConfig, payPeriod, periodLabel } from "@/lib/events";
import { usd } from "@/lib/format";
import { saveEventSettingsAction } from "@/app/(app)/events/actions";

const input = "mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base sm:text-sm";

/** Settings › Events: brand ambassador bonuses, mileage, pay period and auto clock-out. */
export default async function EventSettingsPage({ searchParams }: { searchParams: Promise<{ ok?: string }> }) {
  await requireAccess("events", "approve");
  const sp = await searchParams;
  const c = await eventConfig();
  const now = payPeriod(c.payPeriod, 0, new Date(), c.payPeriodStart), next = payPeriod(c.payPeriod, 1, new Date(), c.payPeriodStart);
  return (
    <div className="max-w-2xl space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Events</h1>
        <p className="text-sm text-slate-600">Pay rules for brand ambassadors. Each person&apos;s hourly rate (and a different bonus, if they get one) is on their page under <Link href="/events/team" className="text-violet-700 hover:underline">Events › Team &amp; pay</Link>.</p>
      </div>
      {sp.ok && <p className="rounded-md border border-green-200 bg-green-50 px-4 py-2 text-sm text-green-900">{sp.ok}</p>}
      <form action={saveEventSettingsAction} className="space-y-4">
        <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="font-semibold text-slate-900">Bonuses</h2>
          <p className="text-sm text-slate-600">Paid to the brand ambassador who booked the lead. One or the other: the ran bonus when the appointment runs, or the sold bonus when it sells.</p>
          <div className="grid grid-cols-2 gap-3">
            <label className="text-sm text-slate-700">Ran (demo) ($)<input name="ranBonus" inputMode="decimal" defaultValue={c.ranBonus} className={input} /></label>
            <label className="text-sm text-slate-700">Sold ($)<input name="soldBonus" inputMode="decimal" defaultValue={c.soldBonus} className={input} /></label>
          </div>
        </section>
        <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="font-semibold text-slate-900">Mileage</h2>
          <div className="grid grid-cols-2 gap-3">
            <label className="text-sm text-slate-700">Per mile ($)<input name="mileageRate" inputMode="decimal" defaultValue={c.mileageRate} className={input} /></label>
            <label className="text-sm text-slate-700">Miles not paid, each day<input name="deductMiles" inputMode="decimal" defaultValue={c.deductMiles} className={input} /></label>
          </div>
          <p className="text-xs text-slate-500">Miles are worked out for each brand ambassador: driving distance from the home address on Events › Team › person to the event and back. Brand ambassadors can&apos;t enter or change their own. Example: 40 miles − {c.deductMiles} = {Math.max(0, 40 - c.deductMiles)} miles × ${c.mileageRate} = {usd(Math.max(0, 40 - c.deductMiles) * c.mileageRate, 2)}.</p>
        </section>
        <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="font-semibold text-slate-900">Pay period and clocking out</h2>
          <label className="block text-sm text-slate-700">Pay period<select name="payPeriod" defaultValue={c.payPeriod} className={input}>
            <option value="biweekly">Every two weeks</option><option value="weekly">Every week</option></select></label>
          <label className="block text-sm text-slate-700">First day of a pay period<input name="payPeriodStart" type="date" defaultValue={c.payPeriodStart} className={input} /></label>
          <p className="rounded-lg bg-violet-50 px-3 py-2 text-sm text-violet-900">This pay period: <b>{periodLabel(now)}</b>. Next one: <b>{periodLabel(next)}</b>.</p>
          <p className="text-xs text-slate-500">Pick the first day of the current pay period (or any past or future one). Periods then repeat on their own every {c.payPeriod === "weekly" ? "week" : "two weeks"} from that day, on the same weekday.</p>
          <label className="block text-sm text-slate-700">Minutes after an event closes to break down the booth (then they&apos;re clocked out)<input name="graceMinutes" type="number" min={0} max={240} defaultValue={c.graceMinutes} className={input} /></label>
          <label className="block text-sm text-slate-700">Auto clock-out distance for new events (feet)<input name="radiusFeet" type="number" min={200} max={10000} step={100} defaultValue={c.radiusFeet} className={input} /></label>
          <p className="text-xs text-slate-500">Anyone who hasn&apos;t clocked out is clocked out this many minutes after closing, and paid through then.</p>
        </section>
        <button className="rounded-lg bg-violet-700 px-5 py-2.5 font-medium text-white">Save</button>
      </form>
    </div>
  );
}
