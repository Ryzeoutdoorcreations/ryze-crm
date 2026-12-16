import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { phone, usd } from "@/lib/format";
import { PeriodPicker, WorkerPeriod } from "@/components/events/worker-period";
import { addDay, eventConfig, payPeriod } from "@/lib/events";
import { removeStaffAction, saveHomeAction, updateStaffAction } from "../../actions";
import { AddressFields } from "@/components/address-fields";
import { placesReady } from "@/lib/places";

const input = "mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base sm:text-sm";

/** One brand ambassador: their pay settings, and their hours, miles and bonuses for a pay period. */
export default async function TeamMemberPage({ params, searchParams }: { params: Promise<{ userId: string }>; searchParams: Promise<{ p?: string; ok?: string; error?: string }> }) {
  const { perms } = await requireAccess("events", "edit");
  const { userId } = await params;
  const sp = await searchParams;
  const staff = await db.eventStaff.findUnique({ where: { userId }, include: { user: { select: { name: true, phone: true, email: true, role: { select: { name: true } } } } } });
  if (!staff) notFound();
  const pay = can(perms, "events", "approve");
  const cfg = await eventConfig();
  const period = payPeriod(cfg.payPeriod, Math.min(0, Math.round(Number(sp.p) || 0)), new Date(), cfg.payPeriodStart);
  const events = await db.event.findMany({ where: { startDay: { lte: period.to }, endDay: { gte: addDay(period.from, -7) } }, orderBy: { startDay: "asc" }, select: { id: true, name: true } });
  const back = `/events/team/${userId}${period.offset ? `?p=${period.offset}` : ""}`;
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link href="/events/team" className="text-sm text-violet-700 hover:underline">‹ Brand ambassadors</Link>
      <div>
        <h1 className="text-2xl font-bold text-slate-900">{staff.user.name}</h1>
        <p className="flex flex-wrap gap-x-4 text-sm">
          {staff.user.phone && <a href={`tel:${staff.user.phone}`} className="text-violet-700">{phone(staff.user.phone)}</a>}
          {staff.user.phone && <a href={`sms:${staff.user.phone}`} className="text-violet-700">Text</a>}
          <span className="text-slate-500">{staff.user.role.name}{staff.active ? "" : " · not active"}</span></p>
      </div>
      {sp.ok && <p className="rounded-md border border-green-200 bg-green-50 px-4 py-2 text-sm text-green-900">{sp.ok}</p>}
      {sp.error && <p className="rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">{sp.error}</p>}

      {pay && (
        <details className="rounded-xl border border-slate-200 bg-white p-4" open={Number(staff.hourlyRate) === 0}>
          <summary className="cursor-pointer font-semibold text-slate-900">Pay: {usd(staff.hourlyRate, 2)}/hr · ran {usd(staff.ranBonus ?? cfg.ranBonus)} · sold {usd(staff.soldBonus ?? cfg.soldBonus)}</summary>
          <form action={updateStaffAction} className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <input type="hidden" name="userId" value={userId} />
            <label className="text-sm text-slate-700">Hourly rate ($)<input name="hourlyRate" inputMode="decimal" defaultValue={String(staff.hourlyRate)} className={input} /></label>
            <label className="text-sm text-slate-700">Ran bonus ($)<input name="ranBonus" inputMode="decimal" defaultValue={staff.ranBonus != null ? String(staff.ranBonus) : ""} placeholder={`${cfg.ranBonus} (standard)`} className={input} /></label>
            <label className="text-sm text-slate-700">Sold bonus ($)<input name="soldBonus" inputMode="decimal" defaultValue={staff.soldBonus != null ? String(staff.soldBonus) : ""} placeholder={`${cfg.soldBonus} (standard)`} className={input} /></label>
            <label className="text-sm text-slate-700">Status<select name="active" defaultValue={staff.active ? "1" : "0"} className={input}><option value="1">Active</option><option value="0">Not active</option></select></label>
            <p className="col-span-2 text-xs text-slate-500 sm:col-span-4">Leave a bonus empty to use the standard amount from Settings › Events. A new hourly rate counts from their next clock-in.</p>
            <button className="col-span-2 justify-self-start rounded-lg bg-violet-700 px-4 py-2 text-sm font-medium text-white sm:col-span-4">Save pay</button>
          </form>
        </details>
      )}

      <details className="rounded-xl border border-slate-200 bg-white p-4" open={staff.homeLat == null}>
        <summary className="cursor-pointer font-semibold text-slate-900">🏠 Home address{staff.homeLat == null
          ? <span className="ml-1 font-normal text-amber-700">· needed for mileage</span>
          : <span className="ml-1 font-normal text-slate-500">· {[staff.homeStreet, staff.homeCity].filter(Boolean).join(", ")}</span>}</summary>
        <form action={saveHomeAction} className="mt-3 space-y-2">
          <input type="hidden" name="userId" value={userId} />
          <AddressFields lookup={placesReady()} initial={{ street: staff.homeStreet, city: staff.homeCity, zip: staff.homeZip }} inputClass="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base sm:text-sm" />
          <p className="text-xs text-slate-500">Only managers see this. Each day they work, miles are worked out for them: driving distance from here to the event and back, minus {cfg.deductMiles} miles, at ${cfg.mileageRate} a mile. They can&apos;t change their own miles; you can, under Fix this entry.</p>
          <button className="rounded-lg bg-violet-700 px-4 py-2 text-sm font-medium text-white">Save home address</button>
        </form>
      </details>

      <PeriodPicker base={`/events/team/${userId}`} period={period} />
      <WorkerPeriod userId={userId} period={period} manage showPay={pay} back={back} events={events} />

      {staff.active && (
        <form action={removeStaffAction} className="text-right"><input type="hidden" name="userId" value={userId} />
          <button className="text-sm text-red-700 hover:underline">Take off the active team</button></form>
      )}
    </div>
  );
}
