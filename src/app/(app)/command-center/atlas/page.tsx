import Link from "next/link";
import { requireCommandCenter } from "@/lib/command-center/access";
import { atlasBoard, type BoardRow } from "@/lib/atlas/board";
import { MARGIN_LABEL, MARGIN_REVIEW, READINESS_LABEL, type MarginBand, type ReadinessBand } from "@/lib/atlas/policy";
import { RULES_PENDING, type Requirement } from "@/lib/atlas/readiness";

export const dynamic = "force-dynamic";

const AZ = "America/Phoenix";
const usd = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);
const when = (d: Date) => d.toLocaleString("en-US", { timeZone: AZ, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const RB: Record<ReadinessBand, string> = { ready: "bg-emerald-100 text-emerald-800", conditional: "bg-sky-100 text-sky-800", at_risk: "bg-amber-100 text-amber-900", not_ready: "bg-red-100 text-red-800", unknown: "bg-slate-100 text-slate-600" };
const MB: Record<MarginBand, string> = { excellent: "bg-emerald-100 text-emerald-800", healthy: "bg-emerald-50 text-emerald-800", at_risk: "bg-amber-100 text-amber-900", high_risk: "bg-orange-100 text-orange-900", critical: "bg-red-100 text-red-800", unknown: "bg-slate-100 text-slate-600" };
const SEV = { critical: "text-red-700", high: "text-orange-700", moderate: "text-amber-700", low: "text-slate-500" } as const;
const ICON = { met: "✅", unmet: "❌", unknown: "❔", na: "–" } as const;

/**
 * ATLAS production board (ATLAS package v1.0, Phase 1, David 2026-12-20). Owner only, read only, shadow mode:
 * readiness and handoff checks flag problems but block nothing, and nothing is sent to anyone.
 */
export default async function AtlasPage({ searchParams }: { searchParams: Promise<{ job?: string; show?: string }> }) {
  await requireCommandCenter();
  const sp = await searchParams;
  const b = await atlasBoard();
  const show = (sp.show ?? "upcoming") as "upcoming" | "handoff" | "all";
  const list = show === "handoff" ? b.handoff : show === "all" ? b.rows : b.upcoming;
  const blocked = b.upcoming.filter((r) => r.readiness.criticalBlocked).length;
  const risky = b.rows.filter((r) => ["high_risk", "critical"].includes(r.margin.band)).length;
  const unknownMargin = b.rows.filter((r) => r.margin.band === "unknown").length;
  const backlog = b.rows.reduce((a, r) => a + r.contractValue, 0);

  return (
    <div className="mx-auto min-w-0 max-w-5xl space-y-4">
      <header className="space-y-1">
        <Link href="/command-center" className="text-sm text-violet-700">‹ AI Command Center</Link>
        <h1 className="text-2xl font-bold text-slate-900">ATLAS · Production director <span className="ml-1 rounded-full bg-slate-100 px-2 py-0.5 align-middle text-xs font-medium text-slate-600">Shadow mode</span></h1>
        <p className="text-sm text-slate-600">Handoff and install-readiness checks on every open production job, plus margin bands. As of {when(b.asOf)} · Policy {b.policyVersion === 0 ? "approved defaults" : `version ${b.policyVersion}`} · <Link href="/command-center/atlas/policy" className="text-violet-700">Policy settings ›</Link></p>
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">Preview. ATLAS only reads: it doesn&apos;t block jobs, move stages, change crews, order materials or message customers or staff. Authority stays at level 2 (analyze and recommend). Each of those needs its own phase and your approval.</p>
      </header>

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Tile title="Installs in the next 14 days" value={String(b.upcoming.length)} sub={`${b.upcoming.filter((r) => r.readiness.band === "ready").length} ready · ${blocked} with a critical blocker`} />
        <Tile title="Newly sold / pre-production" value={String(b.handoff.length)} sub={`${b.handoff.filter((r) => r.readiness.blockers.some((x) => x.group === "handoff" && (x.severity === "critical" || x.severity === "high"))).length} missing a critical or high handoff item`} />
        <Tile title="Margin high risk or critical" value={String(risky)} sub={`${unknownMargin} open jobs with margin unknown`} />
        <Tile title="Open jobs · contracted value" value={`${b.rows.length} · ${usd(backlog)}`} sub="Backlog = contract value of open production jobs (not reduced for work done)" />
      </section>

      <nav className="flex flex-wrap gap-2 text-sm">
        {([["upcoming", `Upcoming installs (${b.upcoming.length})`], ["handoff", `Handoff (${b.handoff.length})`], ["all", `All open jobs (${b.rows.length})`]] as const).map(([k, label]) => (
          <Link key={k} href={`/command-center/atlas?show=${k}`} className={`rounded-full px-3 py-1 ${show === k ? "bg-violet-600 text-white" : "bg-slate-100 text-slate-700"}`}>{label}</Link>
        ))}
      </nav>

      <section className="space-y-2">
        {!list.length && <p className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-500">No jobs here.</p>}
        {list.map((r) => <JobCard key={r.id} r={r} open={sp.job === r.id} show={show} />)}
      </section>

      <section className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
        <h2 className="font-semibold text-amber-950">Not checked yet (rules pending)</h2>
        <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-amber-900">{RULES_PENDING.map((x) => <li key={x}>{x}</li>)}</ul>
      </section>
      <p className="text-xs text-slate-500">Score = met requirements ÷ requirements that apply, equal weights; unknown counts as not met. Any critical item not met = Not ready, whatever the score. Margin = Reports › Profit per job math; review: {(["at_risk", "high_risk", "critical"] as const).map((k) => `${MARGIN_LABEL[k]} → ${MARGIN_REVIEW[k]}`).join(" · ")}.</p>
    </div>
  );
}

function JobCard({ r, open, show }: { r: BoardRow; open: boolean; show: string }) {
  const q = r.readiness;
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <Link href={`/jobs/${r.id}`} className="font-semibold text-slate-900">Job #{r.number} · {r.customer}</Link>
          <p className="text-xs text-slate-500">{r.stageName}{r.nextVisit ? ` · install ${when(r.nextVisit.startAt)}` : " · no install booked"}{r.projectManager ? ` · PM ${r.projectManager}` : " · no PM"}</p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className={`rounded-full px-2 py-0.5 font-medium ${RB[q.band]}`}>{READINESS_LABEL[q.band]}{q.score != null ? ` · ${q.score}%` : ""}</span>
          <span className={`rounded-full px-2 py-0.5 font-medium ${MB[r.margin.band]}`}>Margin {r.margin.pct != null ? `${r.margin.pct}%` : "unknown"}{r.margin.pct != null && r.margin.estimate ? " (est.)" : ""}</span>
        </div>
      </div>
      {q.blockers.length > 0 && (
        <ul className="mt-2 space-y-0.5 text-sm">
          {q.blockers.slice(0, open ? 20 : 3).map((x) => <Blocker key={x.key} x={x} />)}
          {!open && q.blockers.length > 3 && <li className="text-xs text-slate-500">+{q.blockers.length - 3} more</li>}
        </ul>
      )}
      <div className="mt-2 flex justify-end">
        <Link href={open ? `/command-center/atlas?show=${show}` : `/command-center/atlas?show=${show}&job=${r.id}#${r.id}`} id={r.id} className="text-xs font-medium text-violet-700">{open ? "Hide checklist" : "Full checklist ›"}</Link>
      </div>
      {open && (
        <ul className="mt-2 divide-y divide-slate-100 border-t border-slate-100 text-sm">
          {q.requirements.map((x) => (
            <li key={x.key} className="flex gap-2 py-1.5">
              <span>{ICON[x.status]}</span>
              <span className="min-w-0"><span className="text-slate-800">{x.label}</span> <span className={`text-xs ${SEV[x.severity]}`}>{x.severity}</span>
                <span className="block text-xs text-slate-500">{x.evidence} · {x.owner}</span></span>
            </li>))}
        </ul>
      )}
    </div>
  );
}

function Blocker({ x }: { x: Requirement }) {
  return <li className="flex gap-1.5"><span>{ICON[x.status]}</span><span className="min-w-0"><span className={`text-xs font-medium uppercase ${SEV[x.severity]}`}>{x.severity}</span> <span className="text-slate-800">{x.label}</span> <span className="text-xs text-slate-500">· {x.evidence} · {x.owner}</span></span></li>;
}

function Tile({ title, value, sub }: { title: string; value: string; sub?: string }) {
  return <div className="rounded-2xl border border-slate-200 bg-white p-3"><p className="text-xs text-slate-500">{title}</p><p className="mt-0.5 font-semibold text-slate-900">{value}</p>{sub && <p className="text-xs text-slate-500">{sub}</p>}</div>;
}
