import Link from "next/link";
import { requireAccess } from "@/lib/auth";
import { db } from "@/lib/db";
import { can } from "@/lib/permissions";
import { listReps } from "@/lib/reps";
import { BookNowFields } from "@/components/book-now-fields";
import { canSeeSlots } from "@/lib/slot-access";
import { AddressFields } from "@/components/address-fields";
import { placesReady } from "@/lib/places";
import { addDay, eventDays, eventTeam, todayAz } from "@/lib/events";
import { addEventLead } from "../actions";
import { activeRun } from "@/lib/tutorial-runs";
import { PracticeBanner } from "@/components/tutorial/practice-banner";
import { QualifyFields } from "@/components/qualify-fields";
import { FocusFirst } from "@/components/focus-first";

const big = "w-full rounded-lg border border-slate-300 bg-white px-4 py-3 text-lg";

/** Tablet form for the events team: big fields, saves, and clears for the next person. */
export default async function EventLeadPage({ searchParams }: { searchParams: Promise<{ event?: string; eventId?: string; workerId?: string; workerId2?: string; saved?: string; error?: string; booked?: string; dup?: string; apptDate?: string; apptTime?: string; slotArea?: string; practice?: string }> }) {
  const { perms, user } = await requireAccess("leads", "create");
  const sp = await searchParams;
  const today = todayAz();
  // Training: ?practice=1 from the walkthrough saves a practice customer (no event, no bonus, nothing sent).
  const practice = sp.practice === "1" && !!(await activeRun(user.id));
  const [reps, events, team, clock] = await Promise.all([
    can(perms, "scheduling", "create") ? listReps() : [],
    // Today's events and a few days back for late entries. Never future ones: a lead can't come from an event that hasn't happened.
    db.event.findMany({ where: { status: { not: "cancelled" }, endDay: { gte: addDay(today, -3) }, startDay: { lte: today } }, orderBy: [{ startDay: "desc" }, { opensAt: "asc" }] }),
    eventTeam({ activeOnly: true }),
    db.timeEntry.findFirst({ where: { userId: user.id, clockOutAt: null }, select: { eventId: true } }),
  ]);
  const running = events.filter((e) => e.startDay <= today && e.endDay >= today);
  const eventId = sp.eventId ?? clock?.eventId ?? (running.length === 1 ? running[0].id : "");
  const workerId = sp.workerId ?? (team.some((t) => t.userId === user.id) ? user.id : "");
  return (
    <div className="mx-auto max-w-xl space-y-4">
      <div className="flex items-baseline justify-between gap-3">
        <h1 className="text-2xl font-bold text-slate-900">Event sign-up</h1>
        <Link href="/leads?full=1" className="text-sm text-violet-700 hover:underline">Regular form</Link>
      </div>
      {practice && <PracticeBanner />}
      {sp.saved && <p data-tour="lead-added" className="rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-green-900">Thanks! {sp.saved} is saved{sp.booked ? `, with an appointment ${sp.booked}` : ""}. Ready for the next person.
        {sp.dup ? " They were already in RyzeOS with an open deal, so this was added to their history and doesn't count as a new event lead." : ""}</p>}
      {sp.error && <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-red-800">{sp.error}</p>}
      <form action={addEventLead} data-tour="lead-form" className="space-y-3">
        {practice ? <input type="hidden" name="practice" value="1" /> : events.length ? (
          <label className="block text-sm font-medium text-slate-700">Event
            <select name="eventId" defaultValue={eventId} required data-autofocus className={big}>
              <option value="" disabled>Pick the event…</option>
              {events.map((e) => <option key={e.id} value={e.id}>{e.name} · {e.startDay <= today && e.endDay >= today ? "today" : eventDays(e)}</option>)}
            </select></label>
        ) : (
          <label className="block text-sm font-medium text-slate-700">Event<input name="campaign" defaultValue={sp.event ?? ""} required data-autofocus placeholder="e.g. Tucson Home Show 2026" className={big} />
            <span className="mt-1 block text-xs font-normal text-slate-500">Add the event on the Events page so its leads are counted there.</span></label>
        )}
        {!practice && <label className="block text-sm font-medium text-slate-700">Brand ambassador who booked it (gets the bonus)
          <select name="workerId" defaultValue={workerId} className={big}>
            <option value="">{team.length ? "Not a brand ambassador" : "No brand ambassadors yet"}</option>
            {team.map((t) => <option key={t.userId} value={t.userId}>{t.user.name}</option>)}
          </select>
          {!team.length && <span className="mt-1 block text-xs font-normal text-slate-500">Add brand ambassadors on Events › Team and they&apos;ll show up here.</span>}</label>}
        {!practice && team.length > 1 && <label className="block text-sm font-medium text-slate-700">Teamed up with another brand ambassador? <span className="font-normal text-slate-500">(optional, you split the bonus 50/50)</span>
          <select name="workerId2" defaultValue={sp.workerId2 ?? ""} className={big}>
            <option value="">No, just one</option>
            {team.map((t) => <option key={t.userId} value={t.userId}>{t.user.name}</option>)}
          </select></label>}
        <div className="grid grid-cols-2 gap-3">
          <input name="firstName" placeholder="First name" required autoComplete="off" data-autofocus defaultValue={practice ? "Practice" : undefined} className={big} />
          <input name="lastName" placeholder="Last name" autoComplete="off" defaultValue={practice ? "Lead" : undefined} className={big} />
        </div>
        <input name="phone" placeholder="Phone" inputMode="tel" required autoComplete="off" defaultValue={practice ? "(480) 555-0100" : undefined} className={big} />
        <input name="email" placeholder="Email" type="email" autoComplete="off" className={big} />
        <AddressFields lookup={placesReady()} big />
        <QualifyFields big />
        <textarea name="notes" placeholder="Anything else they mentioned?" rows={2} className={big} />
        <BookNowFields reps={reps} large open date={sp.apptDate} time={sp.apptTime} area={sp.slotArea} slots={canSeeSlots(perms, user.role.ownRecordsOnly)} selfOnly={user.role.ownRecordsOnly} />
        <button data-tour="add-lead" className="w-full rounded-lg bg-violet-700 py-4 text-lg font-semibold text-white">Save and next</button>
      </form>
      <FocusFirst />
    </div>
  );
}
