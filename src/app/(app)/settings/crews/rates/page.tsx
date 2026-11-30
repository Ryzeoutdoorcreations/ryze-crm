import Link from "next/link";
import { db } from "@/lib/db";
import { requireCrewAdmin } from "../access";
import { addRateAction, removeRateAction, saveRateAction, saveSheetAction } from "./actions";

const input = "rounded-md border border-slate-300 px-2 py-1.5 text-base sm:text-sm w-full";
const UNITS = ["sq ft", "lin ft", "ea", "ton", "hr", "cu yd"];
const n = (v: unknown) => (v === null || v === undefined ? "" : String(Number(v)));

/** One service row: every field editable. Used for existing rows and the blank "add" row. */
function RateFields({ r }: { r?: { name: string; service: string; matches: string; unit: string; minQty: unknown; maxQty: unknown; rate: unknown; rateOutOfTown: unknown } }) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-[2fr_6rem_6rem_6rem_5rem_5rem]">
      <label className="col-span-2 text-xs text-slate-600 sm:col-span-1">Service<input name="name" required defaultValue={r?.name} className={input} /></label>
      <label className="text-xs text-slate-600">In valley $<input name="rate" inputMode="decimal" required defaultValue={n(r?.rate)} className={input} /></label>
      <label className="text-xs text-slate-600">Out of town $<input name="rateOutOfTown" inputMode="decimal" defaultValue={n(r?.rateOutOfTown)} placeholder="Same" className={input} /></label>
      <label className="text-xs text-slate-600">Per<select name="unit" defaultValue={r?.unit ?? "sq ft"} className={input}>{[...new Set([r?.unit ?? "sq ft", ...UNITS])].map((u) => <option key={u}>{u}</option>)}</select></label>
      <label className="text-xs text-slate-600">From qty<input name="minQty" inputMode="decimal" defaultValue={n(r?.minQty)} placeholder="Any" className={input} /></label>
      <label className="text-xs text-slate-600">To qty<input name="maxQty" inputMode="decimal" defaultValue={n(r?.maxQty)} placeholder="Any" className={input} /></label>
      <details className="col-span-2 text-xs text-slate-500 sm:col-span-6">
        <summary className="cursor-pointer">Group and keywords</summary>
        <div className="mt-1 grid gap-2 sm:grid-cols-2">
          <label>Service group (size tiers share one, e.g. &quot;Turf installation&quot;)<input name="service" defaultValue={r?.service} className={input} /></label>
          <label>Keywords that find it on unlinked quote lines, comma separated<input name="matches" defaultValue={r?.matches} placeholder="turf, artificial grass" className={input} /></label>
        </div>
      </details>
    </div>
  );
}

/** Ryze's sub install rate sheets (Luxury and Subcontractor): in-valley and out-of-town rates, turf size tiers. */
export default async function RatesPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requireCrewAdmin();
  const sp = await searchParams;
  const sheets = await db.rateSheet.findMany({ orderBy: { order: "asc" },
    include: { rates: { orderBy: [{ order: "asc" }, { name: "asc" }] }, crews: { where: { active: true }, select: { name: true }, orderBy: { name: "asc" } } } });
  const links = await db.serviceLink.count();
  return (
    <div className="space-y-5 max-w-5xl">
      <Link href="/settings/crews" className="text-sm text-violet-700 hover:underline">← Crews</Link>
      <h1 className="text-2xl font-bold text-slate-900">Install rate sheets</h1>
      <p className="text-sm text-slate-600">What a sub gets paid per unit. Pick each sub&apos;s sheet on the Crews page. On <Link href="/payouts?tab=sub" className="text-violet-700 underline">Sub pay</Link>, each job&apos;s quantities are multiplied by these rates, using the out-of-town rate when the job&apos;s city is on the sheet&apos;s out-of-town list.</p>
      <Link href="/settings/crews/rates/links" className="block rounded-xl border border-violet-300 bg-violet-50 px-4 py-3 text-sm text-violet-900">
        <b>Link quote items to services →</b> Your reps&apos; quote items are worded differently from these sheets. Pick which service each one counts as. ({links} linked so far)</Link>
      {sp.ok && <p className="rounded-md bg-green-50 border border-green-200 px-4 py-2 text-sm text-green-900">{sp.ok}</p>}
      {sp.error && <p className="rounded-md bg-red-50 border border-red-200 px-4 py-2 text-sm text-red-800">{sp.error}</p>}
      {sheets.map((s) => (
        <details key={s.id} className="bg-white rounded-xl border border-slate-200" open={sheets.length === 1}>
          <summary className="cursor-pointer px-4 py-3">
            <span className="font-semibold text-slate-900">{s.name}</span>
            <span className="ml-2 text-sm text-slate-500">{s.rates.length} services · {s.crews.length ? `Subs: ${s.crews.map((c) => c.name).join(", ")}` : "no subs on it yet"}</span>
          </summary>
          <div className="space-y-3 border-t border-slate-100 p-4">
            <form action={saveSheetAction} className="grid gap-2 sm:grid-cols-[14rem_1fr_auto] sm:items-end">
              <input type="hidden" name="id" value={s.id} />
              <label className="text-xs text-slate-600">Sheet name<input name="name" defaultValue={s.name} className={input} /></label>
              <label className="text-xs text-slate-600">Out-of-town cities (comma separated)<input name="outOfTownCities" defaultValue={s.outOfTownCities} className={input} /></label>
              <button className="rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-700">Save</button>
            </form>
            <ul className="space-y-2">
              {s.rates.map((r) => (
                <li key={r.id} className="rounded-lg border border-slate-200 p-3">
                  <form action={saveRateAction} className="space-y-2">
                    <input type="hidden" name="id" value={r.id} />
                    <RateFields r={r} />
                    <div className="flex gap-2">
                      <button className="rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-700">Save</button>
                      <button formAction={removeRateAction} className="rounded-md px-3 py-1.5 text-sm text-red-700 hover:underline">Remove</button>
                    </div>
                  </form>
                </li>))}
            </ul>
            <details className="rounded-lg border border-violet-200 bg-violet-50/40 p-3 text-sm">
              <summary className="cursor-pointer font-medium text-violet-800">+ Add a service</summary>
              <form action={addRateAction} className="mt-2 space-y-2">
                <input type="hidden" name="sheetId" value={s.id} />
                <RateFields />
                <button className="rounded-md bg-violet-700 px-4 py-2 font-medium text-white">Add</button>
              </form>
            </details>
          </div>
        </details>
      ))}
    </div>
  );
}
