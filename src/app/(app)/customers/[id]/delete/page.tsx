import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAccess } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { assertCustomer } from "@/lib/scope";
import { canArchiveCustomer, canDeleteCustomer, customerDeleteSummary, deleteBlock, deleteGoes, deleteStays } from "@/lib/customer-delete";
import { archiveCustomerAction, deleteCustomerAction } from "../delete-actions";

/** Its own page (not a pop-up) so the warning, reason and confirm box all fit on a phone. Same layout as Delete job. */
export default async function DeleteCustomerPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const session = await requireAccess("customers");
  const { id } = await params;
  const sp = await searchParams;
  const role = session.user.role.key;
  if (!canDeleteCustomer(role)) notFound();
  await assertCustomer(session, id);
  const s = await customerDeleteSummary(id);
  if (!s) notFound();
  const { c } = s;
  const back = `/customers/${c.id}`;
  const block = deleteBlock(s);
  const goes = deleteGoes(s, can(session.perms, "financials"));
  const stays = deleteStays(s);
  const archiveForm = !c.archived && canArchiveCustomer(role, session.perms) && (
    <form action={archiveCustomerAction}>
      <input type="hidden" name="customerId" value={c.id} /><input type="hidden" name="archive" value="1" />
      <button className="w-full rounded-lg border border-slate-300 bg-white px-4 py-3 text-sm font-medium text-slate-800 sm:w-auto sm:py-2.5">Archive instead</button>
    </form>
  );

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <div>
        <Link href={back} className="text-sm text-violet-700 hover:underline">← Back</Link>
        <h1 className="mt-1 text-2xl font-bold text-slate-900">Delete {c.displayName}?</h1>
        <p className="text-sm text-slate-600">{[c.phone, c.email, c.billingCity].filter(Boolean).join(" · ") || "No contact info"}{c.archived ? " · Archived" : ""}{c.jobberId ? " · From Jobber" : ""}</p>
      </div>
      {sp.error && <p className="rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">{sp.error}</p>}

      <section className="space-y-2 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
        <h2 className="font-semibold text-slate-900">Just want them out of the way?</h2>
        <p className="text-sm text-slate-700">Archiving hides them from the customer list but keeps everything. You can find them under the <b>Archived</b> filter or by searching their name, and unarchive any time.</p>
        {c.archived ? <p className="text-sm text-slate-500">They&apos;re already archived.</p> : archiveForm}
      </section>

      <section className="space-y-2 rounded-xl border border-red-200 bg-white p-4 sm:p-5">
        <h2 className="font-semibold text-red-800">{block ? "Would be deleted with them" : "Deleted with them"}</h2>
        <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">{goes.map((g) => <li key={g}>{g}</li>)}</ul>
      </section>
      <section className="space-y-2 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
        <h2 className="font-semibold text-slate-900">Kept</h2>
        <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">{stays.map((g) => <li key={g}>{g}</li>)}</ul>
      </section>

      {block ? (
        <div className="space-y-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 sm:p-5">
          <p><b>You can&apos;t delete this customer.</b> {block}</p>
          <div className="flex flex-col gap-2 sm:flex-row">
            {archiveForm}
            <Link href={back} className="w-full rounded-lg border border-amber-300 bg-white px-4 py-3 text-center font-medium text-amber-900 sm:w-auto sm:py-2.5">Go back</Link>
          </div>
        </div>
      ) : (
        <form action={deleteCustomerAction} className="space-y-3 rounded-xl border border-red-300 bg-red-50 p-4 sm:p-5">
          <input type="hidden" name="customerId" value={c.id} />
          <label className="block space-y-1 text-sm">
            <span className="font-medium text-red-900">Why are you deleting them?</span>
            <textarea name="reason" required rows={2} maxLength={500} placeholder="e.g. Duplicate of another customer, test record, spam lead"
              className="block w-full rounded-lg border border-red-200 bg-white px-3 py-2 text-base sm:text-sm" />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-medium text-red-900">Type <b>DELETE</b> to confirm</span>
            <input name="confirm" required autoComplete="off" autoCapitalize="characters" placeholder="DELETE"
              className="block w-full rounded-lg border border-red-200 bg-white px-3 py-2 text-base sm:w-40 sm:text-sm" />
          </label>
          <p className="text-sm text-red-900">This can&apos;t be undone. A copy of the customer and a list of what was removed is kept in the history (audit log).</p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <button className="w-full rounded-lg bg-red-800 px-4 py-3 text-sm font-medium text-white sm:w-auto sm:py-2.5">Delete customer</button>
            <Link href={back} className="w-full rounded-lg border border-slate-300 bg-white px-4 py-3 text-center text-sm font-medium text-slate-700 sm:w-auto sm:py-2.5">Cancel</Link>
          </div>
        </form>
      )}
    </div>
  );
}
