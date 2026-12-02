import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { assertCustomer } from "@/lib/scope";
import { canEditChangeOrders } from "@/lib/change-orders";
import { createChangeOrderAction } from "../actions";

const field = "block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base sm:text-sm";

/** Start a change order for a customer: which job it's for, and a title. Items are added on the next screen. */
export default async function NewChangeOrder({ searchParams }: { searchParams: Promise<{ customer?: string; job?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!canEditChangeOrders(session.perms)) redirect("/change-orders");
  const sp = await searchParams;
  if (!sp.customer) redirect("/customers");
  await assertCustomer(session, sp.customer);
  const c = await db.customer.findUnique({ where: { id: sp.customer }, select: { id: true, displayName: true,
    jobs: { where: { serviceCall: { is: null } }, orderBy: { number: "desc" }, select: { id: true, number: true, title: true, stage: { select: { name: true, isWon: true, isLost: true } } } } } });
  if (!c) redirect("/customers");
  const open = c.jobs.filter((j) => !j.stage || (!j.stage.isWon && !j.stage.isLost));
  const pick = sp.job && c.jobs.some((j) => j.id === sp.job) ? sp.job : (open[0] ?? c.jobs[0])?.id ?? "";
  return (
    <div className="mx-auto max-w-xl space-y-4">
      <h1 className="text-2xl font-bold text-slate-900">New change order</h1>
      <form action={createChangeOrderAction} className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
        <input type="hidden" name="customerId" value={c.id} />
        <p className="text-sm text-slate-600">For <Link href={`/customers/${c.id}`} className="font-medium text-violet-700 hover:underline">{c.displayName}</Link>, when they add onto their project.</p>
        <label className="block"><span className="mb-1 block text-xs font-medium text-slate-500">Job it goes with</span>
          <select name="jobId" defaultValue={pick} className={field}>
            <option value="">Link a job later</option>
            {c.jobs.map((j) => <option key={j.id} value={j.id}>Job #{j.number}{j.title ? ` · ${j.title}` : ""}{j.stage ? ` (${j.stage.name})` : ""}</option>)}
          </select>
          {!c.jobs.length && <span className="mt-1 block text-xs text-amber-800">No jobs yet. A job is made when their contract&apos;s install date is picked; link it then.</span>}
        </label>
        <label className="block"><span className="mb-1 block text-xs font-medium text-slate-500">Title</span>
          <input name="title" placeholder="e.g. Extra turf on the side yard" className={field} /></label>
        <button className="w-full rounded-lg bg-violet-700 py-2.5 text-sm font-medium text-white sm:w-auto sm:px-6">Next: add items</button>
      </form>
    </div>
  );
}
