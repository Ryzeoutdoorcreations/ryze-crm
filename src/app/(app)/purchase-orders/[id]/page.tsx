import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { can, canSeeCosts } from "@/lib/permissions";
import { assertCustomer } from "@/lib/scope";
import { date } from "@/lib/format";
import { ORDER_UNITS, PO_STATUS, PO_STYLE, jobWorkLines, poEmail, poToken } from "@/lib/purchasing";
import { PoDocument } from "@/components/po-document";
import { PrintButton } from "@/components/print-button";
import { CopyLink } from "@/components/copy-link";
import { SendPoButton } from "@/components/send-po-button";
import { PoPdfShare } from "@/components/po-pdf-share";
import { deletePoAction, savePoAction, setPoStatusAction } from "../actions";

const input = "rounded-md border border-slate-300 px-2 py-2 text-base sm:text-sm";
const btn = "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700";
const ymd = (d: Date | null) => (d ? d.toLocaleDateString("en-CA", { timeZone: "America/Phoenix" }) : "");

export default async function PurchaseOrderPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const session = await requireAccess("purchasing");
  const { perms } = session;
  const { id } = await params;
  const sp = await searchParams;
  const po = await db.purchaseOrder.findUnique({ where: { id }, include: {
    vendor: true, lines: { orderBy: { order: "asc" } },
    job: { select: { id: true, number: true, title: true, customerId: true, customer: { select: { displayName: true } }, stage: { select: { name: true } } } },
    pergolaInstall: { select: { id: true, number: true, customerId: true, customer: { select: { displayName: true } } } } } });
  if (!po) notFound();
  await assertCustomer(session, po.job?.customerId ?? po.pergolaInstall?.customerId);
  const editable = can(perms, "purchasing", "edit") && (po.status === "draft" || po.status === "sent");
  const showCost = canSeeCosts(perms);
  const [vendors, work, token] = await Promise.all([
    editable ? db.vendor.findMany({ where: { OR: [{ active: true }, { id: po.vendorId ?? "" }] }, orderBy: { name: "asc" }, select: { id: true, name: true, email: true } }) : [],
    editable && po.jobId ? jobWorkLines(po.jobId) : [],
    po.status === "draft" ? null : poToken(po.id),
  ]);
  const site = process.env.URL ?? "https://ryzecrm.netlify.app";
  const units = (u: string) => [...new Set([u, ...ORDER_UNITS])];

  return (
    <div className="space-y-4 max-w-4xl">
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <p className="mr-auto text-sm text-slate-500">
          {po.job ? <><Link href={`/jobs/${po.job.id}#purchase-orders`} className="text-violet-700 hover:underline">← Job #{po.job.number} · {po.job.customer.displayName}</Link>
            {po.job.stage && ` · ${po.job.stage.name}`}</>
            : po.pergolaInstall && <Link href={`/pergolas/${po.pergolaInstall.id}`} className="text-violet-700 hover:underline">← Pergola install #{po.pergolaInstall.number} · {po.pergolaInstall.customer.displayName}</Link>}
          {po.job && po.pergolaInstall && <> · <Link href={`/pergolas/${po.pergolaInstall.id}`} className="text-violet-700 hover:underline">Pergola install #{po.pergolaInstall.number}</Link></>}</p>
        <span className={`rounded-full px-3 py-1 text-xs font-medium ${PO_STYLE[po.status]}`}>{PO_STATUS[po.status as keyof typeof PO_STATUS] ?? po.status}{po.sentAt ? ` ${date(po.sentAt)}` : ""}</span>
        {po.deliveryNote && <span className={`text-sm ${po.status === "issue" ? "text-red-700 font-medium" : "text-slate-600"}`}>{po.deliveryNote}</span>}
        {token && <CopyLink text={`${site}/po/${token}`} label="Copy vendor link" className={btn} />}
        <a href={`/purchase-orders/${po.id}/pdf`} target="_blank" rel="noreferrer" className={btn}>Open PDF</a>
        <PrintButton label="Print" className={btn} />
      </div>
      {sp.ok && <p className="rounded-md bg-green-50 border border-green-200 px-4 py-2 text-sm text-green-900 print:hidden">{sp.ok}</p>}
      {sp.error && <p className="rounded-md bg-red-50 border border-red-200 px-4 py-2 text-sm text-red-800 print:hidden">{sp.error}</p>}

      {editable && (
        <form action={savePoAction} className="bg-white rounded-xl border border-slate-200 p-4 space-y-4 print:hidden">
          <input type="hidden" name="id" value={po.id} />
          <div className="flex flex-wrap items-baseline gap-3">
            <h1 className="text-xl font-bold text-slate-900">PO #{po.number}</h1>
            {po.status === "sent" && <span className="text-sm text-amber-800">Already sent. If you change it, send it again so the vendor has the new version.</span>}
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="text-xs text-slate-600">Vendor
              <select name="vendorId" defaultValue={po.vendorId ?? ""} className={`${input} block w-full`}>
                <option value="">Pick a vendor</option>{vendors.map((v) => <option key={v.id} value={v.id}>{v.name}{v.email ? "" : " (no email)"}</option>)}</select>
              {!vendors.length && <Link href="/settings/vendors" className="text-violet-700 underline">Add vendors</Link>}</label>
            <label className="text-xs text-slate-600">Needed by<input type="date" name="neededBy" defaultValue={ymd(po.neededBy)} className={`${input} block w-full`} /></label>
            <label className="text-xs text-slate-600">Deliver to<input name="deliverTo" defaultValue={po.deliverTo ?? ""} className={`${input} block w-full`} /></label>
          </div>

          <div className="space-y-2">
            <h2 className="text-sm font-semibold text-slate-900">Items</h2>
            {po.lines.map((l) => (
              <div key={l.id} className="rounded-lg border border-slate-200 p-3 space-y-2">
                <div className="flex flex-wrap items-end gap-2">
                  <label className="text-xs text-slate-600">Qty<input name={`qty_${l.id}`} inputMode="decimal" defaultValue={Number(l.quantity)} className={`${input} block w-24`} /></label>
                  <label className="text-xs text-slate-600">Unit<select name={`unit_${l.id}`} defaultValue={l.unit} className={`${input} block`}>{units(l.unit).map((u) => <option key={u}>{u}</option>)}</select></label>
                  <label className="text-xs text-slate-600 grow min-w-48">Item<input name={`name_${l.id}`} defaultValue={l.name} className={`${input} block w-full`} /></label>
                  {showCost && <label className="text-xs text-slate-600">Cost each $<input name={`cost_${l.id}`} inputMode="decimal" defaultValue={Number(l.unitCost) ? Number(l.unitCost).toFixed(2) : ""} className={`${input} block w-24`} /></label>}
                  <label className="flex items-center gap-1.5 py-2 text-sm text-red-700"><input type="checkbox" name={`remove_${l.id}`} className="h-5 w-5" /> Remove</label>
                </div>
                <input name={`note_${l.id}`} defaultValue={l.note ?? ""} placeholder="Note for the vendor (color, size…)" className={`${input} w-full text-slate-600`} aria-label="Note" />
                {l.source === "material" && <p className="text-xs text-slate-400">Base material worked out from the job&apos;s size</p>}
              </div>))}
            {!po.lines.length && <p className="text-sm text-slate-500">No items yet. Add one below.</p>}
          </div>

          <div className="rounded-lg border border-violet-200 bg-violet-50/40 p-3 space-y-2">
            <p className="text-sm font-medium text-violet-900">+ Add an item</p>
            {work.length > 0 && (
              <label className="block text-xs text-slate-600">From the work order
                <select name="fromWork" defaultValue="" className={`${input} block w-full`}>
                  <option value="">Choose…</option>
                  {work.map((w) => <option key={w.id} value={`${w.name}|${w.quantity}|${w.unit}`}>{w.quantity.toLocaleString()} {w.unit} · {w.name}</option>)}</select></label>
            )}
            <div className="flex flex-wrap items-end gap-2">
              <label className="text-xs text-slate-600">Qty<input name="newQty" inputMode="decimal" className={`${input} block w-24`} /></label>
              <label className="text-xs text-slate-600">Unit<select name="newUnit" defaultValue="" className={`${input} block`}><option value="">{work.length ? "Same" : "ea"}</option>{ORDER_UNITS.map((u) => <option key={u}>{u}</option>)}</select></label>
              <label className="text-xs text-slate-600 grow min-w-48">Or type an item<input name="newName" className={`${input} block w-full`} placeholder="e.g. Weed barrier fabric" /></label>
              {showCost && <label className="text-xs text-slate-600">Cost each $<input name="newCost" inputMode="decimal" className={`${input} block w-24`} /></label>}
            </div>
          </div>

          <label className="block text-xs text-slate-600">Notes for the vendor<textarea name="notes" rows={2} defaultValue={po.notes ?? ""} className={`${input} block w-full`} placeholder="Gate code, call before delivery, leave on driveway…" /></label>
          <div className="flex flex-wrap items-start gap-2">
            <button className="rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white">Save</button>
          </div>
        </form>
      )}

      {can(perms, "purchasing", "edit") && (
        <div className="flex flex-wrap items-start gap-2 print:hidden">
          {(po.status === "draft" || po.status === "sent") && (
            <SendPoButton id={po.id} label={po.status === "draft" ? `Email PDF to ${po.vendor?.name ?? "vendor"}` : "Email it again"}
              className="rounded-lg bg-violet-700 px-5 py-2.5 text-sm font-medium text-white disabled:opacity-60" />
          )}
          <PoPdfShare id={po.id} version={po.updatedAt.toISOString()} className={btn}
            filename={`Ryze-PO-${po.number}${po.vendor ? `-${po.vendor.name.replace(/[^A-Za-z0-9]+/g, "-")}` : ""}.pdf`}
            text={poEmail(po, "").body} />
          {po.status === "draft" && po.lines.length > 0 && <StatusButton id={po.id} status="sent" label="Mark as sent" />}
          {(po.status === "sent" || po.status === "issue") && <StatusButton id={po.id} status="received" label="Mark delivered" primary />}
          {(po.status === "sent" || po.status === "issue") && <StatusButton id={po.id} status="will_call" label="Ready for will call" />}
          {(po.status === "sent" || po.status === "issue") && (
            <details className="rounded-lg border border-red-200 bg-red-50/50 px-3 py-2">
              <summary className="cursor-pointer text-sm font-medium text-red-800">{po.status === "issue" ? "Update what's short" : "Short / damaged"}</summary>
              <form action={setPoStatusAction} className="mt-2 flex flex-wrap gap-2">
                <input type="hidden" name="id" value={po.id} /><input type="hidden" name="status" value="issue" />
                <input name="deliveryNote" required defaultValue={po.deliveryNote ?? ""} placeholder="e.g. 3 pallets of pavers short, 1 roll torn" className="min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-2 py-1.5 text-base sm:text-sm" />
                <button className="rounded-md bg-red-700 px-3 py-1.5 text-sm font-medium text-white">Save</button>
              </form>
            </details>
          )}
          {po.status === "sent" && <StatusButton id={po.id} status="draft" label="Back to draft" />}
          {(po.status === "received" || po.status === "will_call" || po.status === "cancelled") && <StatusButton id={po.id} status={po.sentAt ? "sent" : "draft"} label="Reopen" />}
          {po.status === "sent" && <StatusButton id={po.id} status="cancelled" label="Cancel PO" />}
          {po.status === "draft" && (
            <form action={deletePoAction}><input type="hidden" name="id" value={po.id} />
              <button className="rounded-lg px-3 py-2.5 text-sm text-red-700 hover:underline">Delete draft</button></form>
          )}
        </div>
      )}
      {editable && po.status === "draft" && <p className="text-xs text-slate-500 print:hidden">Save your changes first. &quot;Email PDF&quot; sends the order straight from RyzeOS to {po.vendor?.email ?? "the vendor's email (add it in Settings › Vendors & materials)"} with the PDF attached, and marks the PO sent. Vendor replies go to the office email. &quot;Save or share PDF&quot; is there if you&apos;d rather text it or save it.</p>}

      <PoDocument po={po} showCost={showCost} />
    </div>
  );
}

function StatusButton({ id, status, label, primary }: { id: string; status: string; label: string; primary?: boolean }) {
  return (
    <form action={setPoStatusAction}>
      <input type="hidden" name="id" value={id} /><input type="hidden" name="status" value={status} />
      <button className={primary ? "rounded-lg bg-green-700 px-5 py-2.5 text-sm font-medium text-white" : btn}>{label}</button>
    </form>
  );
}
