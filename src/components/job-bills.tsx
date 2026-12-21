import { db } from "@/lib/db";
import { date, usd } from "@/lib/format";
import { poTotal } from "@/lib/purchasing";
import { BILL_STATUS, BILL_STYLE, compareToPo } from "@/lib/vendor-bills";
import { jobProfit } from "@/lib/reports";
import { BillEditor, BillUploader, ReopenBill } from "@/components/vendor-bills";
import { AddExpense, DealerFeeEditor, DeleteExpense } from "@/components/job-profit-edit";
import { goodleapPlans } from "@/lib/goodleap-plans";

const ymd = (d: Date | null) => (d ? d.toLocaleDateString("en-CA", { timeZone: "America/Phoenix" }) : "");
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

/** The job page's Vendor bills card: upload, the PM's check, and billed vs. the purchase order. Only for people who can see costs. */
export async function JobBills({ jobId, canManage }: { jobId: string; canManage: boolean }) {
  const [bills, pos, vendors] = await Promise.all([
    db.vendorBill.findMany({ where: { jobId }, orderBy: { createdAt: "desc" }, include: { lines: { orderBy: { order: "asc" } }, vendor: { select: { name: true } },
      purchaseOrder: { select: { id: true, number: true, lines: { orderBy: { order: "asc" }, select: { name: true, quantity: true, unit: true, unitCost: true } } } } } }),
    db.purchaseOrder.findMany({ where: { jobId, status: { not: "cancelled" } }, orderBy: { number: "asc" }, select: { id: true, number: true, vendorId: true, vendor: { select: { name: true } }, lines: { select: { quantity: true, unitCost: true } } } }),
    canManage ? db.vendor.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }) : [],
  ]);
  const approved = bills.filter((b) => b.status === "approved");
  const billedTotal = approved.reduce((a, b) => a + Number(b.total), 0);
  const toCheck = bills.filter((b) => b.status === "review" || b.status === "failed").length;
  const posWithout = pos.filter((p) => !approved.some((b) => b.purchaseOrderId === p.id));
  const poLabel = (p: (typeof pos)[number]) => `PO #${p.number} · ${p.vendor?.name ?? "No vendor"}${poTotal(p.lines) ? ` · ${usd(poTotal(p.lines), 2)}` : ""}`;

  return (
    <section id="vendor-bills" className="bg-white rounded-xl border border-slate-200 p-5 space-y-3 scroll-mt-20">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="font-semibold text-slate-900">Vendor bills <span className="text-sm font-normal text-slate-400">{bills.length}</span></h2>
        {approved.length > 0 && <span className="text-sm text-slate-500">Approved <b className="tabular-nums text-slate-900">{usd(billedTotal, 2)}</b></span>}
        {toCheck > 0 && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">{toCheck} to check</span>}
      </div>
      <p className="text-xs text-slate-500">
        Snap a photo of every bill you get for this job (Moon Valley, Ewing, TurfHub, dump fees, store runs). The CRM reads it, you check the numbers and tap Approve,
        and approved bills become the real material cost in this job&apos;s profit.
        {posWithout.length > 0 && ` Waiting on a bill for ${posWithout.map((p) => `PO #${p.number}`).join(", ")}.`}
      </p>
      {canManage && <BillUploader jobId={jobId} />}

      {bills.length > 0 && (
        <ul className="space-y-2">{bills.map((b) => {
          const po = b.purchaseOrder;
          const cmp = po ? compareToPo(po.lines, b.lines) : null;
          const poAmt = po ? poTotal(po.lines) : 0;
          const diff = po ? Number(b.total) - poAmt : 0;
          const open = canManage && b.status !== "approved";
          return (
            <li key={b.id}>
              <details open={open && b.status !== "reading"} className="rounded-lg border border-slate-200">
                <summary className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 px-3 py-3 text-sm">
                  <span className="font-semibold text-slate-900">{b.vendor?.name ?? b.vendorName ?? "Vendor bill"}</span>
                  {b.billNumber && <span className="text-slate-500">#{b.billNumber}</span>}
                  {b.billDate && <span className="text-slate-500">{date(b.billDate)}</span>}
                  {po && <span className="text-slate-500">PO #{po.number}</span>}
                  <span className="ml-auto flex items-center gap-2">
                    {Number(b.total) !== 0 && <span className="font-semibold tabular-nums text-slate-900">{usd(b.total, 2)}</span>}
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${BILL_STYLE[b.status] ?? ""}`}>{BILL_STATUS[b.status as keyof typeof BILL_STATUS] ?? b.status}</span>
                  </span>
                </summary>
                <div className="space-y-3 border-t border-slate-100 px-3 py-3">
                  <a href={`/api/bills/${b.id}/file`} target="_blank" rel="noreferrer" className="block">
                    {b.mime.startsWith("image/")
                      // eslint-disable-next-line @next/next/no-img-element
                      ? <img src={`/api/bills/${b.id}/file`} alt="The bill" className="max-h-80 w-full rounded-md border border-slate-200 bg-slate-50 object-contain" loading="lazy" />
                      : <span className="inline-flex items-center gap-2 rounded-md border border-slate-300 px-3 py-2 text-sm text-violet-700">{b.mime === "text/plain" ? "📧 Read the email" : `📄 Open the PDF (${b.fileName})`}</span>}
                  </a>
                  {b.source === "email" && <p className="text-xs text-slate-500">Emailed{b.emailFrom ? ` by ${b.emailFrom}` : ""}{b.matchNote ? ` · ${b.matchNote}` : ""}{b.status === "approved" && !b.approvedById ? " · counted automatically" : ""}</p>}
                  {b.status === "reading" && <p className="text-sm text-blue-900">Reading this bill… refresh in a few seconds. If it stays here, tap Read again below.</p>}
                  {b.readNote && b.status !== "approved" && <p className="rounded-md bg-amber-50 border border-amber-200 px-3 py-2 text-sm text-amber-900">{b.readNote}</p>}
                  {b.status === "review" && <p className="text-xs text-slate-500">Read automatically. Check each number against the photo before approving.</p>}

                  {po && cmp && (
                    <div className="rounded-lg bg-slate-50 p-3 text-sm">
                      <p className="font-medium text-slate-800">Billed vs. PO #{po.number}:{" "}
                        <span className="tabular-nums">{usd(b.total, 2)} vs. {usd(poAmt, 2)}</span>{" "}
                        {Math.abs(diff) >= 1 && <span className={diff > 0 ? "text-red-700" : "text-green-700"}>({diff > 0 ? "+" : "−"}{usd(Math.abs(diff), 2)} {diff > 0 ? "over" : "under"})</span>}
                      </p>
                      <ul className="mt-1 space-y-0.5 text-xs text-slate-600">
                        {cmp.rows.map((r, i) => {
                          const off = r.billed && Math.abs(r.billed.qty - r.poQty) > 0.01;
                          return <li key={i} className={!r.billed || off ? "text-amber-800" : ""}>
                            {r.name}: ordered {r.poQty} {r.poUnit}{r.billed ? `, billed ${r.billed.qty} ${r.billed.unit ?? ""} (${usd(r.billed.amount, 2)})` : ", not found on the bill"}</li>;
                        })}
                        {cmp.extra.map((x, i) => <li key={`x${i}`} className="text-amber-800">On the bill but not the PO: {x.description} ({x.qty} {x.unit ?? ""}, {usd(x.amount, 2)})</li>)}
                      </ul>
                      <p className="mt-1 text-[11px] text-slate-500">Matched by name, so double-check anything in amber. The bill total includes tax and delivery; the PO doesn&apos;t.</p>
                    </div>
                  )}

                  {open ? (
                    <BillEditor key={`${b.id}-${b.updatedAt.getTime()}`} vendors={vendors}
                      pos={pos.filter((p) => !b.vendorId || !p.vendorId || p.vendorId === b.vendorId || p.id === b.purchaseOrderId).map((p) => ({ id: p.id, label: poLabel(p) }))}
                      bill={{ id: b.id, status: b.status, vendorId: b.vendorId, vendorName: b.vendorName ?? "", billNumber: b.billNumber ?? "", billDate: ymd(b.billDate), purchaseOrderId: b.purchaseOrderId,
                        tax: num(b.tax), fees: num(b.fees), total: Number(b.total), notes: b.notes ?? "",
                        lines: b.lines.map((l) => ({ description: l.description, quantity: Number(l.quantity), unit: l.unit ?? "", unitPrice: Number(l.unitPrice), amount: Number(l.amount) })) }} />
                  ) : (
                    <div className="space-y-2 text-sm">
                      {b.lines.length > 0 && <table className="w-full text-xs"><tbody>{b.lines.map((l) => (
                        <tr key={l.id} className="border-t border-slate-100 first:border-0"><td className="py-1 pr-2">{l.description}</td>
                          <td className="py-1 pr-2 text-right tabular-nums text-slate-500">{Number(l.quantity)} {l.unit}</td><td className="py-1 text-right tabular-nums">{usd(l.amount, 2)}</td></tr>))}</tbody></table>}
                      <p className="text-xs text-slate-500">{[b.tax !== null && `Tax ${usd(b.tax, 2)}`, b.fees !== null && `Fees ${usd(b.fees, 2)}`, `Total ${usd(b.total, 2)}`].filter(Boolean).join(" · ")}
                        {b.approvedAt && ` · approved ${date(b.approvedAt)}`}</p>
                      {b.notes && <p className="whitespace-pre-wrap text-slate-700">{b.notes}</p>}
                      {canManage && b.status === "approved" && <ReopenBill id={b.id} />}
                    </div>
                  )}
                </div>
              </details>
            </li>
          );
        })}</ul>
      )}
    </section>
  );
}

/** The job's profit and loss, with the numbers that aren't final yet in amber. For people who can see the profit report. */
export async function JobProfitCard({ jobId, canEdit = false }: { jobId: string; canEdit?: boolean }) {
  const [p, plans] = await Promise.all([jobProfit(jobId), canEdit ? goodleapPlans().catch(() => []) : []]);
  if (!p) return null;
  const feeName = p.lender === "GoodLeap" ? "GoodLeap dealer fee" : `${p.lender} dealer fee`;
  const row = (label: string, value: number, final: boolean, sub?: string) => (
    <div className="flex items-baseline justify-between gap-3 py-1.5">
      <span className="text-slate-600">{label}{sub && <span className="block text-xs text-slate-400">{sub}</span>}</span>
      <span className={`whitespace-nowrap tabular-nums ${final ? "text-slate-900" : "text-amber-700"}`}>−{usd(value, 2)}</span>
    </div>
  );
  return (
    <section id="profit" className="bg-white rounded-xl border border-slate-200 p-5 space-y-2 scroll-mt-20">
      <h2 className="font-semibold text-slate-900">Profit &amp; loss</h2>
      <div className="divide-y divide-slate-100 text-sm">
        <div className="flex items-baseline justify-between gap-3 py-1.5"><span className="text-slate-600">Contract price</span><span className="font-medium tabular-nums">{usd(p.price, 2)}</span></div>
        {row("Materials", p.materials, p.materialsFinal, p.billCount ? `${p.billCount} approved bill${p.billCount === 1 ? "" : "s"} (${usd(p.billed, 2)})${p.materialsFinal ? "" : " + PO estimates"}` : p.poCount ? "From the purchase orders until bills are approved" : undefined)}
        {row("Crew / sub pay", p.crewPay, p.crewFinal)}
        {p.subs.length > 0 && <SubPayBreakdown subs={p.subs} />}
        {row("Rep commission", p.commission, p.commissionFinal)}
        {p.financed && (
          <div className="flex items-baseline justify-between gap-3 py-1.5">
            <span className="text-slate-600">{feeName}
              <span className="block text-xs text-slate-400">
                {p.feePct !== null ? `${p.feePlan && p.lender === "GoodLeap" ? `${p.feePlan} · ` : ""}${p.feePct}% of ${usd(p.financedAmount, 2)} financed` : "Not entered yet"}
                {p.feeLocked && " · set when the commission was finalized"}
              </span>
              {canEdit && !p.feeLocked && <DealerFeeEditor jobId={p.id} plans={plans} plan={p.feePlan} feePct={p.feePct} financedAmount={p.financedAmount} lender={p.lender} />}
            </span>
            <span className={`whitespace-nowrap tabular-nums ${p.feePct !== null ? "text-slate-900" : "text-amber-700"}`}>−{usd(p.fee, 2)}</span>
          </div>
        )}
        {(p.expenses.length > 0 || canEdit) && (
          <div className="py-1.5">
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-slate-600">Other expenses
                {canEdit && <span className="block"><AddExpense jobId={p.id} /></span>}
              </span>
              <span className="whitespace-nowrap tabular-nums text-slate-900">−{usd(p.other, 2)}</span>
            </div>
            {p.expenses.length > 0 && (
              <ul className="mt-1 space-y-0.5 border-l-2 border-slate-100 pl-3 text-xs text-slate-500">
                {p.expenses.map((e) => (
                  <li key={e.id} className="flex items-center justify-between gap-2">
                    <span className="min-w-0 truncate">{e.title}{e.date && <span className="text-slate-400"> · {date(e.date)}</span>}</span>
                    <span className="flex shrink-0 items-center gap-1 tabular-nums">{usd(e.total, 2)}{canEdit && !e.fromJobber && <DeleteExpense id={e.id} title={e.title} />}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        <div className="flex items-baseline justify-between gap-3 pt-2">
          <span className="font-semibold text-slate-900">Profit</span>
          <span className={`text-lg font-bold tabular-nums ${p.profit < 0 ? "text-red-700" : "text-slate-900"}`}>{usd(p.profit, 2)} <span className="text-sm font-medium text-slate-500">{p.margin}%</span></span>
        </div>
      </div>
      {p.notes.length > 0 && <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">Not final yet: {p.notes.join(" · ")}. Amber numbers are estimates.</p>}
    </section>
  );
}

const qty = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });

/**
 * How each sub's pay on this job is worked out (David 2026-12-15, a big job showed only $240): every contract line × the
 * crew's pay-tier rate, and the lines that pay nothing with the reason, so a missing price book link is easy to spot and fix.
 */
function SubPayBreakdown({ subs }: { subs: NonNullable<Awaited<ReturnType<typeof jobProfit>>>["subs"] }) {
  const missing = subs.some((s) => s.unpaid.some((u) => u.why !== "set as not sub work"));
  return (
    <details className="py-1.5" data-testid="sub-pay-breakdown" open={missing || undefined}>
      <summary className="cursor-pointer text-xs font-medium text-violet-700">How the sub pay is worked out</summary>
      <div className="mt-2 space-y-3">
        {subs.map((s) => (
          <div key={s.crew.id} className="rounded-lg bg-slate-50 p-3 text-xs text-slate-700">
            <p className="font-semibold text-slate-900">{s.crew.name} <span className="font-normal text-slate-500">· {s.crew.sheet ?? "no pay tier picked"}</span></p>
            {s.lines.length > 0 ? (
              <ul className="mt-1 divide-y divide-slate-200">{s.lines.map((l, i) => (
                <li key={i} className="flex items-baseline justify-between gap-3 py-1">
                  <span className="min-w-0">{l.name}<span className="block text-slate-500">{qty(l.quantity)} {l.unit} × {usd(l.rate, 2)}{l.service ? ` (${l.service})` : ""}</span></span>
                  <span className="whitespace-nowrap tabular-nums">{usd(l.expected, 2)}</span>
                </li>))}</ul>
            ) : <p className="mt-1 text-slate-500">No line on this job has a rate on the crew&apos;s tier.</p>}
            <p className="mt-1 flex justify-between border-t border-slate-200 pt-1 font-medium text-slate-900"><span>Rate sheet total</span><span className="tabular-nums">{usd(s.expected, 2)}</span></p>
            {s.dedTotal > 0 && <p className="flex justify-between text-slate-600"><span>Deductions</span><span className="tabular-nums">−{usd(s.dedTotal, 2)}</span></p>}
            {s.paid !== null && <p className="flex justify-between text-slate-600"><span>Finalized pay</span><span className="tabular-nums">{usd(s.paid, 2)}</span></p>}
            {s.unpaid.length > 0 && (
              <div className="mt-2 rounded-md border border-amber-200 bg-amber-50 p-2 text-amber-900">
                <p className="font-medium">Paying $0 on:</p>
                <ul className="mt-0.5 list-disc pl-4">{s.unpaid.map((u, i) => <li key={i}>{u.name} ({qty(u.quantity)} {u.unit}): {u.why}</li>)}</ul>
                {s.crew.sheet
                  ? <p className="mt-1">If the sub installs any of these, pick what it pays on <a href="/settings/crews/rates/links?show=unlinked" className="font-medium underline">Link quote items</a> (or the item&apos;s Install labor box in the price book).</p>
                  : <p className="mt-1">Pick this crew&apos;s pay tier on <a href="/settings/crews" className="font-medium underline">Settings › Crews</a>.</p>}
              </div>
            )}
          </div>
        ))}
      </div>
    </details>
  );
}
