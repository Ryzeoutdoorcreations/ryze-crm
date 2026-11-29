import Link from "next/link";
import { db } from "@/lib/db";
import { requireCrewAdmin } from "../access";
import { addRatesAction, removeRateAction, renameSheetAction, saveRateAction } from "./actions";

const input = "rounded-md border border-slate-300 px-3 py-2 text-base sm:text-sm";
const UNITS = ["sq ft", "lin ft", "ea", "hr", "cu yd", "ton"];

/** Ryze's two install rate sheets: what a sub should bill per unit of each item. */
export default async function RatesPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requireCrewAdmin();
  const sp = await searchParams;
  const [sheets, products] = await Promise.all([
    db.rateSheet.findMany({ orderBy: { order: "asc" }, include: { rates: { orderBy: { name: "asc" } }, crews: { where: { active: true }, select: { name: true }, orderBy: { name: "asc" } } } }),
    db.product.findMany({ where: { active: true }, select: { name: true }, orderBy: { name: "asc" }, distinct: ["name"] }),
  ]);
  return (
    <div className="space-y-5 max-w-4xl">
      <Link href="/settings/crews" className="text-sm text-violet-700 hover:underline">← Crews</Link>
      <h1 className="text-2xl font-bold text-slate-900">Install rates</h1>
      <p className="text-sm text-slate-600">What a sub should bill per unit for each item. Each sub is on one sheet (pick it on the Crews page). On <Link href="/payouts?tab=sub" className="text-violet-700 underline">Sub pay</Link>, each job&apos;s contract quantities are multiplied by these rates and compared to the sub&apos;s invoice. The item name has to match the line name on the contract (the price book name).</p>
      {sp.ok && <p className="rounded-md bg-green-50 border border-green-200 px-4 py-2 text-sm text-green-900">{sp.ok}</p>}
      {sp.error && <p className="rounded-md bg-red-50 border border-red-200 px-4 py-2 text-sm text-red-800">{sp.error}</p>}
      <datalist id="price-book">{products.map((p) => <option key={p.name} value={p.name} />)}</datalist>
      {sheets.map((s) => (
        <section key={s.id} className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
          <form action={renameSheetAction} className="flex flex-wrap items-center gap-2">
            <input type="hidden" name="id" value={s.id} />
            <input name="name" defaultValue={s.name} className={`${input} font-semibold w-60`} aria-label="Sheet name" />
            <button className="rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-700">Rename</button>
            <span className="text-xs text-slate-500">{s.crews.length ? `Subs on it: ${s.crews.map((c) => c.name).join(", ")}` : "No subs on it yet"}</span>
          </form>
          {s.rates.length ? (
            <div className="divide-y divide-slate-100 rounded-lg border border-slate-100">
              {s.rates.map((r) => (
                <div key={r.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
                  <form action={saveRateAction} className="flex flex-1 flex-wrap items-center gap-2">
                    <input type="hidden" name="id" value={r.id} />
                    <span className="min-w-40 flex-1 font-medium">{r.name}</span>
                    <span className="text-slate-500">$</span>
                    <input name="rate" inputMode="decimal" defaultValue={Number(r.rate).toFixed(2)} className={`${input} w-24`} aria-label="Rate" />
                    <select name="unit" defaultValue={r.unit} className={input} aria-label="Per">{[...new Set([r.unit, ...UNITS])].map((u) => <option key={u}>{u}</option>)}</select>
                    <button className="rounded-md border border-slate-300 px-3 py-2 text-slate-700">Save</button>
                  </form>
                  <form action={removeRateAction}><input type="hidden" name="id" value={r.id} /><button className="rounded-md px-2 py-2 text-xs text-red-700 hover:underline">Remove</button></form>
                </div>))}
            </div>
          ) : <p className="text-sm text-slate-500">No rates yet.</p>}
          <details className="rounded-lg border border-violet-200 bg-violet-50/40 px-3 py-2 text-sm" open={!s.rates.length}>
            <summary className="cursor-pointer py-1 font-medium text-violet-800">+ Add rates</summary>
            <form action={addRatesAction} className="mt-2 space-y-2">
              <input type="hidden" name="sheetId" value={s.id} />
              <div className="flex flex-wrap items-end gap-2">
                <label className="text-xs text-slate-600 grow">Item (from the price book)<input name="name" list="price-book" className={`${input} block w-full`} /></label>
                <label className="text-xs text-slate-600">Rate $<input name="rate" inputMode="decimal" className={`${input} block w-24`} /></label>
                <label className="text-xs text-slate-600">Per<select name="unit" defaultValue="sq ft" className={`${input} block`}>{UNITS.map((u) => <option key={u}>{u}</option>)}</select></label>
              </div>
              <label className="block text-xs text-slate-600">Or paste many at once, one per line: <i>Item | rate | unit</i> (e.g. copied from your spreadsheet)
                <textarea name="bulk" rows={3} placeholder={"Artificial turf | 2.25 | sq ft\nPaver patio | 4.50 | sq ft"} className={`${input} block w-full font-mono`} /></label>
              <button className="rounded-md bg-violet-700 px-4 py-2 font-medium text-white">Add</button>
            </form>
          </details>
        </section>
      ))}
    </div>
  );
}
