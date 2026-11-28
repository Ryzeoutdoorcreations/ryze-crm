import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { usd } from "@/lib/format";
import { addDays, azMidnight } from "@/lib/day-map";

const DAY = 86_400_000;
const AZ = "America/Phoenix";
/** Arizona is always UTC-7, so local midnights are fixed offsets. */
const az = (d: string) => new Date(`${d}T00:00:00-07:00`);

/**
 * Company dashboard. "Revenue" is sold revenue: the total of quotes approved in the period (that includes
 * Jobber history). Leads are deals created in the CRM, since Jobber's export had no lead records.
 */
export default async function Dashboard() {
  await requireAccess("dashboard");
  const now = new Date();
  const today = now.toLocaleDateString("en-CA", { timeZone: AZ });
  const [yy, mm] = today.split("-").map(Number);
  const yearStart = az(`${yy}-01-01`), monthStart = az(`${today.slice(0, 7)}-01`);
  const nextMonth = az(mm === 12 ? `${yy + 1}-01-01` : `${yy}-${String(mm + 1).padStart(2, "0")}-01`);
  const prevMonth = az(mm === 1 ? `${yy - 1}-12-01` : `${yy}-${String(mm - 1).padStart(2, "0")}-01`);
  const prevSameDay = new Date(Math.min(prevMonth.getTime() + (now.getTime() - monthStart.getTime()), monthStart.getTime()));
  const monthName = monthStart.toLocaleDateString("en-US", { timeZone: AZ, month: "long" });
  const prevName = prevMonth.toLocaleDateString("en-US", { timeZone: AZ, month: "short" });
  const daysInMonth = Math.round((nextMonth.getTime() - monthStart.getTime()) / DAY);
  const daysElapsed = Math.max((now.getTime() - monthStart.getTime()) / DAY, 0.5);
  // Weeks run Monday to Sunday.
  const dow = (new Date(`${today}T12:00:00-07:00`).getUTCDay() + 6) % 7;
  const weekStart = addDays(today, -dow), nextWeekStart = addDays(weekStart, 7), weekAfter = addDays(weekStart, 14);
  const ninetyAgo = new Date(now.getTime() - 90 * DAY);

  const real = { customer: { isTest: false } } as const;
  const approvedIn = (gte: Date, lt?: Date): Prisma.QuoteWhereInput => ({ ...real, approvedAt: { gte, ...(lt ? { lt } : {}) } });
  const jobsIn = (from: string, to: string): Prisma.JobWhereInput => ({ ...real, stage: { isLost: false },
    OR: [{ startAt: { gte: azMidnight(from), lt: azMidnight(to) } }, { visits: { some: { startAt: { gte: azMidnight(from), lt: azMidnight(to) }, completedAt: null } } }] });

  const closing = (gte: Date, lt?: Date) => Promise.all([
    db.quote.count({ where: { ...real, createdAt: { gte, ...(lt ? { lt } : {}) }, approvedAt: { not: null } } }),
    db.quote.count({ where: { ...real, createdAt: { gte, ...(lt ? { lt } : {}) }, status: { not: "draft" } } })]);
  const [yearQuotes, monthSold, prevSold, leadsMonth, leadsPrev, closeYear, sold90, thisWeek, nextWeek, closeMonth, closePrev] = await Promise.all([
    db.quote.findMany({ where: approvedIn(yearStart), select: { approvedAt: true, total: true } }),
    db.quote.aggregate({ where: approvedIn(monthStart), _sum: { total: true }, _count: true }),
    db.quote.aggregate({ where: approvedIn(prevMonth, prevSameDay), _sum: { total: true } }),
    db.opportunity.count({ where: { ...real, createdAt: { gte: monthStart } } }),
    db.opportunity.count({ where: { ...real, createdAt: { gte: prevMonth, lt: prevSameDay } } }),
    // Closing %: of this year's quotes that went out (not drafts), how many were approved.
    Promise.all([db.quote.count({ where: { ...real, createdAt: { gte: yearStart }, approvedAt: { not: null } } }),
      db.quote.count({ where: { ...real, createdAt: { gte: yearStart }, status: { not: "draft" } } })]),
    Promise.all([db.quote.aggregate({ where: approvedIn(ninetyAgo), _sum: { total: true }, _count: true }),
      db.quote.count({ where: { ...real, createdAt: { gte: ninetyAgo }, status: { not: "draft" } } }),
      db.quote.count({ where: { ...real, createdAt: { gte: ninetyAgo }, approvedAt: { not: null } } })]),
    db.job.aggregate({ where: jobsIn(weekStart, nextWeekStart), _count: true, _sum: { contractValue: true } }),
    db.job.aggregate({ where: jobsIn(nextWeekStart, weekAfter), _count: true, _sum: { contractValue: true } }),
    closing(monthStart),
    closing(prevMonth, prevSameDay),
  ]);
  const monthPct = closeMonth[1] ? (closeMonth[0] / closeMonth[1]) * 100 : 0;
  const prevPct = closePrev[1] ? (closePrev[0] / closePrev[1]) * 100 : null;

  // Revenue by month for this year.
  const byMonth = Array.from({ length: 12 }, () => 0);
  for (const q of yearQuotes) if (q.approvedAt) byMonth[Number(q.approvedAt.toLocaleDateString("en-CA", { timeZone: AZ }).slice(5, 7)) - 1] += Number(q.total);
  const ytd = byMonth.reduce((a, b) => a + b, 0), peak = Math.max(...byMonth, 1);

  const soldMtd = Number(monthSold._sum.total ?? 0);
  const [won, decided] = closeYear;
  const closePct = decided ? (won / decided) * 100 : 0;
  // Projected month: what's sold so far, plus the leads still expected at this month's pace, each worth
  // the recent revenue per quote (last 90 days: approved total ÷ quotes sent).
  const [s90, sent90] = sold90;
  const revenuePerLead = sent90 ? Number(s90._sum.total ?? 0) / sent90 : 0;
  const leadsPerDay = leadsMonth / daysElapsed;
  const leadsLeft = leadsPerDay * Math.max(daysInMonth - daysElapsed, 0);
  const projected = soldMtd + leadsLeft * revenuePerLead;

  const pct = (a: number, b: number) => (b ? Math.round(((a - b) / b) * 100) : null);
  const Trend = ({ d }: { d: number | null }) => d === null ? null : (
    <p className={`mt-1 text-xs font-medium ${d > 0 ? "text-green-700" : d < 0 ? "text-red-700" : "text-slate-500"}`}>
      {d > 0 ? "▲" : d < 0 ? "▼" : "■"} {Math.abs(d)}% vs {prevName} 1–{prevSameDay.toLocaleDateString("en-US", { timeZone: AZ, day: "numeric" })}</p>);
  const Tile = ({ label, value, sub, href, children, tone }: { label: string; value: string; sub?: string; href?: string; children?: React.ReactNode; tone?: string }) => {
    const body = (
      <div className="h-full rounded-xl border border-slate-200 bg-white p-5 hover:border-violet-300">
        <p className="text-sm text-slate-500">{label}</p>
        <p className={`mt-1 text-2xl font-semibold tabular-nums ${tone ?? "text-slate-900"}`}>{value}</p>
        {sub && <p className="mt-1 text-xs text-slate-500">{sub}</p>}
        {children}
      </div>);
    return href ? <Link href={href}>{body}</Link> : body;
  };
  const range = (a: string, b: string) => `${new Date(`${a}T12:00:00-07:00`).toLocaleDateString("en-US", { timeZone: AZ, month: "short", day: "numeric" })} – ${new Date(`${addDays(b, -1)}T12:00:00-07:00`).toLocaleDateString("en-US", { timeZone: AZ, month: "short", day: "numeric" })}`;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">Dashboard</h1>
      <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 xl:grid-cols-5">
        <Tile label={`Revenue, ${monthName}`} value={usd(soldMtd)} sub={`${monthSold._count} quotes approved`} href="/quotes?status=approved_month" tone="text-green-700">
          <Trend d={pct(soldMtd, Number(prevSold._sum.total ?? 0))} /></Tile>
        <Tile label={`Projected ${monthName} revenue`} value={usd(projected)}
          sub={`${usd(soldMtd)} sold + about ${Math.round(leadsLeft)} more lead${Math.round(leadsLeft) === 1 ? "" : "s"} × ${usd(revenuePerLead)} each`} />
        <Tile label={`Leads, ${monthName}`} value={leadsMonth.toLocaleString()} sub={`${leadsPerDay.toFixed(1)} a day`} href="/pipeline">
          <Trend d={pct(leadsMonth, leadsPrev)} /></Tile>
        <Tile label={`Closing %, ${monthName}`} value={`${monthPct.toFixed(0)}%`} sub={`${closeMonth[0]} approved of ${closeMonth[1]} quotes sent`}>
          {prevPct !== null && closeMonth[1] > 0 && (() => { const d = Math.round(monthPct - prevPct); return (
            <p className={`mt-1 text-xs font-medium ${d > 0 ? "text-green-700" : d < 0 ? "text-red-700" : "text-slate-500"}`}>
              {d > 0 ? "▲" : d < 0 ? "▼" : "■"} {Math.abs(d)} pts vs {prevName} 1–{prevSameDay.toLocaleDateString("en-US", { timeZone: AZ, day: "numeric" })}</p>); })()}
        </Tile>
        <Tile label={`Closing %, ${yy}`} value={`${closePct.toFixed(0)}%`} sub={`${won} approved of ${decided} quotes sent`} />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <section className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-2">
          <div className="flex items-baseline justify-between"><h2 className="font-semibold text-slate-900">Revenue, {yy}</h2>
            <p className="text-xl font-semibold tabular-nums text-green-700">{usd(ytd)} <span className="text-xs font-normal text-slate-500">year to date</span></p></div>
          <div className="mt-4 flex h-44 items-end gap-1.5 sm:gap-2">
            {byMonth.map((v, i) => {
              const label = new Date(Date.UTC(yy, i, 15)).toLocaleDateString("en-US", { month: "short", timeZone: "UTC" });
              const current = i === mm - 1;
              return (
                <div key={i} className="flex h-full flex-1 flex-col items-center justify-end gap-1" title={`${label}: ${usd(v)}`}>
                  {v > 0 && <span className="hidden text-[10px] tabular-nums text-slate-500 sm:block">{v >= 1000 ? `${Math.round(v / 1000)}k` : Math.round(v)}</span>}
                  <div className={`w-full rounded-t ${current ? "bg-violet-600" : "bg-violet-300"}`} style={{ height: `${(v / peak) * 100}%`, minHeight: v ? 2 : 0 }} />
                  <span className={`text-[10px] ${current ? "font-semibold text-slate-900" : "text-slate-500"}`}>{label}</span>
                </div>);
            })}
          </div>
        </section>
        <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <h2 className="font-semibold text-slate-900">Upcoming jobs</h2>
          {[["This week", weekStart, nextWeekStart, thisWeek], ["Next week", nextWeekStart, weekAfter, nextWeek]].map(([label, a, b, agg]) => {
            const g = agg as typeof thisWeek;
            return (
              <Link key={label as string} href="/schedule?view=week" className="block rounded-lg border border-slate-100 p-3 hover:border-violet-300">
                <p className="text-xs text-slate-500">{label as string} · {range(a as string, b as string)}</p>
                <p className="mt-1 flex items-baseline justify-between"><span className="text-2xl font-semibold tabular-nums">{g._count}</span>
                  <span className="tabular-nums text-slate-700">{usd(g._sum.contractValue ?? 0)}</span></p>
              </Link>);
          })}
          <p className="text-xs text-slate-500">Jobs starting, or with a visit, that week.</p>
        </section>
      </div>
      <p className="text-xs text-slate-500">Revenue is sold revenue (approved quotes) and includes Jobber history. Leads count deals booked in the CRM. Test records are left out.</p>
    </div>
  );
}
