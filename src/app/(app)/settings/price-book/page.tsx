import Link from "next/link";
import { PoFormula } from "@/components/po-formula";
import { allServices } from "@/lib/install-rates";
import { db } from "@/lib/db";
import { usd } from "@/lib/format";
import { arcsiteReady } from "@/lib/arcsite";
import { can } from "@/lib/permissions";
import { deleteAllProductsAction, deleteProductAction, importArcsiteAction, importProductFileAction, requirePriceBookAdmin, saveProductAction } from "./actions";

export const dynamic = "force-dynamic";
const UNIT: Record<string, string> = { EACH: "each", SQFT: "sq ft", LINFT: "lin ft", HOUR: "hour" };
const input = "rounded-md border border-slate-300 px-2 py-1.5 text-sm";

function ProductForm({ p, sections, groups, q, looks, vendors, services, labor }: { p?: Awaited<ReturnType<typeof load>>[number]; sections: string[]; groups: string[]; q: string; looks: { id: string; name: string }[]; vendors: { id: string; name: string }[]; services: string[]; labor?: string }) {
  return (
    <form action={saveProductAction} className="grid gap-3 sm:grid-cols-6">
      {p && <input type="hidden" name="id" value={p.id} />}
      <input type="hidden" name="q" value={q} />
      <PoFormula onPo={p ? p.onPo : true} vendorId={p?.vendorId ?? null} vendors={vendors} unit={p?.unit} poUnit={p?.poUnit ?? null} poPer={p?.poPer ? Number(p.poPer) : null}
        poOp={p?.poOp ?? "divide"} poRounding={p?.poRounding ?? "up"} quoteUnit={UNIT[p?.unit ?? "SQFT"] === "each" ? "ea" : UNIT[p?.unit ?? "SQFT"] ?? "units"} />
      {services.length > 0 && (
        <fieldset className="min-w-0 sm:col-span-6 flex flex-wrap items-center gap-3 rounded-xl border-2 border-sky-200 bg-sky-50/50 p-3"><input type="hidden" name="hasLabor" value="1" />
          <legend className="px-1 text-sm font-semibold text-slate-900">Install labor</legend>
          <label className="flex min-w-0 grow items-center gap-2 text-sm text-slate-700">Paid to the sub as
            <select name="laborService" defaultValue={labor ?? ""} className="min-w-0 grow rounded-md border border-slate-300 bg-white px-2 py-2 text-base sm:text-sm">
              <option value="">Automatic (by the rate sheet&apos;s match words)</option>{[...new Set([...(labor ? [labor] : []), ...services])].map((x) => <option key={x} value={x}>{x}</option>)}</select></label>
          <span className="w-full text-xs text-slate-500">The service on the <a href="/settings/crews/rates" className="text-violet-700 underline">install rate sheets</a> this item is paid at. Sub pay and deductions use that sheet&apos;s rate (and size tier) for it.</span>
        </fieldset>
      )}
      <label className="text-xs text-slate-600 sm:col-span-3">Name<input name="name" required defaultValue={p?.name} className={`${input} block w-full`} /></label>
      <label className="text-xs text-slate-600">ArcSite SKU<input name="sku" defaultValue={p?.sku ?? ""} className={`${input} block w-full`} /></label>
      <label className="text-xs text-slate-600">Type<select name="category" defaultValue={p?.category ?? "product"} className={`${input} block w-full`}><option value="product">Product</option><option value="service">Service</option></select></label>
      <label className="text-xs text-slate-600">Unit<select name="unit" defaultValue={p?.unit ?? "EACH"} className={`${input} block w-full`}>{Object.entries(UNIT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      <label className="text-xs text-slate-600">Price<input name="price" type="number" step="0.01" defaultValue={p ? Number(p.price) : ""} className={`${input} block w-full`} /></label>
      <label className="text-xs text-slate-600">Material cost<input name="materialCost" type="number" step="0.01" defaultValue={p ? Number(p.materialCost) : ""} className={`${input} block w-full`} /></label>
      <label className="text-xs text-slate-600">Labor cost<input name="laborCost" type="number" step="0.01" defaultValue={p ? Number(p.laborCost) : ""} className={`${input} block w-full`} /></label>
      <label className="text-xs text-slate-600 sm:col-span-2">Proposal section<input name="section" list="pb-sections" defaultValue={p?.section ?? ""} placeholder="e.g. Turf, Demolition" className={`${input} block w-full`} /></label>
      <label className="text-xs text-slate-600">Choice group<input name="choiceGroup" list="pb-groups" defaultValue={p?.choiceGroup ?? ""} placeholder="e.g. Turf type" className={`${input} block w-full`} /></label>
      <label className="text-xs text-slate-600 sm:col-span-6">What the customer sees (description on the proposal)
        <textarea name="description" rows={2} defaultValue={p?.description ?? ""} className={`${input} block w-full`} /></label>
      {looks.length > 0 && (
        <fieldset className="min-w-0 sm:col-span-6 text-xs text-slate-600"><input type="hidden" name="hasLooks" value="1" />
          <legend>Customer picks on the proposal (<a href="/settings/selections" className="text-violet-700 underline">Colors &amp; materials</a>)</legend>
          <div className="mt-1 flex flex-wrap gap-3">{looks.map((g) => (
            <label key={g.id} className="flex items-center gap-1"><input type="checkbox" name="look" value={g.id} defaultChecked={p?.selectionGroups.some((x) => x.id === g.id)} /> {g.name}</label>))}</div>
        </fieldset>
      )}
      <div className="flex flex-wrap items-end gap-3 sm:col-span-6">
        {p?.imageMime && <img src={`/settings/price-book/photo/${p.id}?v=${p.updatedAt.getTime()}`} alt="" className="h-16 w-16 rounded-lg object-cover" />}
        <label className="text-xs text-slate-600">{p?.imageMime ? "Replace photo" : "Photo"}<input name="photo" type="file" accept="image/*" className="block max-w-full text-sm" /></label>
        {p?.imageMime && <label className="flex items-center gap-1 text-xs text-slate-600"><input type="checkbox" name="removePhoto" /> remove photo</label>}
        {p && <label className="flex items-center gap-1 text-xs text-slate-600"><input type="checkbox" name="active" defaultChecked={p.active} /> active</label>}
        <button className="ml-auto rounded-md bg-violet-700 px-4 py-1.5 text-sm font-medium text-white">{p ? "Save" : "Add item"}</button>
      </div>
      {/* Drawing swatch: the pattern this item fills shapes with on site drawings (like ArcSite's product swatches) */}
      <div className="flex flex-wrap items-end gap-3 rounded-lg bg-slate-50 p-2 sm:col-span-6"><input type="hidden" name="hasSwatch" value="1" />
        {p?.swatchMime && <span className="h-16 w-16 rounded-lg border border-slate-200" style={{ backgroundImage: `url(/settings/price-book/swatch/${p.id}?v=${p.updatedAt.getTime()})`, backgroundSize: "32px 32px" }} title="How it repeats on the drawing" />}
        <label className="text-xs text-slate-600">{p?.swatchMime ? "Replace drawing swatch" : "Drawing swatch (a top-down picture, e.g. of the turf or pavers)"}<input name="swatch" type="file" accept="image/*" className="block max-w-full text-sm" /></label>
        <label className="text-xs text-slate-600">One picture covers (ft)<input name="swatchFt" type="number" step="any" min={0.5} max={200} placeholder="4" defaultValue={p?.swatchFt != null ? Number(p.swatchFt) : ""} className={`${input} block w-24`} /></label>
        {p?.swatchMime && <label className="flex items-center gap-1 text-xs text-slate-600"><input type="checkbox" name="removeSwatch" /> remove swatch</label>}
      </div>
      <datalist id="pb-sections">{sections.map((x) => <option key={x} value={x} />)}</datalist>
      <datalist id="pb-groups">{groups.map((x) => <option key={x} value={x} />)}</datalist>
    </form>
  );
}

const load = (q: string, show: string) => db.product.findMany({
  where: { ...(show === "inactive" ? { active: false } : show === "all" ? {} : { active: true }),
    ...(q ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { sku: { contains: q, mode: "insensitive" } }, { section: { contains: q, mode: "insensitive" } }] } : {}) },
  orderBy: [{ section: "asc" }, { name: "asc" }],
  select: { id: true, name: true, sku: true, category: true, unit: true, price: true, materialCost: true, laborCost: true, section: true, choiceGroup: true, description: true, imageMime: true, swatchMime: true, swatchFt: true, active: true, updatedAt: true, arcsiteProductId: true, onPo: true, vendorId: true, vendor: { select: { name: true } }, poUnit: true, poPer: true, poOp: true, poRounding: true, selectionGroups: { select: { id: true, name: true } } } });

export default async function PriceBookPage({ searchParams }: { searchParams: Promise<{ q?: string; show?: string; ok?: string; error?: string; edit?: string }> }) {
  const { perms } = await requirePriceBookAdmin();
  const canDelete = can(perms, "settings", "delete") || can(perms, "quotes", "delete");
  const sp = await searchParams;
  const q = (sp.q ?? "").trim(), show = sp.show ?? "active";
  // Only the item being edited gets its full form. Rendering a form (with every vendor, service and
  // section option) for every item made this page megabytes of HTML and slow to open on a phone.
  const editing = sp.edit ?? "";
  const hrefFor = (id: string, open: boolean) => `/settings/price-book?${new URLSearchParams({ ...(q ? { q } : {}), ...(show !== "active" ? { show } : {}), ...(open ? { edit: id } : {}) })}`;
  const [items, meta, looks, vendors] = await Promise.all([load(q, show), db.product.findMany({ select: { section: true, choiceGroup: true } }), db.selectionGroup.findMany({ orderBy: [{ order: "asc" }, { name: "asc" }], select: { id: true, name: true } }),
    db.vendor.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } })]);
  const [services, linkRows] = await Promise.all([allServices(), db.serviceLink.findMany({ where: { productId: { in: items.map((i) => i.id) } }, select: { productId: true, service: true } })]);
  const laborOf = new Map(linkRows.map((r) => [r.productId!, r.service]));
  const sections = [...new Set(meta.map((m) => m.section).filter(Boolean))] as string[];
  const groups = [...new Set(meta.map((m) => m.choiceGroup).filter(Boolean))] as string[];
  const bySection = new Map<string, typeof items>();
  for (const p of items) bySection.set(p.section ?? "No section", [...(bySection.get(p.section ?? "No section") ?? []), p]);
  return (
    <div className="space-y-5 max-w-5xl">
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex-1"><h1 className="text-2xl font-bold text-slate-900">Price book</h1>
          <p className="text-sm text-slate-600">Items here fill in quotes. Give an item its <b>ArcSite SKU</b> and every ArcSite design that uses it gets this photo, description, section and cost. Items in the same <b>choice group</b> are offered to the customer as alternatives (e.g. different turf types).</p></div>
        {arcsiteReady() && <form action={importArcsiteAction}><button className="rounded-md border border-slate-300 px-3 py-1.5 text-sm">Import products from ArcSite</button></form>}
      </div>
      {sp.ok && <p className="rounded-md bg-green-50 border border-green-200 px-4 py-2 text-sm text-green-900">{sp.ok}</p>}
      {sp.error && <p className="rounded-md bg-red-50 border border-red-200 px-4 py-2 text-sm text-red-800">{sp.error}</p>}

      <details className="bg-white rounded-xl border border-slate-200 p-4" open={!items.length && !q}>
        <summary className="cursor-pointer font-medium text-violet-700">Import a product list (CSV or Excel)</summary>
        <form action={importProductFileAction} className="mt-3 space-y-2 text-sm">
          <p className="text-slate-600">Upload the product list you exported from ArcSite (or any spreadsheet). The first row should be column names. We read <b>Name</b>, <b>SKU</b>, <b>Price</b>, <b>Cost</b> (or Material cost), <b>Labor cost</b>, <b>Unit</b>, <b>Description</b>, <b>Category</b> (becomes the proposal section) and <b>Choice group</b>. Items with the same SKU (or same name) are updated, the rest are added. Blank cells don&apos;t erase what&apos;s already here.</p>
          <div className="flex flex-wrap items-center gap-3"><input name="file" type="file" required accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="text-sm" />
            <button className="rounded-md bg-violet-700 px-4 py-1.5 font-medium text-white">Import</button></div>
        </form>
      </details>

      <details className="bg-white rounded-xl border border-slate-200 p-4">
        <summary className="cursor-pointer font-medium text-violet-700">+ Add an item</summary>
        <div className="mt-3"><ProductForm sections={sections} groups={groups} q={q} looks={looks} vendors={vendors} services={services} /></div>
      </details>

      <form className="flex flex-wrap gap-2">
        <input name="q" defaultValue={q} placeholder="Search name, SKU or section" className={`${input} w-72`} />
        <select name="show" defaultValue={show} className={input}><option value="active">Active</option><option value="inactive">Inactive</option><option value="all">All</option></select>
        <button className="rounded-md border border-slate-300 px-3 py-1.5 text-sm">Search</button>
        {(q || show !== "active") && <Link href="/settings/price-book" className="px-2 py-1.5 text-sm text-slate-500">Clear</Link>}
        <span className="ml-auto self-center text-sm text-slate-500">{items.length} item{items.length === 1 ? "" : "s"}</span>
      </form>

      {[...bySection.entries()].map(([sec, list]) => (
        <section key={sec} className="bg-white rounded-xl border border-slate-200">
          <h2 className="border-b border-slate-100 px-4 py-2.5 font-semibold text-slate-900">{sec} <span className="text-sm font-normal text-slate-400">{list.length}</span></h2>
          <ul className="divide-y divide-slate-100">{list.map((p) => (
            <li key={p.id} id={`item-${p.id}`} className="scroll-mt-20">
                <Link href={hrefFor(p.id, editing !== p.id)} scroll={false} className={`flex cursor-pointer items-center gap-3 px-4 py-2.5 text-sm hover:bg-slate-50 ${editing === p.id ? "bg-slate-50" : ""}`}>
                  {p.imageMime ? <img src={`/settings/price-book/photo/${p.id}?v=${p.updatedAt.getTime()}`} alt="" loading="lazy" decoding="async" className="h-9 w-9 rounded object-cover" /> : <span className="h-9 w-9 rounded bg-slate-100" />}
                  <span className="min-w-0 flex-1"><span className={`block truncate font-medium ${p.active ? "text-slate-900" : "text-slate-400"}`}>{p.name}</span>
                    <span className="block truncate text-xs text-slate-500">{[p.sku ? `SKU ${p.sku}` : null, p.choiceGroup ? `choice: ${p.choiceGroup}` : null, p.selectionGroups.length ? `picks: ${p.selectionGroups.map((g) => g.name).join(", ")}` : null, !p.description ? "no customer description" : null, !p.active ? "inactive" : null].filter(Boolean).join(" · ")}</span></span>
                  {p.onPo ? <span className="rounded bg-emerald-100 px-1.5 text-xs text-emerald-800" title="Goes on purchase orders">PO{p.vendor ? `: ${p.vendor.name}` : ""}{p.poUnit && Number(p.poPer) ? ` · ${p.poOp === "multiply" ? "×" : "÷"}${Number(p.poPer)} = ${p.poUnit}` : ""}</span>
                    : <span className="rounded bg-slate-100 px-1.5 text-xs text-slate-500" title="Not ordered from a vendor">Not on PO</span>}
                  {laborOf.get(p.id) && <span className="hidden rounded bg-sky-100 px-1.5 text-xs text-sky-800 sm:inline" title="Install labor on the sub rate sheets">Labor: {laborOf.get(p.id)}</span>}
                  {p.arcsiteProductId && <span className="rounded bg-sky-100 px-1.5 text-xs text-sky-800">ArcSite</span>}
                  <span className="w-28 text-right tabular-nums">{usd(p.price, 2)}<span className="text-xs text-slate-500">/{UNIT[p.unit]}</span></span>
                  <span className="hidden w-24 text-right text-xs tabular-nums text-slate-500 sm:block">cost {usd(Number(p.materialCost) + Number(p.laborCost), 2)}</span>
                </Link>
                {editing === p.id && <div className="border-t border-slate-100 bg-slate-50 px-4 py-4"><ProductForm p={p} sections={sections} groups={groups} q={q} looks={looks} vendors={vendors} services={services} labor={laborOf.get(p.id)} />
                  {canDelete && (
                    <details className="mt-3 text-sm">
                      <summary className="cursor-pointer text-red-700">Delete this item…</summary>
                      <form action={deleteProductAction} className="mt-2 flex flex-wrap items-center gap-3 rounded-md border border-red-200 bg-red-50 px-3 py-2">
                        <input type="hidden" name="id" value={p.id} /><input type="hidden" name="q" value={q} />
                        <span className="text-red-900">Delete <b>{p.name}</b> for good? Quotes that already use it keep their lines. To just hide it from new quotes, untick <i>active</i> instead.</span>
                        <button className="rounded-md bg-red-700 px-3 py-1.5 font-medium text-white">Yes, delete</button>
                      </form>
                    </details>
                  )}</div>}
            </li>))}</ul>
        </section>
      ))}
      {!items.length && <p className="text-sm text-slate-500">No items match.</p>}
      {canDelete && items.length > 0 && !q && (
        <details className="rounded-xl border border-red-200 bg-white p-4 text-sm">
          <summary className="cursor-pointer text-red-700">Delete every item in the price book…</summary>
          <form action={deleteAllProductsAction} className="mt-3 flex flex-wrap items-center gap-3">
            <span className="text-red-900">This removes all items so you can start fresh with an import. Quotes already made keep their lines. Type <b>DELETE</b> to confirm:</span>
            <input name="confirm" autoComplete="off" className={`${input} w-28`} />
            <button className="rounded-md bg-red-700 px-3 py-1.5 font-medium text-white">Delete all items</button>
          </form>
        </details>
      )}
    </div>
  );
}
