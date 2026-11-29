import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { jobScope } from "@/lib/scope";
import { daysSince } from "@/lib/format";
import { addDays, azMidnight, dayLabel, ymd } from "@/lib/day-map";
import { checklistsFor } from "@/lib/projects";
import { PERMIT_WAIT_DAYS } from "@/lib/permits";

const TZ = "America/Phoenix";
const DEFAULT_STALE_DAYS = 10;
const time = (d: Date) => d.toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" });

type Flag = { jobId: string; text: string; tone: "red" | "amber" };

/** Project management home: the PM's open jobs, this week on site, and what needs attention. */
export default async function ProjectsPage({ searchParams }: { searchParams: Promise<{ who?: string }> }) {
  const session = await requireAccess("projects");
  if (!can(session.perms, "production")) redirect("/crew");
  const { user } = session;
  const { who } = await searchParams;

  const stages = await db.pipelineStage.findMany({ where: { pipeline: "PRODUCTION" }, orderBy: { order: "asc" } });
  const openIds = stages.filter((s) => !s.isWon && !s.isLost).map((s) => s.id);
  const openWhere = { ...jobScope(session), customer: { isTest: false }, stageId: { in: openIds }, serviceCall: { is: null } };
  // Service calls live on their own page (/service), so they stay off the project list.
  const myCount = await db.job.count({ where: { ...openWhere, projectManagerId: user.id } });
  const mine = who === "mine" || (who !== "all" && myCount > 0);
  const where = { ...openWhere, ...(mine ? { projectManagerId: user.id } : {}) };

  const today = ymd(new Date());
  const dow = new Date(`${today}T12:00:00-07:00`).getDay();
  const weekStart = addDays(today, -((dow + 6) % 7)), weekEnd = addDays(weekStart, 7);
  const jobs = await db.job.findMany({ where, orderBy: { stageEnteredAt: "asc" },
    select: { id: true, number: true, title: true, stageEnteredAt: true, startAt: true, projectManagerId: true, stage: true,
      customer: { select: { displayName: true } }, property: { select: { city: true } }, projectManager: { select: { name: true } } } });
  const ids = jobs.map((j) => j.id);
  const [lists, visits, todaysCheckIns, permits, poIssues] = await Promise.all([
    checklistsFor(ids),
    db.visit.findMany({ where: { jobId: { in: ids }, startAt: { gte: azMidnight(weekStart), lt: azMidnight(addDays(weekEnd, 7)) } }, orderBy: { startAt: "asc" },
      select: { id: true, jobId: true, startAt: true, allDay: true, completedAt: true, title: true, assignments: { select: { crewMember: { select: { name: true } } } } } }),
    db.jobCheckIn.findMany({ where: { jobId: { in: ids }, createdAt: { gte: azMidnight(today) } }, select: { jobId: true }, distinct: ["jobId"] }),
    db.jobPermit.findMany({ where: { jobId: { in: ids }, status: { not: "approved" } }, select: { jobId: true, name: true, status: true, submittedAt: true } }),
    db.purchaseOrder.findMany({ where: { jobId: { in: ids }, status: "issue" }, select: { jobId: true, number: true, deliveryNote: true, vendor: { select: { name: true } } } }),
  ]);
  const byId = new Map(jobs.map((j) => [j.id, j]));
  const checkedInToday = new Set(todaysCheckIns.map((c) => c.jobId));

  // What needs the PM's attention, most urgent first.
  const flags: Flag[] = [];
  for (const v of visits) {
    if (!v.jobId || !v.startAt || ymd(v.startAt) !== today || v.completedAt) continue;
    if (!checkedInToday.has(v.jobId) && !flags.some((f) => f.jobId === v.jobId && f.text.startsWith("Crew"))) flags.push({ jobId: v.jobId, tone: "amber", text: "Crew on site today, no check-in yet" });
  }
  for (const j of jobs) {
    const c = lists.get(j.id)!;
    const delivered = c.steps.find((s) => s.auto === "pos_received");
    const nextVisit = visits.find((v) => v.jobId === j.id && v.startAt && ymd(v.startAt) >= today)?.startAt ?? null;
    const startsOn = nextVisit ?? (j.startAt && ymd(j.startAt) >= today ? j.startAt : null);
    if (startsOn && delivered && !delivered.done && ymd(startsOn) <= addDays(today, 3)) flags.push({ jobId: j.id, tone: "red", text: `Starts ${dayLabel(ymd(startsOn))}, materials not delivered yet` });
    for (const po of poIssues.filter((x) => x.jobId === j.id)) flags.push({ jobId: j.id, tone: "red", text: `PO #${po.number}${po.vendor ? ` (${po.vendor.name})` : ""} short / damaged${po.deliveryNote ? `: ${po.deliveryNote}` : ""}` });
    for (const p of permits.filter((x) => x.jobId === j.id)) {
      if (p.status === "denied") flags.push({ jobId: j.id, tone: "red", text: `${p.name} was denied` });
      else if (p.status === "needed" && startsOn && ymd(startsOn) <= addDays(today, 7)) flags.push({ jobId: j.id, tone: "red", text: `Starts ${dayLabel(ymd(startsOn))}, ${p.name} not submitted yet` });
      else if (p.status === "submitted" && p.submittedAt && daysSince(p.submittedAt) > PERMIT_WAIT_DAYS) flags.push({ jobId: j.id, tone: "amber", text: `${p.name} waiting ${daysSince(p.submittedAt)} days` });
    }
    const stale = j.stage?.staleAfterDays ?? DEFAULT_STALE_DAYS, inStage = daysSince(j.stageEnteredAt);
    if (j.stage?.key !== "on_hold" && inStage > stale) flags.push({ jobId: j.id, tone: "amber", text: `${inStage} days in ${j.stage?.name}` });
    if (!j.projectManagerId) flags.push({ jobId: j.id, tone: "amber", text: "No project manager" });
  }
  flags.sort((a, b) => (a.tone === b.tone ? 0 : a.tone === "red" ? -1 : 1));

  const week = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const thisWeek = visits.filter((v) => v.startAt && ymd(v.startAt) < weekEnd);
  const readyToClose = jobs.filter((j) => j.stage?.key === "payment_pending").length;
  const tiles = [
    { label: "Open jobs", value: jobs.length, href: "#jobs" },
    { label: "Need attention", value: new Set(flags.map((f) => f.jobId)).size, href: "#attention", tone: flags.length ? "text-amber-700" : "" },
    { label: "Crew visits this week", value: thisWeek.length, href: "#week" },
    { label: "Payment pending", value: readyToClose, href: "#jobs" },
  ];
  const ATTENTION_LIMIT = 12;

  return (
    <div className="space-y-5 max-w-5xl">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Projects</h1>
          <p className="text-sm text-slate-500">{mine ? "Jobs where you're the project manager." : "Every open job."}</p>
        </div>
        <div className="flex rounded-full bg-slate-100 p-0.5 text-sm">
          <Link href="/projects?who=mine" className={`rounded-full px-3 py-1 ${mine ? "bg-white shadow-sm font-medium text-slate-900" : "text-slate-600"}`}>Mine {myCount}</Link>
          <Link href="/projects?who=all" className={`rounded-full px-3 py-1 ${!mine ? "bg-white shadow-sm font-medium text-slate-900" : "text-slate-600"}`}>All</Link>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {tiles.map((t) => (
          <a key={t.label} href={t.href} className="rounded-xl border border-slate-200 bg-white px-4 py-3">
            <p className={`text-2xl font-bold tabular-nums ${t.tone ?? ""}`}>{t.value}</p><p className="text-xs text-slate-500">{t.label}</p></a>))}
      </div>

      <section id="attention" className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 space-y-2 scroll-mt-20">
        <h2 className="font-semibold text-slate-900">Needs attention</h2>
        {flags.length ? (
          <ul className="divide-y divide-slate-100">
            {flags.slice(0, ATTENTION_LIMIT).map((f, i) => { const j = byId.get(f.jobId)!; return (
              <li key={i}><Link href={`/jobs/${j.id}`} className="flex items-center gap-3 py-2.5 text-sm">
                <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${f.tone === "red" ? "bg-red-600" : "bg-amber-500"}`} />
                <span className="min-w-0 flex-1"><span className="font-medium text-slate-900">{j.customer.displayName}</span> <span className="text-slate-400">#{j.number}</span>
                  <span className="block text-slate-600">{f.text}</span></span>
                <span className="text-slate-300">›</span></Link></li>); })}
          </ul>
        ) : <p className="text-sm text-slate-500">Nothing right now. 👍</p>}
        {flags.length > ATTENTION_LIMIT && <p className="text-xs text-slate-500">And {flags.length - ATTENTION_LIMIT} more. The oldest jobs are listed first.</p>}
      </section>

      <section id="week" className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 space-y-3 scroll-mt-20">
        <div className="flex items-baseline justify-between"><h2 className="font-semibold text-slate-900">This week on site</h2>
          <Link href={`/production/calendar?view=week&day=${today}`} className="text-sm text-violet-700 hover:underline">Calendar</Link></div>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {week.map((d) => {
            const vs = thisWeek.filter((v) => ymd(v.startAt!) === d);
            if (!vs.length && d < today) return null;
            return (
              <div key={d} className={`rounded-lg border p-2.5 ${d === today ? "border-violet-300 bg-violet-50/50" : "border-slate-200"}`}>
                <p className={`text-xs font-semibold uppercase tracking-wide ${d === today ? "text-violet-800" : "text-slate-500"}`}>{d === today ? "Today" : dayLabel(d)}</p>
                {vs.length ? <ul className="mt-1 space-y-1.5">{vs.map((v) => { const j = byId.get(v.jobId!)!; return (
                  <li key={v.id}><Link href={`/jobs/${j.id}`} className="block text-sm leading-tight">
                    <span className="font-medium text-slate-900">{j.customer.displayName}</span>
                    <span className="block text-xs text-slate-500">{v.allDay ? "All day" : time(v.startAt!)} · {v.assignments.map((a) => a.crewMember.name).join(", ") || "No crew"}
                      {d === today && (checkedInToday.has(j.id) ? <span className="text-green-700"> · checked in ✓</span> : !v.completedAt && <span className="text-amber-700"> · no check-in</span>)}</span>
                  </Link></li>); })}</ul> : <p className="mt-1 text-sm text-slate-400">Nothing booked</p>}
              </div>
            );
          })}
        </div>
      </section>

      <section id="jobs" className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 space-y-2 scroll-mt-20">
        <h2 className="font-semibold text-slate-900">Open jobs <span className="text-sm font-normal text-slate-400">{jobs.length}</span></h2>
        {jobs.length ? (
          <ul className="divide-y divide-slate-100">
            {stages.filter((s) => openIds.includes(s.id)).flatMap((s) => jobs.filter((j) => j.stage?.id === s.id)).map((j) => {
              const c = lists.get(j.id)!;
              return (
                <li key={j.id}><Link href={`/jobs/${j.id}#checklist`} className="flex items-center gap-3 py-2.5">
                  <span className="min-w-0 flex-1 text-sm">
                    <span className="font-medium text-slate-900">{j.customer.displayName}</span> <span className="text-slate-400">#{j.number}</span>
                    <span className="block truncate text-slate-500">{c.next ? <>Next: <span className="text-slate-700">{c.next.name}</span></> : "Checklist done"}
                      {!mine && <> · {j.projectManager?.name ?? "No PM"}</>}</span>
                    <span className="flex items-center gap-1.5 text-xs text-slate-500 sm:hidden"><span className="h-2 w-2 rounded-full" style={{ background: j.stage?.color ?? "#94a3b8" }} />
                      {j.stage?.name} · {c.done}/{c.total} · {daysSince(j.stageEnteredAt)}d</span>
                  </span>
                  <span className="hidden sm:flex w-40 shrink-0 items-center gap-2">
                    <span className="h-1.5 flex-1 rounded-full bg-slate-100 overflow-hidden"><span className="block h-full bg-green-500" style={{ width: `${(c.done / Math.max(1, c.total)) * 100}%` }} /></span>
                    <span className="text-xs tabular-nums text-slate-500">{c.done}/{c.total}</span></span>
                  <span className="hidden sm:block w-48 shrink-0 text-right text-xs">
                    <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: j.stage?.color ?? "#94a3b8" }} />{j.stage?.name}</span>
                    <span className="block text-slate-400">{daysSince(j.stageEnteredAt)} days in stage</span></span>
                  <span className="text-slate-300 sm:hidden">›</span>
                </Link></li>
              );
            })}
          </ul>
        ) : <p className="text-sm text-slate-500">{mine ? "No open jobs where you're the project manager. Tap All to see every job." : "No open jobs."}</p>}
      </section>
    </div>
  );
}
