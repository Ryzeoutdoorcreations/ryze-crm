import Link from "next/link";
import { after } from "next/server";
import { runAutomationsIfDue } from "@/lib/automations";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { opportunityScope, ownOnly } from "@/lib/scope";
import { can } from "@/lib/permissions";
import { Kanban, type Card, type Column } from "@/components/kanban";
import { ParamSelect } from "@/components/param-select";
import { NO_REP, repsOnBoard, sumTotals } from "@/lib/pipeline-reps";
import { canSendTexts } from "@/lib/customer-texts";
import { ONYX_TEXT_STAGES } from "@/lib/follow-up-queue";
import { moveOpportunity } from "./actions";

const CLOSED_LIMIT = 30;
/** By rep: the latest closed deals shown per rep and stage. */
const LANE_CLOSED_LIMIT = 10;
const usd = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);
/**
 * Leads live in the lead pipeline (New leads > Board) until office staff confirm the appointment (David, 2026-12-02),
 * so the Sales pipeline starts at Appointment Confirmed.
 */
const LEAD_STAGES = ["new_lead", "contact_attempted", "appt_scheduled"];

export default async function PipelinePage({ searchParams }: { searchParams: Promise<{ mine?: string; rep?: string; view?: string }> }) {
  const session = await requireAccess("pipeline");
  const { user, perms } = session;
  after(runAutomationsIfDue);
  const sp = await searchParams;
  // All reps is the one full board and always opens first; By rep shows every rep's own board, or one picked rep's
  // (David, 2026-12-27). Sales Reps only have their own deals, so they keep "Show only mine".
  const canPickRep = !ownOnly(session);
  const rep = (canPickRep && sp.rep) || (sp.mine ? user.id : "");
  const byRep = canPickRep && (sp.view === "rep" || !!rep);
  const lanes = byRep && !rep;
  // A few queries for the whole board (not two per column): totals per stage and rep, all open deals, and the
  // latest closed ones. Every database round trip adds delay, so the board asks for everything at once.
  const everyone = { customer: { isTest: false }, stage: { key: { notIn: LEAD_STAGES } }, ...opportunityScope(session) };
  const base = { ...everyone, ...(rep ? { ownerId: rep === NO_REP ? null : rep } : {}) };
  const include = { customer: { select: { displayName: true, phone: true } }, owner: { select: { name: true } }, leadSource: { select: { name: true } },
    // "Unconfirmed issued" tag: the deal's upcoming appointment went out without the customer confirming
    appointments: { where: { status: "confirmed", unconfirmedIssued: true }, take: 1, select: { id: true } },
    carterCases: { where: { status: "active" }, take: 1, select: { id: true } } } as const;
  const stages = await db.pipelineStage.findMany({ where: { pipeline: "SALES", key: { notIn: LEAD_STAGES } }, orderBy: { order: "asc" } });
  const closedIds = stages.filter((s) => s.isWon || s.isLost).map((s) => s.id);
  /** By rep: each rep's latest closed deals, so a busy rep doesn't push out everyone else's. */
  const closedPerRep = async () => {
    const ids = await db.$queryRaw<{ id: string }[]>`SELECT id FROM (
      SELECT o.id, row_number() OVER (PARTITION BY o."stageId", o."ownerId" ORDER BY o."closedAt" DESC NULLS LAST) AS n
      FROM "Opportunity" o JOIN "Customer" c ON c.id = o."customerId" WHERE c."isTest" = false AND o."stageId" = ANY(${closedIds})) t WHERE n <= ${LANE_CLOSED_LIMIT}`;
    return db.opportunity.findMany({ where: { ...base, id: { in: ids.map((x) => x.id) } }, orderBy: { closedAt: "desc" }, include });
  };
  const [groups, owners, open, ...closedLists] = await Promise.all([
    db.opportunity.groupBy({ by: ["stageId", "ownerId"], where: everyone, _sum: { value: true }, _count: true }),
    canPickRep ? db.user.findMany({ where: { ownedOpportunities: { some: everyone } }, select: { id: true, name: true } }) : [],
    db.opportunity.findMany({ where: { ...base, stageId: { notIn: closedIds } }, orderBy: { stageEnteredAt: "asc" }, include }),
    ...(lanes ? [closedPerRep()] : closedIds.map((stageId) => db.opportunity.findMany({ where: { ...base, stageId }, orderBy: { closedAt: "desc" }, take: CLOSED_LIMIT, include }))),
  ]);
  const totals = groups.map((g) => ({ stageId: g.stageId, ownerId: g.ownerId, count: g._count, value: Number(g._sum.value ?? 0) }));
  const reps = repsOnBoard(owners, totals);
  const deals = [...open, ...closedLists.flat()];
  const now = new Date();
  // ✨ Text on deals waiting on the customer (Follow-Up, Rehash…): Onyx drafts a personal follow-up (David 2026-12-11).
  const onyxText = can(perms, "ai") && canSendTexts(perms);
  /** The board for one rep (a user id or NO_REP), or for everyone (""). */
  const columnsFor = (who: string): Column[] => stages.map((s) => {
    const t = sumTotals(totals, who, [s.id]);
    const cards: Card[] = deals.filter((o) => o.stageId === s.id && (!who || (o.ownerId ?? NO_REP) === who)).map((o) => ({
      id: o.id, href: `/customers/${o.customerId}`, title: o.customer.displayName, value: Number(o.value),
      meta: [o.owner?.name ?? (o.carterCases.length ? "Carter" : "Unassigned"), o.leadSource?.name].filter(Boolean).join(" · "), stageEnteredAt: o.stageEnteredAt.toISOString(),
      alert: o.nextActionAt && o.nextActionAt < now ? "Follow-up overdue" : null, phone: o.customer.phone, logCall: true,
      badge: o.appointments.length ? "⚠ Unconfirmed issued" : o.carterCases.length ? "Carter's deal" : null,
      textHref: onyxText && o.customer.phone && ONYX_TEXT_STAGES.includes(s.key) ? `/texts/${o.customerId}?draft=1` : null,
    }));
    return { id: s.id, name: s.name, color: s.color, closed: s.isWon || s.isLost, staleAfterDays: s.staleAfterDays, count: t.count,
      total: t.value, cards, askReason: s.isLost ? "Why was this lost? (price, timing, went with competitor, no response...)" : undefined };
  });
  const canEdit = can(perms, "pipeline", "edit");
  const openIds = stages.filter((s) => !s.isWon && !s.isLost).map((s) => s.id);
  const tab = (on: boolean) => `rounded-md px-4 py-1.5 text-sm font-medium ${on ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"}`;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3 items-baseline justify-between">
        <h1 className="text-2xl font-bold text-slate-900">Sales pipeline</h1>
        <div className="flex gap-4 text-sm">
          {can(perms, "leads") && <a href="/new-leads" className="text-violet-700 hover:underline">Lead pipeline ›</a>}
          {!canPickRep && <a href={sp.mine ? "/pipeline" : "/pipeline?mine=1"} className="text-violet-700 hover:underline">{sp.mine ? "Show everyone's" : "Show only mine"}</a>}
        </div>
      </div>
      {canPickRep && (
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex rounded-lg bg-slate-200/70 p-1">
            <Link href="/pipeline" className={tab(!byRep)}>All reps</Link>
            <Link href="/pipeline?view=rep" className={tab(byRep)}>By rep</Link>
          </div>
          {byRep && <ParamSelect name="rep" label="Rep" value={rep} options={[["", "Every rep"], ...reps.map((r) => [r.id, r.id === user.id ? `${r.name} (me)` : r.name] as [string, string]),
            ...(rep && !reps.some((r) => r.id === rep) ? [[rep, rep === user.id ? `${user.name} (me)` : "No deals"] as [string, string]] : [])]} />}
        </div>
      )}
      {!lanes ? <Kanban key={rep} columns={columnsFor(rep)} canEdit={canEdit} onMove={moveOpportunity} /> : reps.length === 0 ? <p className="text-sm text-slate-500">No deals in the Sales pipeline yet.</p> : reps.map((r) => {
        const t = sumTotals(totals, r.id, openIds);
        return (
          <details key={r.id} open className="group rounded-xl border border-slate-200 bg-white">
            <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 px-4 py-2 [&::-webkit-details-marker]:hidden">
              <span aria-hidden className="text-slate-400 transition-transform group-open:rotate-90">›</span>
              <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3">
                <h2 className="font-semibold text-slate-900">{r.name}</h2>
                <span className="text-sm text-slate-500 tabular-nums">{t.count} open · {usd(t.value)}</span>
              </div>
              <Link href={`/pipeline?view=rep&rep=${r.id}`} prefetch={false} className="shrink-0 py-1.5 text-sm text-violet-700 hover:underline">Full board ›</Link>
            </summary>
            <div className="px-3 pb-2"><Kanban columns={columnsFor(r.id)} canEdit={canEdit} onMove={moveOpportunity} lane /></div>
          </details>
        );
      })}
    </div>
  );
}
