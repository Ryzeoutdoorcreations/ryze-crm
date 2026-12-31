import Link from "next/link";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { assertCustomer } from "@/lib/scope";
import { shortDate } from "@/components/simple-list";
import { ServiceCustomerPicker } from "@/components/service-customer-picker";
import { REPORTED_VIA, jobCoverage, lengthLabel, warrantyConfig } from "@/lib/warranty";
import { createServiceCallAction } from "../actions";

const field = "mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base sm:text-sm";

export default async function NewServiceCallPage({ searchParams }: { searchParams: Promise<{ customer?: string; job?: string; from?: string; error?: string }> }) {
  const session = await requireAccess("warranty", "create");
  const sp = await searchParams;
  const head = (
    <div className="flex items-baseline justify-between gap-3">
      <h1 className="text-2xl font-bold text-slate-900">New service call</h1>
      <Link href={sp.customer && sp.from === "customer" ? `/customers/${sp.customer}` : "/service"} className="text-sm text-violet-700 hover:underline">Cancel</Link>
    </div>
  );
  if (!sp.customer) {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        {head}
        <p className="text-sm text-slate-600">Who is the call for?</p>
        <ServiceCustomerPicker />
      </div>
    );
  }
  await assertCustomer(session, sp.customer);
  const cfg = await warrantyConfig();
  const customer = await db.customer.findUniqueOrThrow({ where: { id: sp.customer }, select: { id: true, displayName: true, phone: true,
    jobs: { where: { serviceCall: { is: null } }, orderBy: [{ completedAt: { sort: "desc", nulls: "last" } }, { number: "desc" }], take: 12,
      select: { id: true, number: true, title: true, stage: { select: { name: true, key: true } } } } } });
  const jobs = await Promise.all(customer.jobs.map(async (j) => ({ ...j, cover: await jobCoverage(j.id, cfg) })));
  // Pre-pick the job named in the link (from a job page), else the most recently finished one.
  const picked = jobs.find((j) => j.id === sp.job)?.id ?? jobs.find((j) => j.cover.start)?.id ?? jobs[0]?.id ?? "";
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      {head}
      {sp.error && <p className="rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">{sp.error}</p>}
      <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3">
        <div><p className="text-xs text-slate-500">Customer</p><p className="font-semibold text-slate-900">{customer.displayName}</p></div>
        <Link href="/service/new" className="text-sm text-violet-700 hover:underline">Change</Link>
      </div>
      <form action={createServiceCallAction} className="space-y-4">
        <input type="hidden" name="customerId" value={customer.id} />
        <fieldset className="space-y-2">
          <legend className="mb-1 text-sm font-semibold text-slate-700">Which project is it on?</legend>
          {jobs.map((j) => (
            <label key={j.id} className="flex cursor-pointer gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 has-[:checked]:border-violet-500 has-[:checked]:ring-1 has-[:checked]:ring-violet-500">
              <input type="radio" name="originalJobId" value={j.id} defaultChecked={j.id === picked} className="mt-1 accent-violet-700" />
              <span className="min-w-0 flex-1 text-sm">
                <span className="block font-semibold text-slate-900">Job #{j.number}{j.title ? ` · ${j.title}` : ""}</span>
                <span className="block text-slate-500">{j.cover.start ? `Completed ${shortDate(j.cover.start)}` : `Not completed yet (${j.stage?.name ?? "no stage"})`}</span>
                {j.cover.rows.length > 0 && (
                  <span className="mt-1 flex flex-wrap gap-1.5">{j.cover.rows.map((r) => (
                    <span key={r.key} className={`rounded-full px-2 py-0.5 text-xs ${r.covered ? "bg-green-100 text-green-800" : "bg-slate-100 text-slate-600"}`}>
                      {r.label.replace(/ \(.*\)$/, "")}: {!j.cover.start ? r.length : r.endsAt ? `${r.covered ? "until" : "ended"} ${shortDate(r.endsAt)}` : "lifetime"}</span>))}</span>
                )}
              </span>
            </label>))}
          <label className="flex cursor-pointer gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm has-[:checked]:border-violet-500 has-[:checked]:ring-1 has-[:checked]:ring-violet-500">
            <input type="radio" name="originalJobId" value="" defaultChecked={!picked} className="mt-0.5 accent-violet-700" />
            <span><b className="font-semibold text-slate-900">Not a Ryze project</b> <span className="text-slate-500">(or I don&apos;t know which one)</span></span>
          </label>
        </fieldset>
        <label className="block text-sm font-semibold text-slate-700">What product is the problem with?
          <select name="category" defaultValue="" className={field}>
            <option value="">Not sure yet</option>
            {cfg.terms.map((t) => <option key={t.key} value={t.key}>{t.label} · {lengthLabel(t)}</option>)}
          </select>
        </label>
        <label className="block text-sm font-semibold text-slate-700">What&apos;s wrong?
          <textarea name="issue" required rows={4} placeholder="e.g. Turf seam lifting by the patio. Customer says it started after the rain." className={field} />
        </label>
        <label className="block text-sm font-semibold text-slate-700">How did they reach us?
          <select name="reportedVia" defaultValue="call" className={field}>
            {Object.entries(REPORTED_VIA).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </label>
        {cfg.exclusions && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">{cfg.exclusions}</p>}
        <button className="w-full rounded-xl bg-violet-700 px-4 py-3 font-semibold text-white active:bg-violet-800">Open service call</button>
        <p className="text-center text-xs text-slate-500">RyzeOS checks the warranty from the project&apos;s completion date. You can change it on the next screen.</p>
      </form>
    </div>
  );
}
