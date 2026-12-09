import Link from "next/link";
import { db } from "@/lib/db";
import { goodleapReady, paymentOptions, pretty } from "@/lib/goodleap";
import { depositFor } from "@/lib/contracts";
import { sendApplicationAction } from "@/app/(app)/financing/actions";

/**
 * GoodLeap on a quote: monthly payment options for the total, and "Send GoodLeap application" (ShareApp link by email).
 * Rendered inside <Suspense>, so a slow GoodLeap never holds up the quote page.
 */
export async function PaymentOptions({ quoteId, amount, email, canSend }: { quoteId: string; amount: number; email: string | null; canSend: boolean }) {
  if (!(await goodleapReady()) || amount <= 0) return null;
  // Ryze always takes a deposit (10% by default), so GoodLeap finances the rest.
  const down = await depositFor(quoteId);
  const financed = Math.round((amount - down) * 100) / 100;
  const [res, sent] = await Promise.all([paymentOptions(financed), db.financingLoan.findMany({ where: { quoteId }, orderBy: { createdAt: "desc" }, take: 3 })]);
  if (!res) return null;
  const rows = res.options.filter((o) => o.monthly || o.termMonths || o.apr);
  const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  return (
    <div id="financing" className="bg-white rounded-xl border border-slate-200 p-5 space-y-2 text-sm">
      <h3 className="font-semibold text-slate-900">GoodLeap financing</h3>
      <p className="text-xs text-slate-600">{money(down)} deposit, then {money(financed)} financed.</p>
      {res.error && <p className="text-xs text-amber-800">{res.error}</p>}
      {rows.length > 0 ? (
        <ul className="space-y-1">{rows.map((o) => (
          <li key={o.offerId} className="flex justify-between gap-2"><span className="text-slate-700">{o.name}{o.fee == null ? `${o.termMonths ? ` · ${o.termMonths} mo` : ""}${o.apr != null ? ` · ${o.apr}%` : ""}` : ""}</span>
            <span className="flex gap-3 tabular-nums"><span className="font-medium">{o.monthly ? `${money(o.monthly)}/mo` : ""}</span>
              {o.fee != null && <span className="w-16 text-right text-xs text-slate-500" title="Dealer fee">{o.fee}% fee</span>}</span></li>))}</ul>
      ) : !res.error && <p className="text-xs text-slate-500">GoodLeap didn&apos;t return payment amounts for this total.</p>}
      {res.unfiltered && <p className="text-xs text-amber-800">None of GoodLeap&apos;s programs matched your plan list (Payouts → GoodLeap dealer fees), so all of them are shown.</p>}
      {!res.unfiltered && res.missing && res.missing.length > 0 && (
        <details className="text-xs text-slate-500"><summary className="cursor-pointer">{res.missing.length} of your plans aren&apos;t turned on in GoodLeap</summary>
          <p className="mt-1">GoodLeap didn&apos;t send these for your account: {res.missing.join(", ")}. Ask your GoodLeap rep to turn them on.</p></details>)}
      <p className="text-xs text-slate-400">Estimates with autopay. Final terms depend on approval.</p>
      {sent.length > 0 && (
        <div className="space-y-1.5 rounded-lg border border-violet-200 bg-violet-50 p-3 text-xs text-slate-700">
          <p className="font-medium text-slate-900">Application sent</p>
          {sent.map((l) => (
            <p key={l.id}><b>{pretty(l.status)}</b>{l.shareEmail ? ` · emailed to ${l.shareEmail}` : ""}
              {l.shareLink && !l.goodleapLoanId && <> · <a href={l.shareLink} target="_blank" rel="noreferrer" className="font-medium text-violet-700 underline">open the application</a></>}
              {l.lastError && <span className="block text-red-700">Last check failed: {l.lastError}</span>}</p>))}
          <p><Link href={`/customers/${sent[0].customerId}?tab=details#financing`} className="font-medium text-violet-700 underline">See the loan on the customer</Link> (status is checked every hour, or tap Check now there).</p>
        </div>
      )}
      {canSend && res.options.length > 0 && (
        <form action={sendApplicationAction} className="space-y-2 border-t border-slate-100 pt-3">
          <input type="hidden" name="quoteId" value={quoteId} />
          <p className="font-medium text-slate-800">Send the customer a GoodLeap application</p>
          <label className="block text-xs text-slate-600">Loan program
            <select name="offerId" required className="mt-0.5 block w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm">
              {res.options.map((o) => <option key={o.offerId} value={o.offerId}>{o.name}{o.monthly ? ` (${money(o.monthly)}/mo)` : ""}</option>)}</select></label>
          <label className="block text-xs text-slate-600">Customer email
            <input name="email" type="email" required defaultValue={email ?? ""} className="mt-0.5 block w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm" /></label>
          <button name="here" value="1" className="w-full rounded-md bg-violet-700 px-3 py-2 text-sm font-medium text-white">
            <span className="block">Apply now on this iPad ({money(financed)})</span>
            <span className="block text-xs font-normal text-violet-100">Pass device to homeowner</span>
          </button>
          <button className="w-full rounded-md border border-violet-300 px-3 py-2 text-sm font-medium text-violet-800">Email the application instead</button>
          <p className="text-xs text-slate-400">Apply now opens GoodLeap&apos;s secure application right here so the customer can fill it out with you (their SSN and income go only to GoodLeap). Or GoodLeap emails them the link. Either way the loan shows up on this customer automatically.</p>
        </form>
      )}
    </div>
  );
}
