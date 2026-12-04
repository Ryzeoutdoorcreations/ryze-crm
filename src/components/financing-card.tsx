import { db } from "@/lib/db";
import { goodleapReady, pretty } from "@/lib/goodleap";
import { installCompleteAction, linkLoanAction, refreshLoanAction } from "@/app/(app)/financing/actions";

const TZ = "America/Phoenix";
const tone = (s?: string | null) => !s ? "bg-slate-100 text-slate-700" : /fund|paid|complete/i.test(s) ? "bg-green-100 text-green-800"
  : /declin|denied|cancel|withdraw|expire/i.test(s) ? "bg-red-100 text-red-800" : /approv|ntp|sign/i.test(s) ? "bg-teal-100 text-teal-800" : "bg-amber-100 text-amber-800";

/** GoodLeap loans for a customer (or one job): status, link a loan, and "install complete". */
export async function FinancingCard({ customerId, jobId, back, canLink, canInstall, ok, error }:
  { customerId: string; jobId?: string; back: string; canLink: boolean; canInstall: boolean; ok?: string; error?: string }) {
  if (!(await goodleapReady())) return null;
  const loans = await db.financingLoan.findMany({ where: { customerId }, orderBy: { createdAt: "desc" } });
  if (!loans.length && !canLink) return null;
  return (
    <section id="financing" className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
      <h2 className="font-semibold text-slate-900">Financing (GoodLeap)</h2>
      {ok && <p className="rounded-md bg-green-50 border border-green-200 px-3 py-1.5 text-sm text-green-900">{ok}</p>}
      {error && <p className="rounded-md bg-red-50 border border-red-200 px-3 py-1.5 text-sm text-red-800">{error}</p>}
      {loans.map((l) => (
        <div key={l.id} className="rounded-lg border border-slate-100 p-3 text-sm space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`rounded px-2 py-0.5 text-xs font-medium ${tone(l.status)}`}>{pretty(l.status)}</span>
            {l.amount && <b className="tabular-nums">${Number(l.amount).toLocaleString("en-US", { minimumFractionDigits: 2 })}</b>}
            {l.applicantName && <span className="text-slate-600">{l.applicantName}</span>}
            {l.goodleapLoanId ? <span className="text-xs text-slate-400">Loan {l.goodleapLoanId}</span>
              : <span className="text-xs text-slate-500">Application emailed to {l.shareEmail}; waiting for the customer to submit it{l.shareLink && <> · <a href={l.shareLink} target="_blank" rel="noreferrer" className="text-violet-700 underline">application link</a></>}</span>}
            <span className="ml-auto text-xs text-slate-500">{l.lastCheckedAt ? `checked ${l.lastCheckedAt.toLocaleString("en-US", { timeZone: TZ, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}` : ""}</span>
          </div>
          {l.lastError && <p className="text-xs text-red-700">Last check failed: {l.lastError}</p>}
          <div className="flex flex-wrap items-center gap-2">
            {canLink && <form action={refreshLoanAction}><input type="hidden" name="id" value={l.id} /><input type="hidden" name="back" value={back} />
              <button className="rounded-md border border-slate-300 px-2.5 py-1 text-xs">Check now</button></form>}
            {l.installCompleteAt ? <span className="text-xs text-green-700">Install complete sent {l.installCompleteAt.toLocaleDateString("en-US", { timeZone: TZ, month: "short", day: "numeric" })}</span>
              : canInstall && (jobId || l.jobId) && (
                <details className="text-xs"><summary className="cursor-pointer rounded-md border border-teal-300 px-2.5 py-1 text-teal-800 inline-block">Mark install complete…</summary>
                  <form action={installCompleteAction} className="mt-2 flex flex-wrap items-center gap-2"><input type="hidden" name="id" value={l.id} /><input type="hidden" name="back" value={back} />
                    <span className="text-slate-600">This tells GoodLeap the install is finished, which releases funding. It can&apos;t be undone from here.</span>
                    <button className="rounded-md bg-teal-700 px-3 py-1 text-white">Yes, send install complete</button></form></details>)}
          </div>
        </div>
      ))}
      {!loans.length && <p className="text-sm text-slate-500">No GoodLeap loan linked yet.</p>}
      {canLink && (
        <form action={linkLoanAction} className="flex flex-wrap items-end gap-2 border-t border-slate-100 pt-3">
          <input type="hidden" name="customerId" value={customerId} /><input type="hidden" name="back" value={back} />
          {jobId && <input type="hidden" name="jobId" value={jobId} />}
          <label className="text-xs text-slate-600">Link a GoodLeap loan (loan ID from GoodLeap)<input name="loanId" required className="block w-72 rounded-md border border-slate-300 px-2 py-1.5 text-sm" /></label>
          <button className="rounded-md bg-violet-700 px-3 py-1.5 text-sm font-medium text-white">Link loan</button>
        </form>
      )}
    </section>
  );
}
