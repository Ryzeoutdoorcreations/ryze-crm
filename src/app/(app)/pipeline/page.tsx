import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { Kanban, type Card, type Column } from "@/components/kanban";
import { moveOpportunity } from "./actions";

const CLOSED_LIMIT = 30;

export default async function PipelinePage({ searchParams }: { searchParams: Promise<{ mine?: string }> }) {
  const { user, perms } = await requireAccess("pipeline");
  const { mine } = await searchParams;
  const stages = await db.pipelineStage.findMany({ where: { pipeline: "SALES" }, orderBy: { order: "asc" } });
  const columns: Column[] = await Promise.all(stages.map(async (s) => {
    const where = { stageId: s.id, customer: { isTest: false }, ...(mine ? { ownerId: user.id } : {}) };
    const closed = s.isWon || s.isLost;
    const [opps, agg] = await Promise.all([
      db.opportunity.findMany({ where, orderBy: closed ? { closedAt: "desc" } : { stageEnteredAt: "asc" }, take: closed ? CLOSED_LIMIT : undefined,
        include: { customer: { select: { displayName: true } }, owner: { select: { name: true } }, leadSource: { select: { name: true } } } }),
      db.opportunity.aggregate({ where, _sum: { value: true }, _count: true }),
    ]);
    const cards: Card[] = opps.map((o) => ({
      id: o.id, href: `/customers/${o.customerId}`, title: o.customer.displayName, value: Number(o.value),
      meta: [o.owner?.name ?? "Unassigned", o.leadSource?.name].filter(Boolean).join(" · "), stageEnteredAt: o.stageEnteredAt.toISOString(),
      alert: o.nextActionAt && o.nextActionAt < new Date() ? "Follow-up overdue" : null,
    }));
    return { id: s.id, name: s.name, color: s.color, closed, staleAfterDays: s.staleAfterDays, count: agg._count, total: Number(agg._sum.value ?? 0), cards,
      askReason: s.isLost ? "Why was this lost? (price, timing, went with competitor, no response...)" : undefined };
  }));
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3 items-baseline justify-between">
        <h1 className="text-2xl font-bold text-slate-900">Sales pipeline</h1>
        <a href={mine ? "/pipeline" : "/pipeline?mine=1"} className="text-sm text-violet-700 hover:underline">{mine ? "Show everyone's" : "Show only mine"}</a>
      </div>
      <Kanban columns={columns} canEdit={can(perms, "pipeline", "edit")} onMove={moveOpportunity} />
    </div>
  );
}
