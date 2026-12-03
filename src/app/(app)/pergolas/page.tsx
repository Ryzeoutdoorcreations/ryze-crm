import Link from "next/link";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { Kanban, type Card, type Column } from "@/components/kanban";
import { PERGOLA_STAGES, managesPergolas, pergolaScope } from "@/lib/pergola";
import { movePergolaAction } from "./actions";
import { PROPERTY_ORDER } from "@/lib/properties";

const TZ = "America/Phoenix";
const day = (d: Date) => d.toLocaleDateString("en-US", { timeZone: TZ, weekday: "short", month: "short", day: "numeric" });
const dayTime = (d: Date) => d.toLocaleString("en-US", { timeZone: TZ, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const DONE_LIMIT = 30;

/**
 * Pergola installs (David, 2026-12-02): every signed contract with a pergola, in five stages. The pergola installer sees
 * only this (and only theirs), with no prices. Phones get a list by stage; iPads and computers get the board.
 */
export default async function PergolasPage({ searchParams }: { searchParams: Promise<{ mine?: string; denied?: string }> }) {
  const session = await requireAccess("pergola");
  const { perms, user } = session;
  const { mine } = await searchParams;
  const manager = managesPergolas(perms);
  const where = { ...pergolaScope(session), customer: { isTest: false }, ...(mine ? { installerId: user.id } : {}) };
  const select = { id: true, number: true, stage: true, stageEnteredAt: true, siteVisitAt: true, installAt: true, completedAt: true, items: true,
    installer: { select: { name: true } }, customer: { select: { displayName: true, phone: true, billingCity: true, properties: { take: 1, orderBy: PROPERTY_ORDER, select: { city: true } } } } } as const;
  const [open, done] = await Promise.all([
    db.pergolaInstall.findMany({ where: { ...where, stage: { notIn: ["completed", "cancelled"] } }, orderBy: { stageEnteredAt: "asc" }, select }),
    db.pergolaInstall.findMany({ where: { ...where, stage: "completed" }, orderBy: { completedAt: "desc" }, take: DONE_LIMIT, select }),
  ]);
  const doneCount = await db.pergolaInstall.count({ where: { ...where, stage: "completed" } });
  const all = [...open, ...done];

  const next = (i: (typeof all)[number]) =>
    i.stage === "site_visit" ? "Call to book the site visit"
    : i.stage === "visit_scheduled" ? (i.siteVisitAt ? `Site visit ${dayTime(i.siteVisitAt)}` : "Site visit booked")
    : i.stage === "install_scheduled" || i.stage === "in_production" ? (i.installAt ? `Install ${day(i.installAt)}` : "Install date not set")
    : i.completedAt ? `Done ${day(i.completedAt)}` : "Done";
  const city = (i: (typeof all)[number]) => i.customer.properties[0]?.city ?? i.customer.billingCity;

  const columns: Column[] = PERGOLA_STAGES.map((s) => {
    const cards: Card[] = all.filter((i) => i.stage === s.key).map((i) => ({
      id: i.id, href: `/pergolas/${i.id}`, title: i.customer.displayName, value: 0, stageEnteredAt: i.stageEnteredAt.toISOString(),
      meta: [`#${i.number}`, city(i), next(i), manager ? i.installer?.name ?? "No installer" : null, i.items.join(", ")].filter(Boolean).join(" · "),
      alert: s.key === "site_visit" && Date.now() - i.stageEnteredAt.getTime() > 3 * 86_400_000 ? "Waiting over 3 days for a call" : null,
    }));
    return { id: s.key, name: s.name, color: s.color, closed: s.key === "completed", staleAfterDays: null, cards,
      count: s.key === "completed" ? doneCount : cards.length, total: 0 };
  });
  const canEdit = can(perms, "pergola", "edit");

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-slate-900">Pergola installs</h1>
          <p className="text-sm text-slate-500">Every signed contract with a pergola lands in Site visit needed, and its purchase order is drafted. Booking a site visit or install date moves it along.</p>
        </div>
        {manager && <a href={mine ? "/pergolas" : "/pergolas?mine=1"} className="text-sm text-violet-700 hover:underline">{mine ? "Show all" : "Show only mine"}</a>}
      </div>

      {/* Phones: one list, grouped by stage, biggest tap targets. */}
      <div className="space-y-4 sm:hidden">
        {columns.map((col) => (
          <details key={col.id} open={!col.closed && col.cards.length > 0} className="rounded-2xl border border-slate-200 bg-white">
            <summary className="flex cursor-pointer items-center gap-2 px-4 py-3">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: col.color }} />
              <span className="font-semibold text-slate-900">{col.name}</span>
              <span className="ml-auto rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">{col.count}</span>
            </summary>
            {col.cards.length > 0 ? (
              <ul className="divide-y divide-slate-100 border-t border-slate-100">{col.cards.map((c) => {
                const i = all.find((x) => x.id === c.id)!;
                return (
                  <li key={c.id}><Link href={c.href} className="block px-4 py-3 active:bg-slate-50">
                    <span className="flex items-baseline gap-2"><span className="min-w-0 truncate font-medium text-slate-900">{c.title}</span>
                      <span className="ml-auto shrink-0 text-xs text-slate-400">#{i.number}</span></span>
                    <span className="block text-sm font-medium text-violet-700">{next(i)}</span>
                    <span className="block truncate text-sm text-slate-500">{[city(i), i.items.join(", ")].filter(Boolean).join(" · ")}</span>
                    {c.alert && <span className="block text-xs font-medium text-red-600">{c.alert}</span>}
                  </Link></li>
                );
              })}</ul>
            ) : <p className="border-t border-slate-100 px-4 py-3 text-sm text-slate-400">Nothing here.</p>}
          </details>
        ))}
      </div>

      <div className="hidden sm:block">
        <Kanban columns={columns} canEdit={canEdit} onMove={movePergolaAction} hideValue />
      </div>
      {!all.length && <p className="py-6 text-center text-slate-500">No pergola installs yet. They show up here when a customer signs a contract with a pergola.</p>}
    </div>
  );
}
