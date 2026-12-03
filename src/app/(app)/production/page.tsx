import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { date } from "@/lib/format";
import { Kanban, type Card, type Column } from "@/components/kanban";
import { moveJob } from "./actions";
import Link from "next/link";
import { checklistsFor } from "@/lib/projects";

const CLOSED_LIMIT = 30;

export default async function ProductionPage({ searchParams }: { searchParams: Promise<{ mine?: string }> }) {
  const { user, perms } = await requireAccess("production");
  const { mine } = await searchParams;
  // A few queries for the whole board, not two per column (see the sales pipeline page).
  const base = { customer: { isTest: false }, ...(mine ? { projectManagerId: user.id } : {}) };
  const include = { customer: { select: { displayName: true, phone: true } }, projectManager: { select: { name: true } }, property: { select: { city: true } }, serviceCall: { select: { id: true, number: true } } } as const;
  const stages = await db.pipelineStage.findMany({ where: { pipeline: "PRODUCTION" }, orderBy: { order: "asc" } });
  const closedIds = stages.filter((s) => s.isWon || s.isLost).map((s) => s.id);
  const [totals, open, ...closedLists] = await Promise.all([
    db.job.groupBy({ by: ["stageId"], where: base, _sum: { contractValue: true }, _count: true }),
    db.job.findMany({ where: { ...base, stageId: { notIn: closedIds } }, orderBy: { stageEnteredAt: "asc" }, include }),
    ...closedIds.map((stageId) => db.job.findMany({ where: { ...base, stageId }, orderBy: { updatedAt: "desc" }, take: CLOSED_LIMIT, include })),
  ]);
  const lists = await checklistsFor(open.map((j) => j.id));
  const byStage = new Map<string, typeof open>();
  for (const j of [...open, ...closedLists.flat()]) if (j.stageId) byStage.set(j.stageId, [...(byStage.get(j.stageId) ?? []), j]);
  const columns: Column[] = stages.map((s) => {
    const t = totals.find((x) => x.stageId === s.id);
    const cards: Card[] = (byStage.get(s.id) ?? []).map((j) => ({
      id: j.id, href: j.serviceCall ? `/service/${j.serviceCall.id}` : `/jobs/${j.id}`, title: j.customer.displayName, value: Number(j.contractValue),
      meta: [j.serviceCall ? `Service #${j.serviceCall.number}` : `#${j.number}`, j.property?.city, j.projectManager?.name ?? "No PM", j.startAt ? `starts ${date(j.startAt)}` : null,
        !j.serviceCall && lists.has(j.id) ? `✓ ${lists.get(j.id)!.done}/${lists.get(j.id)!.total}` : null].filter(Boolean).join(" · "),
      badge: j.jobberId ? "Jobber" : null, phone: j.customer.phone, stageEnteredAt: j.stageEnteredAt.toISOString(),
    }));
    return { id: s.id, name: s.name, color: s.color, closed: s.isWon || s.isLost, staleAfterDays: s.staleAfterDays, count: t?._count ?? 0,
      total: Number(t?._sum.contractValue ?? 0), cards,
      askReason: s.key === "on_hold" ? "Why is this on hold? (waiting on HOA, materials, customer...)" : s.isLost ? "Why was this cancelled?" : undefined };
  });
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3 items-baseline justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Production Pipeline</h1>
          <p className="text-sm text-slate-500">Projects appear in Scheduled By Rep automatically when a deal is marked Closed Won. Jobs with a BBQ island start in To Order so it gets ordered early (Settings › Automations). Pergolas have their own Pergola installs board.</p>
        </div>
        <div className="flex flex-wrap items-start gap-3">
          <a href={mine ? "/production" : "/production?mine=1"} className="py-1.5 text-sm text-violet-700 hover:underline">{mine ? "Show all projects" : "Show only mine"}</a>
          {can(perms, "warranty", "create") && <Link href="/service/new" className="rounded-md bg-violet-700 px-3 py-1.5 text-sm font-medium text-white">+ Service call</Link>}
        </div>
      </div>
      <Kanban columns={columns} canEdit={can(perms, "production", "edit")} onMove={moveJob} />
    </div>
  );
}
