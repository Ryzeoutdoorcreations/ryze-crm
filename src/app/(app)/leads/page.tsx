import { PhoneLabelList } from "@/components/phone-label-list";
import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { eventDays } from "@/lib/events";
import { requireAccess } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { listReps } from "@/lib/reps";
import { AddressFields } from "@/components/address-fields";
import { placesReady } from "@/lib/places";
import { BookNowFields } from "@/components/book-now-fields";
import { canSeeSlots } from "@/lib/slot-access";
import { LeadSourceFields } from "@/components/lead-source-fields";
import { QualifyFields } from "@/components/qualify-fields";
import { FocusFirst } from "@/components/focus-first";
import { addDay, eventTeam, todayAz } from "@/lib/events";
import { addLead } from "./actions";
import { activeRun } from "@/lib/tutorial-runs";
import { PracticeBanner } from "@/components/tutorial/practice-banner";

const input = "rounded-md border border-slate-300 px-2 py-1.5 text-sm";

/**
 * Book New Lead: the form a setter fills in while on the phone with someone, booking the appointment right away.
 * Leads that come in on their own (website, ads, events) have their own list, New leads (/new-leads) (David, 2026-12-02).
 */
export default async function LeadsPage({ searchParams }: { searchParams: Promise<{ full?: string; added?: string; name?: string; error?: string; booked?: string; apptDate?: string; apptTime?: string; slotArea?: string; practice?: string }> }) {
  // Leads "Add" opens this screen; "See" (the Lead pipeline with every lead) is extra. Brand ambassadors only have Add.
  const { perms, user } = await requireAccess("leads", "create");
  const seesLeads = can(perms, "leads");
  const sp = await searchParams;
  const today = todayAz();
  const book = can(perms, "scheduling", "create");
  // Training: the walkthrough opens this form with ?practice=1, and it saves a practice customer instead of a real lead.
  const practice = sp.practice === "1" && !!(await activeRun(user.id));
  const [waiting, sources, reps, events, team] = await Promise.all([
    !seesLeads ? 0 : db.opportunity.count({ where: { stage: { key: { in: ["new_lead", "contact_attempted"] } }, customer: { isTest: false } } }),
    db.leadSource.findMany({ where: { active: true, NOT: { name: { startsWith: "Jobber" } } }, orderBy: { name: "asc" } }),
    book ? listReps() : [],
    // Only events that have started (a lead can't come from one that hasn't happened yet), newest first.
    db.event.findMany({ where: { status: { not: "cancelled" }, endDay: { gte: addDay(today, -14) }, startDay: { lte: today } }, orderBy: [{ startDay: "desc" }], select: { id: true, name: true, startDay: true, endDay: true } }),
    eventTeam({ activeOnly: true }),
  ]);
  // Someone on the events team who can't see the Lead pipeline (a brand ambassador) books leads for themselves:
  // source starts on Events and they're the ambassador who gets the bonus.
  const onTeam = team.some((t) => t.userId === user.id);
  const selfOnly = onTeam && !seesLeads;
  // Brand ambassadors sign people up at a booth every time, so Book New Lead opens straight in event sign-up mode
  // (David, 2026-12-03). "Regular form" on that screen comes back here with ?full=1.
  if (selfOnly && !sp.full && !sp.added && !sp.error && !practice) {
    const q = new URLSearchParams(Object.entries({ apptDate: sp.apptDate, apptTime: sp.apptTime, slotArea: sp.slotArea }).filter((e): e is [string, string] => !!e[1]));
    redirect(`/leads/event${q.size ? `?${q}` : ""}`);
  }
  const ambassadors = (selfOnly ? team.filter((t) => t.userId === user.id) : team).map((t) => ({ id: t.userId, name: t.user.name }));
  const eventSource = onTeam ? sources.find((s) => /event/i.test(s.name))?.name : undefined;
  const runningToday = events.filter((e) => e.startDay <= today && e.endDay >= today);
  const eventToday = onTeam && runningToday.length === 1 ? runningToday[0].id : undefined;
  return (
    <div className="space-y-4 max-w-5xl">
      <div className="flex flex-wrap gap-3 items-baseline justify-between">
        <h1 className="text-2xl font-bold text-slate-900">Book New Lead</h1>
        <div className="flex gap-3 text-sm">
          <Link href="/leads/event" className="text-violet-700 hover:underline">Event sign-up mode</Link>
          {can(perms, "scheduling") && <Link href="/calendar" className="text-violet-700 hover:underline">Calendar</Link>}
        </div>
      </div>
      {practice && <PracticeBanner />}
      {sp.added && <p data-tour="lead-added" className="rounded-md bg-green-50 border border-green-200 px-4 py-2 text-sm text-green-900">
        {sp.added === "existing" ? `${sp.name} is already in the CRM with an open deal, so the inquiry was added to their history.` : `${sp.name} added as a new lead.`}
        {sp.booked ? ` Appointment booked for ${sp.booked}.` : sp.added === "new" ? (seesLeads ? <> No appointment yet, so they&apos;re waiting in <Link href="/new-leads" className="font-medium underline">Lead pipeline</Link>.</> : " No appointment yet, so the office will call them to book one.") : ""}</p>}
      {sp.error && <p className="rounded-md bg-red-50 border border-red-200 px-4 py-2 text-sm text-red-800">{sp.error}</p>}

      {seesLeads && <Link href="/new-leads" className="flex items-center justify-between gap-3 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sky-900">
        <span><span className="font-semibold">📥 Lead pipeline</span> <span className="text-sm">{waiting ? `${waiting} waiting for a call` : "All caught up"}</span></span>
        <span aria-hidden>›</span>
      </Link>}

        <section id="add-lead" className="bg-white rounded-xl border border-slate-200 p-4">
          <h2 className="font-semibold text-slate-900">Customer</h2>
          <form action={addLead} data-tour="lead-form" className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3 [&>*]:min-w-0">
            {practice && <input type="hidden" name="practice" value="1" />}
            <input name="firstName" placeholder="First name" autoComplete="off" data-autofocus defaultValue={practice ? "Practice" : undefined} className={input} />
            <input name="lastName" placeholder="Last name" autoComplete="off" defaultValue={practice ? "Lead" : undefined} className={input} />
            <input name="phone" placeholder="Phone" inputMode="tel" autoComplete="off" defaultValue={practice ? "(480) 555-0100" : undefined} className={input} />
            <input name="email" placeholder="Email" type="email" autoComplete="off" className={input} />
            <input name="phone2" placeholder="2nd phone (optional)" inputMode="tel" autoComplete="off" className={input} />
            <input name="phone2Label" placeholder="Whose? (Spouse, Work…)" list="phone2-labels" autoComplete="off" className={input} />
            <PhoneLabelList />
            <AddressFields lookup={placesReady()} />
            <LeadSourceFields sources={sources.map((s) => ({ id: s.id, name: s.name }))} events={events.map((e) => ({ id: e.id, name: `${e.name} · ${e.startDay <= today && e.endDay >= today ? "today" : eventDays(e)}` }))} defaultEventId={eventToday}
              ambassadors={ambassadors} partners={team.map((t) => ({ id: t.userId, name: t.user.name }))} defaultSource={eventSource} defaultWorkerId={onTeam ? user.id : undefined} className={input}
              addEventDay={!practice && (seesLeads || can(perms, "events", "create")) ? today : undefined} />
            <input name="notes" placeholder="What are they interested in?" className={input} />
            <QualifyFields className="sm:col-span-3" />
            {book && <BookNowFields reps={reps} date={sp.apptDate} time={sp.apptTime} area={sp.slotArea} open slots={canSeeSlots(perms, user.role.ownRecordsOnly)} selfOnly={user.role.ownRecordsOnly} />}
            <button data-tour="add-lead" className="sm:col-span-3 rounded-lg bg-violet-700 px-4 py-2.5 text-sm font-medium text-white sm:justify-self-start">Add lead</button>
          </form>
          <FocusFirst />
        </section>
    </div>
  );
}
