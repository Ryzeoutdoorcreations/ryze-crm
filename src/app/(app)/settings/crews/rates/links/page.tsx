import Link from "next/link";
import { db } from "@/lib/db";
import { allServices, lineKey, rateFor, serviceName, toRateRow } from "@/lib/install-rates";
import { requireCrewAdmin } from "../../access";
import { saveLinksAction } from "../actions";

const input = "rounded-md border border-slate-300 px-2 py-1.5 text-base sm:text-sm w-full";

/**
 * David (2026-11-29): reps' quote wording differs from the rate sheets, so he picks the service each quote item counts as.
 * Lists price book items plus line names used on quotes that aren't price book items.
 */
export default async function LinksPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; q?: string; show?: string }> }) {
  await requireCrewAdmin();
  const sp = await searchParams;
  const q = (sp.q ?? "").trim().toLowerCase();
  const [services, links, products, freeLines, rows] = await Promise.all([
    allServices(),
    db.serviceLink.findMany(),
    db.product.findMany({ where: { active: true }, select: { id: true, name: true, section: true }, orderBy: [{ section: "asc" }, { name: "asc" }] }),
    db.quoteLineItem.findMany({ where: { productId: null }, select: { name: true }, distinct: ["name"], orderBy: { name: "asc" }, take: 400 }),
    db.installRate.findMany({ orderBy: [{ sheet: { order: "asc" } }, { order: "asc" }] }),
  ]);
  const firstSheet = rows[0]?.sheetId;
  const sheetRows = rows.filter((r) => r.sheetId === firstSheet).map(toRateRow);
  const auto = (name: string) => { const hit = rateFor(sheetRows, { name, quantity: 1 }, false); return hit ? serviceName(hit.row) : null; };
  const byProduct = new Map(links.filter((l) => l.productId).map((l) => [l.productId!, l.service]));
  const byName = new Map(links.filter((l) => l.lineName).map((l) => [l.lineName!, l.service]));
  const items = [
    ...products.map((p) => ({ key: `p:${p.id}`, name: p.name, group: p.section || "Price book", linked: byProduct.get(p.id) ?? "" })),
    ...freeLines.filter((l) => !products.some((p) => lineKey(p.name) === lineKey(l.name))).map((l) => ({ key: `n:${l.name}`, name: l.name, group: "Typed on quotes (not in the price book)", linked: byName.get(lineKey(l.name)) ?? "" })),
  ].filter((i) => !q || i.name.toLowerCase().includes(q))
    .filter((i) => sp.show !== "unlinked" || !i.linked);
  const groups = [...new Set(items.map((i) => i.group))];

  return (
    <div className="space-y-4 max-w-4xl pb-24">
      <Link href="/settings/crews/rates" className="text-sm text-violet-700 hover:underline">← Install rate sheets</Link>
      <h1 className="text-2xl font-bold text-slate-900">Link quote items to services</h1>
      <p className="text-sm text-slate-600">Pick the rate sheet service each quote item counts as. <b>Automatic</b> guesses from the wording. Pick <b>Not sub work</b> for things a sub doesn&apos;t get paid for, like materials.</p>
      {sp.ok && <p className="rounded-md bg-green-50 border border-green-200 px-4 py-2 text-sm text-green-900">{sp.ok}</p>}
      {sp.error && <p className="rounded-md bg-red-50 border border-red-200 px-4 py-2 text-sm text-red-800">{sp.error}</p>}
      <form className="flex flex-wrap gap-2">
        <input name="q" defaultValue={sp.q} placeholder="Search items" className={`${input} max-w-xs`} />
        <select name="show" defaultValue={sp.show ?? ""} className={`${input} w-auto`}><option value="">All items</option><option value="unlinked">Not linked yet</option></select>
        <button className="rounded-md border border-slate-300 px-3 py-1.5 text-sm">Filter</button>
      </form>
      {!services.length && <p className="rounded-md bg-amber-50 border border-amber-200 px-4 py-2 text-sm text-amber-900">The rate sheets have no services yet.</p>}
      <form action={saveLinksAction} className="space-y-4">
        {groups.map((g) => (
          <section key={g} className="bg-white rounded-xl border border-slate-200">
            <h2 className="border-b border-slate-100 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{g}</h2>
            <ul className="divide-y divide-slate-100">{items.filter((i) => i.group === g).map((i) => {
              const guess = auto(i.name);
              return (
                <li key={i.key} className="grid gap-1 px-4 py-2 sm:grid-cols-[1fr_18rem] sm:items-center">
                  <span className="text-sm text-slate-900">{i.name}</span>
                  <select name={i.key} defaultValue={i.linked} className={input}>
                    <option value="">Automatic{guess ? `: ${guess}` : ": no match"}</option>
                    <option value="none">Not sub work</option>
                    {i.linked && i.linked !== "none" && !services.includes(i.linked) && <option value={i.linked}>{i.linked}</option>}
                    {services.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </li>);
            })}</ul>
          </section>
        ))}
        {!items.length && <p className="text-sm text-slate-500">No items match.</p>}
        <div className="fixed inset-x-0 bottom-16 z-10 flex justify-center px-4 sm:bottom-20">
          <button className="rounded-full bg-violet-700 px-6 py-3 font-medium text-white shadow-lg">Save links</button>
        </div>
      </form>
    </div>
  );
}
