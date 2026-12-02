import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAccess } from "@/lib/auth";
import { can, canDeleteJob } from "@/lib/permissions";
import { assertCustomer } from "@/lib/scope";
import { jobDeleteSummary, mayDeleteJob } from "@/lib/job-delete";
import { usd } from "@/lib/format";
import { deleteJobAction } from "../../actions";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Its own page (not a pop-up) so the warning, reason and confirm box all fit on a phone. */
export default async function DeleteJobPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const session = await requireAccess("customers");
  const { id } = await params;
  const sp = await searchParams;
  const s = await jobDeleteSummary(id);
  if (!s) notFound();
  await assertCustomer(session, s.job.customerId);
  const role = session.user.role.key;
  if (!canDeleteJob(role)) notFound();
  const may = mayDeleteJob(role, s);
  const { job, counts } = s;
  const back = can(session.perms, "production") ? `/jobs/${job.id}` : `/customers/${job.customerId}`;
  const seeMoney = can(session.perms, "financials");

  const goes = [
    job.invoices.length > 0 && `${plural(job.invoices.length, "invoice")} (${job.invoices.map((i) => `#${i.number}`).join(", ")})${s.payments ? ` and ${plural(s.payments, "payment")}${seeMoney ? ` totaling ${usd(s.paid, 2)}` : ""}. That money stops counting in reports` : ""}`,
    counts.visits > 0 && `${plural(counts.visits, "visit")} on the calendar`,
    counts.purchaseOrders > 0 && `${plural(counts.purchaseOrders, "purchase order")}`,
    s.repPay > 0 && `Finalized rep commission (${plural(s.repPay, "payout")})`,
    s.subPay > 0 && `Finalized sub pay (${plural(s.subPay, "payout")})`,
    counts.adjustments > 0 && `${plural(counts.adjustments, "deduction")}`,
    "The checklist, crew check-ins, punch list, sign-offs, permits and customer updates",
    job.serviceCall && `Service call #${job.serviceCall.number} (this job is its work)`,
  ].filter(Boolean) as string[];
  const stays = [
    counts.photos > 0 ? `Photos and videos (${counts.photos}) stay on the customer's Photos tab` : "Photos taken for this customer stay on their Photos tab",
    counts.changeOrders > 0 && `Change orders (${counts.changeOrders}) stay on the customer, marked "No job linked"`,
    counts.vendorBills > 0 && `Vendor bills (${counts.vendorBills}) stay, so the cost isn't lost, just not linked to a job`,
    "The quote, contract and sales deal stay as they are",
    "The customer's notes and history stay, with a note that this job was deleted",
  ].filter(Boolean) as string[];

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <div>
        <Link href={back} className="text-sm text-violet-700 hover:underline">← Back</Link>
        <h1 className="mt-1 text-2xl font-bold text-slate-900">Delete job #{job.number}?</h1>
        <p className="text-sm text-slate-600">
          {job.customer.displayName}{job.title ? ` · ${job.title}` : ""}{job.stage ? ` · ${job.stage.name}` : ""}{seeMoney ? ` · ${usd(job.contractValue)}` : ""}
        </p>
      </div>
      {sp.error && <p className="rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">{sp.error}</p>}

      <section className="space-y-2 rounded-xl border border-red-200 bg-white p-4 sm:p-5">
        <h2 className="font-semibold text-red-800">Deleted with it</h2>
        <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">{goes.map((g) => <li key={g}>{g}</li>)}</ul>
      </section>
      <section className="space-y-2 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
        <h2 className="font-semibold text-slate-900">Kept</h2>
        <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">{stays.map((g) => <li key={g}>{g}</li>)}</ul>
      </section>

      {may.ok ? (
        <form action={deleteJobAction} className="space-y-3 rounded-xl border border-red-300 bg-red-50 p-4 sm:p-5">
          <input type="hidden" name="jobId" value={job.id} />
          <label className="block space-y-1 text-sm">
            <span className="font-medium text-red-900">Why are you deleting it?</span>
            <textarea name="reason" required rows={2} maxLength={500} placeholder="e.g. Duplicate of job #1204, customer cancelled before anything was ordered"
              className="block w-full rounded-lg border border-red-200 bg-white px-3 py-2 text-base sm:text-sm" />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-medium text-red-900">Type <b>{job.number}</b> to confirm</span>
            <input name="confirm" required inputMode="numeric" autoComplete="off" placeholder={String(job.number)}
              className="block w-full rounded-lg border border-red-200 bg-white px-3 py-2 text-base sm:w-40 sm:text-sm" />
          </label>
          <p className="text-sm text-red-900">This can&apos;t be undone. A full copy is kept in the history (audit log).</p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <button className="w-full rounded-lg bg-red-800 px-4 py-3 text-sm font-medium text-white sm:w-auto sm:py-2.5">Delete job #{job.number}</button>
            <Link href={back} className="w-full rounded-lg border border-slate-300 bg-white px-4 py-3 text-center text-sm font-medium text-slate-700 sm:w-auto sm:py-2.5">Cancel</Link>
          </div>
        </form>
      ) : (
        <div className="space-y-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 sm:p-5">
          <p><b>You can&apos;t delete this job.</b> {may.why}</p>
          <Link href={back} className="inline-block rounded-lg border border-amber-300 bg-white px-4 py-2 font-medium text-amber-900">Go back</Link>
        </div>
      )}
    </div>
  );
}
