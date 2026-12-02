/**
 * What the Jobber migration brought over that has no other home on the page: Jobber's own line items, expenses,
 * timesheets, custom fields and documents. Shows nothing when there is nothing from Jobber.
 */
import { db } from "@/lib/db";
import { date, usd } from "@/lib/format";

type Props = { invoiceId?: string; jobId?: string; customerId?: string; showMoney?: boolean };

const Card = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <details className="group rounded-xl border border-slate-200 bg-white print:hidden">
    <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 font-semibold text-slate-900">
      {title}<span className="ml-auto text-slate-400 transition-transform group-open:rotate-90" aria-hidden>›</span>
    </summary>
    <div className="space-y-3 border-t border-slate-100 px-4 py-3 text-sm">{children}</div>
  </details>
);

const hours = (s: number | null) => (s == null ? "" : `${(s / 3600).toFixed(1)} h`);

export default async function JobberHistory({ invoiceId, jobId, customerId, showMoney = true }: Props) {
  const [lines, expenses, sheets, owner, files] = await Promise.all([
    invoiceId ? db.invoiceLineItem.findMany({ where: { invoiceId }, orderBy: { order: "asc" } })
      : jobId ? db.jobLineItem.findMany({ where: { jobId }, orderBy: { order: "asc" } }) : [],
    jobId && showMoney ? db.jobExpense.findMany({ where: { jobId }, orderBy: { date: "asc" } }) : [],
    jobId ? db.jobTimesheet.findMany({ where: { jobId }, orderBy: { startAt: "asc" } }) : [],
    invoiceId ? db.invoice.findUnique({ where: { id: invoiceId }, select: { customFields: true } })
      : jobId ? db.job.findUnique({ where: { id: jobId }, select: { customFields: true } })
      : customerId ? db.customer.findUnique({ where: { id: customerId }, select: { customFields: true } }) : null,
    customerId ? db.jobberFile.findMany({ where: { customerId, status: "saved", photoId: null }, orderBy: { jobberCreatedAt: "desc" }, select: { id: true, fileName: true, sizeBytes: true, jobberCreatedAt: true } }) : [],
  ]);
  const fields = (owner?.customFields as { label: string; value: string }[] | null) ?? [];
  if (!lines.length && !expenses.length && !sheets.length && !fields.length && !files.length) return null;
  return (
    <Card title="From Jobber">
      {fields.length > 0 && (
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
          {fields.map((f, i) => <div key={i} className="contents"><dt className="text-slate-500">{f.label}</dt><dd className="text-slate-900">{f.value}</dd></div>)}
        </dl>)}
      {lines.length > 0 && (
        <div>
          <h3 className="mb-1 font-medium text-slate-800">Line items</h3>
          <ul className="divide-y divide-slate-100">{lines.map((l) => (
            <li key={l.id} className="flex gap-3 py-1.5"><span className="min-w-0 flex-1"><span className="block text-slate-900">{l.name}</span>
              {l.description && <span className="block text-xs text-slate-500">{l.description}</span>}</span>
              <span className="shrink-0 tabular-nums text-slate-600">{Number(l.quantity)}{showMoney ? ` × ${usd(l.unitPrice, 2)}` : ""}</span>
              {showMoney && <span className="w-24 shrink-0 text-right tabular-nums font-medium">{usd(l.total, 2)}</span>}</li>))}</ul>
        </div>)}
      {expenses.length > 0 && (
        <div>
          <h3 className="mb-1 font-medium text-slate-800">Expenses</h3>
          <ul className="divide-y divide-slate-100">{expenses.map((e) => (
            <li key={e.id} className="flex gap-3 py-1.5"><span className="min-w-0 flex-1">{e.title}<span className="block text-xs text-slate-500">{[e.date && date(e.date), e.paidBy && `paid by ${e.paidBy}`].filter(Boolean).join(" · ")}</span></span>
              <span className="tabular-nums font-medium">{usd(e.total, 2)}</span></li>))}</ul>
        </div>)}
      {sheets.length > 0 && (
        <div>
          <h3 className="mb-1 font-medium text-slate-800">Timesheets</h3>
          <ul className="divide-y divide-slate-100">{sheets.map((t) => (
            <li key={t.id} className="flex gap-3 py-1.5"><span className="min-w-0 flex-1">{t.userName ?? "Someone"}<span className="block text-xs text-slate-500">{[t.startAt && date(t.startAt), t.label, t.note].filter(Boolean).join(" · ")}</span></span>
              <span className="tabular-nums">{hours(t.durationSeconds)}</span></li>))}</ul>
        </div>)}
      {files.length > 0 && (
        <div>
          <h3 className="mb-1 font-medium text-slate-800">Documents</h3>
          <ul className="divide-y divide-slate-100">{files.map((f) => (
            <li key={f.id} className="py-1.5"><a href={`/api/jobber/files/${f.id}`} className="text-violet-700 hover:underline">{f.fileName}</a>
              <span className="ml-2 text-xs text-slate-500">{[f.jobberCreatedAt && date(f.jobberCreatedAt), f.sizeBytes ? `${Math.max(1, Math.round(f.sizeBytes / 1024))} KB` : null].filter(Boolean).join(" · ")}</span></li>))}</ul>
          <p className="mt-1 text-xs text-slate-500">Photos from Jobber are on the Photos tab.</p>
        </div>)}
    </Card>
  );
}
