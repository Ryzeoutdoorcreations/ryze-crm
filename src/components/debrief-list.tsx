import Link from "next/link";
import { db } from "@/lib/db";
import { debriefState, type DebriefState } from "@/lib/debrief";
import { CHECKIN_DAYS } from "@/lib/no-sale";
import { NO_SALE_MOD } from "@/lib/no-sale-mod";
import { LIKELIHOOD, OBJECTIONS, type Objection } from "@/lib/qualify";

const TZ = "America/Phoenix";
const day = (d: Date) => d.toLocaleDateString("en-US", { timeZone: TZ, weekday: "short", month: "short", day: "numeric", year: "numeric" });
const dayTime = (d: Date) => d.toLocaleString("en-US", { timeZone: TZ, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

const PILL: Record<DebriefState, [string, string]> = {
  sold: ["Sold", "bg-green-100 text-green-800"],
  no_sale: ["No sale", "bg-slate-200 text-slate-800"],
  signed: ["Signed", "bg-green-100 text-green-800"],
  waiting: ["Debrief not done yet", "bg-amber-100 text-amber-900"],
  unmarked: ["Debrief not done yet", "bg-amber-100 text-amber-900"],
};

const Answer = ({ q, children, wide }: { q: string; children: React.ReactNode; wide?: boolean }) => (
  <div className={wide ? "sm:col-span-2" : ""}>
    <dt className="text-xs text-slate-500">{q}</dt>
    <dd className="whitespace-pre-wrap break-words font-medium text-slate-900">{children}</dd>
  </div>
);

/**
 * Customer page › Debrief tab: what the sales rep answered after each appointment, or that they still owe it, newest first
 * (David, 2026-12-22: he couldn't find it, it was only a line in More details › Activity).
 */
export async function DebriefList({ customerId, canCheckin, userId, repOnly }: { customerId: string; canCheckin: boolean; userId: string; repOnly: boolean }) {
  const now = new Date();
  const appts = await db.appointment.findMany({
    where: { customerId, type: "sales", OR: [{ noSale: { isNot: null } }, { status: { in: ["scheduled", "confirmed", "ran"] }, startAt: { lte: now } }] },
    orderBy: { startAt: "desc" }, take: 20,
    select: { id: true, status: true, startAt: true, endAt: true, assignedToId: true, assignedTo: { select: { name: true } }, customer: { select: { isTest: true } },
      noSale: { include: { rep: { select: { name: true } } } },
      opportunity: { select: { modCall: true, modCallBy: { select: { name: true } }, stage: { select: { isWon: true } },
        contracts: { where: { signedAt: { not: null }, status: { not: "void" } }, select: { id: true }, take: 1 } } } },
  });
  const rows = appts.flatMap((a) => {
    const state = debriefState({ status: a.status, startAt: a.startAt, endAt: a.endAt, isTest: a.customer.isTest, outcome: a.noSale?.outcome ?? null,
      signed: !!a.opportunity && (a.opportunity.stage.isWon || a.opportunity.contracts.length > 0) }, now);
    return state ? [{ ...a, state }] : [];
  });
  if (!rows.length) return (
    <section className="rounded-xl border border-slate-200 bg-white px-4 py-8 text-center">
      <p className="font-semibold text-slate-900">No debriefs yet</p>
      <p className="mt-1 text-sm text-slate-500">The sales rep&apos;s debrief shows here after a sales appointment is over.</p>
    </section>
  );
  const ids = [...new Set(rows.flatMap((a) => [a.noSale?.modCallById, a.noSale?.createdById]).filter((x): x is string => !!x))];
  const names = new Map(ids.length ? (await db.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]) : []);

  const entry = (a: (typeof rows)[number]) => {
    const r = a.noSale;
    const rep = r?.rep?.name ?? a.assignedTo?.name ?? "No rep";
    const enteredBy = r?.createdById && r.createdById !== r.repId ? names.get(r.createdById) : null;
    // The check-in box (or the Ran / No-show buttons) is on the first tab, for whoever may fill it in.
    const mine = canCheckin && (!repOnly || a.assignedToId === userId);
    const boxOpen = a.startAt.getTime() >= now.getTime() - CHECKIN_DAYS * 86_400_000;
    return (
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${PILL[a.state][1]}`}>{PILL[a.state][0]}</span>
          <span className="font-medium text-slate-900">{rep}</span>
          <span className="text-sm text-slate-500">Appointment {dayTime(a.startAt)}</span>
        </div>
        {a.state === "no_sale" && r && (
          <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
            <Answer q="Main objection" wide>
              {r.objection === "other" ? r.objectionNote || "Other" : OBJECTIONS[r.objection as Objection] ?? r.objection ?? "Not answered"}
              {r.objection !== "other" && r.objectionNote && <span className="block font-normal text-slate-700">{r.objectionNote}</span>}
            </Answer>
            <Answer q="Both decision makers there?">{r.decisionMakers == null ? "Not answered" : r.decisionMakers ? "Yes" : "No"}</Answer>
            <Answer q="Follow-up">{r.followUpAt ? day(r.followUpAt) : "None scheduled"}</Answer>
            <Answer q="Price quoted">{r.priceQuoted ? `$${Number(r.priceQuoted).toLocaleString("en-US", { maximumFractionDigits: 0 })}` : "Not answered"}</Answer>
            <Answer q="How likely to still close">{r.likelihood ? `${r.likelihood}/5 · ${LIKELIHOOD[r.likelihood as keyof typeof LIKELIHOOD]}` : "Not answered"}</Answer>
            {r.modCall && (
              <Answer q="Called the MOD before leaving?" wide>
                {NO_SALE_MOD[r.modCall as keyof typeof NO_SALE_MOD] ?? r.modCall}{r.modCallById && names.get(r.modCallById) ? ` · ${names.get(r.modCallById)}` : ""}
                {r.modCallNote && <span className="block font-normal text-slate-700">{r.modCallNote}</span>}
              </Answer>
            )}
          </dl>
        )}
        {a.state === "sold" && (
          <p className="text-sm text-slate-700">The rep marked this one sold.{a.opportunity?.modCall != null && !a.opportunity.contracts.length && ` ${a.opportunity.modCall ? `Closed with a MOD call${a.opportunity.modCallBy ? ` (${a.opportunity.modCallBy.name})` : ""}.` : "No MOD call."}`}</p>
        )}
        {a.state === "signed" && <p className="text-sm text-slate-700">No debrief on file. The client signed, so RyzeOS didn&apos;t need one.</p>}
        {a.state === "waiting" && (
          <p className="text-sm text-slate-700">The appointment ran, but {rep} hasn&apos;t said how it went.{mine && boxOpen && <> <Link href={`/customers/${customerId}#checkins`} className="font-medium text-violet-700 hover:underline">Fill it in</Link></>}</p>
        )}
        {a.state === "unmarked" && (
          <p className="text-sm text-slate-700">The appointment time has passed, but nobody has marked it Ran or No-show.{mine && <> <Link href={`/customers/${customerId}#appointments`} className="font-medium text-violet-700 hover:underline">Mark it</Link></>}</p>
        )}
        {r && <p className="text-xs text-slate-500">Filled in {dayTime(r.createdAt)}{enteredBy ? ` by ${enteredBy}` : ""}</p>}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {rows.map((a) => <section key={a.id} className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">{entry(a)}</section>)}
    </div>
  );
}
