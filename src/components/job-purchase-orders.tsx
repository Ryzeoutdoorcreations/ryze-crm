import Link from "next/link";
import { db } from "@/lib/db";
import { date, usd } from "@/lib/format";
import { PO_STATUS, PO_STYLE, planPurchaseOrders, poTotal } from "@/lib/purchasing";
import { buildPosAction, newPoAction } from "@/app/(app)/purchase-orders/actions";
import { PoDeliveryButtons } from "@/components/po-delivery-buttons";

const btn = "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700";

/** The job page's Purchase orders card: the job's POs, and the button that drafts them from the work order. */
export async function JobPurchaseOrders({ jobId, canEdit, showCost, stageKey }: { jobId: string; canEdit: boolean; showCost: boolean; stageKey: string | null }) {
  const [pos, vendors] = await Promise.all([
    db.purchaseOrder.findMany({ where: { jobId }, orderBy: { number: "asc" }, include: { vendor: { select: { name: true } }, lines: { select: { quantity: true, unitCost: true } } } }),
    canEdit ? db.vendor.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }) : [],
  ]);
  const live = pos.filter((p) => p.status !== "cancelled");
  const drafts = live.filter((p) => p.status === "draft").length;
  // What the build would pick up, so the PM sees before tapping (and why nothing would be ordered).
  // The pergola's own PO (pergola install pipeline) doesn't count: the rest of the job still needs ordering.
  const main = live.filter((p) => !p.pergolaInstallId);
  const plan = canEdit && !main.length ? await planPurchaseOrders(jobId) : null;
  return (
    <section id="purchase-orders" className="bg-white rounded-xl border border-slate-200 p-5 space-y-3 scroll-mt-20">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="font-semibold text-slate-900">Purchase orders <span className="text-sm font-normal text-slate-400">{live.length}</span></h2>
        {live.length > 0 && <span className="text-sm text-slate-500">{drafts ? `${drafts} to send` : live.every((p) => p.status === "received" || p.status === "will_call") ? "All materials in" : live.some((p) => p.status === "issue") ? "Something's short" : "All sent"}</span>}
        <Link href="/purchase-orders" className="ml-auto text-sm text-violet-700 hover:underline">All POs →</Link>
      </div>
      {!main.length && (
        <p className="text-sm text-slate-600">{stageKey === "materials_pending" ? "This job is in Materials Pending." : "When this job moves to Materials Pending, its purchase orders are drafted automatically."}{" "}
          The CRM reads the work order&apos;s products and quantities and adds base materials from the square footage, one PO per vendor.</p>
      )}
      {pos.length > 0 && (
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-100">{pos.map((p) => (
          <li key={p.id}>
            <Link href={`/purchase-orders/${p.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-3 text-sm hover:bg-slate-50">
              <span className="font-semibold text-slate-900">PO #{p.number}</span>
              <span className={p.vendor ? "text-slate-700" : "text-red-700 font-medium"}>{p.vendor?.name ?? "Pick a vendor"}</span>
              {p.pergolaInstallId && <span className="rounded bg-cyan-100 px-1.5 py-0.5 text-xs font-medium text-cyan-800">Pergola</span>}
              <span className="text-slate-500">{p.lines.length} item{p.lines.length === 1 ? "" : "s"}</span>
              {p.neededBy && <span className="text-slate-500">needed {date(p.neededBy)}</span>}
              {showCost && poTotal(p.lines) > 0 && <span className="tabular-nums text-slate-500">{usd(poTotal(p.lines), 2)}</span>}
              <span className={`ml-auto rounded-full px-2.5 py-0.5 text-xs font-medium ${PO_STYLE[p.status]}`}>{PO_STATUS[p.status as keyof typeof PO_STATUS] ?? p.status}</span>
            </Link>
            {p.deliveryNote && <p className={`px-3 pb-2 -mt-1 text-xs ${p.status === "issue" ? "text-red-700 font-medium" : "text-slate-500"}`}>{p.deliveryNote}</p>}
            {canEdit && (p.status === "sent" || p.status === "issue") && <PoDeliveryButtons id={p.id} status={p.status} />}
          </li>))}</ul>
      )}
      {plan && (plan.drafts.length > 0 ? (
        <p className="text-xs text-slate-500">Ready to draft: {plan.drafts.map((d) => `${d.lines.length} item${d.lines.length === 1 ? "" : "s"} for ${d.vendorId ? vendors.find((v) => v.id === d.vendorId)?.name ?? "a vendor" : "no vendor yet"}`).join(", ")}.
          {plan.notOrdered.length > 0 && ` Not ordered (set to Don't order in the price book, or not in it): ${plan.notOrdered.map((l) => l.name).join(", ")}.`}</p>
      ) : (
        <p className="rounded-md bg-amber-50 border border-amber-200 px-3 py-2 text-sm text-amber-900">Nothing on this work order is set to be ordered yet. Switch products to &quot;Order on purchase orders&quot; in{" "}
          <Link href="/settings/vendors/products" className="underline">Settings &gt; Vendors &amp; materials</Link>, or start a blank PO.</p>
      ))}
      {canEdit && (
        <div className="flex flex-wrap items-center gap-2">
          <form action={buildPosAction}>
            <input type="hidden" name="jobId" value={jobId} />
            <button className="rounded-lg bg-violet-700 px-4 py-2 text-sm font-medium text-white">{drafts || live.length ? "Rebuild drafts" : "Build purchase orders"}</button>
          </form>
          <form action={newPoAction} className="flex items-center gap-2">
            <input type="hidden" name="jobId" value={jobId} />
            <select name="vendorId" className="rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm" aria-label="Vendor">
              <option value="">Vendor later</option>{vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select>
            <button className={btn}>+ Blank PO</button>
          </form>
          {drafts > 0 && <span className="w-full text-xs text-slate-500">Rebuild replaces the drafts with a fresh count from the work order. POs already sent stay as they are.</span>}
        </div>
      )}
    </section>
  );
}
