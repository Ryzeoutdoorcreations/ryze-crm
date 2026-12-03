import Link from "next/link";
import { PoFormula } from "@/components/po-formula";
import { allServices } from "@/lib/install-rates";
import { db } from "@/lib/db";
import { usd } from "@/lib/format";
import { arcsiteReady } from "@/lib/arcsite";
import { can } from "@/lib/permissions";
import { DesignToolFields } from "@/components/design-tool-fields";
import { cleanProductDraw, isTurfInstall, ruleText, type LineLook } from "@/lib/site-drawing";
import { drawingLineLooks, drawingSections, orderSections } from "@/lib/site-drawings";
import { deleteAllProductsAction, deleteProductAction, importArcsiteAction, importProductFileAction, renameDrawSectionAction, duplicateProductAction, requirePriceBookAdmin, saveProductAction, addDrawSectionAction, moveToDrawSectionAction, arrangeDrawSectionAction } from "./actions";

export const dynamic = "force-dynamic";
const UNIT: Record<string, string> = { EACH: "each", SQFT: "sq ft", LINFT: "lin ft", HOUR: "hour" };
const input = "rounded-md border border-slate-300 px-2 py-1.5 text-sm";

function ProductForm({ p, sections, groups, q, looks, vendors, services, labor, drawSections, lineLook, view, installItem }: { p?: Awaited<ReturnType<typeof load>>[number]; sections: string[]; groups: string[]; q: string; looks: { id: string; name: string }[]; vendors: { id: string; name: string }[]; services: string[]; labor?: string; drawSections: string[]; lineLook: LineLook | null; view: string; installItem: { name: string; price: number } | null }) {
  return (
    <form action={saveProductAction} className="grid gap-3 sm:grid-cols-6">
      {p && <input type="hidden" name="id" value={p.id} />}
      <input type="hidden" name="q" value={q} />
      {view === "design" && <input type="hidden" name="view" value="design" />}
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
      <DesignToolFields price={p ? Number(p.price) : null} installItem={installItem} name={p?.name} unit={p?.unit ?? "SQFT"} section={p?.section} draw={cleanProductDraw(p?.drawing)} look={lineLook} sections={drawSections}
        swatchUrl={p?.swatchMime ? `/settings/price-book/swatch/${p.id}?v=${p.updatedAt.getTime()}` : null} />
      <div className="flex justify-end sm:col-span-6"><button className="rounded-md bg-violet-700 px-4 py-1.5 text-sm font-medium text-white">{p ? "Save" : "Add item"}</button></div>
      <datalist id="pb-sections">{sections.map((x) => <option key={x} value={x} />)}</datalist>
      <datalist id="pb-groups">{groups.map((x) => <option key={x} value={x} />)}</datalist>
    </form>
  );
}

const load = (q: string, show: string) => db.product.findMany({
  where: { ...(show === "inactive" ? { active: false } : show === "all" ? {} : { active: true }),
    ...(q ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { sku: { contains: q, mode: "insensitive" } }, { section: { contains: q, mode: "insensitive" } }] } : {}) },
  orderBy: [{ section: "asc" }, { name: "asc" }],
  select: { id: true, name: true, sku: true, category: true, unit: true, price: true, materialCost: true, laborCost: true, section: true, choiceGroup: true, description: true, imageMime: true, swatchMime: true, swatchFt: true, drawing: true, active: true, updatedAt: true, arcsiteProductId: true, onPo: true, vendorId: true, vendor: { select: { name: true } }, poUnit: true, poPer: true, poOp: true, poRounding: true, selectionGroups: { select: { id: true, name: true } } } });

export default async function PriceBookPage({ searchParams }: { searchParams: Promise<{ q?: string; show?: string; ok?: string; error?: string; edit?: string; view?: string }> }) {
  const { perms } = await requirePriceBookAdmin();
  const canDelete = can(perms, "settings", "delete") || can(perms, "quotes", "delete");
  const sp = await searchParams;
  const q = (sp.q ?? "").trim(), show = sp.show ?? "active", view = sp.view === "design" ? "design" : "";
  // Only the item being edited gets its full form. Rendering a form (with every vendor, service and
  // section option) for every item made this page megabytes of HTML and slow to open on a phone.
  const editing = sp.edit ?? "";
  const hrefFor = (id: string, open: boolean, v = view) => `/settings/price-book?${new URLSearchParams({ ...(q ? { q } : {}), ...(show !== "active" ? { show } : {}), ...(v ? { view: v } : {}), ...(open ? { edit: id } : {}) })}`;
  const [items, meta, looks, vendors, lineLooks, savedSections] = await Promise.all([load(q, show), db.product.findMany({ where: { active: true }, select: { section: true, choiceGroup: true, drawing: true } }), db.selectionGroup.findMany({ orderBy: [{ order: "asc" }, { name: "asc" }], select: { id: true, name: true } }),
    db.vendor.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }), drawingLineLooks(), drawingSections()]);
  const [services, linkRows] = await Promise.all([allServices(), db.serviceLink.findMany({ where: { productId: { in: items.map((i) => i.id) } }, select: { productId: true, service: true } })]);
  const laborOf = new Map(linkRows.map((r) => [r.productId!, r.service]));
  const sections = [...new Set(meta.map((m) => m.section).filter(Boolean))] as string[];
  const groups = [...new Set(meta.map((m) => m.choiceGroup).filter(Boolean))] as string[];
  // Design tool sections: the item's own design tool section, else its proposal section (what the drawing's product list shows)
  const drawSec = (p: { section: string | null; drawing: unknown }) => cleanProductDraw(p.drawing)?.section || p.section || "Other";
  const drawSections = orderSections([...savedSections, ...meta.map(drawSec)], savedSections);
  const secCount = new Map<string, number>(); for (const m of meta) secCount.set(drawSec(m), (secCount.get(drawSec(m)) ?? 0) + 1);
  const bySection = new Map<string, typeof items>();
  for (const p of items) { const k = view === "design" ? drawSec(p) : p.section ?? "No section"; bySection.set(k, [...(bySection.get(k) ?? []), p]); }
  // design view: every section in the drawing's order, empty ones too (so a new section shows before it has items)
  const ordered = view === "design" ? (q ? orderSections([...bySection.keys()], drawSections) : drawSections).map((k) => [k, bySection.get(k) ?? []] as [string, typeof items]) : [...bySection.entries()];
  const moveChoices = view === "design" ? await db.product.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true, section: true, drawing: true } }) : [];
  // the turf installation item, shown as the default installed price on turf items
  const inst = (await db.product.findMany({ where: { active: true, unit: "SQFT", name: { contains: "install", mode: "insensitive" } }, orderBy: { updatedAt: "desc" }, select: { name: true, unit: true, section: true, price: true } })).find((x) => isTurfInstall(x));
  const installItem = inst ? { name: inst.name, price: Number(inst.price) } : null;
  const formProps = { sections, groups, q, looks, vendors, services, drawSections, view, installItem };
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
        <div className="mt-3"><ProductForm {...formProps} lineLook={null} /></div>
      </details>

      <div className="flex w-full max-w-md rounded-xl bg-slate-100 p-1 text-sm font-semibold" role="tablist" aria-label="Group items by">
        <Link href={hrefFor("", false, "")} role="tab" aria-selected={view !== "design"} className={`flex-1 rounded-lg px-3 py-2 text-center ${view !== "design" ? "bg-white text-slate-900 shadow" : "text-slate-500"}`}>Proposal sections</Link>
        <Link href={hrefFor("", false, "design")} role="tab" aria-selected={view === "design"} className={`flex-1 rounded-lg px-3 py-2 text-center ${view === "design" ? "bg-white text-slate-900 shadow" : "text-slate-500"}`}>Design tool</Link>
      </div>
      {view === "design" && (
        <div className="space-y-3 rounded-xl border-2 border-amber-200 bg-amber-50/40 p-4 text-sm" data-testid="design-tool-view">
          <p className="text-slate-700">Items grouped the way the <b>site drawing tool&apos;s product list</b> shows them. Tap an item to rename it, move it to another section, change how it looks on the drawing or set its quantity rule. To add a section, type a new section name on an item.</p>
          <form action={addDrawSectionAction} className="flex flex-wrap items-end gap-2 rounded-lg bg-white p-3" data-testid="add-section">
            <label className="min-w-0 flex-1 text-xs text-slate-600">Add a section<input name="name" required maxLength={60} placeholder="Name it anything, e.g. Pool & water features" className={`${input} block w-full py-2.5 text-base sm:text-sm`} /></label>
            <button className="rounded-md bg-violet-700 px-4 py-2.5 font-medium text-white">＋ Add section</button>
          </form>
          <details className="rounded-lg bg-white p-3">
            <summary className="cursor-pointer font-medium text-violet-700">Rename a section</summary>
            <form action={renameDrawSectionAction} className="mt-2 flex flex-wrap items-end gap-2">
              <label className="text-xs text-slate-600">Section<select name="from" required className={`${input} block`}>{drawSections.map((x) => <option key={x} value={x}>{x} ({secCount.get(x) ?? 0})</option>)}</select></label>
              <label className="text-xs text-slate-600">New name<input name="to" required maxLength={60} className={`${input} block w-48`} /></label>
              <button className="rounded-md bg-violet-700 px-4 py-1.5 font-medium text-white">Rename</button>
              <span className="basis-full text-xs text-slate-500">Moves every item in it. Only the design tool&apos;s list changes; proposal sections stay as they are.</span>
            </form>
          </details>
        </div>
      )}
      <form className="flex flex-wrap gap-2">
        {view === "design" && <input type="hidden" name="view" value="design" />}
        <input name="q" defaultValue={q} placeholder="Search name, SKU or section" className={`${input} w-72`} />
        <select name="show" defaultValue={show} className={input}><option value="active">Active</option><option value="inactive">Inactive</option><option value="all">All</option></select>
        <button className="rounded-md border border-slate-300 px-3 py-1.5 text-sm">Search</button>
        {(q || show !== "active") && <Link href="/settings/price-book" className="px-2 py-1.5 text-sm text-slate-500">Clear</Link>}
        <span className="ml-auto self-center text-sm text-slate-500">{items.length} item{items.length === 1 ? "" : "s"}</span>
      </form>

      {ordered.map(([sec, list]) => (
        <section key={sec} className="bg-white rounded-xl border border-slate-200">
          {view === "design" ? (
            <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-2" data-testid="design-section">
              <h2 className="min-w-0 flex-1 font-semibold text-slate-900">{sec} <span className="text-sm font-normal text-slate-400">{list.length}</span></h2>
              {!q && <form action={arrangeDrawSectionAction} className="flex gap-1"><input type="hidden" name="name" value={sec} />
                <button name="op" value="up" aria-label={`Move ${sec} up`} className="rounded-md border border-slate-200 px-2.5 py-1 text-sm">↑</button>
                <button name="op" value="down" aria-label={`Move ${sec} down`} className="rounded-md border border-slate-200 px-2.5 py-1 text-sm">↓</button>
                {!list.length && <button name="op" value="remove" className="rounded-md border border-red-200 px-2.5 py-1 text-sm text-red-700">Remove</button>}</form>}
              <form action={moveToDrawSectionAction} className="flex w-full min-w-0 gap-2 sm:w-auto"><input type="hidden" name="section" value={sec} />
                <select name="productId" required defaultValue="" aria-label={`Move an item into ${sec}`} className={`${input} min-w-0 flex-1 sm:w-56`}>
                  <option value="" disabled>Move an item here…</option>
                  {moveChoices.filter((m) => drawSec(m) !== sec).map((m) => <option key={m.id} value={m.id}>{m.name} ({drawSec(m)})</option>)}</select>
                <button className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white">Move</button></form>
            </div>)
            : <h2 className="border-b border-slate-100 px-4 py-2.5 font-semibold text-slate-900">{sec} <span className="text-sm font-normal text-slate-400">{list.length}</span></h2>}
          {view === "design" && !list.length && <p className="px-4 py-3 text-sm text-slate-500">No items yet. Use <b>Move an item here</b>, or open an item and pick this section.</p>}
          <ul className="divide-y divide-slate-100">{list.map((p) => (
            <li key={p.id} id={`item-${p.id}`} className="scroll-mt-20">
                <Link href={hrefFor(p.id, editing !== p.id)} scroll={false} className={`flex cursor-pointer items-center gap-3 px-4 py-2.5 text-sm hover:bg-slate-50 ${editing === p.id ? "bg-slate-50" : ""}`}>
                  {p.imageMime ? <img src={`/settings/price-book/photo/${p.id}?v=${p.updatedAt.getTime()}`} alt="" loading="lazy" decoding="async" className="h-9 w-9 rounded object-cover" /> : <span className="h-9 w-9 rounded bg-slate-100" />}
                  <span className="min-w-0 flex-1"><span className={`block truncate font-medium ${p.active ? "text-slate-900" : "text-slate-400"}`}>{p.name}</span>
                    <span className="block truncate text-xs text-slate-500">{(view === "design" ? [cleanProductDraw(p.drawing)?.hide ? "hidden in the design tool" : null, ruleText(p) || null, lineLooks[p.id] ? "own line look" : null] : [p.sku ? `SKU ${p.sku}` : null, p.choiceGroup ? `choice: ${p.choiceGroup}` : null, p.selectionGroups.length ? `picks: ${p.selectionGroups.map((g) => g.name).join(", ")}` : null, !p.description ? "no customer description" : null, !p.active ? "inactive" : null]).filter(Boolean).join(" · ")}</span></span>
                  {view === "design" && (() => { const d = cleanProductDraw(p.drawing), lk = lineLooks[p.id];
                    return <span className="flex items-center gap-1.5">
                      {(d?.fill && d.pattern === "none") || lk?.color ? <span className="h-5 w-5 rounded border-2" style={{ background: d?.pattern === "none" && d.fill ? d.fill : "transparent", borderColor: lk?.color ?? "#cbd5e1", borderStyle: lk?.dash === "dashed" ? "dashed" : lk?.dash === "dotted" ? "dotted" : "solid" }} title="Look on the drawing" /> : null}
                    </span>; })()}
                  {view === "design" ? null : p.onPo ? <span className="rounded bg-emerald-100 px-1.5 text-xs text-emerald-800" title="Goes on purchase orders">PO{p.vendor ? `: ${p.vendor.name}` : ""}{p.poUnit && Number(p.poPer) ? ` · ${p.poOp === "multiply" ? "×" : "÷"}${Number(p.poPer)} = ${p.poUnit}` : ""}</span>
                    : <span className="rounded bg-slate-100 px-1.5 text-xs text-slate-500" title="Not ordered from a vendor">Not on PO</span>}
                  {laborOf.get(p.id) && <span className="hidden rounded bg-sky-100 px-1.5 text-xs text-sky-800 sm:inline" title="Install labor on the sub rate sheets">Labor: {laborOf.get(p.id)}</span>}
                  {p.arcsiteProductId && <span className="rounded bg-sky-100 px-1.5 text-xs text-sky-800">ArcSite</span>}
                  <span className="w-28 text-right tabular-nums">{usd(p.price, 2)}<span className="text-xs text-slate-500">/{UNIT[p.unit]}</span></span>
                  <span className="hidden w-24 text-right text-xs tabular-nums text-slate-500 sm:block">cost {usd(Number(p.materialCost) + Number(p.laborCost), 2)}</span>
                </Link>
                {editing === p.id && <div className="border-t border-slate-100 bg-slate-50 px-4 py-4"><ProductForm p={p} {...formProps} labor={laborOf.get(p.id)} lineLook={lineLooks[p.id] ?? null} />
                  <details className="mt-3 text-sm" data-testid="duplicate-item">
                    <summary className="cursor-pointer font-medium text-violet-700">⧉ Duplicate this item…</summary>
                    <form action={duplicateProductAction} className="mt-2 grid gap-2 rounded-md border border-violet-200 bg-white p-3 sm:grid-cols-3">
                      <input type="hidden" name="id" value={p.id} />{view === "design" && <input type="hidden" name="view" value="design" />}
                      <label className="text-xs text-slate-600">Name of the copy<input name="name" required defaultValue={`${p.name} (copy)`} className={`${input} block w-full py-2 text-base sm:text-sm`} /></label>
                      <label className="text-xs text-slate-600">Proposal section<input name="section" list="pb-sections" defaultValue={p.section ?? ""} className={`${input} block w-full py-2 text-base sm:text-sm`} /></label>
                      <label className="text-xs text-slate-600">Design tool section<input name="drawSection" list="dt-sections" defaultValue={cleanProductDraw(p.drawing)?.section ?? ""} placeholder="Same as proposal" className={`${input} block w-full py-2 text-base sm:text-sm`} /></label>
                      <p className="text-xs text-slate-500 sm:col-span-2">Copies the price, costs, photo, swatch, picks, PO and design tool settings. Not the ArcSite SKU.</p>
                      <button className="rounded-md bg-violet-700 px-4 py-2 font-medium text-white">Make the copy</button>
                    </form>
                  </details>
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
