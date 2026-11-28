import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { jobScope } from "@/lib/scope";
import { date, usd } from "@/lib/format";
import { ParamSelect } from "@/components/param-select";
import { JOB_OVERVIEW, jobOverview, type JobOverviewKey } from "@/lib/job-overview";

const PAGE = 50;

export default async function JobsPage({ searchParams }: { searchParams: Promise<{ q?: string; stage?: string; page?: string; mine?: string; status?: string }> }) {
  const session = await requireAccess("production");
  const { q = "", stage = "", page = "1", mine = "", status: rawStatus = "" } = await searchParams;
  const p = Math.max(1, Number(page) || 1);
  const term = q.trim();
  const stages = await db.pipelineStage.findMany({ where: { pipeline: "PRODUCTION" }, orderBy: { order: "asc" } });
  const closed = stages.filter((s) => s.isWon || s.isLost).map((s) => s.id);
  const scope: Prisma.JobWhereInput = { customer: { isTest: false }, AND: [jobScope(session)], ...(mine ? { projectManagerId: session.user.id } : {}) };
  const overview = await jobOverview(scope);
  const status = (JOB_OVERVIEW.some(([k]) => k === rawStatus) ? rawStatus : "") as JobOverviewKey | "";
  const where: Prisma.JobWhereInput = {
    ...scope, ...(status ? { id: { in: overview[status] } } : {}),
    ...(stage === "active" ? { stageId: { notIn: closed } } : stage ? { stageId: stage } : {}),
    ...(term ? { OR: [{ title: { contains: term, mode: "insensitive" } }, { customer: { displayName: { contains: term, mode: "insensitive" } } },
      { property: { street1: { contains: term, mode: "insensitive" } } }, ...(Number(term) ? [{ number: Number(term) }] : [])] } : {}),
  };
  const [rows, total, sums] = await Promise.all([
    db.job.findMany({ where, orderBy: { number: "desc" }, skip: (p - 1) * PAGE, take: PAGE, include: {
      customer: { select: { id: true, displayName: true } }, stage: true, property: { select: { street1: true, city: true } },
      projectManager: { select: { name: true } }, invoices: { where: { status: { not: "void" } }, select: { total: true, balance: true } } } }),
    db.job.count({ where }),
    db.job.aggregate({ where, _sum: { contractValue: true } }),
  ]);
  const qs = (o: Record<string, string>) => `?${new URLSearchParams(Object.fromEntries(Object.entries({ q: term, stage, mine, status, ...o }).filter(([, v]) => v)))}`;
  const chip = (on: boolean) => `rounded-full px-3 py-1 border text-sm ${on ? "bg-slate-900 text-white border-slate-900" : "border-slate-300 bg-white"}`;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3 items-end justify-between">
        <h1 className="text-2xl font-bold text-slate-900">Jobs <span className="text-slate-400 font-normal text-lg">{total.toLocaleString()} · {usd(sums._sum.contractValue ?? 0)}</span></h1>
        <form className="flex gap-2 w-full sm:w-auto">
          {stage && <input type="hidden" name="stage" value={stage} />}
          {mine && <input type="hidden" name="mine" value={mine} />}
          {status && <input type="hidden" name="status" value={status} />}
          <input name="q" defaultValue={term} placeholder="Customer, address, title or #" className="flex-1 sm:w-64 rounded-md border border-slate-300 px-3 py-2 text-sm" />
          <button className="rounded-md bg-slate-900 text-white px-4 text-sm">Search</button>
        </form>
      </div>
      <div className="grid gap-3 grid-cols-2 sm:grid-cols-5">
        {JOB_OVERVIEW.map(([k, label, hint]) => (
          <Link key={k} href={qs({ status: status === k ? "" : k, page: "" })} title={hint}
            className={`rounded-xl border p-4 ${status === k ? "border-violet-500 bg-violet-50" : "border-slate-200 bg-white hover:border-violet-300"}`}>
            <p className="text-xs text-slate-500">{label}</p>
            <p className={`text-2xl font-semibold tabular-nums ${overview[k].length ? (k === "late" ? "text-red-700" : "text-slate-900") : "text-slate-300"}`}>{overview[k].length}</p>
          </Link>))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <ParamSelect name="stage" label="Stage" value={stage}
          options={[["", "All stages"], ["active", "All active"], ...stages.map((s) => [s.id, s.name] as [string, string])]} />
        {status && <Link href={qs({ status: "", page: "" })} className="rounded-full border border-violet-300 bg-violet-50 px-3 py-1 text-sm text-violet-800">
          {JOB_OVERVIEW.find(([k]) => k === status)?.[1]} ✕</Link>}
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
                <td className="px-4 py-2">{j.stage && <span className="text-xs rounded-full px-2 py-0.5 text-white whitespace-nowrap" style={{ background: j.stage.color }}>{j.stage.name}</span>}</td>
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
