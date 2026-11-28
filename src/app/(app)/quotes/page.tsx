import Link from "next/link";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { quoteScope } from "@/lib/scope";
import { usd, date } from "@/lib/format";

const STATUSES = ["draft", "sent", "viewed", "changes_requested", "approved", "converted", "archived"];
const PAGE = 50;

export default async function Quotes({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; page?: string }> }) {
  const session = await requireAccess("quotes");
  const { q = "", status = "", page = "1" } = await searchParams;
  const p = Math.max(1, Number(page) || 1);
  const term = q.trim();
  const scope: Prisma.QuoteWhereInput = { customer: { isTest: false }, AND: [quoteScope(session)] };
  // This month in Arizona (always UTC-7).
  const ym = new Date().toLocaleDateString("en-CA", { timeZone: "America/Phoenix" }).slice(0, 7);
  const monthStart = new Date(`${ym}-01T00:00:00-07:00`);
  const monthName = monthStart.toLocaleDateString("en-US", { timeZone: "America/Phoenix", month: "long" });
  const AWAITING = ["sent", "viewed", "changes_requested"];
  const thisMonth = { gte: monthStart };
  // Compare with the same stretch of last month (1st up to today's date), so a month in progress isn't judged against a full one.
  const [yy, mm] = ym.split("-").map(Number);
  const prevYm = mm === 1 ? `${yy - 1}-12` : `${yy}-${String(mm - 1).padStart(2, "0")}`;
  const prevStart = new Date(`${prevYm}-01T00:00:00-07:00`);
  const prevEnd = new Date(Math.min(prevStart.getTime() + (Date.now() - monthStart.getTime()), monthStart.getTime()));
  const prevName = prevStart.toLocaleDateString("en-US", { timeZone: "America/Phoenix", month: "short" });
  const lastMonth = { gte: prevStart, lt: prevEnd };
  const where: Prisma.QuoteWhereInput = { ...scope,
    ...(status === "awaiting" ? { status: { in: AWAITING } } : status === "approved_month" ? { approvedAt: thisMonth } : status === "sent_month" ? { sentAt: thisMonth } : status ? { status } : {}),
    ...(term ? { OR: [{ title: { contains: term, mode: "insensitive" } }, { customer: { displayName: { contains: term, mode: "insensitive" } } },
      ...(Number(term) ? [{ number: Number(term) }] : [])] } : {}) };
  const [drafts, awaiting, approvedMonth, sentMonth, sentMonthWon] = await Promise.all([
    db.quote.aggregate({ where: { ...scope, status: "draft" }, _count: true, _sum: { total: true } }),
    db.quote.aggregate({ where: { ...scope, status: { in: AWAITING } }, _count: true, _sum: { total: true } }),
    db.quote.aggregate({ where: { ...scope, approvedAt: thisMonth }, _count: true, _sum: { total: true } }),
    db.quote.count({ where: { ...scope, sentAt: thisMonth } }),
    db.quote.count({ where: { ...scope, sentAt: thisMonth, approvedAt: { not: null } } }),
  ]);
  const [approvedPrev, sentPrev, sentPrevWon] = await Promise.all([
    db.quote.aggregate({ where: { ...scope, approvedAt: lastMonth }, _count: true, _sum: { total: true } }),
    db.quote.count({ where: { ...scope, sentAt: lastMonth } }),
    db.quote.count({ where: { ...scope, sentAt: lastMonth, approvedAt: { not: null, lt: prevEnd } } }),
  ]);
  const closeRate = sentMonth ? Math.round((sentMonthWon / sentMonth) * 100) : null;
  const closePrev = sentPrev ? Math.round((sentPrevWon / sentPrev) * 100) : null;
  /** Change vs last month: percent for counts and money, points for the close rate. */
  const pct = (now: number, before: number) => (before ? Math.round(((now - before) / before) * 100) : null);
  const trend = (d: number | null, unit = "%") => d === null ? <span className="text-slate-400">no {prevName} data to compare</span>
    : <span className={d > 0 ? "text-green-700" : d < 0 ? "text-red-700" : "text-slate-500"}>{d > 0 ? "▲" : d < 0 ? "▼" : "■"} {Math.abs(d)}{unit} vs {prevName} 1–{prevEnd.toLocaleDateString("en-US", { timeZone: "America/Phoenix", day: "numeric" })}</span>;
  const [rows, total, pending] = await Promise.all([
    db.quote.findMany({ where, orderBy: { number: "desc" }, skip: (p - 1) * PAGE, take: PAGE, include: { customer: { select: { displayName: true } } } }),
    db.quote.count({ where }),
    db.quote.count({ where: { discountStatus: "pending", ...quoteScope(session) } }),
  ]);
  const qs = (n: number) => `?${new URLSearchParams({ ...(term ? { q: term } : {}), ...(status ? { status } : {}), page: String(n) })}`;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3 items-end justify-between">
        <h1 className="text-2xl font-bold text-slate-900">Quotes <span className="text-slate-400 font-normal text-lg">{total.toLocaleString()}</span></h1>
        <form className="flex flex-wrap gap-2 w-full sm:w-auto">
          <input name="q" defaultValue={term} placeholder="Customer, title or #" className="flex-1 sm:w-64 rounded-md border border-slate-300 px-3 py-2 text-sm" />
          <select name="status" defaultValue={status} className="rounded-md border border-slate-300 px-2 py-2 text-sm">
            <option value="">All statuses</option><option value="awaiting">awaiting response</option>
            {STATUSES.map((s) => <option key={s} value={s}>{s.replace("_", " ")}</option>)}
            <option value="sent_month">sent this month</option><option value="approved_month">approved this month</option>
          </select>
          <button className="rounded-md bg-slate-900 text-white px-4 text-sm">Filter</button>
        </form>
      </div>
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-6">
        {[
          { label: "Drafts", value: drafts._count.toLocaleString(), sub: usd(drafts._sum.total ?? 0), href: "draft" },
          { label: "Awaiting response", value: awaiting._count.toLocaleString(), sub: usd(awaiting._sum.total ?? 0), href: "awaiting" },
          { label: `Approved in ${monthName}`, value: approvedMonth._count.toLocaleString(), sub: "quotes", href: "approved_month", trend: trend(pct(approvedMonth._count, approvedPrev._count)) },
          { label: `Close rate, ${monthName}`, value: closeRate === null ? "—" : `${closeRate}%`, sub: `${sentMonthWon} of ${sentMonth} sent approved`, href: "", trend: trend(closeRate !== null && closePrev !== null ? closeRate - closePrev : null, " pts") },
          { label: `Sent in ${monthName}`, value: sentMonth.toLocaleString(), sub: "quotes", href: "sent_month", trend: trend(pct(sentMonth, sentPrev)) },
          { label: `Revenue approved, ${monthName}`, value: usd(approvedMonth._sum.total ?? 0), sub: "approved quote totals", href: "approved_month", money: true, trend: trend(pct(Number(approvedMonth._sum.total ?? 0), Number(approvedPrev._sum.total ?? 0))) },
        ].map((t) => {
          const body = <><p className="text-xs text-slate-500">{t.label}</p><p className={`text-2xl font-semibold tabular-nums ${t.money ? "text-green-700" : "text-slate-900"}`}>{t.value}</p><p className="text-xs text-slate-500 tabular-nums">{t.sub}</p>{"trend" in t && t.trend && <p className="mt-1 text-xs font-medium tabular-nums">{t.trend}</p>}</>;
          const cls = `rounded-xl border bg-white p-4 ${t.href && status === t.href ? "border-violet-500 bg-violet-50" : "border-slate-200"}`;
          return t.href ? <Link key={t.label} href={`/quotes?status=${status === t.href ? "" : t.href}`} className={`${cls} hover:border-violet-300`}>{body}</Link> : <div key={t.label} className={cls}>{body}</div>;
        })}
      </div>
      {pending > 0 && <Link href="/quotes?status=" className="block text-sm rounded-md bg-amber-50 border border-amber-200 text-amber-900 px-3 py-2">{pending} quote{pending > 1 ? "s" : ""} waiting for discount approval</Link>}
      <p className="text-sm text-slate-500">To start a new quote, open the customer and click <b>New quote</b>.</p>
      <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-slate-500"><tr>
            <th className="px-4 py-2 font-medium">#</th><th className="px-4 py-2 font-medium">Customer</th><th className="px-4 py-2 font-medium">Title</th>
            <th className="px-4 py-2 font-medium">Status</th><th className="px-4 py-2 font-medium">Created</th><th className="px-4 py-2 font-medium text-right">Total</th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.id} className="border-t border-slate-100 hover:bg-slate-50">
              <td className="px-4 py-2 text-slate-500"><Link href={`/quotes/${r.id}`}>{r.number}</Link></td>
              <td className="px-4 py-2"><Link className="font-medium text-slate-900 hover:text-violet-700" href={`/quotes/${r.id}`}>{r.customer.displayName}</Link></td>
              <td className="px-4 py-2">{r.title}</td>
              <td className="px-4 py-2">{r.status.replace("_", " ")}{r.discountStatus === "pending" && <span className="ml-2 text-xs rounded bg-amber-100 text-amber-800 px-1.5">discount approval</span>}</td>
              <td className="px-4 py-2 whitespace-nowrap">{date(r.createdAt)}</td>
              <td className="px-4 py-2 text-right tabular-nums">{usd(r.total, 2)}</td>
            </tr>))}</tbody>
        </table>
      </div>
      <div className="flex gap-3 text-sm">
        {p > 1 && <Link href={qs(p - 1)} className="text-violet-700">← Previous</Link>}
        {p * PAGE < total && <Link href={qs(p + 1)} className="text-violet-700">Next →</Link>}
      </div>
    </div>
  );
}
