import Link from "next/link";
import { requireAccess } from "@/lib/auth";
import { invoiceDraft, STATUS_LABEL } from "@/lib/sub-invoices";
import { SubInvoiceForm } from "@/components/sub-invoice-form";

const usd = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const day = (d: Date | null) => d ? d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "America/Phoenix" }) : "";

/** One job's invoice for the sub: send it, fix it after a send-back, or see that it was approved / paid. */
export default async function CrewInvoicePage({ params }: { params: Promise<{ jobId: string }> }) {
  const session = await requireAccess("projects");
  const { jobId } = await params;
  const d = await invoiceDraft(session, jobId);
  const back = <Link href="/crew/invoices" className="inline-block text-sm font-medium text-violet-700">‹ My invoices</Link>;
  if ("error" in d) return <div className="max-w-3xl space-y-4">{back}<p className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">{d.error}</p></div>;
  const editable = d.supported && (d.status === "to_send" || d.status === "returned");
  const inv = d.invoice;
  return (
    <div className="max-w-3xl space-y-4">
      {back}
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Invoice · {d.job.customer}</h1>
        <p className="text-sm text-slate-500">Job #{d.job.number}{d.job.address ? ` · ${d.job.address}` : ""} · {d.crew.name}</p>
      </div>
      <p className={`rounded-lg px-3 py-2 text-sm font-medium ${d.status === "returned" ? "bg-red-50 text-red-800" : d.status === "paid" ? "bg-green-50 text-green-800" : d.status === "not_ready" ? "bg-slate-100 text-slate-700" : "bg-violet-50 text-violet-900"}`}>
        {STATUS_LABEL[d.status]}
        {d.status === "returned" && inv?.reviewNote ? <span className="mt-1 block font-normal">The office said: “{inv.reviewNote}”</span> : null}
        {d.status === "not_ready" ? <span className="mt-1 block font-normal">Tap Job complete on My jobs when you&apos;re done, then come back to send your invoice.</span> : null}
        {d.status === "submitted" && inv ? <span className="mt-1 block font-normal">Sent {day(inv.submittedAt)} for {usd(inv.total)}. You&apos;ll get a notification when it&apos;s approved or if anything needs fixing.</span> : null}
        {d.payout ? <span className="mt-1 block font-normal">Approved for {usd(d.payout.amount)}{d.payout.deductions > 0 ? ` (after ${usd(d.payout.deductions)} in deductions)` : ""}.{d.payout.paidAt ? ` Paid ${day(d.payout.paidAt)}${d.payout.paidMethod ? ` by ${d.payout.paidMethod.toLowerCase()}` : ""}${d.payout.paidRef ? ` #${d.payout.paidRef}` : ""}.` : ""}</span> : null}
      </p>
      {!d.supported && <p className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">This job can&apos;t be invoiced in the app (it came over from Jobber). Send your invoice to the office.</p>}
      {d.deductions.length > 0 && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900">
          <p className="font-medium">Deductions on this job (taken off when you&apos;re paid)</p>
          <ul className="mt-1 space-y-0.5">{d.deductions.map((x) => <li key={x.id} className="flex justify-between gap-3"><span>{x.item ? `${x.item}: ` : ""}{x.reason}</span><span className="tabular-nums">−{usd(x.amount)}</span></li>)}</ul>
        </div>
      )}
      {editable ? (
        <SubInvoiceForm jobId={d.job.id} customerId={d.job.customerId} lines={d.lines} lineTotal={d.lineTotal} sheet={d.sheet}
          start={inv ? { refNumber: inv.refNumber, note: inv.note, extras: inv.extras } : null} />
      ) : inv ? (
        <section className="rounded-xl border border-slate-200 bg-white">
          <ul className="divide-y divide-slate-100">
            {inv.lines.map((l, i) => <li key={i} className="flex justify-between gap-3 px-4 py-3"><span>{l.service ?? l.name}<span className="block text-sm text-slate-500">{l.quantity} {l.unit ?? ""} × {usd(l.rate)}</span></span><span className="tabular-nums">{usd(l.amount)}</span></li>)}
            {inv.extras.map((e, i) => <li key={`x${i}`} className="flex justify-between gap-3 px-4 py-3"><span>Extra: {e.description}{e.photoIds.length ? <span className="block text-sm text-slate-500">📷 {e.photoIds.length} photo{e.photoIds.length === 1 ? "" : "s"}</span> : null}</span><span className="tabular-nums">{usd(e.amount)}</span></li>)}
            <li className="flex justify-between px-4 py-3 font-semibold"><span>Total{inv.refNumber ? ` · Invoice #${inv.refNumber}` : ""}</span><span className="tabular-nums">{usd(inv.total)}</span></li>
          </ul>
          {inv.note && <p className="border-t border-slate-100 px-4 py-3 text-sm text-slate-600">Note: {inv.note}</p>}
        </section>
      ) : null}
    </div>
  );
}
