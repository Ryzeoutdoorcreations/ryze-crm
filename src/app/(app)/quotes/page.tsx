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
  const where: Prisma.QuoteWhereInput = { customer: { isTest: false }, AND: [quoteScope(session)],
    ...(status ? { status } : {}),
    ...(term ? { OR: [{ title: { contains: term, mode: "insensitive" } }, { customer: { displayName: { contains: term, mode: "insensitive" } } },
      ...(Number(term) ? [{ number: Number(term) }] : [])] } : {}) };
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
            <option value="">All statuses</option>{STATUSES.map((s) => <option key={s} value={s}>{s.replace("_", " ")}</option>)}
          </select>
          <button className="rounded-md bg-slate-900 text-white px-4 text-sm">Filter</button>
        </form>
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
