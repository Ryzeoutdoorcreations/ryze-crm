import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { date } from "@/lib/format";
import { Kanban, type Card, type Column } from "@/components/kanban";
import { moveJob } from "./actions";

const CLOSED_LIMIT = 30;

export default async function ProductionPage({ searchParams }: { searchParams: Promise<{ mine?: string }> }) {
  const { user, perms } = await requireAccess("production");
  const { mine } = await searchParams;
  const stages = await db.pipelineStage.findMany({ where: { pipeline: "PRODUCTION" }, orderBy: { order: "asc" } });
  const columns: Column[] = await Promise.all(stages.map(async (s) => {
    const where = { stageId: s.id, customer: { isTest: false }, ...(mine ? { projectManagerId: user.id } : {}) };
    const closed = s.isWon || s.isLost;
    const [jobs, agg] = await Promise.all([
      db.job.findMany({ where, orderBy: closed ? { updatedAt: "desc" } : { stageEnteredAt: "asc" }, take: closed ? CLOSED_LIMIT : undefined,
        include: { customer: { select: { displayName: true } }, projectManager: { select: { name: true } }, property: { select: { city: true } } } }),
      db.job.aggregate({ where, _sum: { contractValue: true }, _count: true }),
    ]);
    const cards: Card[] = jobs.map((j) => ({
      id: j.id, href: `/customers/${j.customerId}`, title: j.customer.displayName, value: Number(j.contractValue),
      meta: [`#${j.number}`, j.property?.city, j.projectManager?.name ?? "No PM", j.startAt ? `starts ${date(j.startAt)}` : null].filter(Boolean).join(" · "),
      badge: j.jobberId ? "Jobber" : null, stageEnteredAt: j.stageEnteredAt.toISOString(),
    }));
    return { id: s.id, name: s.name, color: s.color, closed, staleAfterDays: s.staleAfterDays, count: agg._count, total: Number(agg._sum.contractValue ?? 0), cards,
      askReason: s.key === "on_hold" ? "Why is this on hold? (waiting on HOA, materials, customer...)" : s.isLost ? "Why was this cancelled?" : undefined };
  }));
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3 items-baseline justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Production pipeline</h1>
          <p className="text-sm text-slate-500">Projects appear in Newly Sold automatically when a deal is marked Closed Won.</p>
        </div>
        <a href={mine ? "/production" : "/production?mine=1"} className="text-sm text-violet-700 hover:underline">{mine ? "Show all projects" : "Show only mine"}</a>
      </div>
      <Kanban columns={columns} canEdit={can(perms, "production", "edit")} onMove={moveJob} />
    </div>
  );
}
