import { date, usd } from "@/lib/format";

type Po = {
  number: number; status: string; neededBy: Date | null; deliverTo: string | null; notes: string | null; sentAt: Date | null; createdAt: Date;
  vendor: { name: string; contactName: string | null; email: string | null; phone: string | null } | null;
  job: { number: number } | null;
  lines: { id: string; name: string; quantity: unknown; unit: string; unitCost: unknown; note: string | null }[];
};

/** The purchase order as the vendor sees it (printable). Prices only when showCost (they're Ryze's estimates). */
export function PoDocument({ po, showCost }: { po: Po; showCost: boolean }) {
  const total = po.lines.reduce((s, l) => s + Number(l.quantity) * Number(l.unitCost), 0);
  const costs = showCost && total > 0;
  return (
    <article className="theme-light overflow-hidden rounded-2xl border border-slate-200 bg-white print:rounded-none print:border-0">
      <header className="flex flex-wrap items-start justify-between gap-4 bg-slate-900 px-6 py-5 text-white print:bg-white print:text-slate-900">
        <div className="flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/ryze-logo.png" alt="" className="h-12 w-12 rounded-lg bg-black object-contain" />
          <div><p className="text-lg font-bold">Ryze Outdoor Creations</p><p className="text-sm text-white/70 print:text-slate-500">Purchase order</p></div>
        </div>
        <div className="text-right">
          <p className="text-2xl font-bold">PO #{po.number}</p>
          <p className="text-sm text-white/70 print:text-slate-500">{po.job ? `Job #${po.job.number} · ` : ""}{date(po.sentAt ?? po.createdAt)}</p>
        </div>
      </header>
      <div className="grid gap-4 px-6 py-5 text-sm sm:grid-cols-3">
        <div><p className="text-xs uppercase tracking-wide text-slate-500">Vendor</p>
          <p className="font-medium text-slate-900">{po.vendor?.name ?? "Not picked yet"}</p>
          {po.vendor && <p className="text-slate-600">{[po.vendor.contactName, po.vendor.phone, po.vendor.email].filter(Boolean).join(" · ")}</p>}</div>
        <div><p className="text-xs uppercase tracking-wide text-slate-500">Needed by</p><p className="font-medium text-slate-900">{po.neededBy ? date(po.neededBy) : "As soon as possible"}</p></div>
        <div><p className="text-xs uppercase tracking-wide text-slate-500">Deliver to</p><p className="font-medium text-slate-900 whitespace-pre-wrap">{po.deliverTo ?? "Ask Ryze"}</p></div>
      </div>
      <table className="w-full text-sm">
        <thead className="border-y border-slate-200 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
          <tr><th className="px-6 py-2 w-28">Qty</th><th className="py-2">Item</th>{costs && <><th className="py-2 text-right">Each</th><th className="px-6 py-2 text-right">Total</th></>}</tr>
        </thead>
        <tbody className="divide-y divide-slate-100">{po.lines.map((l) => (
          <tr key={l.id} className="align-top">
            <td className="px-6 py-2.5 font-semibold tabular-nums text-slate-900 whitespace-nowrap">{Number(l.quantity).toLocaleString()} {l.unit}</td>
            <td className="py-2.5 pr-4"><p className="font-medium text-slate-900">{l.name}</p>{l.note && <p className="text-slate-500">{l.note}</p>}</td>
            {costs && <><td className="py-2.5 text-right tabular-nums">{Number(l.unitCost) ? usd(Number(l.unitCost), 2) : ""}</td>
              <td className="px-6 py-2.5 text-right tabular-nums">{Number(l.unitCost) ? usd(Number(l.quantity) * Number(l.unitCost), 2) : ""}</td></>}
          </tr>))}
          {!po.lines.length && <tr><td colSpan={4} className="px-6 py-4 text-slate-500">No items yet.</td></tr>}
        </tbody>
        {costs && <tfoot><tr className="border-t border-slate-200"><td colSpan={3} className="px-6 py-3 text-right font-medium">Estimated total</td><td className="px-6 py-3 text-right font-semibold tabular-nums">{usd(total, 2)}</td></tr></tfoot>}
      </table>
      {po.notes && <p className="border-t border-slate-100 px-6 py-4 text-sm whitespace-pre-wrap text-slate-700">{po.notes}</p>}
      <p className="border-t border-slate-100 bg-slate-50 px-6 py-3 text-xs text-slate-500 print:bg-white">Please confirm this order and the delivery date by replying to the email it came with. Thank you!</p>
    </article>
  );
}
