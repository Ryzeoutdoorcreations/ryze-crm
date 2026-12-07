import Link from "next/link";
import { getSetting } from "@/lib/settings";
import { bbqCosts, bbqListEdits, bbqPrices, kitchenProducts } from "@/lib/bbq";
import { BBQ_PRICE_LABELS, DEFAULT_BBQ_COSTS, KIND_INFO, accessoryShape, parseColors, swatchBg, parseList, shortName, type BbqPrices } from "@/lib/bbq-design";
import { requirePriceBookAdmin } from "../price-book/actions";
import { addBbqProductAction, newBbqProductAction, removeBbqProductAction, saveBbqSettingsAction, setBbqItemTypeAction } from "./actions";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";
const area = "block w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-base sm:text-sm";
const usd = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });

/** The choices and prices in the 3D BBQ island & fire pit builder. Accessories come from the price book. */
export default async function BbqSettingsPage({ searchParams }: { searchParams: Promise<{ ok?: string; done?: string; error?: string }> }) {
  await requirePriceBookAdmin();
  const sp = await searchParams;
  const [styles, counter, stucco, stone] = await Promise.all([getSetting("bbq.counterStyles"), getSetting("bbq.counterColors"), getSetting("bbq.stuccoColors"),
    getSetting("bbq.stoneColors")]);
  const [price, cost, kp, edits, products] = await Promise.all([bbqPrices(), bbqCosts(), kitchenProducts(true), bbqListEdits(),
    db.product.findMany({ orderBy: [{ section: "asc" }, { name: "asc" }], select: { id: true, name: true, section: true, active: true } })]);
  const inList = new Set(kp.accessories.map((a) => a.id));
  const removed = products.filter((p) => edits.removed.has(p.id) && p.active);
  // Everything else in the price book, by section, for "Add an item".
  const others = new Map<string, { id: string; name: string }[]>();
  for (const p of products) if (p.active && !inList.has(p.id) && !edits.removed.has(p.id)) { const k = p.section || "No section"; others.set(k, [...(others.get(k) ?? []), p]); }
  const colorBox = (name: string, label: string, value: string, hint: string) => (
    <label className="block space-y-1.5">
      <span className="block font-semibold text-slate-900">{label}</span>
      <span className="block text-xs text-slate-500">{hint}</span>
      <textarea name={name} defaultValue={value} rows={Math.max(4, value.split("\n").length + 1)} className={area} />
      <span className="flex flex-wrap gap-2 pt-1">{parseColors(value).map((c) => (
        <span key={c.name} className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700">
          <span className="h-4 w-4 rounded-full border border-black/10" style={{ background: swatchBg(c) }} />{c.name}</span>))}</span>
    </label>);
  const keys = Object.keys(BBQ_PRICE_LABELS) as (keyof BbqPrices)[];
  return (
    <div className="max-w-3xl space-y-4">
      <div>
        <h1 className="text-xl font-bold text-slate-900">BBQ island designer</h1>
        <p className="text-sm text-slate-600">The choices and prices in the 3D BBQ island &amp; fire pit builder. Colors are one per line as <b>Name | #hex</b> (the hex code is only for the 3D picture).</p>
      </div>
      {sp.ok && <p className="rounded-md border border-green-200 bg-green-50 px-4 py-2 text-sm text-green-900">{sp.ok}</p>}
      <form action={saveBbqSettingsAction} className="space-y-5 rounded-xl border border-slate-200 bg-white p-4">
        <label className="block space-y-1.5">
          <span className="block font-semibold text-slate-900">Countertop styles</span>
          <span className="block text-xs text-slate-500">One per line. A name with &quot;granite&quot; draws speckles, &quot;concrete&quot; a matte finish.</span>
          <textarea name="counterStyles" defaultValue={styles} rows={Math.max(3, parseList(styles).length + 1)} className={area} />
        </label>
        {colorBox("counterColors", "Countertop colors", counter, "Add \"| picture link\" after the color to use a photo of the tile in 3D. Without a picture, names with Calacatta, Carrara, Statuario or marble draw veining.")}
        {colorBox("stuccoColors", "Stucco colors", stucco, "Island and fire pit facing.")}
        {colorBox("stoneColors", "Stacked stone colors", stone, "Island and fire pit facing. Add \"| picture link\" after the color to use a photo of the stone in 3D.")}
        <fieldset className="space-y-2">
          <legend className="font-semibold text-slate-900">Prices and costs</legend>
          <p className="text-xs text-slate-500">The builder puts these on the quote by itself (sections &quot;Outdoor kitchen&quot; and &quot;Fire pit&quot;, plus an Accept/Decline gas line permit choice). A price left at $0 shows the rep a warning.</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {keys.map((k) => (
              <label key={k} className={`block rounded-xl border p-2.5 ${price[k] ? "border-slate-200" : "border-amber-300 bg-amber-50"}`}>
                <span className="block text-sm font-medium text-slate-900">{BBQ_PRICE_LABELS[k][0]}</span>
                <span className="block text-xs text-slate-500">{BBQ_PRICE_LABELS[k][1]}</span>
                <span className="mt-1 grid grid-cols-2 gap-2">
                  <span className="block"><span className="block text-[11px] text-slate-500">Customer price</span>
                    <span className="flex items-center gap-1"><span className="text-slate-500">$</span>
                    <input name={`price.${k}`} defaultValue={price[k]} inputMode="decimal" className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-base sm:text-sm" /></span></span>
                  {k in DEFAULT_BBQ_COSTS && <span className="block"><span className="block text-[11px] text-slate-500">Ryze cost</span>
                    <span className="flex items-center gap-1"><span className="text-slate-500">$</span>
                    <input name={`cost.${k}`} defaultValue={cost[k as keyof typeof cost]} inputMode="decimal" className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-base sm:text-sm" /></span></span>}
                </span>
              </label>))}
          </div>
        </fieldset>
        <button className="rounded-lg bg-violet-700 px-5 py-2.5 text-sm font-semibold text-white">Save</button>
      </form>
      <section id="accessories" className="scroll-mt-20 space-y-3 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-700">
        <div>
          <h2 className="font-semibold text-slate-900">Grill &amp; accessories</h2>
          {sp.done && <p className="my-2 rounded-md border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-900">{sp.done}</p>}
          {sp.error && <p className="my-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{sp.error}</p>}
          <p className="text-xs text-slate-500">What reps can add in the builder. Each item uses its own price book price, cost and photo. The size in the name (like 20x14 or 32&quot;) sets its size in 3D. Tap <b>Edit</b> to change an item&apos;s name, price or photo in the price book. If the builder reads an item wrong (say a grill shows as an add-on), set its <b>Type</b>, width and height (inches) by hand. For doors and drawers the height is the door&apos;s; for a grill it&apos;s the hood above the counter.</p>
        </div>
        <ul className="divide-y divide-slate-100">
          {kp.accessories.filter((a) => !a.builtIn).map((a) => (
            <li key={a.id} className="py-2"><div className="flex items-center gap-3">
              {a.hasImage
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={`/settings/price-book/photo/${a.id}`} alt="" loading="lazy" className="h-10 w-10 shrink-0 rounded-lg bg-slate-50 object-cover" />
                : <span className="h-10 w-10 shrink-0 rounded-lg bg-slate-100" />}
              <span className="min-w-0 flex-1">
                <span className="block font-medium leading-tight text-slate-900">{shortName(a.name)}</span>
                <span className="block text-xs text-slate-500">{a.mount === "none" ? "add-on (not drawn in 3D)" : `${a.mount === "top" ? "countertop" : "front"}, ${Math.round(a.w * 12)}″ wide`} · {usd(a.price)} · cost {usd(a.cost)}</span>
              </span>
              <Link href={`/settings/price-book?${new URLSearchParams({ q: a.name, edit: a.id })}#item-${a.id}`} className="min-h-9 shrink-0 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700">Edit</Link>
              <form action={removeBbqProductAction}><input type="hidden" name="id" value={a.id} />
                <button className="min-h-9 shrink-0 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-700">Remove</button></form>
              </div>
              <form action={setBbqItemTypeAction} className="mt-1.5 flex flex-wrap items-center gap-2 pl-[3.25rem] text-xs">
                <input type="hidden" name="id" value={a.id} />
                <label className="flex min-w-0 max-w-full items-center gap-1 text-slate-500">Type
                  <select name="kind" defaultValue={edits.types[a.id]?.kind ?? "auto"} className="min-h-9 w-52 max-w-full rounded-lg border border-slate-300 bg-white px-1.5 text-base text-slate-800 sm:text-xs">
                    <option value="auto">From the name ({KIND_INFO[accessoryShape(a.name).kind].label.toLowerCase()})</option>
                    {(Object.keys(KIND_INFO) as (keyof typeof KIND_INFO)[]).map((k) => <option key={k} value={k}>{KIND_INFO[k].label}</option>)}
                  </select></label>
                <label className="flex items-center gap-1 text-slate-500">Width
                  <input name="w" inputMode="decimal" defaultValue={edits.types[a.id]?.w ?? ""} placeholder={a.w ? String(Math.round(a.w * 12)) : "—"} className="min-h-9 w-14 rounded-lg border border-slate-300 px-1.5 text-base sm:text-xs" />″</label>
                <label className="flex items-center gap-1 text-slate-500">Height
                  <input name="h" inputMode="decimal" defaultValue={edits.types[a.id]?.h ?? ""} placeholder={a.h ? String(Math.round(a.h * 12)) : "—"} className="min-h-9 w-14 rounded-lg border border-slate-300 px-1.5 text-base sm:text-xs" />″</label>
                <button className="min-h-9 rounded-lg border border-violet-300 px-3 font-semibold text-violet-800">Save</button>
              </form>
            </li>))}
          {!kp.accessories.some((a) => !a.builtIn) && <li className="py-1.5 text-slate-500">None yet. Add one below.</li>}
          <li className="py-2 text-xs text-slate-500">Always in the builder: <b className="text-slate-700">Blackstone griddle (36″ cutout)</b>. Ryze doesn&apos;t sell it, so it&apos;s a shape only: it shows in 3D and on the builder drawing with its cutout, and never adds a price to the quote.</li>
        </ul>
        {removed.length > 0 && (
          <details className="rounded-lg bg-slate-50 p-3">
            <summary className="cursor-pointer text-xs font-semibold text-slate-600">Removed from the builder ({removed.length})</summary>
            <ul className="mt-2 divide-y divide-slate-200">
              {removed.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-2 py-1.5">
                  <span className="text-slate-600">{shortName(p.name)}</span>
                  <form action={addBbqProductAction}><input type="hidden" name="id" value={p.id} />
                    <button className="min-h-9 rounded-lg border border-violet-300 px-3 py-1.5 text-xs font-semibold text-violet-800">Put back</button></form>
                </li>))}
            </ul>
          </details>)}
        <form action={addBbqProductAction} className="space-y-1.5 border-t border-slate-100 pt-3">
          <label className="block font-semibold text-slate-900" htmlFor="bbq-add">Add an item that&apos;s already in the price book</label>
          <div className="flex flex-wrap gap-2">
            <select id="bbq-add" name="id" required defaultValue="" className="min-h-11 min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2 text-base sm:text-sm">
              <option value="" disabled>Pick an item…</option>
              {[...others.entries()].map(([sec, list]) => (
                <optgroup key={sec} label={sec}>{list.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</optgroup>))}
            </select>
            <button className="min-h-11 rounded-lg bg-violet-700 px-4 text-sm font-semibold text-white">Add</button>
          </div>
        </form>
        <details className="border-t border-slate-100 pt-3">
          <summary className="cursor-pointer font-semibold text-violet-700">+ Create a new item</summary>
          <form action={newBbqProductAction} className="mt-2 grid gap-2 sm:grid-cols-2">
            <label className="block sm:col-span-2"><span className="block text-xs text-slate-600">Name (put the width in it, like Lion L75000 32&quot; Grill or 20x14 Access Door)</span>
              <input name="name" required className="w-full rounded-lg border border-slate-300 px-2 py-2 text-base sm:text-sm" /></label>
            <label className="block"><span className="block text-xs text-slate-600">Customer price</span>
              <input name="price" inputMode="decimal" placeholder="$" className="w-full rounded-lg border border-slate-300 px-2 py-2 text-base sm:text-sm" /></label>
            <label className="block"><span className="block text-xs text-slate-600">Ryze cost</span>
              <input name="cost" inputMode="decimal" placeholder="$" className="w-full rounded-lg border border-slate-300 px-2 py-2 text-base sm:text-sm" /></label>
            <label className="block sm:col-span-2"><span className="block text-xs text-slate-600">Description (shows on the quote)</span>
              <textarea name="description" rows={2} className="w-full rounded-lg border border-slate-300 px-2 py-2 text-base sm:text-sm" /></label>
            <label className="block sm:col-span-2"><span className="block text-xs text-slate-600">Photo</span>
              <input name="photo" type="file" accept="image/*" className="block max-w-full text-sm" /></label>
            <button className="min-h-11 rounded-lg bg-violet-700 px-4 text-sm font-semibold text-white sm:col-span-2 sm:justify-self-start">Create and add</button>
          </form>
        </details>
      </section>
    </div>
  );
}
