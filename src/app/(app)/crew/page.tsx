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
import { designLabel } from "@/lib/photos";

const TZ = "America/Phoenix";
const when = (d: Date | null, allDay: boolean) => !d ? "Not scheduled" : d.toLocaleString("en-US", { timeZone: TZ, weekday: "short", month: "short", day: "numeric", ...(allDay ? {} : { hour: "numeric", minute: "2-digit" }) });

/**
 * Field Crew: their own visits with the customer's name, the job address and the work order. No prices anywhere,
 * so nothing with money is even loaded from the database.
 */
export default async function MyJobsPage() {
  const session = await requireAccess("projects");
  const { user } = session;
  const crew = await db.crewMember.findUnique({ where: { userId: user.id }, select: { id: true, name: true } });
  const today = ymd(new Date());
  const visits = crew ? await db.visit.findMany({
    where: { assignments: { some: { crewMemberId: crew.id } }, OR: [{ startAt: { gte: azMidnight(addDays(today, -7)), lt: azMidnight(addDays(today, 45)) } }, { startAt: null, completedAt: null }] },
    orderBy: [{ startAt: "asc" }], take: 100,
    select: { id: true, title: true, status: true, allDay: true, startAt: true, completedAt: true, instructions: true,
      assignments: { select: { crewMember: { select: { name: true } } } },
      job: { select: { id: true, number: true, title: true,
        customer: { select: { displayName: true } },
        // Signed change orders, without prices (nothing with money is loaded here).
        changeOrders: { where: { status: "approved", appliedAt: { not: null } }, orderBy: { number: "asc" }, select: { id: true, number: true, title: true, notes: true, approvedAt: true, doneAt: true,
          lines: { orderBy: { order: "asc" }, select: { id: true, name: true, description: true, quantity: true, unit: true } } } },
        property: { select: { street1: true, street2: true, city: true, state: true, zip: true } },
        // The design (site drawing, 3D designs) comes over from the signed quote by itself (David, 2026-12-05). Pictures only, no prices.
        quote: { select: { approvedOptionId: true, workDescription: true, images: { where: { lineItemId: null, OR: [{ source: { startsWith: "sitemap:" } }, { source: { in: ["pergola3d", "bbq3d"] } }, { source: { startsWith: "arcsite:" } }] },
          select: { id: true, optionId: true, source: true }, orderBy: { createdAt: "asc" } }, options: { select: { id: true, selected: true, lineItems: { where: { isOptional: false }, orderBy: { order: "asc" },
          select: { id: true, name: true, description: true, quantity: true, unit: true, selections: { select: { id: true, group: { select: { name: true } }, option: { select: { name: true } } } } } } } } } } } } },
  }) : [];
  const upcoming = visits.filter((v) => !v.completedAt && (!v.startAt || ymd(v.startAt) >= today));
  const done = visits.filter((v) => !upcoming.includes(v));
  // Check-ins, photos and the crew's checklist steps, shown once per job (on its first card).
  const jobIds = [...new Set([...upcoming, ...done].map((v) => v.job?.id).filter(Boolean))] as string[];
  const panels = new Map(await Promise.all(jobIds.map(async (id) => [id, await projectPanel(session, id)] as const)));
  const blockers = new Map(await Promise.all(jobIds.map(async (id) => [id, await completeBlockers(id)] as const)));
  const shownPanel = new Set<string>();

  const card = (v: (typeof visits)[number]) => {
    const p = v.job?.property;
    const address = p ? [p.street1, p.street2, [p.city, p.state].filter(Boolean).join(", "), p.zip].filter(Boolean).join(", ") : null;
    const q = v.job?.quote;
    const option = q?.options.find((o) => o.id === q.approvedOptionId) ?? q?.options.find((o) => o.selected) ?? q?.options[0];
    const designs = (q?.images ?? []).filter((i) => !i.optionId || i.optionId === option?.id);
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
              {pm.checkIns.length > 0 && (
                <details>
                  <summary className="cursor-pointer text-sm font-medium text-slate-800">Past check-ins ({pm.checkIns.length})</summary>
                  <div className="mt-2"><CheckInList checkIns={pm.checkIns} photos={pm.photos} /></div>
                </details>
              )}
            </div>
          );
        })()}
        {option && (option.lineItems.length > 0 || designs.length > 0 || !!q?.workDescription) && (
          <details open={!v.completedAt}>
            <summary className="cursor-pointer text-sm font-medium text-slate-800">Work order ({option.lineItems.length} item{option.lineItems.length === 1 ? "" : "s"}){v.job?.changeOrders.length ? <span className="font-semibold text-orange-700"> + change order{v.job.changeOrders.length === 1 ? "" : "s"} above</span> : null}</summary>
            {q?.workDescription && (
              <div className="mt-2 rounded-md border border-violet-200 bg-violet-50 p-2 text-sm" data-testid="work-description">
                <p className="text-xs font-semibold uppercase tracking-wide text-violet-800">📝 Description of work</p>
                <p className="mt-0.5 whitespace-pre-wrap text-slate-800">{q.workDescription}</p>
              </div>)}
            {designs.length > 0 && v.job && (
              <div className="mt-2 flex gap-2 overflow-x-auto pb-1">{designs.map((d) => (
                <a key={d.id} href={`/jobs/${v.job!.id}/image/${d.id}`} target="_blank" rel="noreferrer" className="shrink-0">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/jobs/${v.job!.id}/image/${d.id}`} alt={designLabel(d.source) ?? "Design"} loading="lazy" className="h-36 w-auto max-w-[16rem] rounded-lg border border-slate-200 bg-white object-contain" />
                  <span className="mt-0.5 block text-xs text-slate-500">{designLabel(d.source) ?? "Design"}</span>
                </a>))}</div>)}
            <ul className="mt-2 space-y-1 text-sm">
              {option.lineItems.map((l) => (
                <li key={l.id} className="border-t border-slate-100 pt-1">
                  <span className="font-medium">{Number(l.quantity).toLocaleString()} {l.unit.toLowerCase()}</span> · {l.name}
                  {l.description && <p className="text-slate-500 whitespace-pre-wrap">{l.description}</p>}
                  {l.selections.map((s) => <p key={s.id} className="font-medium text-violet-800">{s.group.name}: {s.option?.name ?? "not chosen yet (ask the office)"}</p>)}
                </li>
              ))}
            </ul>
          </details>
        )}
      </li>
    );
  };

  return (
    <div className="space-y-5 max-w-3xl">
      <h1 className="text-2xl font-bold text-slate-900">My jobs</h1>
      {!crew && <p className="rounded-md bg-amber-50 border border-amber-200 px-4 py-3 text-sm text-amber-900">Your login isn&apos;t linked to a crew name yet. Ask the office to link it in Settings, then Users.</p>}
      {crew && <ul className="space-y-3">{upcoming.map(card)}{!upcoming.length && <li className="text-center text-slate-500 py-8">No upcoming jobs.</li>}</ul>}
      {done.length > 0 && <><h2 className="font-semibold text-slate-700">Last 7 days</h2><ul className="space-y-3">{done.map(card)}</ul></>}
    </div>
  );
}
