import Link from "next/link";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession, requireAccess } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { REPORT_PERIODS, REPORT_TABS, rangeText, reportPeriod, reportTabsFor, type ReportTab } from "@/lib/reports";
import { OnTimeSection } from "./on-time";
import { ModCallsSection } from "./mod-calls";
import { ProductsSoldSection } from "./products-sold";
import { LeadCostsSection, LeadQualitySection, MoneySection, ProductionSection, ProfitSection, ReviewsSection, SalesSection, SettersSection, SourcesSection } from "./sections";
import { db } from "@/lib/db";

export const metadata: Metadata = { title: "Reports" };

type SP = { tab?: string; period?: string; from?: string; to?: string; rep?: string };

export default async function ReportsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const tabs = reportTabsFor(session.perms);
  if (!tabs.length) await requireAccess("reports"); // sends them to a screen they can open
  const sp = await searchParams;
  const tab = (tabs.includes(sp.tab as ReportTab) ? sp.tab : tabs[0]) as ReportTab;
  const p = reportPeriod(sp.period, sp.from, sp.to);
  const q = (over: Partial<SP>) => {
    const o = new URLSearchParams({ tab, period: p.key, ...(p.key === "custom" ? { from: p.fromDay ?? "", to: p.toDay } : {}), ...over } as Record<string, string>);
    if (o.get("period") !== "custom") { o.delete("from"); o.delete("to"); }
    // Products sold keeps the rep picked while the period changes.
    if (o.get("tab") === "products" && sp.rep && !("rep" in over)) o.set("rep", sp.rep);
    return `?${o}`;
  };
  const me = session.user;
  // "My numbers": a rep's own sales, and the appointments a setter booked. Shown for whichever applies.
  const mineSales = tab === "mine" && (me.role.key === "sales_rep" || (await db.opportunity.count({ where: { ownerId: me.id } })) > 0);
  const mineSet = tab === "mine" && (me.role.key === "setter" || (await db.opportunity.count({ where: { setterId: me.id } })) > 0);

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">📈 Reports</h1>
          <p className="text-sm text-slate-500">{p.key === "custom" ? p.label : `${p.label} · ${rangeText(p)}`} · Arizona time · RyzeOS records only (Jobber history isn&apos;t counted)</p>
        </div>
        <a href={`/api/reports${q({})}`} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800">⬇ Download spreadsheet</a>
      </div>

      {tabs.length > 1 && (
        <nav className="-mx-4 flex gap-1 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
          {tabs.map((t) => (
            <Link key={t} href={q({ tab: t })} className={`whitespace-nowrap rounded-full px-3.5 py-2 text-sm ${t === tab ? "bg-violet-700 font-medium text-white" : "border border-slate-200 bg-white text-slate-700"}`}>{REPORT_TABS[t]}</Link>))}
        </nav>
      )}

      <div className="space-y-2 rounded-xl bg-white p-2 ring-1 ring-slate-200">
        <div className="flex gap-1 overflow-x-auto">
          {(Object.keys(REPORT_PERIODS) as (keyof typeof REPORT_PERIODS)[]).filter((k) => k !== "custom").map((k) => (
            <Link key={k} href={q({ period: k })} className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-sm ${k === p.key ? "bg-slate-900 font-medium text-white" : "text-slate-600 hover:bg-slate-50"}`}>{REPORT_PERIODS[k]}</Link>))}
        </div>
        <form className="flex flex-wrap items-center gap-2 px-1 text-sm" action="/reports">
          <input type="hidden" name="tab" value={tab} /><input type="hidden" name="period" value="custom" />
          <label className="flex items-center gap-1 text-slate-500">From <input type="date" name="from" required defaultValue={p.key === "custom" ? p.fromDay ?? "" : ""} className="rounded-md border border-slate-300 px-2 py-1 text-slate-900" /></label>
          <label className="flex items-center gap-1 text-slate-500">to <input type="date" name="to" required defaultValue={p.key === "custom" ? p.toDay : ""} className="rounded-md border border-slate-300 px-2 py-1 text-slate-900" /></label>
          <button className={`rounded-lg px-3 py-1.5 font-medium ${p.key === "custom" ? "bg-slate-900 text-white" : "border border-slate-300 text-slate-700"}`}>Show</button>
        </form>
      </div>

      {tab === "sales" && <SalesSection p={p} meId={me.id} />}
      {tab === "products" && <ProductsSoldSection p={p} pickRep repId={sp.rep || undefined}
        query={{ tab, period: p.key, ...(p.key === "custom" ? { from: p.fromDay ?? "", to: p.toDay } : {}) }} />}
      {tab === "setters" && <SettersSection p={p} />}
      {tab === "sources" && <SourcesSection p={p} canEdit={can(session.perms, "reports", "edit")} />}
      {tab === "leads" && <LeadCostsSection p={p} />}
      {tab === "quality" && <LeadQualitySection p={p} />}
      {tab === "ontime" && <OnTimeSection p={p} />}
      {tab === "mod" && <ModCallsSection p={p} />}
      {tab === "money" && <MoneySection p={p} />}
      {tab === "production" && <ProductionSection p={p} />}
      {tab === "profit" && <ProfitSection p={p} />}
      {tab === "reviews" && <ReviewsSection p={p} />}
      {tab === "mine" && (
        <div className="space-y-8">
          {mineSales && <div className="space-y-3"><h2 className="text-lg font-semibold text-slate-900">My sales</h2><SalesSection p={p} meId={me.id} repId={me.id} /></div>}
          {mineSales && <div className="space-y-3"><h2 className="text-lg font-semibold text-slate-900">My start times</h2><OnTimeSection p={p} repId={me.id} /></div>}
          {mineSales && <div className="space-y-3"><h2 className="text-lg font-semibold text-slate-900">My products sold</h2><ProductsSoldSection p={p} repId={me.id} /></div>}
          {mineSet && <div className="space-y-3"><h2 className="text-lg font-semibold text-slate-900">Appointments I set</h2><SettersSection p={p} setterId={me.id} /></div>}
          {!mineSales && !mineSet && <p className="rounded-xl bg-white p-6 text-center text-slate-500 ring-1 ring-slate-200">Nothing to show yet. Your sales and the appointments you set will show here.</p>}
        </div>
      )}
    </div>
  );
}
