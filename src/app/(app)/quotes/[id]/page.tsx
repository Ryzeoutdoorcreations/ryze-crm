import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { PaymentOptions } from "@/components/payment-options";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { assertCustomer } from "@/lib/scope";
import { can, canSeeCosts } from "@/lib/permissions";
import { getSetting } from "@/lib/settings";
import { optionTotals, applyDiscount } from "@/lib/quote-math";
import { usd, date } from "@/lib/format";
import { createContract } from "../../contracts/actions";
import { addLine, addOption, approveDiscount, deleteLine, deleteOption, approveIncentive, presentQuote, renameOption, sendQuote, setDiscount, setIncentive, setLineSelection, updateLine, uploadYardPhoto } from "../actions";
import { selectionsForLines, type LineSelectionView } from "@/lib/selections";

const UNIT: Record<string, string> = { EACH: "each", SQFT: "sq ft", LINFT: "lin ft", HOUR: "hour" };
const input = "rounded-md border border-slate-300 px-2 py-1.5 text-sm";
const btn = "rounded-md px-3 py-1.5 text-sm font-medium";

export default async function QuoteEditor({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ option?: string; finok?: string; finerror?: string }> }) {
  const session = await requireAccess("quotes");
  const { perms } = session;
  const { id } = await params;
  const { option: optionParam, finok, finerror } = await searchParams;
  const q = await db.quote.findUnique({ where: { id }, include: { customer: true, property: true, contract: { select: { id: true, number: true, status: true } },
    options: { orderBy: { order: "asc" }, include: { lineItems: { orderBy: { order: "asc" } } } } } });
  if (!q) notFound();
  await assertCustomer(session, q.customerId);
  const [products, minMargin, discountLimit, depositPercent] = await Promise.all([
    db.product.findMany({ where: { active: true }, orderBy: { name: "asc" } }),
    getSetting("quotes.minMarginPercent"), getSetting("quotes.discountApprovalPercent"), getSetting("contracts.depositPercent"),
  ]);
  const edit = can(perms, "quotes", "edit");
  const costs = canSeeCosts(perms);
  const approver = can(perms, "quotes", "approve");
  const opt = q.options.find((o) => o.id === optionParam) ?? q.options[0];
  const [sels, lookGroups] = opt ? await Promise.all([selectionsForLines(opt.lineItems), db.selectionGroup.findMany({ orderBy: [{ order: "asc" }, { name: "asc" }], select: { id: true, name: true } })])
    : [new Map<string, LineSelectionView[]>(), [] as { id: string; name: string }[]];
  const yard = await db.quoteImage.findFirst({ where: { quoteId: q.id, source: "yard" }, select: { id: true } });
  const incentiveLive = !!q.incentiveAmount && !!q.incentiveExpiresAt && q.incentiveExpiresAt > new Date();
  const ends = (d: Date) => d.toLocaleString("en-US", { timeZone: "America/Phoenix", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const t = optionTotals(opt.lineItems);
  const tAll = optionTotals(opt.lineItems, true);
  const best = Math.max(0, ...q.options.map((o) => optionTotals(o.lineItems).price));
  const disc = applyDiscount(best, Number(q.discount));
  const publicUrl = q.publicToken ? `/q/${q.publicToken}` : null;

  return (
    <div className="space-y-4 max-w-6xl">
      <div className="flex flex-wrap gap-3 justify-between items-start">
        <div>
          <p className="text-sm text-slate-500">Quote #{q.number} · <Link href={`/customers/${q.customerId}`} className="text-violet-700 hover:underline">{q.customer.displayName}</Link>
            {q.property && ` · ${[q.property.street1, q.property.city].filter(Boolean).join(", ")}`}
            {q.arcsiteProjectId && <span className="ml-2 rounded bg-sky-100 px-1.5 py-0.5 text-xs font-medium text-sky-800">From ArcSite</span>}</p>
          <h1 className="text-2xl font-bold text-slate-900">{q.title ?? "Untitled quote"}</h1>
          <p className="text-sm text-slate-500 mt-1">Status: <b>{q.status.replace("_", " ")}</b> · Created {date(q.createdAt)}{q.sentAt && ` · Sent ${date(q.sentAt)}`}{q.viewedAt && ` · Viewed ${date(q.viewedAt)}`}{q.expiresAt && ` · Expires ${date(q.expiresAt)}`}</p>
          {q.jobberUrl && <a href={q.jobberUrl} className="text-xs text-slate-500 underline" target="_blank">Open original in Jobber</a>}
        </div>
        <div className="flex gap-2 items-center">
          {publicUrl && <a href={publicUrl} target="_blank" className={`${btn} border border-slate-300`}>Customer view</a>}
          {edit && !["converted", "archived"].includes(q.status) && (
            <form action={presentQuote}><input type="hidden" name="quoteId" value={q.id} />
              <button disabled={q.discountStatus === "pending"} className={`${btn} border border-violet-300 text-violet-800 disabled:opacity-40`}>▶ Present</button></form>)}
          {edit && !["converted", "archived"].includes(q.status) && (
            <form action={sendQuote}><input type="hidden" name="quoteId" value={q.id} />
              <button disabled={q.discountStatus === "pending"} className={`${btn} bg-violet-700 text-white disabled:opacity-40`}>{q.publicToken ? "Re-share link" : "Send to customer"}</button></form>)}
        </div>
      </div>

      {q.contract ? (
        <div className="rounded-md bg-slate-50 border border-slate-200 px-4 py-3 text-sm flex flex-wrap gap-3 items-center justify-between">
          <span>Contract #{q.contract.number} ({q.contract.status}) was made from this quote.</span>
          <Link href={`/contracts/${q.contract.id}`} className={`${btn} border border-slate-300`}>Open contract</Link>
        </div>
      ) : ["approved", "converted"].includes(q.status) && q.approvedOptionId && can(perms, "contracts", "create") && (
        <form action={createContract} className="rounded-md bg-green-50 border border-green-200 px-4 py-3 text-sm flex flex-wrap gap-3 items-end">
          <input type="hidden" name="quoteId" value={q.id} />
          <p className="basis-full text-green-900">The customer approved this quote{q.approvedByName ? ` (${q.approvedByName})` : ""}. Next, make the contract for them to sign.</p>
          <label className="text-xs text-slate-600">Payment<select name="paymentMethod" className={`${input} block`}><option value="cash">Card, check or bank transfer</option><option value="financing">GoodLeap financing</option></select></label>
          <label className="text-xs text-slate-600">Deposit (default {depositPercent}%)<input name="depositAmount" placeholder={(Number(q.total) * depositPercent / 100).toFixed(2)} className={`${input} block w-32`} /></label>
          <button className={`${btn} bg-green-700 text-white`}>Create contract</button>
        </form>
      )}

      {q.discountStatus === "pending" && (
        <div className="rounded-md bg-amber-50 border border-amber-200 px-4 py-3 text-sm text-amber-900 flex flex-wrap gap-3 items-center justify-between">
          <span>Discount of {usd(q.discount, 2)} ({disc.percent.toFixed(1)}%) is over the {discountLimit}% limit and needs manager approval before sending.</span>
          {approver && <form action={approveDiscount} className="flex gap-2"><input type="hidden" name="quoteId" value={q.id} />
            <button name="decision" value="approve" className={`${btn} bg-green-700 text-white`}>Approve</button>
            <button name="decision" value="reject" className={`${btn} border border-amber-400`}>Reject</button></form>}
        </div>
      )}

      <nav className="flex flex-wrap gap-2 items-center border-b border-slate-200">
        {q.options.map((o) => {
          const ot = optionTotals(o.lineItems);
          return <Link key={o.id} href={`?option=${o.id}`} className={`px-3 py-2 text-sm border-b-2 -mb-px ${o.id === opt.id ? "border-violet-700 text-violet-800 font-semibold" : "border-transparent text-slate-600"}`}>
            {o.name} <span className="text-slate-400 tabular-nums">{usd(ot.price)}</span>{q.approvedOptionId === o.id && " ✓"}</Link>;
        })}
        {edit && <>
          <form action={addOption}><input type="hidden" name="quoteId" value={q.id} /><button className="px-3 py-2 text-sm text-violet-700">+ New option</button></form>
          <form action={addOption}><input type="hidden" name="quoteId" value={q.id} /><input type="hidden" name="copyFrom" value={opt.id} /><button className="px-3 py-2 text-sm text-violet-700">Duplicate {opt.name}</button></form>
        </>}
      </nav>

      <div className="grid gap-4 lg:grid-cols-[1fr_18rem]">
        <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 min-w-0">
          {edit && (
            <div className="flex flex-wrap gap-2 items-center">
              <form action={renameOption} className="flex gap-2"><input type="hidden" name="optionId" value={opt.id} />
                <input name="name" defaultValue={opt.name} className={input} aria-label="Option name" /><button className={`${btn} border border-slate-300`}>Rename</button></form>
              {q.options.length > 1 && <form action={deleteOption}><input type="hidden" name="optionId" value={opt.id} /><button className={`${btn} text-red-600`}>Delete option</button></form>}
            </div>
          )}
          <datalist id={`groups-${opt.id}`}>{[...new Set(opt.lineItems.map((l) => l.choiceGroup).filter(Boolean))].map((g) => <option key={g} value={g!} />)}</datalist>
          <p className="text-xs text-slate-500">Tip: give two or more lines the same <b>choice group</b> (e.g. &quot;Turf type&quot;) and the customer picks one on their proposal; the price updates as they pick. Tick &quot;not default&quot; on the ones that shouldn&apos;t be pre-selected.</p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-slate-500"><tr>
                <th className="py-2 pr-2 font-medium">Item</th><th className="py-2 pr-2 font-medium">Qty</th><th className="py-2 pr-2 font-medium">Unit price</th>
                {costs && <th className="py-2 pr-2 font-medium">Unit cost</th>}<th className="py-2 pr-2 font-medium">Add-on</th><th className="py-2 pr-2 font-medium text-right">Amount</th><th /></tr></thead>
              <tbody>
                {opt.lineItems.map((l) => (
                  <tr key={l.id} className="border-t border-slate-100 align-top">
                    <td colSpan={costs ? 7 : 6} className="py-2">
                      <form action={updateLine} className="flex flex-wrap gap-2 items-center">
                        <input type="hidden" name="lineId" value={l.id} />
                        <input name="name" defaultValue={l.name} disabled={!edit} className={`${input} flex-1 min-w-48`} />
                        <span className="flex items-center gap-1"><input name="quantity" type="number" step="0.01" defaultValue={Number(l.quantity)} disabled={!edit} className={`${input} w-24`} /><span className="text-xs text-slate-500">{UNIT[l.unit]}</span></span>
                        <input name="unitPrice" type="number" step="0.01" defaultValue={Number(l.unitPrice)} disabled={!edit} className={`${input} w-28`} />
                        {costs && <input name="unitCost" type="number" step="0.01" defaultValue={Number(l.unitCost)} disabled={!edit || !approver} className={`${input} w-28`} />}
                        <label className="flex items-center gap-1 text-xs"><input type="checkbox" name="isOptional" defaultChecked={l.isOptional} disabled={!edit} /> {l.choiceGroup ? "not default" : "optional"}</label>
                        <input name="choiceGroup" defaultValue={l.choiceGroup ?? ""} disabled={!edit} list={`groups-${opt.id}`} placeholder="Choice group" title="Lines with the same choice group are alternatives the customer picks between (e.g. Turf type). Leave one not optional as the default."
                          className={`${input} w-32 ${l.choiceGroup ? "border-violet-300 bg-violet-50" : ""}`} />
                        <span className="ml-auto tabular-nums w-28 text-right">{usd(Number(l.quantity) * Number(l.unitPrice), 2)}</span>
                        {edit && <button className="text-violet-700 text-xs">Save</button>}
                        {edit && <button formAction={deleteLine} className="text-red-600 text-xs">Remove</button>}
                      </form>
                      {(sels.get(l.id) ?? []).map((s) => (
                        <form key={s.groupId} action={setLineSelection} className="mt-1 ml-1 flex flex-wrap items-center gap-2 text-xs">
                          <input type="hidden" name="lineId" value={l.id} /><input type="hidden" name="groupId" value={s.groupId} />
                          <span className="text-slate-500">{s.groupName}:</span>
                          <select name="optionId" defaultValue={s.pickedId ?? ""} disabled={!edit} className={`${input} py-1 text-xs ${s.pickedId ? "" : "border-amber-300 bg-amber-50"}`}>
                            <option value="">Customer chooses</option>{s.options.map((o) => <option key={o.id} value={o.id}>{o.name}{o.unitDiff ? ` (+$${o.unitDiff.toFixed(2)}/unit)` : ""}</option>)}</select>
                          {edit && <button className="text-violet-700">Set</button>}
                          {edit && <button name="drop" value="1" className="text-slate-400 hover:text-red-600" title="Stop offering this pick on this line">×</button>}
                        </form>
                      ))}
                      {edit && lookGroups.some((g) => !(sels.get(l.id) ?? []).some((s) => s.groupId === g.id)) && (
                        <form action={setLineSelection} className="mt-1 ml-1 flex items-center gap-2 text-xs">
                          <input type="hidden" name="lineId" value={l.id} /><input type="hidden" name="groupId" value="" /><input type="hidden" name="add" value="1" />
                          <select name="addGroupId" required className={`${input} py-1 text-xs text-slate-500`} defaultValue="">
                            <option value="" disabled>+ Let the customer pick…</option>{lookGroups.filter((g) => !(sels.get(l.id) ?? []).some((s) => s.groupId === g.id)).map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select>
                          <button className="text-violet-700">Add</button>
                        </form>
                      )}
                    </td>
                  </tr>
                ))}
                {!opt.lineItems.length && <tr><td className="py-6 text-slate-500" colSpan={7}>No items yet. Add from the price book below.</td></tr>}
              </tbody>
            </table>
          </div>
          {edit && (
            <div className="border-t border-slate-200 pt-3 space-y-3">
              <form action={addLine} className="flex flex-wrap gap-2 items-center">
                <input type="hidden" name="optionId" value={opt.id} />
                <select name="productId" required className={`${input} flex-1 min-w-56`} defaultValue="">
                  <option value="" disabled>Add from price book…</option>
                  {products.map((p) => <option key={p.id} value={p.id}>{p.name} — {usd(p.price, 2)}/{UNIT[p.unit]}</option>)}
                </select>
                <input name="quantity" type="number" step="0.01" placeholder="Qty / sq ft" className={`${input} w-28`} />
                <label className="flex items-center gap-1 text-xs"><input type="checkbox" name="isOptional" /> optional add-on</label>
                <button className={`${btn} bg-slate-900 text-white`}>Add</button>
              </form>
              <details>
                <summary className="text-sm text-violet-700 cursor-pointer">Add a custom item</summary>
                <form action={addLine} className="flex flex-wrap gap-2 items-center mt-2">
                  <input type="hidden" name="optionId" value={opt.id} />
                  <input name="name" placeholder="Description" required className={`${input} flex-1 min-w-48`} />
                  <input name="quantity" type="number" step="0.01" placeholder="Qty" className={`${input} w-20`} />
                  <select name="unit" className={input}>{Object.entries(UNIT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
                  <input name="unitPrice" type="number" step="0.01" placeholder="Unit price" required className={`${input} w-28`} />
                  {costs && <input name="unitCost" type="number" step="0.01" placeholder="Unit cost" className={`${input} w-28`} />}
                  <label className="flex items-center gap-1 text-xs"><input type="checkbox" name="isOptional" /> optional</label>
                  <button className={`${btn} bg-slate-900 text-white`}>Add</button>
                </form>
              </details>
            </div>
          )}
        </section>

        <aside className="space-y-4">
          <div className="bg-white rounded-xl border border-slate-200 p-4 text-sm space-y-1.5">
            <h2 className="font-semibold text-slate-900 mb-2">{opt.name}</h2>
            <div className="flex justify-between"><span>Price</span><span className="tabular-nums">{usd(t.price, 2)}</span></div>
            {tAll.price !== t.price && <div className="flex justify-between text-slate-500"><span>With all add-ons</span><span className="tabular-nums">{usd(tAll.price, 2)}</span></div>}
            {costs && <>
              <div className="flex justify-between text-slate-600"><span>Cost</span><span className="tabular-nums">{usd(t.cost, 2)}</span></div>
              <div className="flex justify-between font-medium"><span>Profit</span><span className="tabular-nums">{usd(t.profit, 2)}</span></div>
              <div className={`flex justify-between font-medium ${t.price && t.margin < minMargin ? "text-red-600" : "text-green-700"}`}><span>Margin</span><span>{t.margin}%</span></div>
              {t.price > 0 && t.margin < minMargin && <p className="text-xs text-red-600">Below the {minMargin}% target margin.</p>}
              {t.price > 0 && t.cost === 0 && <p className="text-xs text-amber-700">No costs entered, so margin isn&apos;t real yet.</p>}
            </>}
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4 text-sm space-y-2">
            <h2 className="font-semibold text-slate-900">Discount</h2>
            {edit ? (
              <form action={setDiscount} className="flex gap-2">
                <input type="hidden" name="quoteId" value={q.id} />
                <input name="discount" type="number" step="0.01" defaultValue={Number(q.discount) || ""} placeholder="0" className={`${input} w-24`} />
                <select name="mode" className={input}><option value="amount">$</option><option value="percent">%</option></select>
                <button className={`${btn} border border-slate-300`}>Apply</button>
              </form>
            ) : <p>{usd(q.discount, 2)}</p>}
            <p className="text-xs text-slate-500">Over {discountLimit}% needs manager approval.</p>
            <div className="flex justify-between font-semibold pt-2 border-t border-slate-100"><span>Quote total</span><span className="tabular-nums">{usd(q.total, 2)}</span></div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4 text-sm space-y-2">
            <h2 className="font-semibold text-slate-900">Sign-today offer</h2>
            {q.incentiveAmount && q.incentiveExpiresAt ? (<>
              <p><b>{usd(q.incentiveAmount, 2)} off</b> · {q.incentiveLabel}</p>
              <p className={`text-xs ${incentiveLive ? "text-slate-500" : "text-red-600"}`}>{q.incentiveStatus === "used" ? "Used: the customer signed in time." : incentiveLive ? `Ends ${ends(q.incentiveExpiresAt)}` : "Ended"}</p>
              {q.incentiveStatus === "pending" && <p className="rounded bg-amber-50 px-2 py-1 text-xs text-amber-900">Waiting for manager approval. The customer won&apos;t see it until it&apos;s approved.</p>}
              {q.incentiveStatus === "pending" && approver && <form action={approveIncentive} className="flex gap-2"><input type="hidden" name="quoteId" value={q.id} />
                <button name="decision" value="approve" className={`${btn} bg-green-700 text-white`}>Approve</button><button name="decision" value="reject" className={`${btn} border border-slate-300`}>Reject</button></form>}
              {edit && q.incentiveStatus !== "used" && <form action={setIncentive}><input type="hidden" name="quoteId" value={q.id} /><button name="clear" value="1" className="text-xs text-red-700 underline">Remove offer</button></form>}
            </>) : edit ? (
              <form action={setIncentive} className="space-y-2">
                <input type="hidden" name="quoteId" value={q.id} />
                <p className="text-xs text-slate-500">An extra amount off if they sign before it ends. The proposal shows a countdown.</p>
                <div className="flex gap-2"><input name="amount" type="number" step="1" placeholder="$ off" required className={`${input} w-24`} />
                  <select name="ends" className={input}><option value="today">Ends tonight</option><option value="48">48 hours</option><option value="168">7 days</option></select></div>
                <input name="label" placeholder="Sign today and save" className={`${input} w-full`} />
                <button className={`${btn} border border-slate-300`}>Add offer</button>
              </form>
            ) : <p className="text-slate-500">None</p>}
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4 text-sm space-y-2">
            <h2 className="font-semibold text-slate-900">Customer&apos;s yard today</h2>
            {yard && <img src={`/quotes/${q.id}/image/${yard.id}`} alt="Yard before" className="w-full rounded-lg object-cover" />}
            {edit && <form action={uploadYardPhoto} className="space-y-2"><input type="hidden" name="quoteId" value={q.id} />
              <p className="text-xs text-slate-500">Snap the yard at the appointment. The proposal shows it next to the design as a before and after.</p>
              <input name="photo" type="file" accept="image/*" capture="environment" required className="block w-full text-xs" />
              <div className="flex gap-3"><button className={`${btn} border border-slate-300`}>{yard ? "Replace photo" : "Add photo"}</button></div></form>}
            {edit && yard && <form action={uploadYardPhoto}><input type="hidden" name="quoteId" value={q.id} /><button name="clear" value="1" className="text-xs text-red-700 underline">Remove photo</button></form>}
          </div>
          {finok && <p className="rounded-md bg-green-50 border border-green-200 px-3 py-2 text-sm text-green-900">{finok}</p>}
          {finerror && <p className="rounded-md bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-800">{finerror}</p>}
          <Suspense fallback={null}><PaymentOptions quoteId={q.id} amount={Number(q.total)} email={q.customer.email}
            canSend={can(perms, "financials", "create") || can(perms, "financials", "edit")} /></Suspense>
        </aside>
      </div>
    </div>
  );
}
