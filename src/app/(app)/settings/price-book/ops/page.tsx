import Link from "next/link";
import { db } from "@/lib/db";
import { usd } from "@/lib/format";
import { getSetting } from "@/lib/settings";
import { locate, spotFor, type Addr } from "@/lib/geo";
import { opsItems, parseAddress } from "@/lib/ops-logistics";
import { OpsZoneMap } from "@/components/ops-zone-map";
import { requirePriceBookAdmin, saveOpsAction, saveTownAction } from "../actions";
import { townRates } from "@/lib/out-of-town";

export const dynamic = "force-dynamic";
export const metadata = { title: "Operations & Logistics" };
const input = "rounded-md border border-slate-300 bg-white px-2 py-2 text-base sm:text-sm";

/** Price book › Operations & Logistics (David 2026-12-03): the two items, and the in-town area drawn on a map */
export default async function OpsPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requirePriceBookAdmin();
  const sp = await searchParams;
  const [ops, address, props, town] = await Promise.all([opsItems(), getSetting("company.address"),
    db.property.findMany({ where: { street1: { not: null } }, orderBy: { createdAt: "desc" }, take: 400, select: { street1: true, city: true, state: true, zip: true, customer: { select: { displayName: true } } } }), townRates()]);
  const office = parseAddress(String(address));
  const addrs: Addr[] = props.map((p) => ({ street: p.street1, city: p.city, state: p.state, zip: p.zip }));
  // only addresses already looked up (plus city centres), so the page opens fast
  const spots = await locate([office, ...addrs], 1).catch(() => new Map());
  const o = spotFor(spots, office);
  const clients = props.flatMap((p, i) => { const s = spotFor(spots, addrs[i]); return s && !s.approx ? [{ lat: s.lat, lng: s.lng, name: p.customer.displayName }] : []; });
  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <Link href="/settings/price-book" className="text-sm text-violet-700">‹ Price book</Link>
      <h1 className="text-2xl font-bold text-slate-900">🚚 Operations &amp; Logistics · Out of town</h1>
      {sp.ok && <p className="rounded-md border border-green-200 bg-green-50 px-4 py-2 text-sm text-green-900">{sp.ok}</p>}
      {sp.error && <p className="rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">{sp.error}</p>}
      <p className="text-sm text-slate-600">Every quote made from a drawing gets one Operations &amp; Logistics line. Draw as many areas as you need: clients in a green (in-town) area get the standard one, clients in an orange (out-of-town) area get the out-of-town one.</p>
      {ops.all.length < 2 && <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">The price book has {ops.all.length} item named &quot;Operations &amp; Logistics&quot;. Add the second one (duplicate it and rename it, e.g. &quot;Operations &amp; Logistics - Out of town&quot;) to use this.</p>}
      <form action={saveOpsAction} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4">
        <input type="hidden" name="back" value="ops" />
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm text-slate-700"><span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-green-500" /> In town (standard)</span><select name="nearId" defaultValue={ops.near?.id ?? ""} className={`${input} mt-1 block w-full`}>
            {ops.all.map((x) => <option key={x.id} value={x.id}>{x.name} · {usd(x.price, 2)}</option>)}</select></label>
          <label className="text-sm text-slate-700"><span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-orange-400" /> Out of town</span><select name="farId" defaultValue={ops.far?.id ?? ""} className={`${input} mt-1 block w-full`}>
            <option value="">None (always the standard one)</option>{ops.all.map((x) => <option key={x.id} value={x.id}>{x.name} · {usd(x.price, 2)}</option>)}</select></label>
        </div>
        <OpsZoneMap initial={ops.zones ?? { areas: [], outside: "far" }} office={o ? [o.lat, o.lng] : [33.3062, -111.8413]} clients={clients} />
        <details className="text-sm text-slate-600">
          <summary className="cursor-pointer">No area drawn? Use miles instead</summary>
          <label className="mt-2 block text-xs">Out of town starts past (miles from the office, straight line). Only used when no area is drawn.
            <input name="farMiles" type="number" step="any" min={1} defaultValue={ops.farMiles} className={`${input} block w-32`} /></label>
        </details>
        <div className="flex justify-end"><button className="rounded-lg bg-violet-700 px-6 py-2.5 text-sm font-semibold text-white">Save</button></div>
      </form>
      {/* Out-of-town prices (David 2026-12-09): the same in-town / out-of-town areas raise the price book on out-of-town quotes */}
      <form id="town" action={saveTownAction} className="space-y-3 rounded-2xl border border-orange-200 bg-orange-50/50 p-4" data-testid="town-settings">
        <h2 className="text-lg font-semibold text-slate-900">Out-of-town prices</h2>
        <p className="text-sm text-slate-600">On a job in an out-of-town area (the orange areas above), every price book item on the quote goes up by this much. It&apos;s folded into the item&apos;s price, so the customer never sees a separate charge; reps see an &quot;Out of town&quot; note on each line. Block walls go up per foot of wall. An item can set its own amount (or 0 for none) in Price book › the item › Unit &amp; pricing.</p>
        <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" name="townOn" defaultChecked={town.on} className="h-5 w-5" /> Raise prices on out-of-town jobs</label>
        <div className="flex flex-wrap gap-4">
          <label className="text-sm text-slate-700">Per sq ft (turf, pavers…)<span className="relative mt-1 block w-32"><span className="pointer-events-none absolute inset-y-0 left-2 flex items-center text-slate-500">$</span><input name="townSqft" type="number" step="0.01" min={0} defaultValue={town.sqft} className={`${input} block w-full pl-5`} /></span></label>
          <label className="text-sm text-slate-700">Per linear ft (block walls, edging…)<span className="relative mt-1 block w-32"><span className="pointer-events-none absolute inset-y-0 left-2 flex items-center text-slate-500">$</span><input name="townLinft" type="number" step="0.01" min={0} defaultValue={town.linft} className={`${input} block w-full pl-5`} /></span></label>
        </div>
        <p className="text-xs text-slate-500">Items sold each, by the hour or by the ton only go up when the item sets its own amount. Operations &amp; Logistics never does (it has its own out-of-town item). Changes apply to quotes made or re-priced from now on.</p>
        <div className="flex justify-end"><button className="rounded-lg bg-violet-700 px-6 py-2.5 text-sm font-semibold text-white">Save</button></div>
      </form>
    </div>
  );
}
