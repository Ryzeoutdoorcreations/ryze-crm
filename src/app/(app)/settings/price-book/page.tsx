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
import { deleteAllProductsAction, deleteProductAction, importArcsiteAction, importProductFileAction, renameDrawSectionAction, duplicateProductAction, requirePriceBookAdmin, saveProductAction, addDrawSectionAction, moveToDrawSectionAction, arrangeDrawSectionAction, setSectionActiveAction, saveOpsAction } from "./actions";
import { opsItems } from "@/lib/ops-logistics";

export const dynamic = "force-dynamic";
const UNIT: Record<string, string> = { EACH: "each", SQFT: "sq ft", LINFT: "lin ft", HOUR: "hour" };
const input = "rounded-md border border-slate-300 px-2 py-1.5 text-sm";

/** One "label | field" row of the edit panel (ArcSite style) */
function Row({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <label className="grid grid-cols-1 gap-1 border-b border-slate-100 px-4 py-2.5 text-sm text-slate-700 sm:grid-cols-[10rem_minmax(0,1fr)] sm:items-center sm:gap-3">
      <span>{label}{hint && <span className="block text-[11px] text-slate-400">{hint}</span>}</span><span className="min-w-0">{children}</span></label>
  );
}
function Group({ title, children, open = true, id }: { title: string; children: React.ReactNode; open?: boolean; id?: string }) {
  return (
    <details open={open} className="group border-b border-slate-200" data-testid={id}>
      <summary className="flex cursor-pointer list-none items-center gap-2 bg-slate-100 px-4 py-2.5 text-sm font-semibold text-slate-800 [&::-webkit-details-marker]:hidden">
        <span className="text-slate-400 transition group-open:rotate-90">›</span>{title}</summary>
      <div>{children}</div>
    </details>
  );
}

function ProductForm({ p, defSection, sections, groups, ret, looks, vendors, services, labor, drawSections, lineLook, view, installItem }: { p?: Item; defSection?: string; sections: string[]; groups: string[]; ret: string; looks: { id: string; name: string }[]; vendors: { id: string; name: string }[]; services: string[]; labor?: string; drawSections: string[]; lineLook: LineLook | null; view: string; installItem: { name: string; price: number } | null }) {
  const field = `${input} block w-full py-2 text-base sm:py-1.5 sm:text-sm`;
  return (
    <form action={saveProductAction} className="pb-2">
      {p && <input type="hidden" name="id" value={p.id} />}
      <input type="hidden" name="ret" value={ret} />
      <Group title="General properties">
        <Row label="Name *"><input name="name" required defaultValue={p?.name} className={field} /></Row>
        <Row label="Description" hint="What the customer sees on the proposal"><textarea name="description" rows={3} defaultValue={p?.description ?? ""} className={field} /></Row>
        <Row label="ArcSite SKU"><input name="sku" defaultValue={p?.sku ?? ""} placeholder="Add SKU" className={field} /></Row>
        <Row label="Type"><select name="category" defaultValue={p?.category ?? "product"} className={field}><option value="product">Product</option><option value="service">Service</option></select></Row>
        <Row label="Proposal section"><input name="section" list="pb-sections" defaultValue={p?.section ?? defSection ?? ""} placeholder="e.g. Turf, Demolition" className={field} /></Row>
        <Row label="Choice group" hint="Items in the same group are offered as alternatives"><input name="choiceGroup" list="pb-groups" defaultValue={p?.choiceGroup ?? ""} placeholder="e.g. Turf type" className={field} /></Row>
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 px-4 py-2.5 text-sm text-slate-700">
          {p?.imageMime && <img src={`/settings/price-book/photo/${p.id}?v=${p.updatedAt.getTime()}`} alt="" className="h-14 w-14 rounded-lg object-cover" />}
          <label className="text-xs text-slate-600">{p?.imageMime ? "Replace photo" : "Photo (on the proposal)"}<input name="photo" type="file" accept="image/*" className="block max-w-full text-sm" /></label>
          {p?.imageMime && <label className="flex items-center gap-1 text-xs text-slate-600"><input type="checkbox" name="removePhoto" /> remove photo</label>}
        </div>
        {p && <label className="flex items-center gap-2 border-b border-slate-100 px-4 py-2.5 text-sm text-slate-700"><input type="hidden" name="hasActive" value="1" /><input type="checkbox" name="active" defaultChecked={p.active} className="h-5 w-5" /> Active (offered on new quotes)</label>}
      </Group>
      <Group title="Unit & pricing">
        <Row label="Unit"><select name="unit" defaultValue={p?.unit ?? "EACH"} className={field}>{Object.entries(UNIT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Row>
        <Row label="Price" hint="What the customer pays per unit"><input name="price" type="number" step="0.01" defaultValue={p ? Number(p.price) : ""} className={field} /></Row>
        <Row label="Material cost"><input name="materialCost" type="number" step="0.01" defaultValue={p ? Number(p.materialCost) : ""} className={field} /></Row>
        <Row label="Labor cost"><input name="laborCost" type="number" step="0.01" defaultValue={p ? Number(p.laborCost) : ""} className={field} /></Row>
      </Group>
      <Group title="Design tool: drawing, look & quantity" id="group-design" open={view === "design" || !p}>
        <div className="p-3"><DesignToolFields price={p ? Number(p.price) : null} installItem={installItem} name={p?.name} unit={p?.unit ?? "SQFT"} section={p?.section} draw={cleanProductDraw(p?.drawing)} look={lineLook} sections={drawSections}
          swatchUrl={p?.swatchMime ? `/settings/price-book/swatch/${p.id}?v=${p.updatedAt.getTime()}` : null} /></div>
        {/* Drawing swatch: the pattern this item fills shapes with on site drawings (like ArcSite's product swatches) */}
        <div className="mx-3 mb-3 flex flex-wrap items-end gap-3 rounded-lg bg-slate-50 p-3"><input type="hidden" name="hasSwatch" value="1" />
          {p?.swatchMime && <span className="h-14 w-14 rounded-lg border border-slate-200" style={{ backgroundImage: `url(/settings/price-book/swatch/${p.id}?v=${p.updatedAt.getTime()})`, backgroundSize: "28px 28px" }} title="How it repeats on the drawing" />}
          <label className="text-xs text-slate-600">{p?.swatchMime ? "Replace drawing swatch" : "Drawing swatch (a top-down picture, e.g. of the turf or pavers)"}<input name="swatch" type="file" accept="image/*" className="block max-w-full text-sm" /></label>
          <label className="text-xs text-slate-600">One picture covers (ft)<input name="swatchFt" type="number" step="any" min={0.5} max={200} placeholder="4" defaultValue={p?.swatchFt != null ? Number(p.swatchFt) : ""} className={`${input} block w-24`} /></label>
          {p?.swatchMime && <label className="flex items-center gap-1 text-xs text-slate-600"><input type="checkbox" name="removeSwatch" /> remove swatch</label>}
        </div>
      </Group>
      <Group title="Ordering & install labor" open={view !== "design"}>
        <div className="grid gap-3 p-3">
          <PoFormula onPo={p ? p.onPo : true} vendorId={p?.vendorId ?? null} vendors={vendors} unit={p?.unit} poUnit={p?.poUnit ?? null} poPer={p?.poPer ? Number(p.poPer) : null}
            poOp={p?.poOp ?? "divide"} poRounding={p?.poRounding ?? "up"} quoteUnit={UNIT[p?.unit ?? "SQFT"] === "each" ? "ea" : UNIT[p?.unit ?? "SQFT"] ?? "units"} />
          {services.length > 0 && (
            <fieldset className="min-w-0 flex flex-wrap items-center gap-3 rounded-xl border-2 border-sky-200 bg-sky-50/50 p-3"><input type="hidden" name="hasLabor" value="1" />
              <legend className="px-1 text-sm font-semibold text-slate-900">Install labor</legend>
              <label className="flex min-w-0 grow items-center gap-2 text-sm text-slate-700">Paid to the sub as
                <select name="laborService" defaultValue={labor ?? ""} className="min-w-0 grow rounded-md border border-slate-300 bg-white px-2 py-2 text-base sm:text-sm">
                  <option value="">Automatic (by the rate sheet&apos;s match words)</option>{[...new Set([...(labor ? [labor] : []), ...services])].map((x) => <option key={x} value={x}>{x}</option>)}</select></label>
              <span className="w-full text-xs text-slate-500">The service on the <a href="/settings/crews/rates" className="text-violet-700 underline">install rate sheets</a> this item is paid at.</span>
            </fieldset>
          )}
        </div>
      </Group>
      {looks.length > 0 && (
        <Group title="Customer picks on the proposal" open={false}>
          <fieldset className="min-w-0 p-4 text-sm text-slate-700"><input type="hidden" name="hasLooks" value="1" />
            <p className="text-xs text-slate-500">From <a href="/settings/selections" className="text-violet-700 underline">Colors &amp; materials</a>.</p>
            <div className="mt-2 flex flex-wrap gap-3">{looks.map((g) => (
              <label key={g.id} className="flex items-center gap-1.5"><input type="checkbox" name="look" value={g.id} defaultChecked={p?.selectionGroups.some((x) => x.id === g.id)} className="h-4 w-4" /> {g.name}</label>))}</div>
          </fieldset>
        </Group>
      )}
      <div className="sticky bottom-0 z-10 flex justify-end gap-2 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur">
        <button className="rounded-lg bg-violet-700 px-6 py-2.5 text-sm font-semibold text-white">{p ? "Save" : "Add item"}</button>
      </div>
      <datalist id="pb-sections">{sections.map((x) => <option key={x} value={x} />)}</datalist>
      <datalist id="pb-groups">{groups.map((x) => <option key={x} value={x} />)}</datalist>
    </form>
  );
}

const SELECT = { id: true, name: true, sku: true, category: true, unit: true, price: true, materialCost: true, laborCost: true, section: true, choiceGroup: true, description: true, imageMime: true, swatchMime: true, swatchFt: true, drawing: true, active: true, updatedAt: true, arcsiteProductId: true, onPo: true, vendorId: true, vendor: { select: { name: true } }, poUnit: true, poPer: true, poOp: true, poRounding: true, selectionGroups: { select: { id: true, name: true } } } as const;
const load = (q: string, show: string) => db.product.findMany({
  where: { ...(show === "inactive" ? { active: false } : show === "all" ? {} : { active: true }),
    ...(q ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { sku: { contains: q, mode: "insensitive" } }, { section: { contains: q, mode: "insensitive" } }] } : {}) },
  orderBy: [{ section: "asc" }, { name: "asc" }], select: SELECT });

type Item = Awaited<ReturnType<typeof load>>[number];
const QTY_DEFAULT: Record<string, string> = { SQFT: "Area / sq ft", LINFT: "Length / ft", EACH: "Count / each", HOUR: "Hours" };

/** The little picture in the list: the drawing swatch, else the plain fill colour or line look, else the proposal photo */
function Visual({ p, look }: { p: Item; look: LineLook | null }) {
  const d = cleanProductDraw(p.drawing), v = p.updatedAt.getTime();
  if (p.swatchMime && p.unit !== "LINFT") return <img src={`/settings/price-book/swatch/${p.id}?v=${v}`} alt="" loading="lazy" decoding="async" className="h-9 w-9 shrink-0 rounded border border-slate-200 object-cover" />;
  if (p.unit === "LINFT" || (look?.color && p.unit !== "SQFT")) return (
    <svg viewBox="0 0 36 36" className="h-9 w-9 shrink-0" aria-hidden><line x1="3" y1="18" x2="33" y2="18" stroke={look?.color ?? "#334155"} strokeWidth="3"
      strokeLinecap={look?.dash === "dotted" ? "round" : "butt"} strokeDasharray={look?.dash === "dashed" ? "7 4" : look?.dash === "dotted" ? "0.1 5" : undefined} /></svg>);
  if (d?.pattern === "none" && d.fill) return <span className="h-9 w-9 shrink-0 rounded border-2" style={{ background: d.fill, borderColor: look?.color ?? d.fill }} />;
  if (p.imageMime) return <img src={`/settings/price-book/photo/${p.id}?v=${v}`} alt="" loading="lazy" decoding="async" className="h-9 w-9 shrink-0 rounded object-cover" />;
  return <span className="h-9 w-9 shrink-0 rounded bg-slate-100" />;
}

export default async function PriceBookPage({ searchParams }: { searchParams: Promise<{ q?: string; show?: string; ok?: string; error?: string; edit?: string; view?: string; cat?: string }> }) {
  const { perms } = await requirePriceBookAdmin();
  const canDelete = can(perms, "settings", "delete") || can(perms, "quotes", "delete");
  const sp = await searchParams;
  const q = (sp.q ?? "").trim(), show = sp.show ?? "active", view = sp.view === "design" ? "design" : "", cat = (sp.cat ?? "").trim();
  // Only the item being edited gets its full form (a form per item made the page megabytes and slow on a phone).
  const editing = sp.edit ?? "";
  const state = { q, show: show !== "active" ? show : "", view, cat, edit: editing };
  const qs = (o: Partial<typeof state> = {}) => new URLSearchParams(Object.entries({ ...state, ...o }).filter(([, v]) => v) as [string, string][]).toString();
  const hrefWith = (o: Partial<typeof state>) => `/settings/price-book${qs(o) ? `?${qs(o)}` : ""}`;
  const ret = qs();
  const [items, meta, looks, vendors, lineLooks, savedSections] = await Promise.all([load(q, show), db.product.findMany({ where: { active: true }, select: { section: true, choiceGroup: true, drawing: true } }), db.selectionGroup.findMany({ orderBy: [{ order: "asc" }, { name: "asc" }], select: { id: true, name: true } }),
    db.vendor.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }), drawingLineLooks(), drawingSections()]);
  const editP = editing && editing !== "new" ? items.find((i) => i.id === editing) ?? await db.product.findUnique({ where: { id: editing }, select: SELECT }) : null;
  const [services, link, ops] = await Promise.all([allServices(), editP ? db.serviceLink.findUnique({ where: { productId: editP.id }, select: { service: true } }) : null, opsItems()]);
  const sections = [...new Set(meta.map((m) => m.section).filter(Boolean))] as string[];
  const groups = [...new Set(meta.map((m) => m.choiceGroup).filter(Boolean))] as string[];
  // Design tool sections: the item's own design tool section, else its proposal section (what the drawing's product list shows)
  const drawSec = (p: { section: string | null; drawing: unknown }) => cleanProductDraw(p.drawing)?.section || p.section || "Other";
  const drawSections = orderSections([...savedSections, ...meta.map(drawSec)], savedSections);
  const catOf = (p: { section: string | null; drawing: unknown }) => view === "design" ? drawSec(p) : p.section ?? "No section";
  const count = new Map<string, number>(); for (const p of items) count.set(catOf(p), (count.get(catOf(p)) ?? 0) + 1);
  // the left list: every design tool section in the drawing's order (empty ones too), or the proposal sections A–Z
  const cats = view === "design" ? orderSections([...drawSections, ...count.keys()], drawSections) : [...count.keys()].sort((a, b) => (a === "No section" ? 1 : b === "No section" ? -1 : a.localeCompare(b)));
  const shown = q || !cat ? items : items.filter((p) => catOf(p) === cat);
  const grouped = (q || !cat ? cats : [cat]).map((k) => [k, shown.filter((p) => catOf(p) === k)] as [string, Item[]]).filter(([k, l]) => l.length || (cat === k && !q));
  const moveChoices = view === "design" && cat && !q ? await db.product.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true, section: true, drawing: true } }) : [];
  // the turf installation item, shown as the default installed price on turf items
  const inst = editing ? (await db.product.findMany({ where: { active: true, unit: "SQFT", name: { contains: "install", mode: "insensitive" } }, orderBy: { updatedAt: "desc" }, select: { name: true, unit: true, section: true, price: true } })).find((x) => isTurfInstall(x)) : null;
  const installItem = inst ? { name: inst.name, price: Number(inst.price) } : null;
  const formProps = { sections, groups, ret, looks, vendors, services, drawSections, view, installItem };
  const banner = (cls = "") => <>{sp.ok && <p className={`rounded-md border border-green-200 bg-green-50 px-4 py-2 text-sm text-green-900 ${cls}`}>{sp.ok}</p>}
    {sp.error && <p className={`rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800 ${cls}`}>{sp.error}</p>}</>;
  const retInput = <input type="hidden" name="ret" value={ret} />;
  const COLS = "md:grid md:grid-cols-[minmax(0,2.4fr)_2.75rem_4.5rem_minmax(0,1.7fr)_5.5rem_6rem] md:gap-3";
  return (
    <div className="mx-auto max-w-7xl space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="flex-1 text-2xl font-bold text-slate-900">Price book</h1>
        <div className="flex rounded-xl bg-slate-100 p-1 text-sm font-semibold" role="tablist" aria-label="Group items by">
          <Link href={hrefWith({ view: "", cat: "", edit: "" })} role="tab" aria-selected={view !== "design"} className={`rounded-lg px-4 py-2 ${view !== "design" ? "bg-white text-slate-900 shadow" : "text-slate-500"}`}>Proposal sections</Link>
          <Link href={hrefWith({ view: "design", cat: "", edit: "" })} role="tab" aria-selected={view === "design"} className={`rounded-lg px-4 py-2 ${view === "design" ? "bg-white text-slate-900 shadow" : "text-slate-500"}`}>Design tool</Link>
        </div>
      </div>
      {!editing && banner()}

      <div className="rounded-2xl border border-slate-200 bg-white lg:grid lg:min-h-[70vh] lg:grid-cols-[16rem_minmax(0,1fr)]" data-testid="price-book">
        {/* ── left: search + categories ── */}
        <aside className="border-b border-slate-200 lg:border-b-0 lg:border-r">
          <form className="p-3">
            {view && <input type="hidden" name="view" value={view} />}{show !== "active" && <input type="hidden" name="show" value={show} />}
            <input name="q" type="search" defaultValue={q} placeholder="🔍 Search the price book…" className={`${input} w-full rounded-lg py-2.5 text-base sm:text-sm`} />
          </form>
          <div className="flex items-center justify-between bg-slate-100 px-4 py-2 text-sm font-semibold text-slate-800">
            <span>{view === "design" ? "Design tool sections" : "Categories"}</span>
            {view === "design" ? <details className="group" data-testid="add-section"><summary className="cursor-pointer list-none rounded-md px-2 text-lg leading-none text-slate-600 hover:bg-white [&::-webkit-details-marker]:hidden" aria-label="Add a section">＋</summary>
              <form action={addDrawSectionAction} className="absolute z-20 mt-2 w-64 space-y-2 rounded-xl border border-slate-200 bg-white p-3 font-normal shadow-lg lg:w-56">{retInput}
                <label className="block text-xs text-slate-600">Add a section<input name="name" required maxLength={60} placeholder="e.g. Pool & water features" className={`${input} block w-full py-2 text-base sm:text-sm`} /></label>
                <button className="w-full rounded-md bg-violet-700 px-3 py-2 text-sm font-medium text-white">＋ Add section</button>
              </form></details>
              : <Link href={hrefWith({ edit: "new" })} aria-label="New item" className="rounded-md px-2 text-lg leading-none text-slate-600 hover:bg-white">＋</Link>}
          </div>
          <nav className="flex gap-1 overflow-x-auto p-2 lg:block lg:space-y-0.5 lg:overflow-visible" aria-label="Categories" data-testid="categories">
            {[["", items.length] as const, ...cats.map((k) => [k, count.get(k) ?? 0] as const)].map(([k, n]) => {
              const on = !q && cat === k;
              return <Link key={k || "all"} href={hrefWith({ cat: k, q: "", edit: "" })} aria-current={on ? "page" : undefined}
                className={`flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-sm lg:whitespace-normal ${on ? "bg-violet-50 font-semibold text-violet-800" : "text-sky-700 hover:bg-slate-50"}`}>
                <span className="min-w-0 flex-1 lg:truncate">{k || "All items"}</span><span className="text-xs text-slate-400">{n}</span></Link>;
            })}
          </nav>
        </aside>

        {/* ── right: toolbar + table ── */}
        <section className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-slate-200 px-4 py-2.5">
            <Link href={hrefWith({ edit: "new" })} className="rounded-lg bg-violet-700 px-3 py-2 text-sm font-semibold text-white" data-testid="new-item">＋ New item</Link>
            <details className="group">
              <summary className="cursor-pointer list-none rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 [&::-webkit-details-marker]:hidden">⇪ Import &amp; export ▾</summary>
              <div className="absolute z-20 mt-2 w-[min(28rem,calc(100vw-2rem))] space-y-3 rounded-xl border border-slate-200 bg-white p-4 text-sm shadow-lg">
                {arcsiteReady() && <form action={importArcsiteAction}><button className="w-full rounded-md border border-slate-300 px-3 py-2">Import products from ArcSite</button></form>}
                <form action={importProductFileAction} className="space-y-2">
                  <p className="font-medium text-slate-800">Import a product list (CSV or Excel)</p>
                  <p className="text-xs text-slate-500">First row = column names. We read <b>Name</b>, <b>SKU</b>, <b>Price</b>, <b>Cost</b>, <b>Labor cost</b>, <b>Unit</b>, <b>Description</b>, <b>Category</b> (proposal section) and <b>Choice group</b>. Same SKU or name updates the item; blank cells don&apos;t erase anything.</p>
                  <input name="file" type="file" required accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="block max-w-full text-sm" />
                  <button className="rounded-md bg-violet-700 px-4 py-1.5 font-medium text-white">Import</button>
                </form>
                {canDelete && items.length > 0 && (
                  <details className="border-t border-slate-100 pt-3">
                    <summary className="cursor-pointer text-red-700">Delete every item in the price book…</summary>
                    <form action={deleteAllProductsAction} className="mt-2 space-y-2">
                      <p className="text-red-900">Removes all items so you can start fresh with an import. Quotes already made keep their lines. Type <b>DELETE</b> to confirm:</p>
                      <div className="flex gap-2"><input name="confirm" autoComplete="off" className={`${input} w-28`} /><button className="rounded-md bg-red-700 px-3 py-1.5 font-medium text-white">Delete all items</button></div>
                    </form>
                  </details>)}
              </div>
            </details>
            <details className="group" data-testid="ops-settings">
              <summary className="cursor-pointer list-none rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 [&::-webkit-details-marker]:hidden">🚚 Operations &amp; Logistics ▾</summary>
              <form action={saveOpsAction} className="absolute z-20 mt-2 w-[min(28rem,calc(100vw-2rem))] space-y-3 rounded-xl border border-slate-200 bg-white p-4 text-sm shadow-lg">{retInput}
                <p className="text-slate-600">Every drawing quote gets one Operations &amp; Logistics line. Clients farther from the office than the miles below get the outskirts one (straight-line miles from the client&apos;s address).</p>
                {ops.all.length < 2 && <p className="rounded-md bg-amber-50 px-3 py-2 text-amber-900">The price book has {ops.all.length} item named &quot;Operations &amp; Logistics&quot;. Add the second one (e.g. duplicate it and rename it &quot;Operations &amp; Logistics - Outskirts&quot;) to use this.</p>}
                <label className="block text-xs text-slate-600">Standard (close to the office)<select name="nearId" defaultValue={ops.near?.id ?? ""} className={`${input} block w-full py-2`}>
                  {ops.all.map((o) => <option key={o.id} value={o.id}>{o.name} · {usd(o.price, 2)}</option>)}</select></label>
                <label className="block text-xs text-slate-600">Outskirts (farther out)<select name="farId" defaultValue={ops.far?.id ?? ""} className={`${input} block w-full py-2`}>
                  <option value="">None (always the standard one)</option>{ops.all.map((o) => <option key={o.id} value={o.id}>{o.name} · {usd(o.price, 2)}</option>)}</select></label>
                <label className="block text-xs text-slate-600">Outskirts starts past (miles from the office)<input name="farMiles" type="number" step="any" min={1} defaultValue={ops.farMiles} className={`${input} block w-32 py-2`} /></label>
                <button className="rounded-md bg-violet-700 px-4 py-2 font-medium text-white">Save</button>
              </form>
            </details>
            <span className="ml-auto flex items-center gap-1 text-sm">
              {(["active", "inactive", "all"] as const).map((x) => <Link key={x} href={hrefWith({ show: x === "active" ? "" : x, edit: "" })} className={`rounded-md px-2 py-1 ${show === x ? "bg-slate-900 text-white" : "text-slate-500"}`}>{x[0].toUpperCase() + x.slice(1)}</Link>)}
            </span>
          </div>

          {(q || cat) && (
            <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-2.5">
              <h2 className="min-w-0 flex-1 text-lg font-semibold text-slate-900">{q ? <>Results for “{q}”</> : cat} <span className="text-sm font-normal text-slate-400">{shown.length} item{shown.length === 1 ? "" : "s"}</span></h2>
              {q && <Link href={hrefWith({ q: "", edit: "" })} className="text-sm text-slate-500 underline">Clear search</Link>}
              {cat && !q && shown.length > 0 && show !== "all" && (
                <form action={setSectionActiveAction} data-testid="section-active">{retInput}<input type="hidden" name="cat" value={cat} />{view && <input type="hidden" name="view" value={view} />}
                  <input type="hidden" name="active" value={show === "inactive" ? "1" : "0"} />
                  <button className={`rounded-lg border px-3 py-1.5 text-sm ${show === "inactive" ? "border-emerald-300 text-emerald-800" : "border-slate-300 text-slate-700"}`}>{show === "inactive" ? `Turn all ${shown.length} back on` : `Make this section inactive (${shown.length})`}</button>
                </form>)}
              {view === "design" && cat && !q && (
                <details className="w-full sm:w-auto" data-testid="section-options">
                  <summary className="cursor-pointer list-none rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 [&::-webkit-details-marker]:hidden">⋯ Section options</summary>
                  <div className="mt-2 space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm sm:absolute sm:right-4 sm:z-20 sm:w-96 sm:bg-white sm:shadow-lg">
                    <form action={arrangeDrawSectionAction} className="flex flex-wrap items-center gap-2">{retInput}<input type="hidden" name="name" value={cat} />
                      <span className="text-xs text-slate-500">Order in the drawing&apos;s list</span>
                      <button name="op" value="up" className="rounded-md border border-slate-300 bg-white px-3 py-1.5">↑ Up</button>
                      <button name="op" value="down" className="rounded-md border border-slate-300 bg-white px-3 py-1.5">↓ Down</button>
                      {!shown.length && <button name="op" value="remove" className="rounded-md border border-red-200 bg-white px-3 py-1.5 text-red-700">Remove section</button>}</form>
                    <form action={renameDrawSectionAction} className="flex flex-wrap items-end gap-2">{retInput}<input type="hidden" name="from" value={cat} />
                      <label className="min-w-0 flex-1 text-xs text-slate-600">Rename to<input name="to" required maxLength={60} defaultValue={cat} className={`${input} block w-full`} /></label>
                      <button className="rounded-md bg-violet-700 px-3 py-1.5 font-medium text-white">Rename</button></form>
                    <form action={moveToDrawSectionAction} className="flex flex-wrap items-end gap-2">{retInput}<input type="hidden" name="section" value={cat} />
                      <label className="min-w-0 flex-1 text-xs text-slate-600">Move an item here<select name="productId" required defaultValue="" className={`${input} block w-full`}>
                        <option value="" disabled>Pick an item…</option>
                        {moveChoices.filter((m) => drawSec(m) !== cat).map((m) => <option key={m.id} value={m.id}>{m.name} ({drawSec(m)})</option>)}</select></label>
                      <button className="rounded-md bg-slate-900 px-3 py-1.5 font-medium text-white">Move</button></form>
                  </div>
                </details>)}
            </div>)}

          <div className={`hidden border-b border-slate-200 bg-slate-50 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-slate-500 ${COLS}`}>
            <span>Name</span><span>Visual</span><span>Unit</span><span>Quantity</span><span className="text-right">Cost</span><span className="text-right">Price</span>
          </div>
          {grouped.map(([sec, list]) => (
            <div key={sec} data-testid="pb-group">
              {(q || !cat) && <h3 className="sticky top-0 z-[1] border-b border-slate-100 bg-white/95 px-4 py-1.5 text-xs font-semibold uppercase tracking-wide text-slate-400 backdrop-blur">{sec} · {list.length}</h3>}
              {!list.length && <p className="px-4 py-4 text-sm text-slate-500">No items yet. Use <b>⋯ Section options › Move an item here</b>, or open an item and pick this section.</p>}
              <ul className="divide-y divide-slate-100">{list.map((p) => {
                const look = lineLooks[p.id] ?? null, rule = ruleText(p), d = cleanProductDraw(p.drawing);
                return (
                  <li key={p.id} id={`item-${p.id}`} className="scroll-mt-20">
                    <Link href={hrefWith({ edit: p.id })} scroll={false} className={`flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-sky-50/60 ${COLS} md:items-center ${editing === p.id ? "bg-sky-50" : ""}`}>
                      <span className="min-w-0 flex-1">
                        <span className={`block font-medium ${p.active ? "text-sky-700" : "text-slate-400"}`}>{p.name}</span>
                        <span className="block truncate text-xs text-slate-500 md:hidden">{[rule || QTY_DEFAULT[p.unit], d?.hide ? "hidden in the design tool" : null, !p.active ? "inactive" : null].filter(Boolean).join(" · ")}</span>
                        <span className="hidden truncate text-xs text-slate-400 md:block">{[p.sku ? `SKU ${p.sku}` : null, p.choiceGroup ? `choice: ${p.choiceGroup}` : null, p.onPo ? `PO${p.vendor ? `: ${p.vendor.name}` : ""}` : null, p.arcsiteProductId ? "ArcSite" : null, d?.hide ? "hidden in the design tool" : null, !p.active ? "inactive" : null].filter(Boolean).join(" · ")}</span>
                      </span>
                      <span className="order-first md:order-none"><Visual p={p} look={look} /></span>
                      <span className="hidden text-slate-700 md:block">{UNIT[p.unit]}</span>
                      <span className="hidden min-w-0 md:block">{rule ? <span className="inline-block max-w-full truncate rounded-md border border-slate-300 px-2 py-1 text-xs text-slate-700">{rule}</span> : <span className="text-xs text-slate-500">{QTY_DEFAULT[p.unit]}</span>}</span>
                      <span className="hidden text-right tabular-nums text-slate-500 md:block">{usd(Number(p.materialCost) + Number(p.laborCost), 2)}</span>
                      <span className="shrink-0 text-right tabular-nums text-slate-900">{usd(p.price, 2)}<span className="text-xs text-slate-500 md:hidden">/{UNIT[p.unit]}</span></span>
                    </Link>
                  </li>);
              })}</ul>
            </div>
          ))}
          {!shown.length && !grouped.length && <p className="px-4 py-6 text-sm text-slate-500">No items match.</p>}
          <p className="border-t border-slate-200 px-4 py-3 text-sm text-slate-500">Total {shown.length} item{shown.length === 1 ? "" : "s"}</p>
        </section>
      </div>

      {/* ── the item's edit panel (slides over from the right, full screen on a phone) ── */}
      {(editP || editing === "new") && (
        <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={editP ? `Edit ${editP.name}` : "New item"}>
          <Link href={hrefWith({ edit: "" })} scroll={false} aria-label="Close" className="absolute inset-0 bg-slate-900/30" />
          <div className="relative flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl" data-testid="item-panel">
            <div className="flex items-center gap-2 border-b border-slate-200 px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
              <span aria-hidden>🏷️</span>
              <h2 className="min-w-0 flex-1 truncate text-lg font-semibold text-slate-900">{editP?.name ?? "New item"}</h2>
              {editP?.arcsiteProductId && <span className="rounded bg-sky-100 px-1.5 text-xs text-sky-800">ArcSite</span>}
              <Link href={hrefWith({ edit: "" })} scroll={false} aria-label="Close" className="rounded-lg border border-slate-200 px-3 py-1.5 text-lg leading-none text-slate-600">✕</Link>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[env(safe-area-inset-bottom)]">
              {banner("m-3")}
              <ProductForm p={editP ?? undefined} defSection={view === "design" ? undefined : cat || undefined} {...formProps} labor={link?.service} lineLook={editP ? lineLooks[editP.id] ?? null : null} />
              {editP && <div className="space-y-3 p-4 text-sm">
                <details data-testid="duplicate-item">
                  <summary className="cursor-pointer font-medium text-violet-700">⧉ Duplicate this item…</summary>
                  <form action={duplicateProductAction} className="mt-2 grid gap-2 rounded-md border border-violet-200 bg-white p-3 sm:grid-cols-3">
                    <input type="hidden" name="id" value={editP.id} />{retInput}{view === "design" && <input type="hidden" name="view" value="design" />}
                    <label className="text-xs text-slate-600">Name of the copy<input name="name" required defaultValue={`${editP.name} (copy)`} className={`${input} block w-full py-2 text-base sm:text-sm`} /></label>
                    <label className="text-xs text-slate-600">Proposal section<input name="section" list="pb-sections" defaultValue={editP.section ?? ""} className={`${input} block w-full py-2 text-base sm:text-sm`} /></label>
                    <label className="text-xs text-slate-600">Design tool section<input name="drawSection" list="dt-sections" defaultValue={cleanProductDraw(editP.drawing)?.section ?? ""} placeholder="Same as proposal" className={`${input} block w-full py-2 text-base sm:text-sm`} /></label>
                    <p className="text-xs text-slate-500 sm:col-span-2">Copies the price, costs, photo, swatch, picks, PO and design tool settings. Not the ArcSite SKU.</p>
                    <button className="rounded-md bg-violet-700 px-4 py-2 font-medium text-white">Make the copy</button>
                  </form>
                </details>
                {canDelete && (
                  <details>
                    <summary className="cursor-pointer text-red-700">Delete this item…</summary>
                    <form action={deleteProductAction} className="mt-2 flex flex-wrap items-center gap-3 rounded-md border border-red-200 bg-red-50 px-3 py-2">
                      <input type="hidden" name="id" value={editP.id} />{retInput}
                      <span className="text-red-900">Delete <b>{editP.name}</b> for good? Quotes that already use it keep their lines. To just hide it from new quotes, untick <i>Active</i> instead.</span>
                      <button className="rounded-md bg-red-700 px-3 py-1.5 font-medium text-white">Yes, delete</button>
                    </form>
                  </details>)}
              </div>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
