import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { can, canSeeCosts } from "@/lib/permissions";
import { assertCustomer } from "@/lib/scope";
import { usd } from "@/lib/format";
import { emailReady, siteUrl } from "@/lib/email";
import { CopyLink } from "@/components/copy-link";
import { shortDate } from "@/components/simple-list";
import { CO_STATUS, UNIT, canEditChangeOrders, canSeeChangeOrders, canVoidChangeOrders } from "@/lib/change-orders";
import { DOT } from "@/components/simple-list";
import { PO_STATUS } from "@/lib/purchasing";
import { addLineAction, declineAction, deleteDraftAction, deleteLineAction, linkJobAction, saveDetailsAction, sendAction, updateLineAction, voidAction } from "../actions";

const field = "block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base sm:text-sm tabular-nums outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-200 disabled:bg-slate-50 disabled:text-slate-500";
const btn = "rounded-lg px-4 py-2 text-sm font-medium";
const card = "rounded-xl border border-slate-200 bg-white p-4 sm:p-5";

function Num({ label, name, value, prefix, suffix, disabled, placeholder, required }: { label: string; name: string; value?: number; prefix?: string; suffix?: string; disabled?: boolean; placeholder?: string; required?: boolean }) {
  return (
    <label className="block min-w-0">
      <span className="mb-1 block text-xs font-medium text-slate-500">{label}</span>
      <span className="relative block">
        {prefix && <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-slate-400">{prefix}</span>}
        <input name={name} type="number" step="any" inputMode="decimal" defaultValue={value} disabled={disabled} placeholder={placeholder} required={required}
          className={`${field} ${prefix ? "pl-7" : ""} ${suffix ? "pr-16" : ""}`} />
        {suffix && <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-slate-500">{suffix}</span>}
      </span>
    </label>
  );
}

export default async function ChangeOrderPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const { perms } = session;
  if (!canSeeChangeOrders(perms)) redirect("/");
  const { id } = await params;
  const sp = await searchParams;
  const co = await db.changeOrder.findUnique({ where: { id }, include: {
    customer: { select: { id: true, displayName: true, email: true, phone: true } },
    job: { select: { id: true, number: true, title: true, contractValue: true, stage: { select: { name: true, color: true } } } },
    lines: { orderBy: { order: "asc" } },
    purchaseOrders: { select: { id: true, number: true, status: true, vendor: { select: { name: true } } }, orderBy: { number: "asc" } } } });
  if (!co) notFound();
  await assertCustomer(session, co.customerId);
  const costs = canSeeCosts(perms), editor = canEditChangeOrders(perms);
  const edit = editor && ["draft", "sent", "viewed", "declined"].includes(co.status);
  const signed = co.status === "approved", isVoid = co.status === "void";
  const [products, jobs, invoice, others, doneBy] = await Promise.all([
    edit ? db.product.findMany({ where: { active: true }, orderBy: [{ section: "asc" }, { name: "asc" }], select: { id: true, name: true, price: true, unit: true, section: true } }) : [],
    editor && !co.appliedAt ? db.job.findMany({ where: { customerId: co.customerId, serviceCall: { is: null } }, orderBy: { number: "desc" }, select: { id: true, number: true, title: true, stage: { select: { name: true } } } }) : [],
    co.invoiceId && can(perms, "financials") ? db.invoice.findUnique({ where: { id: co.invoiceId }, select: { id: true, number: true, total: true, balance: true } }) : null,
    co.jobId ? db.changeOrder.findMany({ where: { jobId: co.jobId, status: "approved", appliedAt: { not: null }, id: { not: co.id } }, select: { total: true } }) : [],
    co.doneById ? db.user.findUnique({ where: { id: co.doneById }, select: { name: true } }) : null,
  ]);
  const [label, dot] = CO_STATUS[co.status] ?? [co.status, "gray"];
  const subtotal = Number(co.subtotal), discount = Number(co.discount), total = Number(co.total);
  const cost = co.lines.reduce((s, l) => s + Number(l.quantity) * Number(l.unitCost), 0);
  const margin = total > 0 ? Math.round(((total - cost) / total) * 1000) / 10 : 0;
  const link = co.publicToken ? `${siteUrl()}/co/${co.publicToken}` : null;
  // The job's value before this change order (it's already in the job value once added).
  const jobBefore = co.job ? Number(co.job.contractValue) - (co.appliedAt ? total : 0) : 0;
  const sections = new Map<string, typeof products>();
  for (const p of products) sections.set(p.section || "Other", [...(sections.get(p.section || "Other") ?? []), p]);

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h1 className="text-2xl font-bold text-slate-900">Change order #{co.number}</h1>
        <span className="flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-sm text-slate-700"><span className={`h-2.5 w-2.5 rounded-sm ${DOT[dot]}`} />{label}</span>
        <Link href={`/customers/${co.customer.id}`} className="w-full text-sm font-medium text-violet-700 hover:underline sm:ml-auto sm:w-auto">{co.customer.displayName} →</Link>
      </div>
      {sp.ok && <p className="rounded-md border border-green-200 bg-green-50 px-4 py-2 text-sm text-green-900">{sp.ok}</p>}
      {sp.error && <p className="rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">{sp.error}</p>}
      {isVoid && <p className="rounded-md border border-slate-200 bg-slate-100 px-4 py-2 text-sm text-slate-700">Voided {shortDate(co.voidedAt)}: {co.voidReason}</p>}
      {co.status === "declined" && <p className="rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">Customer declined {shortDate(co.declinedAt)}{co.declineReason ? `: ${co.declineReason}` : ""}. Change it and send it again, or void it.</p>}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
        <div className="min-w-0 space-y-4">
          {/* Job link: the whole point, so the crew sees it at the install. */}
          <section className={`${card} ${!co.jobId && !isVoid ? "border-amber-300 bg-amber-50" : ""}`}>
            <h2 className="font-semibold text-slate-900">Job</h2>
            {co.job ? (
              <p className="mt-1 text-sm"><Link href={`/jobs/${co.job.id}#change-orders`} className="font-medium text-violet-700 hover:underline">Job #{co.job.number}{co.job.title ? ` · ${co.job.title}` : ""}</Link>
                {co.job.stage && <span className="ml-2 text-slate-500">{co.job.stage.name}</span>}</p>
            ) : <p className="mt-1 text-sm text-amber-900">Not linked to a job yet. Link it so it&apos;s on the crew&apos;s work order at the install.</p>}
            {co.appliedAt ? (
              <p className="mt-1 text-xs text-slate-500">Added to the job {shortDate(co.appliedAt)}. To move it to another job, void it and make a new one.</p>
            ) : editor && jobs.length > 0 && !isVoid ? (
              <form action={linkJobAction} className="mt-3 flex flex-col gap-2 sm:flex-row">
                <input type="hidden" name="id" value={co.id} />
                <select name="jobId" defaultValue={co.jobId ?? ""} className={`${field} sm:flex-1`}>
                  <option value="">Pick the job…</option>
                  {jobs.map((j) => <option key={j.id} value={j.id}>Job #{j.number}{j.title ? ` · ${j.title}` : ""}{j.stage ? ` (${j.stage.name})` : ""}</option>)}
                </select>
                <button className={`${btn} bg-slate-900 text-white`}>{co.jobId ? "Change job" : "Link job"}</button>
              </form>
            ) : editor && !jobs.length && !isVoid ? <p className="mt-1 text-xs text-slate-500">This customer has no jobs yet. A job is made when their contract&apos;s install date is picked.</p> : null}
          </section>

          <section className={card}>
            {edit ? (
              <form action={saveDetailsAction} className="space-y-3">
                <input type="hidden" name="id" value={co.id} />
                <label className="block"><span className="mb-1 block text-xs font-medium text-slate-500">Title</span>
                  <input name="title" defaultValue={co.title} className={field} /></label>
                <label className="block"><span className="mb-1 block text-xs font-medium text-slate-500">What&apos;s changing (the customer and the crew see this)</span>
                  <textarea name="notes" rows={3} defaultValue={co.notes ?? ""} placeholder="e.g. Customer wants the turf extended along the side yard and 2 more fire pit seats" className={field} /></label>
                {can(perms, "quotes", "approve") && <div className="max-w-[12rem]"><Num label="Amount off (optional)" name="discount" value={discount || undefined} prefix="$" /></div>}
                <button className={`${btn} bg-slate-900 text-white`}>Save</button>
              </form>
            ) : (
              <div className="space-y-1">
                <h2 className="font-semibold text-slate-900">{co.title}</h2>
                {co.notes ? <p className="whitespace-pre-wrap text-sm text-slate-700">{co.notes}</p> : <p className="text-sm text-slate-400">No notes.</p>}
              </div>
            )}
          </section>

          <section className="space-y-3">
            <h2 className="px-1 text-sm font-semibold text-slate-500">Items <span className="font-normal text-slate-400">{co.lines.length}</span></h2>
            <ul className="space-y-3">
              {co.lines.map((l) => {
                const qty = Number(l.quantity), price = qty * Number(l.unitPrice), lc = qty * Number(l.unitCost);
                const m = price > 0 ? Math.round(((price - lc) / price) * 1000) / 10 : 0;
                return (
                  <li key={l.id} className={card}>
                    {edit ? (
                      <form key={[l.name, qty, Number(l.unitPrice), Number(l.unitCost)].join("|")} action={updateLineAction} className="space-y-3">
                        <input type="hidden" name="id" value={co.id} /><input type="hidden" name="lineId" value={l.id} />
                        <div className="flex items-start gap-3">
                          <label className="block min-w-0 flex-1"><span className="mb-1 block text-xs font-medium text-slate-500">Item</span>
                            <input name="name" defaultValue={l.name} className={`${field} font-medium`} /></label>
                          <div className="shrink-0 pt-5 text-right">
                            <div className="text-lg font-semibold tabular-nums text-slate-900">{usd(price, 2)}</div>
                            {costs && price > 0 && <div className={`text-xs font-medium ${lc === 0 ? "text-amber-700" : "text-green-700"}`}>{lc === 0 ? "no cost entered" : `${m}% margin`}</div>}
                          </div>
                        </div>
                        <div className={`grid grid-cols-2 gap-3 ${costs ? "md:grid-cols-3" : ""}`}>
                          <Num label="Quantity" name="quantity" value={qty} suffix={UNIT[l.unit]} />
                          <Num label={`Price per ${UNIT[l.unit]}`} name="unitPrice" value={Number(l.unitPrice)} prefix="$" />
                          {costs && <Num label={`Cost per ${UNIT[l.unit]}`} name="unitCost" value={Number(l.unitCost)} prefix="$" disabled={!can(perms, "quotes", "approve")} />}
                        </div>
                        <div className="flex justify-end gap-2">
                          <button className={`${btn} bg-violet-700 text-white`}>Save</button>
                          <button formAction={deleteLineAction} formNoValidate className={`${btn} border border-red-200 text-red-700`}>Remove</button>
                        </div>
                      </form>
                    ) : (
                      <div className="flex items-start gap-3 text-sm">
                        <div className="min-w-0 flex-1">
                          <p><b className="font-semibold text-slate-900">{qty.toLocaleString()} {UNIT[l.unit]}</b> · {l.name}</p>
                          {l.description && <p className="whitespace-pre-wrap text-slate-500">{l.description}</p>}
                          {costs && <p className="text-xs text-slate-500">Cost {usd(lc, 2)}</p>}
                        </div>
                        <span className="font-semibold tabular-nums text-slate-900">{usd(price, 2)}</span>
                      </div>
                    )}
                  </li>
                );
              })}
              {!co.lines.length && <li className="rounded-xl border border-dashed border-slate-300 py-8 text-center text-sm text-slate-500">No items yet. Add what the customer is adding from the price book below.</li>}
            </ul>
            {edit && (
              <div className="space-y-4 rounded-xl bg-slate-50 p-3 sm:p-4">
                <h3 className="font-semibold text-slate-900">Add an item</h3>
                <form action={addLineAction} className="grid grid-cols-2 gap-3 md:grid-cols-[1fr_10rem_auto] md:items-end">
                  <input type="hidden" name="id" value={co.id} />
                  <label className="col-span-2 block min-w-0 md:col-span-1"><span className="mb-1 block text-xs font-medium text-slate-500">From the price book</span>
                    <select name="productId" required defaultValue="" className={field}>
                      <option value="" disabled>Pick an item…</option>
                      {[...sections].map(([sec, ps]) => <optgroup key={sec} label={sec}>{ps.map((p) => <option key={p.id} value={p.id}>{p.name} — {usd(p.price, 2)}/{UNIT[p.unit]}</option>)}</optgroup>)}
                    </select></label>
                  <Num label="Quantity" name="quantity" placeholder="1" />
                  <button className={`${btn} col-span-2 bg-slate-900 py-2.5 text-white md:col-span-1`}>Add item</button>
                </form>
                <details className="border-t border-slate-200 pt-3">
                  <summary className="cursor-pointer py-1 text-sm font-medium text-violet-700">Or add a custom item</summary>
                  <form action={addLineAction} className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4 md:items-end">
                    <input type="hidden" name="id" value={co.id} />
                    <label className="col-span-2 block md:col-span-4"><span className="mb-1 block text-xs font-medium text-slate-500">Description</span>
                      <input name="name" required placeholder="e.g. Extra drip line to new planters" className={field} /></label>
                    <Num label="Quantity" name="quantity" placeholder="1" />
                    <label className="block"><span className="mb-1 block text-xs font-medium text-slate-500">Unit</span>
                      <select name="unit" className={field}>{Object.entries(UNIT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
                    <Num label="Price per unit" name="unitPrice" prefix="$" required />
                    {costs ? <Num label="Cost per unit" name="unitCost" prefix="$" /> : <span className="hidden md:block" />}
                    <button className={`${btn} bg-slate-900 py-2.5 text-white md:col-start-4`}>Add item</button>
                  </form>
                </details>
              </div>
            )}
          </section>
        </div>

        <aside className="space-y-4">
          <section className={`${card} space-y-1.5 text-sm`}>
            <h2 className="mb-2 font-semibold text-slate-900">Total</h2>
            {discount > 0 && <>
              <div className="flex justify-between"><span>Items</span><span className="tabular-nums">{usd(subtotal, 2)}</span></div>
              <div className="flex justify-between text-slate-600"><span>Amount off</span><span className="tabular-nums">−{usd(discount, 2)}</span></div>
            </>}
            <div className="flex justify-between text-base font-semibold"><span>Change order</span><span className="tabular-nums">{usd(total, 2)}</span></div>
            {costs && <>
              <div className="flex justify-between text-slate-600"><span>Cost</span><span className="tabular-nums">{usd(cost, 2)}</span></div>
              <div className={`flex justify-between font-medium ${margin < 0 ? "text-red-600" : "text-green-700"}`}><span>Margin</span><span>{margin}%</span></div>
            </>}
            {co.job && can(perms, "financials") && (
              <div className="mt-2 space-y-1 border-t border-slate-100 pt-2 text-slate-600">
                <div className="flex justify-between"><span>Job before{others.length ? " (incl. earlier change orders)" : ""}</span><span className="tabular-nums">{usd(jobBefore, 2)}</span></div>
                <div className="flex justify-between font-medium text-slate-900"><span>Job with this</span><span className="tabular-nums">{usd(jobBefore + total, 2)}</span></div>
              </div>
            )}
            <p className="pt-1 text-xs text-slate-500">No separate deposit: once signed, it&apos;s added to the job&apos;s invoice and paid with the balance.</p>
          </section>

          {!signed && !isVoid && editor && (
            <section className={`${card} space-y-3 text-sm`}>
              <h2 className="font-semibold text-slate-900">Customer signature</h2>
              {co.sentAt && <p className="text-slate-600">Sent {shortDate(co.sentAt)}{co.viewedAt ? ` · opened ${shortDate(co.viewedAt)}` : ""}</p>}
              <div className="grid gap-2">
                {/* One form per button: the button's own name/value isn't always sent with a server action. */}
                <form action={sendAction} className="grid"><input type="hidden" name="id" value={co.id} /><input type="hidden" name="how" value="present" />
                  <button className={`${btn} bg-violet-700 py-2.5 text-white`}>✍️ Customer signs on this device</button></form>
                {(await emailReady()) && co.customer.email && <form action={sendAction} className="grid"><input type="hidden" name="id" value={co.id} /><input type="hidden" name="how" value="email" />
                  <button className={`${btn} border border-slate-300 text-slate-800`}>Email it to {co.customer.email}</button></form>}
                {!link && <form action={sendAction} className="grid"><input type="hidden" name="id" value={co.id} /><input type="hidden" name="how" value="link" />
                  <button className={`${btn} border border-slate-300 text-slate-800`}>Get a link to text them</button></form>}
              </div>
              {link && <div className="flex flex-wrap items-center gap-2"><CopyLink text={link} className={`${btn} border border-slate-300 text-violet-700`} />
                <a href={link} target="_blank" rel="noreferrer" className="text-violet-700 hover:underline">Open customer page</a></div>}
              {!co.jobId && <p className="text-xs text-amber-800">Link the job first; then it can be sent.</p>}
            </section>
          )}

          {signed && (
            <section className={`${card} space-y-2 text-sm`}>
              <h2 className="font-semibold text-slate-900">Signed</h2>
              <p className="text-slate-700">{co.signerName} · {co.approvedAt?.toLocaleString("en-US", { timeZone: "America/Phoenix", dateStyle: "medium", timeStyle: "short" })}</p>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {co.signature && <img src={co.signature} alt={`Signature of ${co.signerName}`} className="h-20 w-auto rounded border border-slate-200 bg-white" />}
              {link && <a href={link} target="_blank" rel="noreferrer" className="block text-violet-700 hover:underline">Customer&apos;s copy</a>}
              <div className="space-y-1 border-t border-slate-100 pt-2 text-slate-600">
                {!co.appliedAt && <p className="text-amber-800">Link it to a job to add it to the invoice and the work order.</p>}
                {invoice && <p>Added to <Link href={`/invoices/${invoice.id}`} className="text-violet-700 hover:underline">invoice #{invoice.number}</Link> (now {usd(invoice.total, 2)}, {usd(invoice.balance, 2)} due)</p>}
                {can(perms, "purchasing") && co.purchaseOrders.map((po) => (
                  <p key={po.id}><Link href={`/purchase-orders/${po.id}`} className="text-violet-700 hover:underline">PO #{po.number}</Link> {po.vendor?.name ?? "no vendor yet"} · {PO_STATUS[po.status as keyof typeof PO_STATUS] ?? po.status}</p>))}
                {co.appliedAt && can(perms, "purchasing") && !co.purchaseOrders.length && <p className="text-xs">Products go on the job&apos;s purchase orders when they&apos;re built.</p>}
                <p>{co.doneAt ? `✅ Work done ${shortDate(co.doneAt)}${doneBy ? ` by ${doneBy.name}` : ""}` : "⏳ Work not done yet (ticked on the job)"}</p>
              </div>
            </section>
          )}

          {editor && !isVoid && (
            <details className={`${card} text-sm`}>
              <summary className="cursor-pointer font-medium text-slate-700">More</summary>
              <div className="mt-3 space-y-3">
                {["sent", "viewed"].includes(co.status) && (
                  <form action={declineAction} className="space-y-2">
                    <input type="hidden" name="id" value={co.id} />
                    <input name="reason" placeholder="Why? (optional)" className={field} />
                    <button className={`${btn} w-full border border-slate-300 text-slate-700`}>Customer declined</button>
                  </form>
                )}
                {co.status === "draft" && !co.sentAt ? (
                  <form action={deleteDraftAction}><input type="hidden" name="id" value={co.id} />
                    <button className={`${btn} w-full border border-red-200 text-red-700`}>Delete draft</button></form>
                ) : (!signed || canVoidChangeOrders(perms)) && (
                  <form action={voidAction} className="space-y-2">
                    <input type="hidden" name="id" value={co.id} />
                    <input name="reason" required placeholder="Why are you voiding it?" className={field} />
                    <button className={`${btn} w-full border border-red-200 text-red-700`}>Void change order</button>
                    {signed && <p className="text-xs text-slate-500">Takes it back off the invoice and job value, and deletes its draft purchase orders.</p>}
                  </form>
                )}
              </div>
            </details>
          )}
        </aside>
      </div>
    </div>
  );
}
