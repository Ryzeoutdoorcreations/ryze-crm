import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { invoiceScope, jobScope } from "@/lib/scope";
import { usd } from "@/lib/format";
import { SimpleList, shortDate, addressLine, type Chip, type ListRow } from "@/components/simple-list";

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
  const [byStage, unpaid, found, total, sums] = await Promise.all([
    db.job.groupBy({ by: ["stageId"], where: scope, _count: true, _sum: { contractValue: true } }),
    // Jobber's export doesn't tie invoices to jobs, so this is every open invoice the user can see.
    db.invoice.aggregate({ where: { status: { in: ["sent", "partial", "past_due"] }, jobberId: null, customer: { isTest: false }, AND: [invoiceScope(session)] }, _sum: { balance: true } }),
    db.job.findMany({ where, orderBy: { number: "desc" }, skip: (p - 1) * PAGE, take: PAGE, include: {
      customer: { select: { id: true, displayName: true } }, stage: true, property: { select: { street1: true, city: true } },
      projectManager: { select: { name: true } } } }),
    db.job.count({ where }),
    db.job.aggregate({ where, _sum: { contractValue: true } }),
  ]);
  const stageStats = stages.map((st) => { const g = byStage.find((x) => x.stageId === st.id);
    return { id: st.id, name: st.name, color: st.color, closed: st.isWon || st.isLost, count: g?._count ?? 0, value: Number(g?._sum.contractValue ?? 0) }; });
  const activeCount = stageStats.filter((x) => !x.closed).reduce((n, x) => n + x.count, 0);
  const activeValue = stageStats.filter((x) => !x.closed).reduce((n, x) => n + x.value, 0);
  const rows: ListRow[] = found.map((j) => ({
    id: j.id, href: `/jobs/${j.id}`, name: j.customer.displayName,
    sub: [j.startAt ? `Starts ${shortDate(j.startAt)}` : shortDate(j.createdAt), addressLine(j.property) ?? j.title],
    status: j.stage ? { label: j.stage.name, dot: j.stage.color as `#${string}` } : null,
    right: usd(j.contractValue),
  }));
  const chips: Chip[] = [
    { key: "active", label: "Active", count: activeCount, on: stage === "active", set: { stage: "active" }, unset: { stage: "" } },
    { key: "mine", label: "My jobs (PM)", on: !!mine, set: { mine: "1" }, unset: { mine: "" } },
    ...stageStats.map((s) => ({ key: s.id, label: s.name, count: s.count, on: stage === s.id, set: { stage: s.id }, unset: { stage: "" } })),
  ];
  const summary = (
    <div className="grid grid-cols-3 divide-x divide-slate-100 rounded-xl border border-slate-200 bg-white text-center">
      <div className="p-3"><p className="text-xs text-slate-500">Active jobs</p><p className="font-semibold tabular-nums">{activeCount}</p></div>
      <div className="p-3"><p className="text-xs text-slate-500">Active value</p><p className="font-semibold tabular-nums">{usd(activeValue)}</p></div>
      <Link href="/invoices?status=open" className="p-3 hover:bg-slate-50"><p className="text-xs text-slate-500">Unpaid invoices</p><p className="font-semibold tabular-nums text-amber-700">{usd(unpaid._sum.balance ?? 0)}</p></Link>
    </div>
  );
  const stageName = stages.find((s) => s.id === stage)?.name;
  return (
    <SimpleList title="Jobs" total={total} base="/jobs" icon="job" term={term} placeholder="Search customer, address, title or #"
      params={{ q: term, stage, mine }} chips={chips} top={summary}
      heading={term ? `Results (${total.toLocaleString()}) · ${usd(sums._sum.contractValue ?? 0)}`
        : `${stage === "active" ? "Active jobs" : stageName ?? (mine ? "My jobs" : "Recent jobs")} · ${usd(sums._sum.contractValue ?? 0)}`}
      rows={rows} page={p} pageSize={PAGE} empty={term ? "No jobs match that search." : "No jobs here."}
      note={<>Jobs are created when a deal is won (deposit collected). To move jobs between stages, use the <Link href="/production" className="text-violet-700 hover:underline">production board</Link> or open the job.</>} />
  );
}
