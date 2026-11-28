import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { invoiceScope, jobScope } from "@/lib/scope";
import { date, usd } from "@/lib/format";
import { ParamSelect } from "@/components/param-select";
import { can } from "@/lib/permissions";
import { JobStage, type StageOpt } from "@/components/job-stage";

const PAGE = 50;

export default async function JobsPage({ searchParams }: { searchParams: Promise<{ q?: string; stage?: string; page?: string; mine?: string }> }) {
  const session = await requireAccess("production");
  const { q = "", stage = "", page = "1", mine = "" } = await searchParams;
  const p = Math.max(1, Number(page) || 1);
  const term = q.trim();
  const stages = await db.pipelineStage.findMany({ where: { pipeline: "PRODUCTION" }, orderBy: { order: "asc" } });
  const closed = stages.filter((s) => s.isWon || s.isLost).map((s) => s.id);
  const scope: Prisma.JobWhereInput = { customer: { isTest: false }, AND: [jobScope(session)], ...(mine ? { projectManagerId: session.user.id } : {}) };
  const where: Prisma.JobWhereInput = {
    ...scope,
    ...(stage === "active" ? { stageId: { notIn: closed } } : stage ? { stageId: stage } : {}),
    ...(term ? { OR: [{ title: { contains: term, mode: "insensitive" } }, { customer: { displayName: { contains: term, mode: "insensitive" } } },
      { property: { street1: { contains: term, mode: "insensitive" } } }, ...(Number(term) ? [{ number: Number(term) }] : [])] } : {}),
  };
  const [byStage, unpaid, rows, total, sums] = await Promise.all([
    db.job.groupBy({ by: ["stageId"], where: scope, _count: true, _sum: { contractValue: true } }),
    // Jobber's export doesn't tie invoices to jobs, so this is every open invoice the user can see.
    db.invoice.aggregate({ where: { status: { in: ["sent", "partial", "past_due"] }, customer: { isTest: false }, AND: [invoiceScope(session)] }, _sum: { balance: true } }),
    db.job.findMany({ where, orderBy: { number: "desc" }, skip: (p - 1) * PAGE, take: PAGE, include: {
      customer: { select: { id: true, displayName: true } }, stage: true, property: { select: { street1: true, city: true } },
      projectManager: { select: { name: true } }, invoices: { where: { status: { not: "void" } }, select: { total: true, balance: true } } } }),
    db.job.count({ where }),
    db.job.aggregate({ where, _sum: { contractValue: true } }),
  ]);
  const stageStats = stages.map((st) => { const g = byStage.find((x) => x.stageId === st.id);
    return { id: st.id, name: st.name, color: st.color, closed: st.isWon || st.isLost, count: g?._count ?? 0, value: Number(g?._sum.contractValue ?? 0) }; });
  const activeCount = stageStats.filter((x) => !x.closed).reduce((n, x) => n + x.count, 0);
  const activeValue = stageStats.filter((x) => !x.closed).reduce((n, x) => n + x.value, 0);
  const editable = can(session.perms, "production", "edit");
  const stageOpts: StageOpt[] = stages.map((st) => ({ id: st.id, name: st.name, color: st.color,
    ask: st.key === "on_hold" ? "Why is this on hold? (waiting on HOA, materials, customer...)" : st.isLost ? "Why was this cancelled?" : undefined }));
  const qs = (o: Record<string, string>) => `?${new URLSearchParams(Object.fromEntries(Object.entries({ q: term, stage, mine, ...o }).filter(([, v]) => v)))}`;
  const chip = (on: boolean) => `rounded-full px-3 py-1 border text-sm ${on ? "bg-slate-900 text-white border-slate-900" : "border-slate-300 bg-white"}`;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3 items-end justify-between">
        <h1 className="text-2xl font-bold text-slate-900">Jobs <span className="text-slate-400 font-normal text-lg">{total.toLocaleString()} · {usd(sums._sum.contractValue ?? 0)}</span></h1>
        <form className="flex gap-2 w-full sm:w-auto">
          {stage && <input type="hidden" name="stage" value={stage} />}
          {mine && <input type="hidden" name="mine" value={mine} />}
          <input name="q" defaultValue={term} placeholder="Customer, address, title or #" className="flex-1 sm:w-64 rounded-md border border-slate-300 px-3 py-2 text-sm" />
          <button className="rounded-md bg-slate-900 text-white px-4 text-sm">Search</button>
        </form>
      </div>
      <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="font-semibold text-slate-900">Production pipeline</h2>
          <Link href="/production" className="text-sm text-violet-700 hover:underline">Open the board →</Link>
        </div>
        <div className="grid grid-cols-3 gap-3 text-center">
          <div><p className="text-xs text-slate-500">Active jobs</p><p className="text-2xl font-semibold tabular-nums">{activeCount}</p></div>
          <div><p className="text-xs text-slate-500">Active value</p><p className="text-2xl font-semibold tabular-nums">{usd(activeValue)}</p></div>
          <Link href="/invoices?status=open" className="hover:underline"><p className="text-xs text-slate-500">Unpaid invoices</p><p className="text-2xl font-semibold tabular-nums text-amber-700">{usd(unpaid._sum.balance ?? 0)}</p></Link>
        </div>
        <div className="grid gap-2 grid-cols-2 sm:grid-cols-4 lg:grid-cols-7">
          {stageStats.map((s) => (
            <Link key={s.id} href={qs({ stage: stage === s.id ? "" : s.id, page: "" })}
              className={`rounded-lg border p-3 ${stage === s.id ? "border-violet-500 bg-violet-50" : "border-slate-200 hover:border-violet-300"} ${s.count ? "" : "opacity-50"}`}>
              <p className="flex items-center gap-1.5 text-xs text-slate-600"><span className="h-2 w-2 shrink-0 rounded-full" style={{ background: s.color }} /><span className="truncate">{s.name}</span></p>
              <p className="mt-1 text-lg font-semibold tabular-nums">{s.count}</p>
              <p className="text-xs tabular-nums text-slate-500">{usd(s.value)}</p>
            </Link>))}
        </div>
      </section>
      <div className="flex flex-wrap items-center gap-2">
        <ParamSelect name="stage" label="Stage" value={stage}
          options={[["", "All stages"], ["active", "All active"], ...stages.map((s) => [s.id, s.name] as [string, string])]} />
        <Link href={qs({ mine: mine ? "" : "1", page: "" })} className={`${chip(!!mine)} ml-auto`}>My jobs (PM)</Link>
      </div>
      <p className="text-sm text-slate-500">Jobs are created when a deal is won (deposit collected). Open one to see visits, crew and invoices.</p>
      <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-slate-500"><tr>
            <th className="px-4 py-2 font-medium">#</th><th className="px-4 py-2 font-medium">Customer</th><th className="px-4 py-2 font-medium">Job</th>
            <th className="px-4 py-2 font-medium">Stage</th><th className="px-4 py-2 font-medium">PM</th><th className="px-4 py-2 font-medium">Start</th>
            <th className="px-4 py-2 font-medium text-right">Value</th><th className="px-4 py-2 font-medium text-right">Invoiced</th><th className="px-4 py-2 font-medium text-right">Unpaid</th></tr></thead>
          <tbody>{rows.map((j) => {
            const invoiced = j.invoices.reduce((s, i) => s + Number(i.total), 0), unpaid = j.invoices.reduce((s, i) => s + Number(i.balance), 0);
            return (
              <tr key={j.id} className="border-t border-slate-100 hover:bg-slate-50">
                <td className="px-4 py-2 text-slate-500"><Link href={`/jobs/${j.id}`}>{j.number}</Link></td>
                <td className="px-4 py-2"><Link className="font-medium text-slate-900 hover:text-violet-700" href={`/jobs/${j.id}`}>{j.customer.displayName}</Link></td>
                <td className="px-4 py-2">{j.title}<span className="block text-xs text-slate-500">{[j.property?.street1, j.property?.city].filter(Boolean).join(", ")}</span></td>
                <td className="px-4 py-2">{editable ? <JobStage jobId={j.id} stageId={j.stageId} stages={stageOpts} />
                  : j.stage && <span className="text-xs rounded-full px-2 py-0.5 text-white whitespace-nowrap" style={{ background: j.stage.color }}>{j.stage.name}</span>}</td>
                <td className="px-4 py-2 text-slate-600">{j.projectManager?.name ?? "—"}</td>
                <td className="px-4 py-2 whitespace-nowrap">{date(j.startAt)}</td>
                <td className="px-4 py-2 text-right tabular-nums">{usd(j.contractValue)}</td>
                <td className="px-4 py-2 text-right tabular-nums text-slate-600">{usd(invoiced)}</td>
                <td className={`px-4 py-2 text-right tabular-nums ${unpaid > 0 ? "font-medium" : "text-slate-400"}`}>{usd(unpaid)}</td>
              </tr>);
          })}
            {!rows.length && <tr><td colSpan={9} className="px-4 py-8 text-center text-slate-500">No jobs match.</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="flex gap-3 text-sm">
        {p > 1 && <Link href={qs({ page: String(p - 1) })} className="text-violet-700">← Previous</Link>}
        {p * PAGE < total && <Link href={qs({ page: String(p + 1) })} className="text-violet-700">Next →</Link>}
      </div>
    </div>
  );
}
