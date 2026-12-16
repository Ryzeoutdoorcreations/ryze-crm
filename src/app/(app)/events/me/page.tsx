import Link from "next/link";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { EventsTabs } from "@/components/events/events-tabs";
import { PeriodPicker, WorkerPeriod } from "@/components/events/worker-period";
import { ClockCard } from "@/components/events/clock-card";
import { clockCardFor, eventConfig, payPeriod, HOME_OMIT } from "@/lib/events";

/** A brand ambassador's own hours, miles, bonuses and pay. */
export default async function MyHoursPage({ searchParams }: { searchParams: Promise<{ p?: string; ok?: string; error?: string }> }) {
  const { perms, user } = await requireAccess("events");
  const sp = await searchParams;
  const [staff, cfg, clock] = await Promise.all([db.eventStaff.findUnique({ where: { userId: user.id }, omit: HOME_OMIT }), eventConfig(), clockCardFor(user.id)]);
  const period = payPeriod(cfg.payPeriod, Math.min(0, Math.round(Number(sp.p) || 0)), new Date(), cfg.payPeriodStart);
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-2xl font-bold text-slate-900">My hours</h1>
      <EventsTabs perms={perms} on="me" onTeam={!!staff?.active} />
      {sp.ok && <p className="rounded-md border border-green-200 bg-green-50 px-4 py-2 text-sm text-green-900">{sp.ok}</p>}
      {sp.error && <p className="rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">{sp.error}</p>}
      {!staff ? <p className="rounded-xl border border-slate-200 bg-white px-4 py-6 text-center text-sm text-slate-500">You&apos;re not on the events team. <Link href="/events" className="text-violet-700">Back to Events</Link></p> : (
        <>
          {clock?.entry && <ClockCard {...clock} />}
          <PeriodPicker base="/events/me" period={period} />
          <WorkerPeriod userId={user.id} period={period} manage={false} showPay back={`/events/me${period.offset ? `?p=${period.offset}` : ""}`} events={[]} />
        </>
      )}
    </div>
  );
}
