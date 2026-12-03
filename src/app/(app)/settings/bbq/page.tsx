import Link from "next/link";
import { getSetting } from "@/lib/settings";
import { bbqCosts, bbqPrices, kitchenProducts } from "@/lib/bbq";
import { BBQ_PRICE_LABELS, DEFAULT_BBQ_COSTS, parseColors, swatchBg, parseList, shortName, type BbqPrices } from "@/lib/bbq-design";
import { requirePriceBookAdmin } from "../price-book/actions";
import { saveBbqSettingsAction } from "./actions";

export const dynamic = "force-dynamic";
const area = "block w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-base sm:text-sm";
const usd = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });

/** The choices and prices in the 3D BBQ island & fire pit builder. Accessories come from the price book. */
export default async function BbqSettingsPage({ searchParams }: { searchParams: Promise<{ ok?: string }> }) {
  await requirePriceBookAdmin();
  const sp = await searchParams;
  const [styles, counter, stucco, stone] = await Promise.all([getSetting("bbq.counterStyles"), getSetting("bbq.counterColors"), getSetting("bbq.stuccoColors"),
    getSetting("bbq.stoneColors")]);
  const [price, cost, kp] = await Promise.all([bbqPrices(), bbqCosts(), kitchenProducts(true)]);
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
      <section className="space-y-2 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-700">
        <h2 className="font-semibold text-slate-900">Grill &amp; accessories (from the price book)</h2>
        <p className="text-xs text-slate-500">Every active price book item named &quot;BBQ Kitchen- …&quot; (or in a BBQ / outdoor kitchen section) shows up in the builder with its own price, cost and photo. The size in the name (like 20x14 or 32&quot;) sets its size in 3D. Change them in the <Link href="/settings/price-book" className="text-violet-700 underline">price book</Link>.</p>
        <ul className="divide-y divide-slate-100">
          {kp.accessories.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
              <span>{shortName(a.name)}</span>
              <span className="text-xs text-slate-500">{a.mount === "none" ? "add-on" : `${a.mount === "top" ? "countertop" : "front"}, ${Math.round(a.w * 12)}″ wide`} · {usd(a.price)} · cost {usd(a.cost)}</span>
            </li>))}
          {!kp.accessories.length && <li className="py-1.5 text-slate-500">None found.</li>}
        </ul>
      </section>
    </div>
  );
}
