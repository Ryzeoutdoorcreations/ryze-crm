import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { invoiceScope } from "@/lib/scope";
import { usd } from "@/lib/format";
import { COLLECTED_HERE, listStatus, owedHere } from "@/lib/invoices";
import { SimpleList, filterChips, shortDate, addressLine, type ListRow } from "@/components/simple-list";
import { INVOICE_DOTS } from "@/lib/status-labels";
import { PROPERTY_ORDER } from "@/lib/properties";

const PAGE = 50;
const HEADING: Record<string, string> = { open: "Unpaid invoices", past_due: "Past due", paid: "Paid", draft: "Drafts", void: "Void", jobber: "From Jobber (history)" };

export default async function InvoicesPage({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; page?: string }> }) {
  const session = await requireAccess("financials");
  const { q = "", status = "", page = "1" } = await searchParams;
  const p = Math.max(1, Number(page) || 1);
  const term = q.trim();
  const scope: Prisma.InvoiceWhereInput = { customer: { isTest: false }, AND: [invoiceScope(session)] };
  const where: Prisma.InvoiceWhereInput = { ...scope,
    // Unpaid and Past due are what RyzeOS collects: Jobber invoices are history, collected and closed in Jobber.
    ...(status === "open" ? { status: { in: ["sent", "partial", "past_due"] }, ...COLLECTED_HERE } : status === "past_due" ? { status, ...COLLECTED_HERE }
      : status === "jobber" ? { jobberId: { not: null } } : status ? { status } : {}),
    ...(term ? { OR: [{ subject: { contains: term, mode: "insensitive" } }, { customer: { displayName: { contains: term, mode: "insensitive" } } },
      { job: { property: { street1: { contains: term, mode: "insensitive" } } } },
      ...(Number(term) ? [{ number: Number(term) }] : [])] } : {}) };
  const monthStart = new Date(`${new Date().toLocaleDateString("en-CA", { timeZone: "America/Phoenix" }).slice(0, 8)}01T00:00:00-07:00`);
  const [found, total, outstanding, pastDue, paidMonth] = await Promise.all([
    db.invoice.findMany({ where, orderBy: { number: "desc" }, skip: (p - 1) * PAGE, take: PAGE, select: {
      id: true, jobberId: true, number: true, status: true, subject: true, total: true, balance: true, issuedAt: true, createdAt: true, dueAt: true,
      customer: { select: { displayName: true, properties: { take: 1, orderBy: PROPERTY_ORDER, select: { street1: true, city: true } } } },
      job: { select: { property: { select: { street1: true, city: true } } } } } }),
    db.invoice.count({ where }),
    db.invoice.aggregate({ where: { ...scope, ...COLLECTED_HERE, status: { in: ["sent", "partial", "past_due"] } }, _sum: { balance: true }, _count: true }),
    db.invoice.aggregate({ where: { ...scope, ...COLLECTED_HERE, status: "past_due" }, _sum: { balance: true }, _count: true }),
    db.payment.aggregate({ where: { receivedAt: { gte: monthStart }, invoice: { ...scope, ...COLLECTED_HERE, status: { not: "void" } } }, _sum: { amount: true } }),
  ]);
  const rows: ListRow[] = found.map((r) => {
    const open = owedHere(r);
    return { id: r.id, href: `/invoices/${r.id}`, name: r.customer.displayName,
      sub: [open && r.dueAt ? `Due ${shortDate(r.dueAt)}` : shortDate(r.issuedAt ?? r.createdAt), addressLine(r.job?.property ?? r.customer.properties[0]) ?? r.subject],
      status: listStatus(r, INVOICE_DOTS),
      // Unpaid ones show what's still owed; the rest show the invoice total.
      right: open ? `${usd(r.balance, 2)} due` : usd(r.total, 2) };
  });
  const summary = (
    <div className="grid grid-cols-3 divide-x divide-slate-100 rounded-xl border border-slate-200 bg-white text-center">
      <div className="p-3"><p className="text-xs text-slate-500">Unpaid ({outstanding._count})</p><p className="font-semibold tabular-nums">{usd(outstanding._sum.balance ?? 0)}</p></div>
      <div className="p-3"><p className="text-xs text-slate-500">Past due ({pastDue._count})</p><p className="font-semibold tabular-nums text-red-700">{usd(pastDue._sum.balance ?? 0)}</p></div>
      <div className="p-3"><p className="text-xs text-slate-500">Collected in {monthStart.toLocaleDateString("en-US", { timeZone: "America/Phoenix", month: "short" })}</p><p className="font-semibold tabular-nums text-green-700">{usd(paidMonth._sum.amount ?? 0)}</p></div>
    </div>
  );
  return (
    <SimpleList title="Invoices" total={total} base="/invoices" icon="invoice" term={term} placeholder="Search customer, address, subject or #"
      params={{ q: term, status }} top={summary}
      chips={filterChips("status", status, [["open", "Unpaid"], ["past_due", "Past due"], ["paid", "Paid"], ["draft", "Draft"], ["void", "Void"], ["jobber", "From Jobber"]])}
      heading={term ? `Results (${total.toLocaleString()})` : HEADING[status] ?? "Recent invoices"}
      rows={rows} page={p} pageSize={PAGE} empty={term ? "No invoices match that search." : "No invoices here."}
      note={<>To create an invoice, open the job (or the customer) and tap <b>New invoice</b>. Invoices from Jobber are history: they&apos;re collected in Jobber and never count as owed here.</>} />
  );
}
