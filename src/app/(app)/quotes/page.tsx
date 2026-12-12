import Link from "next/link";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { quoteScope } from "@/lib/scope";
import { usd } from "@/lib/format";
import { SimpleList, filterChips, shortDate, addressLine, type ListRow } from "@/components/simple-list";
import { QUOTE_STATUS } from "@/lib/status-labels";
import { PROPERTY_ORDER } from "@/lib/properties";
import { cookies } from "next/headers";
import { ListSort } from "@/components/list-sort";
import { ListDate } from "@/components/list-date";

const HEADING: Record<string, string> = { draft: "Drafts", awaiting: "Awaiting response", won: "Approved", archived: "Archived", discount: "Waiting for discount approval",
  approved_month: "Approved this month", sent_month: "Sent this month" };
const PAGE = 50;
const SORT_COOKIE = "quotes_sort";
/** Sort choices: created date (newest/oldest) or sent date (newest/oldest; unsent quotes go last). */
const SORTS: Record<string, { label: string; orderBy: Prisma.QuoteOrderByWithRelationInput[] }> = {
  newest: { label: "Newest first", orderBy: [{ createdAt: "desc" }, { number: "desc" }] },
  oldest: { label: "Oldest first", orderBy: [{ createdAt: "asc" }, { number: "asc" }] },
  sent_new: { label: "Sent date, newest", orderBy: [{ sentAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }] },
  sent_old: { label: "Sent date, oldest", orderBy: [{ sentAt: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }] },
};

export default async function Quotes({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; page?: string; sort?: string; date?: string }> }) {
  const session = await requireAccess("quotes");
  const { q = "", status = "", page = "1" } = await searchParams;
  const p = Math.max(1, Number(page) || 1);
  // The address wins; otherwise use the last choice saved on this device; otherwise newest first.
  const asked = (await searchParams).sort ?? (await cookies()).get(SORT_COOKIE)?.value ?? "";
  const sort = SORTS[asked] ? asked : "newest";
  const bySent = sort.startsWith("sent");
  // One Arizona day (always UTC-7), on the created date, or the sent date when sorting by sent date.
  const rawDate = (await searchParams).date ?? "";
  const date = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) && !isNaN(Date.parse(`${rawDate}T00:00:00-07:00`)) ? rawDate : "";
  const dayStart = date ? new Date(`${date}T00:00:00-07:00`) : null;
  const onDay = dayStart ? { gte: dayStart, lt: new Date(dayStart.getTime() + 86400000) } : null;
  const dayLabel = dayStart ? dayStart.toLocaleDateString("en-US", { timeZone: "America/Phoenix", weekday: "short", month: "short", day: "numeric", year: "numeric" }) : "";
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
  const where: Prisma.QuoteWhereInput = { ...scope, AND: [quoteScope(session), ...(onDay ? [bySent ? { sentAt: onDay } : { createdAt: onDay }] : [])],
    ...(status === "awaiting" ? { status: { in: AWAITING } } : status === "won" ? { status: { in: ["approved", "converted"] } } : status === "archived" ? { status: { in: ["archived", "lost"] } }
      : status === "discount" ? { discountStatus: "pending" } : status === "approved_month" ? { approvedAt: thisMonth } : status === "sent_month" ? { sentAt: thisMonth } : status ? { status } : {}),
    ...(term ? { OR: [{ title: { contains: term, mode: "insensitive" } }, { customer: { displayName: { contains: term, mode: "insensitive" } } },
      { property: { street1: { contains: term, mode: "insensitive" } } }, ...(Number(term) ? [{ number: Number(term) }] : [])] } : {}) };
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
    db.quote.findMany({ where, orderBy: SORTS[sort].orderBy, skip: (p - 1) * PAGE, take: PAGE, include: { customer: { select: { displayName: true, properties: { take: 1, orderBy: PROPERTY_ORDER, select: { street1: true, city: true } } } }, property: { select: { street1: true, city: true } } } }),
    db.quote.count({ where }),
    db.quote.count({ where: { discountStatus: "pending", ...quoteScope(session) } }),
  ]);
  const list: ListRow[] = rows.map((r) => {
    const [label, dot] = QUOTE_STATUS[r.status] ?? [r.status, "gray"];
    return { id: r.id, href: `/quotes/${r.id}`, name: r.customer.displayName,
      sub: [bySent ? (r.sentAt ? `Sent ${shortDate(r.sentAt)}` : "Not sent") : shortDate(r.createdAt), addressLine(r.property ?? r.customer.properties[0]) ?? r.title],
      status: { label, dot }, right: usd(r.total), flag: r.discountStatus === "pending" ? "Discount approval" : null };
  });
  const tiles = [
    { label: "Drafts", value: drafts._count.toLocaleString(), sub: usd(drafts._sum.total ?? 0), href: "draft" },
    { label: "Awaiting response", value: awaiting._count.toLocaleString(), sub: usd(awaiting._sum.total ?? 0), href: "awaiting" },
    { label: `Approved in ${monthName}`, value: approvedMonth._count.toLocaleString(), sub: "quotes", href: "approved_month", trend: trend(pct(approvedMonth._count, approvedPrev._count)) },
    { label: `Close rate, ${monthName}`, value: closeRate === null ? "—" : `${closeRate}%`, sub: `${sentMonthWon} of ${sentMonth} sent approved`, href: "", trend: trend(closeRate !== null && closePrev !== null ? closeRate - closePrev : null, " pts") },
    { label: `Sent in ${monthName}`, value: sentMonth.toLocaleString(), sub: "quotes", href: "sent_month", trend: trend(pct(sentMonth, sentPrev)) },
    { label: `Revenue approved, ${monthName}`, value: usd(approvedMonth._sum.total ?? 0), sub: "approved quote totals", href: "approved_month", money: true, trend: trend(pct(Number(approvedMonth._sum.total ?? 0), Number(approvedPrev._sum.total ?? 0))) },
  ];
  const numbers = (
    <details className="group rounded-xl border border-slate-200 bg-white">
      <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-sm">
        <span className="font-medium text-slate-700">{monthName}</span>
        <span className="whitespace-nowrap text-slate-500">{approvedMonth._count} approved · {closeRate === null ? "—" : `${closeRate}%`} close <span className="inline-block transition-transform group-open:rotate-180">⌄</span></span>
      </summary>
      <div className="grid grid-cols-2 gap-3 border-t border-slate-100 p-3 lg:grid-cols-3">
        {tiles.map((t) => {
          const body = <><p className="text-xs text-slate-500">{t.label}</p><p className={`text-xl font-semibold tabular-nums ${t.money ? "text-green-700" : "text-slate-900"}`}>{t.value}</p><p className="text-xs text-slate-500 tabular-nums">{t.sub}</p>{t.trend && <p className="mt-1 text-xs font-medium tabular-nums">{t.trend}</p>}</>;
          const cls = `rounded-lg border p-3 ${t.href && status === t.href ? "border-violet-500 bg-violet-50" : "border-slate-200"}`;
          return t.href ? <Link key={t.label} href={`/quotes${status === t.href ? "" : `?status=${t.href}`}`} className={`${cls} hover:border-violet-300`}>{body}</Link> : <div key={t.label} className={cls}>{body}</div>;
        })}
      </div>
    </details>
  );
  const chipOpts: [string, string, number?][] = [["draft", "Draft"], ["awaiting", "Awaiting response"], ["won", "Approved"], ["archived", "Archived"]];
  if (pending) chipOpts.unshift(["discount", "Discount approval", pending]);
  return (
    <SimpleList title="Quotes" total={total} base="/quotes" icon="quote" term={term} placeholder="Search customer, address, title or #"
      params={{ q: term, status, sort: sort === "newest" ? "" : sort, date }}
      sort={<><ListDate value={date} label={bySent ? "Sent on" : "Date"} /><ListSort value={sort} cookie={SORT_COOKIE} options={Object.entries(SORTS).map(([k, v]) => [k, v.label])} /></>} chips={filterChips("status", status, chipOpts)} top={numbers}
      heading={term ? `Results (${total.toLocaleString()})` : date ? `${bySent ? "Sent" : "Created"} ${dayLabel} (${total.toLocaleString()})` : HEADING[status] ?? "Recent quotes"}
      rows={list} page={p} pageSize={PAGE} empty={term ? "No quotes match that search." : date ? `No quotes ${bySent ? "sent" : "created"} on ${dayLabel}.` : "No quotes here."}
      note={<>To start a new quote, open the customer and tap <b>New quote</b>.</>} />
  );
}
