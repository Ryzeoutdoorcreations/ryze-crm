import { db } from "@/lib/db";
import { Directions } from "@/components/directions";
import { requireAccess } from "@/lib/auth";
import { addDays, azMidnight, ymd } from "@/lib/day-map";
import { projectPanel } from "@/lib/projects";
import { JobChecklist } from "@/components/job-checklist";
import { PhotoBoard } from "@/components/photos/photo-board";
import { CheckInList } from "@/components/check-in-list";
import { PunchList } from "@/components/punch-list";
import { JobCompleteButton } from "@/components/job-complete-button";
import { completeBlockers } from "@/lib/job-complete";
import { ChangeOrderBanner } from "@/components/change-order-banner";
import { JobWorkOrder } from "@/components/job-work-order";
import { CrewTabs } from "@/components/crew-tabs";
import { isInvoicingCrew } from "@/lib/sub-invoices";
import Link from "next/link";

const TZ = "America/Phoenix";
const when = (d: Date | null, allDay: boolean) => !d ? "Not scheduled" : d.toLocaleString("en-US", { timeZone: TZ, weekday: "short", month: "short", day: "numeric", ...(allDay ? {} : { hour: "numeric", minute: "2-digit" }) });

/**
 * Field Crew: their own visits with the customer's name, the job address and the work order. No prices anywhere,
 * so nothing with money is even loaded from the database.
 */
export default async function MyJobsPage({ searchParams }: { searchParams: Promise<{ visit?: string; back?: string }> }) {
  const sp = await searchParams;
  // ?visit=<id> (tapped on the calendar) shows just that visit's card, but only if it's one of this crew's visits.
  const visitId = sp.visit && /^[\w-]+$/.test(sp.visit) ? sp.visit : null;
  const back = sp.back?.startsWith("/crew/calendar") ? sp.back : "/crew/calendar";
  const session = await requireAccess("projects");
  const { user } = session;
  const crew = await db.crewMember.findUnique({ where: { userId: user.id }, select: { id: true, name: true, kind: true, rateSheetId: true } });
  const today = ymd(new Date());
  const visits = crew ? await db.visit.findMany({
    where: visitId ? { id: visitId, assignments: { some: { crewMemberId: crew.id } } } : { assignments: { some: { crewMemberId: crew.id } }, OR: [{ startAt: { gte: azMidnight(addDays(today, -7)), lt: azMidnight(addDays(today, 45)) } }, { startAt: null, completedAt: null }] },
    orderBy: [{ startAt: "asc" }], take: 100,
    select: { id: true, title: true, status: true, allDay: true, startAt: true, completedAt: true, instructions: true,
      assignments: { select: { crewMember: { select: { name: true } } } },
      job: { select: { id: true, number: true, title: true,
        customer: { select: { displayName: true } },
        // Signed change orders, without prices (nothing with money is loaded here).
        changeOrders: { where: { status: "approved", appliedAt: { not: null } }, orderBy: { number: "asc" }, select: { id: true, number: true, title: true, notes: true, approvedAt: true, doneAt: true,
          lines: { orderBy: { order: "asc" }, select: { id: true, name: true, description: true, quantity: true, unit: true } } } },
        property: { select: { street1: true, street2: true, city: true, state: true, zip: true } },
        // The work order (design, products, Jobber instructions/lines) is the same JobWorkOrder the PM sees on the job page, no prices.
        quoteId: true, jobberId: true, jobberInstructions: true } } },
  }) : [];
  const upcoming = visitId ? visits : visits.filter((v) => !v.completedAt && (!v.startAt || ymd(v.startAt) >= today));
  const done = visits.filter((v) => !upcoming.includes(v));
  // Check-ins, photos and the crew's checklist steps, shown once per job (on its first card).
  const jobIds = [...new Set([...upcoming, ...done].map((v) => v.job?.id).filter(Boolean))] as string[];
  const panels = new Map(await Promise.all(jobIds.map(async (id) => [id, await projectPanel(session, id)] as const)));
  const blockers = new Map(await Promise.all(jobIds.map(async (id) => [id, await completeBlockers(id)] as const)));
  const shownPanel = new Set<string>();
  // Subs send their invoice from the job once Job complete is done (just the status here: nothing with money is loaded).
  const isSub = !!crew && isInvoicingCrew(crew);
  const invoiced = new Map(isSub && jobIds.length ? (await db.subInvoice.findMany({ where: { crewMemberId: crew!.id, jobId: { in: jobIds } }, select: { jobId: true, status: true } }))
    .map((i) => [i.jobId, i.status] as const) : []);

  const card = (v: (typeof visits)[number]) => {
    const p = v.job?.property;
    const address = p ? [p.street1, p.street2, [p.city, p.state].filter(Boolean).join(", "), p.zip].filter(Boolean).join(", ") : null;
    return (
      <li key={v.id} className="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
        <div className="flex flex-wrap items-baseline gap-x-3">
          <span className="font-semibold text-slate-900">{when(v.startAt, v.allDay)}</span>
          <span className="text-slate-700">{v.job?.customer.displayName ?? v.title}</span>
          {v.job && <span className="text-xs text-slate-500">Job #{v.job.number}</span>}
          {v.completedAt && <span className="ml-auto text-xs rounded bg-green-100 text-green-800 px-2 py-0.5">Done</span>}
        </div>
        {address && <Directions address={address} className="block text-left text-violet-700">📍 {address}</Directions>}
        <p className="text-sm text-slate-600">{v.job?.title ?? v.title}{v.assignments.length > 1 ? ` · Crew: ${v.assignments.map((a) => a.crewMember.name).join(", ")}` : ""}</p>
        {v.instructions && <p className="text-sm whitespace-pre-wrap rounded-md bg-amber-50 border border-amber-200 p-2 text-amber-900">{v.instructions}</p>}
        {v.job && v.job.changeOrders.length > 0 && <ChangeOrderBanner cos={v.job.changeOrders} showPrices={false} canTick back="/crew" />}
        {v.job && panels.has(v.job.id) && !shownPanel.has(v.job.id) && (() => {
          const jobId = v.job.id, pm = panels.get(jobId)!;
          shownPanel.add(jobId);
          const steps = pm.checklist.steps.filter((st) => st.who === "crew");
          return (
            <div className="space-y-3 border-t border-slate-100 pt-3">
              {steps.length > 0 && <JobChecklist jobId={jobId} mode="crew" {...pm.checklist} steps={steps} />}
              <details>
                <summary className="cursor-pointer text-sm font-medium text-slate-800">Photos ({pm.board.photos.length})</summary>
                <div className="mt-2"><PhotoBoard photos={pm.board.photos} requirements={pm.board.requirements} customerId={pm.board.customerId} jobId={jobId} access={"add"} tags={["after", "before", "issue"]} defaultTag="after" /></div>
              </details>
              <details open={pm.punch.length > 0 || pm.signOffs.length > 0}>
                <summary className="cursor-pointer text-sm font-medium text-slate-800">Walkthrough: punch list &amp; customer sign-off{pm.signOffs.length ? " ✓" : ""}</summary>
                <div className="mt-2"><PunchList jobId={jobId} items={pm.punch} signOffs={pm.signOffs} canEdit canDeleteAll={false} customerName={v.job.customer.displayName} /></div>
              </details>
              {(() => { const b = blockers.get(jobId)!, walk = pm.checklist.steps.find((st) => st.kind === "photos");
                return <JobCompleteButton jobId={jobId} customerName={v.job.customer.displayName} missing={b.missing} openPunch={b.openPunch} openChangeOrders={b.openChangeOrders}
                  signed={pm.signOffs.length > 0} done={!!walk?.done && !walk.automatic} />; })()}
              {isSub && (() => {
                const st = invoiced.get(jobId), walk = pm.checklist.steps.find((x) => x.kind === "photos"), finished = !!v.completedAt || (!!walk?.done && !walk.automatic);
                if (!st && !finished) return null;
                return <Link href={`/crew/invoices/${jobId}`} className={`block rounded-xl px-4 py-3 text-center text-base font-semibold ${st === "submitted" ? "border border-sky-200 bg-sky-50 text-sky-800" : st === "returned" ? "bg-red-600 text-white" : "bg-violet-700 text-white"}`}>
                  {st === "submitted" ? "🧾 Invoice sent · view it" : st === "returned" ? "🧾 Invoice sent back: fix and resend" : "🧾 Send your invoice"}</Link>;
              })()}
              {pm.checkIns.length > 0 && (
                <details>
                  <summary className="cursor-pointer text-sm font-medium text-slate-800">Past check-ins ({pm.checkIns.length})</summary>
                  <div className="mt-2"><CheckInList checkIns={pm.checkIns} photos={pm.photos} /></div>
                </details>
              )}
            </div>
          );
        })()}
        {v.job && (() => {
          const wo = <JobWorkOrder jobId={v.job.id} quoteId={v.job.quoteId} jobberInstructions={v.job.jobberInstructions} fromJobber={!!v.job.jobberId} visitNotes={[]} />;
          // Open by default on upcoming visits; tucked away on finished ones so the list stays short.
          return v.completedAt ? <details><summary className="cursor-pointer text-sm font-medium text-slate-800">Work order</summary><div className="mt-2">{wo}</div></details> : wo;
        })()}
      </li>
    );
  };

  return (
    <div className="space-y-5 max-w-3xl">
      <CrewTabs active={visitId ? "calendar" : "list"} invoices={isSub} />
      {visitId && <Link href={back} className="inline-block text-sm font-medium text-violet-700">‹ Back to calendar</Link>}
      {!crew && <p className="rounded-md bg-amber-50 border border-amber-200 px-4 py-3 text-sm text-amber-900">Your login isn&apos;t linked to a crew name yet. Ask the office to link it in Settings, then Users.</p>}
      {crew && <ul className="space-y-3">{upcoming.map(card)}{!upcoming.length && <li className="text-center text-slate-500 py-8">{visitId ? "This visit isn’t on your crew any more." : "No upcoming jobs."}</li>}</ul>}
      {done.length > 0 && <><h2 className="font-semibold text-slate-700">Last 7 days</h2><ul className="space-y-3">{done.map(card)}</ul></>}
    </div>
  );
}
