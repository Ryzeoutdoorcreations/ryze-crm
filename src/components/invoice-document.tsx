import type { InvoiceView } from "@/lib/invoice-view";
import { INVOICE_STATUS } from "@/lib/invoices";
import { phone, usd } from "@/lib/format";

const UNIT: Record<string, string> = { EACH: "", SQFT: "sq ft", LINFT: "lin ft", HOUR: "hr" };
const day = (d: Date | null | undefined) => (d ? d.toLocaleDateString("en-US", { timeZone: "America/Phoenix", month: "short", day: "numeric", year: "numeric" }) : "—");
const METHOD: Record<string, string> = { goodleap: "GoodLeap", financing: "GoodLeap", card: "Card", ach: "Bank transfer", check: "Check", cash: "Cash" };

/**
 * The invoice as a document: Ryze header, bill-to and project address, the work from the signed contract,
 * totals, what's due when, and payments received. `internal` adds each line's price (office only).
 */
export function InvoiceDocument({ inv, internal = false }: { inv: InvoiceView; internal?: boolean }) {
  const scope = inv.scope;
  const status = INVOICE_STATUS[inv.status] ?? inv.status;
  const paidUp = inv.status === "paid";
  return (
    <article className="theme-light overflow-hidden rounded-2xl border border-slate-200 bg-white print:rounded-none print:border-0">
      <header className="flex flex-wrap items-start justify-between gap-4 bg-slate-900 px-6 py-5 text-white print:bg-white print:text-slate-900">
        <div className="flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/ryze-logo.png" alt="" className="h-12 w-12 rounded-lg bg-black object-contain" />
          <div><p className="text-lg font-bold">Ryze Outdoor Creations</p><p className="text-sm text-white/70 print:text-slate-500">Arizona</p></div>
        </div>
        <div className="sm:text-right">
          <p className="text-2xl font-bold">Invoice #{inv.number}</p>
          <p className={`mt-1 inline-block rounded-full px-3 py-0.5 text-xs font-semibold ${paidUp ? "bg-green-500 text-white" : inv.status === "void" ? "bg-slate-500 text-white" : "bg-white/15 print:bg-slate-100"}`}>{paidUp ? "Paid in full" : status}</p>
        </div>
      </header>

      <div className="grid gap-5 px-6 py-5 text-sm sm:grid-cols-3">
        <div><p className="text-xs font-medium uppercase tracking-wide text-slate-400">Bill to</p>
          <p className="mt-1 font-medium text-slate-900">{inv.customer.displayName}</p>
          {inv.billTo && <p className="text-slate-600">{inv.billTo}</p>}
          <p className="text-slate-600">{[phone(inv.customer.phone), inv.customer.email].filter(Boolean).join(" · ")}</p></div>
        <div><p className="text-xs font-medium uppercase tracking-wide text-slate-400">Project</p>
          <p className="mt-1 font-medium text-slate-900">{inv.contract?.title ?? inv.subject ?? "—"}</p>
          {inv.site && <p className="text-slate-600">{inv.site}</p>}
          {inv.contract?.installAt && <p className="text-slate-600">Install {day(inv.contract.installAt)}</p>}</div>
        <div className="sm:text-right"><p className="text-xs font-medium uppercase tracking-wide text-slate-400">Details</p>
          <p className="mt-1 text-slate-600">Issued {day(inv.issuedAt)}</p>
          {inv.dueAt && <p className="text-slate-600">Due {day(inv.dueAt)}</p>}
          {inv.contract && <p className="text-slate-600">Contract #{inv.contract.number}{inv.contract.signedAt ? `, signed ${day(inv.contract.signedAt)}` : ""}</p>}
          {inv.contract && <p className="text-slate-600">{inv.financed ? "Financed with GoodLeap" : "Card or check"}</p>}</div>
      </div>

      {scope?.items.length ? (
        <section className="border-t border-slate-100 px-6 py-4">
          <h2 className="mb-2 text-xs font-medium uppercase tracking-wide text-slate-400">Work{scope.option ? `: ${scope.option}` : ""}</h2>
          <ul className="divide-y divide-slate-100 text-sm">
            {scope.items.map((l, i) => {
              // Discounts and taxes show their amount, not a quantity.
              const adj = l.total < 0 || /\b(tax|tpt)\b/i.test(l.name);
              const qty = adj ? (internal ? "" : `${l.total < 0 ? "−" : ""}${usd(Math.abs(l.total), 2)}`)
                : l.qtyNote ?? (UNIT[l.unit] ? `${l.quantity.toLocaleString("en-US")} ${UNIT[l.unit]}` : `Qty ${l.quantity.toLocaleString("en-US")}`);
              return (
                // Phones: the quantity goes under the item name. As its own column, a long note like
                // "148 sq ft installed · 240 sq ft of turf" squeezed the name to one word per line (David 2026-12-09).
                <li key={i} className="flex gap-3 py-2.5 sm:gap-4">
                  <div className="min-w-0 flex-1"><p className="break-words font-medium text-slate-900">{l.name}</p>
                    {qty && <p className="text-slate-600 sm:hidden">{qty}</p>}
                    {l.description && <p className="whitespace-pre-line break-words text-slate-500">{l.description}</p>}</div>
                  {qty && <span className="hidden max-w-[40%] shrink-0 text-right text-slate-600 sm:block">{qty}</span>}
                  {internal && <span className="w-24 shrink-0 text-right tabular-nums text-slate-900">{usd(l.total, 2)}</span>}
                </li>);
            })}
          </ul>
        </section>
      ) : inv.subject ? <p className="border-t border-slate-100 px-6 py-4 text-sm text-slate-700">{inv.subject}</p> : null}

      <section className="border-t border-slate-100 bg-slate-50 px-6 py-4 text-sm print:bg-white">
        <dl className="ml-auto max-w-xs space-y-1">
          {scope && scope.discount > 0 && <>
            <div className="flex justify-between text-slate-600"><dt>Subtotal</dt><dd className="tabular-nums">{usd(scope.subtotal, 2)}</dd></div>
            <div className="flex justify-between text-green-700"><dt>Discount</dt><dd className="tabular-nums">−{usd(scope.discount, 2)}</dd></div></>}
          <div className="flex justify-between font-semibold text-slate-900"><dt>Total</dt><dd className="tabular-nums">{usd(inv.total, 2)}</dd></div>
          <div className="flex justify-between text-green-700"><dt>Paid</dt><dd className="tabular-nums">{Number(inv.paid) ? `−${usd(inv.paid, 2)}` : usd(0, 2)}</dd></div>
          <div className="flex justify-between border-t border-slate-200 pt-1 text-lg font-bold text-slate-900"><dt>Balance</dt><dd className="tabular-nums">{usd(inv.balance, 2)}</dd></div>
        </dl>
      </section>

      {inv.rows.length > 0 && (
        <section className="border-t border-slate-100 px-6 py-4 text-sm">
          <h2 className="mb-2 text-xs font-medium uppercase tracking-wide text-slate-400">What&apos;s due when</h2>
          <ul className="space-y-2">{inv.rows.map((r) => (
            <li key={r.label} className="flex items-center gap-3">
              <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs ${r.done ? "bg-green-600 text-white" : "border-2 border-slate-300"}`}>{r.done ? "✓" : ""}</span>
              <div className="min-w-0 flex-1"><p className="font-medium text-slate-900">{r.label}</p><p className="text-slate-500">{r.note}</p></div>
              <span className="tabular-nums text-slate-900">{usd(r.amount, 2)}</span></li>))}</ul>
        </section>
      )}

      <section className="border-t border-slate-100 px-6 py-4 text-sm">
        <h2 className="mb-2 text-xs font-medium uppercase tracking-wide text-slate-400">Payments received</h2>
        {inv.payments.length ? (
          <ul className="space-y-1">{inv.payments.map((p) => (
            <li key={p.id} className="flex justify-between gap-3"><span>{day(p.receivedAt)} · {Number(p.amount) < 0 ? "Refund · " : ""}{METHOD[p.method] ?? p.method}{internal && p.reference ? ` · ${p.reference}` : ""}</span>
              <span className="tabular-nums">{usd(p.amount, 2)}</span></li>))}</ul>
        ) : <p className="text-slate-500">None yet.</p>}
      </section>
    </article>
  );
}
