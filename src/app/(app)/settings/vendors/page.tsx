import Link from "next/link";
import { db } from "@/lib/db";
import { ORDER_UNITS, PER_UNITS, ROUNDING } from "@/lib/purchasing";
import { requireVendorAdmin } from "./access";
import { removeMaterialAction, saveMaterialAction, saveVendorAction } from "./actions";

const input = "rounded-md border border-slate-300 px-3 py-2 text-base sm:text-sm";
const fmt = (n: unknown) => Number(n).toLocaleString("en-US", { maximumFractionDigits: 3 });

type Vendor = { id: string; name: string; contactName: string | null; email: string | null; phone: string | null; supplies: string | null; notes: string | null; active: boolean };
type Material = { id: string; name: string; matchText: string; amount: unknown; orderUnit: string; perQty: unknown; perUnit: string; wastePercent: unknown;
  unitCost: unknown; rounding: string; variants: string | null; vendorId: string | null; active: boolean };

/** Settings > Vendors & materials: who Ryze buys from, and the base materials worked out from each job's size. */
export default async function VendorsPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requireVendorAdmin();
  const sp = await searchParams;
  const [vendors, materials, unpicked] = await Promise.all([
    db.vendor.findMany({ orderBy: [{ active: "desc" }, { name: "asc" }] }),
    db.baseMaterial.findMany({ orderBy: [{ order: "asc" }, { name: "asc" }] }),
    db.product.count({ where: { active: true, onPo: true, vendorId: null } }),
  ]);
  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Vendors &amp; materials</h1>
        <p className="mt-1 text-sm text-slate-600">When a job moves to <b>Materials Pending</b>, the CRM drafts one <Link href="/purchase-orders" className="text-violet-700 underline">purchase order</Link> per vendor:
          each work order product goes to the vendor that supplies it, and the base materials below are added from the job&apos;s square feet.</p>
      </div>
      {sp.ok && <p className="rounded-md bg-green-50 border border-green-200 px-4 py-2 text-sm text-green-900">{sp.ok}</p>}
      {sp.error && <p className="rounded-md bg-red-50 border border-red-200 px-4 py-2 text-sm text-red-800">{sp.error}</p>}

      <Link href="/settings/vendors/products" className="flex items-center gap-3 rounded-xl border border-violet-200 bg-violet-50 p-4 hover:border-violet-400">
        <span className="text-2xl">📦</span>
        <span className="flex-1"><b className="block text-violet-900">What goes on purchase orders, and from which vendor</b>
          <span className="text-sm text-slate-600">{unpicked ? `${unpicked} ordered product${unpicked === 1 ? "" : "s"} still without a vendor.` : "Every ordered product has a vendor."} This is the most reliable way to send items to the right vendor.</span></span>
        <span className="text-violet-700">→</span>
      </Link>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-slate-900">Vendors</h2>
        <p className="text-sm text-slate-600"><b>Supplies</b> are the backup for items that aren&apos;t in the price book or are left on Automatic: words from the work order line or its section, separated by commas. A line with any of them goes on that vendor&apos;s PO.
          Put a minus in front to skip lines, e.g. <i>turf, -removal</i> orders turf but not &quot;Turf removal&quot;.</p>
        {vendors.map((v) => <VendorForm key={v.id} v={v} />)}
        <details className="rounded-xl border border-violet-200 bg-violet-50/40 p-4" open={!vendors.length}>
          <summary className="cursor-pointer font-medium text-violet-800">+ Add a vendor</summary>
          <div className="mt-3"><VendorForm /></div>
        </details>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-slate-900">Base materials</h2>
        <p className="text-sm text-slate-600">Materials the install needs that aren&apos;t on the quote. For each one: how much to order for every so many sq ft (or lin ft) of matching work order items.
          Use <i>&amp;</i> when a line needs two words, e.g. <i>turf &amp; install</i> counts &quot;Artificial Turf Installation&quot; but not the turf itself.</p>
        {materials.map((m) => <MaterialForm key={m.id} m={m} vendors={vendors} />)}
        <details className="rounded-xl border border-violet-200 bg-violet-50/40 p-4" open={!materials.length}>
          <summary className="cursor-pointer font-medium text-violet-800">+ Add a base material</summary>
          <div className="mt-3"><MaterialForm vendors={vendors} /></div>
        </details>
      </section>
    </div>
  );
}

function VendorForm({ v }: { v?: Vendor }) {
  return (
    <form action={saveVendorAction} className={`space-y-2 ${v ? `rounded-xl border bg-white p-4 ${v.active ? "border-slate-200" : "border-slate-200 opacity-60"}` : ""}`}>
      {v && <input type="hidden" name="id" value={v.id} />}
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="text-xs text-slate-600">Vendor<input name="name" defaultValue={v?.name} required className={`${input} block w-full font-semibold`} /></label>
        <label className="text-xs text-slate-600">Contact name<input name="contactName" defaultValue={v?.contactName ?? ""} className={`${input} block w-full`} /></label>
        <label className="text-xs text-slate-600">Email (POs are sent here)<input name="email" type="email" defaultValue={v?.email ?? ""} className={`${input} block w-full`} /></label>
        <label className="text-xs text-slate-600">Phone<input name="phone" type="tel" defaultValue={v?.phone ?? ""} className={`${input} block w-full`} /></label>
      </div>
      <label className="block text-xs text-slate-600">Supplies<input name="supplies" defaultValue={v?.supplies ?? ""} placeholder="turf, putting green, -removal" className={`${input} block w-full`} /></label>
      <label className="block text-xs text-slate-600">Notes (account #, pickup hours…)<input name="notes" defaultValue={v?.notes ?? ""} className={`${input} block w-full`} /></label>
      <div className="flex flex-wrap items-center gap-3">
        <button className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white">{v ? "Save" : "Add vendor"}</button>
        {v && <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" name="active" defaultChecked={v.active} className="h-5 w-5" /> Active</label>}
        {v && !v.email && <span className="text-xs text-amber-700">Add an email so POs can be sent.</span>}
      </div>
    </form>
  );
}

function MaterialForm({ m, vendors }: { m?: Material; vendors: Vendor[] }) {
  return (
    <div className={m ? `rounded-xl border bg-white p-4 ${m.active ? "border-slate-200" : "border-slate-200 opacity-60"}` : ""}>
      <form action={saveMaterialAction} className="space-y-2">
        {m && <input type="hidden" name="id" value={m.id} />}
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="text-xs text-slate-600">Material<input name="name" defaultValue={m?.name} required className={`${input} block w-full font-semibold`} placeholder="1/4 minus (base)" /></label>
          <label className="text-xs text-slate-600">Vendor<select name="vendorId" defaultValue={m?.vendorId ?? ""} className={`${input} block w-full`}>
            <option value="">Pick on each PO</option>{vendors.filter((v) => v.active || v.id === m?.vendorId).map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></label>
        </div>
        <div className="flex flex-wrap items-end gap-2 text-sm">
          <label className="text-xs text-slate-600">Order<input name="amount" inputMode="decimal" defaultValue={m ? fmt(m.amount) : "1"} className={`${input} block w-20`} /></label>
          <label className="text-xs text-slate-600">&nbsp;<select name="orderUnit" defaultValue={m?.orderUnit ?? "ton"} className={`${input} block`}>{[...new Set([m?.orderUnit ?? "ton", ...ORDER_UNITS])].map((u) => <option key={u}>{u}</option>)}</select></label>
          <span className="pb-2 text-slate-600">for every</span>
          <label className="text-xs text-slate-600">&nbsp;<input name="perQty" inputMode="decimal" defaultValue={m ? fmt(m.perQty) : "100"} className={`${input} block w-24`} /></label>
          <label className="text-xs text-slate-600">&nbsp;<select name="perUnit" defaultValue={m?.perUnit ?? "sq ft"} className={`${input} block`}>{PER_UNITS.map((u) => <option key={u}>{u}</option>)}</select></label>
          <span className="pb-2 text-slate-600">of</span>
          <label className="text-xs text-slate-600 grow min-w-48">Work order items with these words<input name="matchText" defaultValue={m?.matchText ?? "turf, paver, -remov, -demo, -infill, -sand"} className={`${input} block w-full`} /></label>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-xs text-slate-600">Waste %<input name="wastePercent" inputMode="decimal" defaultValue={m ? fmt(m.wastePercent) : "0"} className={`${input} block w-20`} /></label>
          <label className="text-xs text-slate-600">Rounding<select name="rounding" defaultValue={m?.rounding ?? "up"} className={`${input} block`}>
            {Object.entries(ROUNDING).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label className="text-xs text-slate-600">Cost each $ (optional)<input name="unitCost" inputMode="decimal" defaultValue={m && Number(m.unitCost) ? Number(m.unitCost).toFixed(2) : ""} className={`${input} block w-24`} /></label>
        </div>
        <label className="block text-xs text-slate-600">Kinds, picked from what the work order says (optional, one per line: <i>word = name to order</i>)
          <textarea name="variants" rows={2} defaultValue={m?.variants ?? ""} placeholder={"cool = Cooling tech infill sand\nsilica = Silica sand infill"} className={`${input} block w-full font-mono`} /></label>
        <div className="flex flex-wrap items-center gap-3">
          <button className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white">{m ? "Save" : "Add material"}</button>
          {m && <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" name="active" defaultChecked={m.active} className="h-5 w-5" /> Active</label>}
        </div>
      </form>
      {m && <form action={removeMaterialAction} className="mt-2"><input type="hidden" name="id" value={m.id} /><button className="text-xs text-red-700 hover:underline">Remove this material</button></form>}
    </div>
  );
}
