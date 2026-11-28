import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { invoiceScope } from "@/lib/scope";
import { date, usd } from "@/lib/format";
import { INVOICE_KINDS, INVOICE_STATUS, STATUS_STYLE } from "@/lib/invoices";

const PAGE = 50;

export default async function InvoicesPage({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; page?: string }> }) {
  const session = await requireAccess("financials");
  const { q = "", status = "", page = "1" } = await searchParams;
  const p = Math.max(1, Number(page) || 1);
  const term = q.trim();
  const scope: Prisma.InvoiceWhereInput = { customer: { isTest: false }, AND: [invoiceScope(session)] };
  const where: Prisma.InvoiceWhereInput = { ...scope,
    ...(status === "open" ? { status: { in: ["sent", "partial", "past_due"] } } : status ? { status } : {}),
    ...(term ? { OR: [{ subject: { contains: term, mode: "insensitive" } }, { customer: { displayName: { contains: term, mode: "insensitive" } } },
      ...(Number(term) ? [{ number: Number(term) }] : [])] } : {}) };
  const monthStart = new Date(`${new Date().toLocaleDateString("en-CA", { timeZone: "America/Phoenix" }).slice(0, 8)}01T00:00:00-07:00`);
  const [rows, total, outstanding, pastDue, paidMonth] = await Promise.all([
    db.invoice.findMany({ where, orderBy: { number: "desc" }, skip: (p - 1) * PAGE, take: PAGE,
      include: { customer: { select: { id: true, displayName: true } }, job: { select: { id: true, number: true } } } }),
    db.invoice.count({ where }),
    db.invoice.aggregate({ where: { ...scope, status: { in: ["sent", "partial", "past_due"] } }, _sum: { balance: true }, _count: true }),
    db.invoice.aggregate({ where: { ...scope, status: "past_due" }, _sum: { balance: true }, _count: true }),
    db.payment.aggregate({ where: { receivedAt: { gte: monthStart }, invoice: scope }, _sum: { amount: true } }),
  ]);
  const qs = (o: Record<string, string>) => `?${new URLSearchParams({ ...(term ? { q: term } : {}), ...(status ? { status } : {}), ...o })}`;
  const chip = (on: boolean) => `rounded-full px-3 py-1 border text-sm ${on ? "bg-slate-900 text-white border-slate-900" : "border-slate-300 bg-white"}`;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3 items-end justify-between">
        <h1 className="text-2xl font-bold text-slate-900">Invoices <span className="text-slate-400 font-normal text-lg">{total.toLocaleString()}</span></h1>
        <form className="flex gap-2 w-full sm:w-auto">
          {status && <input type="hidden" name="status" value={status} />}
          <input name="q" defaultValue={term} placeholder="Customer, subject or #" className="flex-1 sm:w-64 rounded-md border border-slate-300 px-3 py-2 text-sm" />
          <button className="rounded-md bg-slate-900 text-white px-4 text-sm">Search</button>
        </form>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Link href="/invoices?status=open" className="bg-white rounded-xl border border-slate-200 p-4 hover:border-violet-300"><p className="text-xs text-slate-500">Outstanding ({outstanding._count})</p><p className="text-xl font-semibold tabular-nums">{usd(outstanding._sum.balance ?? 0, 2)}</p></Link>
        <Link href="/invoices?status=past_due" className="bg-white rounded-xl border border-slate-200 p-4 hover:border-red-300"><p className="text-xs text-slate-500">Past due ({pastDue._count})</p><p className="text-xl font-semibold tabular-nums text-red-700">{usd(pastDue._sum.balance ?? 0, 2)}</p></Link>
        <div className="bg-white rounded-xl border border-slate-200 p-4"><p className="text-xs text-slate-500">Collected this month</p><p className="text-xl font-semibold tabular-nums text-green-700">{usd(paidMonth._sum.amount ?? 0, 2)}</p></div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Link href={qs({ status: "" }).replace(/status=&?/, "")} className={chip(!status)}>All</Link>
        <Link href={qs({ status: "open" })} className={chip(status === "open")}>Unpaid</Link>
        {Object.entries(INVOICE_STATUS).map(([k, l]) => <Link key={k} href={qs({ status: k })} className={chip(status === k)}>{l}</Link>)}
      </div>
      <p className="text-sm text-slate-500">To create an invoice, open the job (or the customer) and click <b>New invoice</b>.</p>
      <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-slate-500"><tr>
            <th className="px-4 py-2 font-medium">#</th><th className="px-4 py-2 font-medium">Customer</th><th className="px-4 py-2 font-medium">Subject</th>
            <th className="px-4 py-2 font-medium">Status</th><th className="px-4 py-2 font-medium">Issued</th><th className="px-4 py-2 font-medium">Due</th>
            <th className="px-4 py-2 font-medium text-right">Total</th><th className="px-4 py-2 font-medium text-right">Balance</th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.id} className="border-t border-slate-100 hover:bg-slate-50">
              <td className="px-4 py-2 text-slate-500"><Link href={`/invoices/${r.id}`}>{r.number}</Link></td>
              <td className="px-4 py-2"><Link className="font-medium text-slate-900 hover:text-violet-700" href={`/invoices/${r.id}`}>{r.customer.displayName}</Link></td>
              <td className="px-4 py-2">{r.subject}{r.kind !== "standard" && <span className="ml-2 text-xs text-slate-500">{INVOICE_KINDS[r.kind]}</span>}{r.job && <span className="ml-2 text-xs text-slate-500">Job #{r.job.number}</span>}</td>
              <td className="px-4 py-2"><span className={`text-xs rounded px-2 py-0.5 ${STATUS_STYLE[r.status] ?? ""}`}>{INVOICE_STATUS[r.status] ?? r.status}</span></td>
              <td className="px-4 py-2 whitespace-nowrap">{date(r.issuedAt)}</td>
              <td className="px-4 py-2 whitespace-nowrap">{date(r.dueAt)}</td>
              <td className="px-4 py-2 text-right tabular-nums">{usd(r.total, 2)}</td>
              <td className={`px-4 py-2 text-right tabular-nums ${Number(r.balance) > 0 ? "font-medium" : "text-slate-400"}`}>{usd(r.balance, 2)}</td>
            </tr>))}
            {!rows.length && <tr><td colSpan={8} className="px-4 py-8 text-center text-slate-500">No invoices match.</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="flex gap-3 text-sm">
        {p > 1 && <Link href={qs({ page: String(p - 1) })} className="text-violet-700">← Previous</Link>}
        {p * PAGE < total && <Link href={qs({ page: String(p + 1) })} className="text-violet-700">Next →</Link>}
      </div>
    </div>
  );
}
