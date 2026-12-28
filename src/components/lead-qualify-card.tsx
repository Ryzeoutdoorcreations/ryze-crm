import { db } from "@/lib/db";
import { hasQualifying, isQualified, qualifyingLine } from "@/lib/qualify";
import { checkinsDueWhere } from "@/lib/no-sale";
import { QualifyFields } from "./qualify-fields";
import { NoSaleCheckin } from "./no-sale-checkin";
import { saveQualifyingAction } from "@/app/(app)/leads/qualify-actions";
import { modPeople } from "@/lib/mod-call";
import { ModCallEditor } from "./mod-call";

const TZ = "America/Phoenix";

/** "⭐ Qualified" chip: 0-6 months, a budget, both decision makers. */
export const QualifiedBadge = ({ small }: { small?: boolean }) => (
  <span className={`inline-flex items-center gap-1 rounded-full bg-amber-100 font-semibold text-amber-900 ring-1 ring-amber-300 ${small ? "px-1.5 py-0.5 text-[11px]" : "px-2 py-0.5 text-xs"}`}>⭐ Qualified</span>
);

/**
 * Customer page, first tab: check-ins due for sales appointments that ran (the rep running it, or managers), and whether
 * signed deals closed with a MOD call (David, 2026-12-05 and 2026-12-16).
 */
export async function CheckinsCard({ customerId, canEdit, canCheckin, userId, repOnly }:
  { customerId: string; canEdit: boolean; canCheckin: boolean; userId: string; repOnly: boolean }) {
  const [due, justSaved, people] = await Promise.all([
    canCheckin ? db.appointment.findMany({ where: { ...checkinsDueWhere(repOnly ? userId : undefined), customerId }, orderBy: { startAt: "desc" }, take: 3,
      select: { id: true, startAt: true, assignedTo: { select: { name: true } }, customer: { select: { displayName: true } },
        opportunity: { select: { quotes: { where: { status: { notIn: ["archived", "lost"] } }, orderBy: { updatedAt: "desc" }, take: 1, select: { total: true } } } } } }) : [],
    // A check-in this person just sent shows as done for a few minutes, so the card doesn't just vanish after Save.
    canCheckin ? db.noSaleReport.findMany({ where: { createdById: userId, createdAt: { gte: new Date(Date.now() - 10 * 60_000) }, appointment: { customerId } },
      select: { id: true, outcome: true, followUpAt: true } }) : [],
    modPeople(),
  ]);
  const tomorrow = new Date(Date.now() + 86_400_000).toLocaleDateString("en-CA", { timeZone: TZ });
  return (<>
    {(due.length > 0 || justSaved.length > 0) && <div id="checkins" className="scroll-mt-20 space-y-3">
      {justSaved.map((r) => (
        <p key={r.id} className="rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-900">
          {r.outcome === "sold" ? "🎉 Check-in saved: sold. Nice work!" : `✓ Check-in saved.${r.followUpAt ? ` Follow-up ${r.followUpAt.toLocaleString("en-US", { timeZone: TZ, weekday: "short", month: "short", day: "numeric" })} is on your to-dos.` : ""}`}</p>
      ))}
      {due.map((a) => (
        <NoSaleCheckin key={a.id} modPeople={people} appointmentId={a.id} title={a.customer.displayName} tomorrow={tomorrow}
          price={a.opportunity?.quotes[0] ? Number(a.opportunity.quotes[0].total) : null}
          when={`Sales appointment ${a.startAt.toLocaleString("en-US", { timeZone: TZ, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}${a.assignedTo ? ` · ${a.assignedTo.name}` : ""}`} />
      ))}
    </div>}
    <ModCallCards customerId={customerId} canEdit={canCheckin || canEdit} />
  </>);
}

/** Each signed deal: closed with or without a MOD call, with Answer / Change. On the first tab and the Debrief tab (David 2026-12-16, 2026-12-28). */
export async function ModCallCards({ customerId, canEdit }: { customerId: string; canEdit: boolean }) {
  const [signed, people] = await Promise.all([
    db.opportunity.findMany({ where: { customerId, stage: { isLost: false }, contracts: { some: { status: "signed", signedAt: { not: null } } } },
      orderBy: { updatedAt: "desc" }, take: 3, select: { id: true, title: true, modCall: true, modCallById: true, modCallBy: { select: { name: true } } } }),
    modPeople(),
  ]);
  return signed.map((o) => (
    <ModCallEditor key={o.id} opportunityId={o.id} title={o.title} people={people} used={o.modCall} byId={o.modCallById} byName={o.modCallBy?.name ?? null} canEdit={canEdit} />
  ));
}

/** Customer page › Debrief tab: the open deal's qualifying answers with an edit form (moved off the first tab, David 2026-12-22). */
export async function QualifyingCard({ customerId, canEdit, saved }: { customerId: string; canEdit: boolean; saved?: boolean }) {
  const opp = await db.opportunity.findFirst({ where: { customerId, stage: { isWon: false, isLost: false } }, orderBy: { updatedAt: "desc" },
    select: { id: true, qualTimeline: true, qualBudget: true, qualDecisionMakers: true, qualProjects: true, qualHomeowner: true, qualFinancing: true } });
  if (!opp) return null;
  const line = qualifyingLine(opp);
  return (
    <section id="qualifying" className="scroll-mt-20 rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-semibold text-slate-900">Qualifying</h2>
        {isQualified(opp) && <QualifiedBadge />}
      </div>
      {saved && <p className="mt-2 rounded-md bg-green-50 px-3 py-1.5 text-sm text-green-900">Qualifying saved.</p>}
      <p className={`mt-1 text-sm ${line ? "text-slate-700" : "text-slate-500"}`}>{line || "Not asked yet: timeline, budget and decision makers."}</p>
      {canEdit && (
        <details className="mt-2">
          <summary className="cursor-pointer text-sm font-medium text-violet-700">{hasQualifying(opp) ? "Edit qualifying" : "Add qualifying"}</summary>
          <form action={saveQualifyingAction} className="mt-3 space-y-3">
            <input type="hidden" name="opportunityId" value={opp.id} />
            <QualifyFields legend={false} values={{ ...opp, qualBudget: opp.qualBudget == null ? null : Number(opp.qualBudget) }} />
            <button className="rounded-lg bg-violet-700 px-4 py-2 text-sm font-medium text-white">Save</button>
          </form>
        </details>
      )}
    </section>
  );
}
