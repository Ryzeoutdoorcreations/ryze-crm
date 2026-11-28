import { after } from "next/server";
import { runAutomationsIfDue } from "@/lib/automations";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { opportunityScope } from "@/lib/scope";
import { can } from "@/lib/permissions";
import { Kanban, type Card, type Column } from "@/components/kanban";
import { moveOpportunity } from "./actions";

const CLOSED_LIMIT = 30;

export default async function PipelinePage({ searchParams }: { searchParams: Promise<{ mine?: string }> }) {
  const session = await requireAccess("pipeline");
  const { user, perms } = session;
  after(runAutomationsIfDue);
  const { mine } = await searchParams;
  // A few queries for the whole board (not two per column): totals per stage, all open deals, and the
  // latest closed ones. Every database round trip adds delay, so the board asks for everything at once.
  const base = { customer: { isTest: false }, ...(mine ? { ownerId: user.id } : {}), ...opportunityScope(session) };
  const include = { customer: { select: { displayName: true } }, owner: { select: { name: true } }, leadSource: { select: { name: true } } } as const;
  const stages = await db.pipelineStage.findMany({ where: { pipeline: "SALES" }, orderBy: { order: "asc" } });
  const closedIds = stages.filter((s) => s.isWon || s.isLost).map((s) => s.id);
  const [totals, open, ...closedLists] = await Promise.all([
    db.opportunity.groupBy({ by: ["stageId"], where: base, _sum: { value: true }, _count: true }),
    db.opportunity.findMany({ where: { ...base, stageId: { notIn: closedIds } }, orderBy: { stageEnteredAt: "asc" }, include }),
    ...closedIds.map((stageId) => db.opportunity.findMany({ where: { ...base, stageId }, orderBy: { closedAt: "desc" }, take: CLOSED_LIMIT, include })),
  ]);
  const byStage = new Map<string, typeof open>();
  for (const o of [...open, ...closedLists.flat()]) byStage.set(o.stageId, [...(byStage.get(o.stageId) ?? []), o]);
  const now = new Date();
  const columns: Column[] = stages.map((s) => {
    const t = totals.find((x) => x.stageId === s.id);
    const cards: Card[] = (byStage.get(s.id) ?? []).map((o) => ({
      id: o.id, href: `/customers/${o.customerId}`, title: o.customer.displayName, value: Number(o.value),
      meta: [o.owner?.name ?? "Unassigned", o.leadSource?.name].filter(Boolean).join(" · "), stageEnteredAt: o.stageEnteredAt.toISOString(),
      alert: o.nextActionAt && o.nextActionAt < now ? "Follow-up overdue" : null,
    }));
    return { id: s.id, name: s.name, color: s.color, closed: s.isWon || s.isLost, staleAfterDays: s.staleAfterDays, count: t?._count ?? 0,
      total: Number(t?._sum.value ?? 0), cards, askReason: s.isLost ? "Why was this lost? (price, timing, went with competitor, no response...)" : undefined };
  });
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
