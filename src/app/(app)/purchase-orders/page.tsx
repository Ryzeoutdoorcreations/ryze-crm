import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { jobScope } from "@/lib/scope";
import { date } from "@/lib/format";
import { PO_STATUS, PO_STYLE } from "@/lib/purchasing";

const TABS = [["open", "To send"], ["sent", "Waiting on delivery"], ["received", "Delivered"], ["all", "All"]] as const;

/** Every purchase order, for the project manager: what still needs sending, and what's on its way. */
export default async function PurchaseOrdersPage({ searchParams }: { searchParams: Promise<{ tab?: string; vendor?: string }> }) {
  const session = await requireAccess("purchasing");
  const { tab = "open", vendor = "" } = await searchParams;
  const base: Prisma.PurchaseOrderWhereInput = { job: { AND: [jobScope(session)] }, ...(vendor ? { vendorId: vendor } : {}) };
  const where: Prisma.PurchaseOrderWhereInput = { ...base, ...(tab === "open" ? { status: "draft" } : tab === "sent" ? { status: "sent" } : tab === "received" ? { status: "received" } : {}) };
  const [pos, counts, vendors, waiting] = await Promise.all([
    db.purchaseOrder.findMany({ where, orderBy: tab === "open" ? [{ neededBy: { sort: "asc", nulls: "last" } }, { number: "asc" }] : { number: "desc" }, take: 200, include: {
      vendor: { select: { name: true } }, _count: { select: { lines: true } },
      job: { select: { id: true, number: true, customer: { select: { displayName: true } }, stage: { select: { name: true } } } } } }),
    db.purchaseOrder.groupBy({ by: ["status"], where: base, _count: true }),
    db.vendor.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    // Jobs in Materials Pending that don't have a PO yet (moved there before vendors were set up, for example).
    db.job.findMany({ where: { stage: { key: "materials_pending" }, purchaseOrders: { none: {} }, AND: [jobScope(session)] }, take: 50,
      select: { id: true, number: true, customer: { select: { displayName: true } } } }),
  ]);
  const n = (s: string) => counts.find((c) => c.status === s)?._count ?? 0;
  const count = { open: n("draft"), sent: n("sent"), received: n("received"), all: counts.reduce((a, c) => a + c._count, 0) };
  const qs = (o: Record<string, string>) => `?${new URLSearchParams(Object.fromEntries(Object.entries({ tab, vendor, ...o }).filter(([, v]) => v)))}`;
  const today = new Date();
  return (
    <div className="space-y-4 max-w-4xl">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-2xl font-bold text-slate-900">Purchase orders</h1>
        <Link href="/settings/vendors" className="text-sm text-violet-700 hover:underline">Vendors &amp; materials →</Link>
      </div>
      {waiting.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <p className="font-medium">In Materials Pending with no purchase order yet:</p>
          <p className="mt-1">{waiting.map((j, i) => <span key={j.id}>{i > 0 && ", "}<Link href={`/jobs/${j.id}#purchase-orders`} className="underline">#{j.number} {j.customer.displayName}</Link></span>)}</p>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {TABS.map(([k, label]) => (
          <Link key={k} href={qs({ tab: k })} className={`rounded-full border px-3 py-1.5 text-sm ${tab === k ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 bg-white"}`}>{label} <span className="opacity-60">{count[k]}</span></Link>))}
        {vendors.length > 0 && (
          <form className="ml-auto"><input type="hidden" name="tab" value={tab} />
            <select name="vendor" defaultValue={vendor} className="rounded-full border border-slate-300 bg-white px-3 py-1.5 text-sm" aria-label="Vendor">
              <option value="">All vendors</option>{vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select>
            <button className="ml-1 rounded-full border border-slate-300 bg-white px-3 py-1.5 text-sm">Go</button></form>
        )}
      </div>
      {pos.length ? (
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">{pos.map((p) => {
          const late = p.status === "draft" && p.neededBy && p.neededBy < today;
          return (
            <li key={p.id}>
              <Link href={`/purchase-orders/${p.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-sm hover:bg-slate-50">
                <span className="font-semibold text-slate-900">PO #{p.number}</span>
                <span className={p.vendor ? "text-slate-800" : "font-medium text-red-700"}>{p.vendor?.name ?? "Pick a vendor"}</span>
                <span className="text-slate-500">Job #{p.job.number} · {p.job.customer.displayName}</span>
                <span className="text-slate-400">{p._count.lines} item{p._count.lines === 1 ? "" : "s"}</span>
                {p.neededBy && <span className={late ? "font-medium text-red-700" : "text-slate-500"}>needed {date(p.neededBy)}</span>}
                <span className={`ml-auto rounded-full px-2.5 py-0.5 text-xs font-medium ${PO_STYLE[p.status]}`}>{PO_STATUS[p.status as keyof typeof PO_STATUS] ?? p.status}</span>
              </Link>
            </li>);
        })}</ul>
      ) : <p className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500">{tab === "open" ? "Nothing to send. POs are drafted when a job moves to Materials Pending." : "None here."}</p>}
    </div>
  );
}
