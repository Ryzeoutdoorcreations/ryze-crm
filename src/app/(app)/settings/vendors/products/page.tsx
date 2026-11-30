import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireVendorAdmin } from "../access";
import { saveProductVendorsAction } from "../actions";

const sel = "rounded-md border border-slate-300 bg-white px-2 py-2 text-base sm:text-sm";

/** Pick which vendor each price book product is bought from. Purchase orders use this before any word matching. */
export default async function ProductVendorsPage({ searchParams }: { searchParams: Promise<{ q?: string; show?: string; ok?: string }> }) {
  await requireVendorAdmin();
  const { q = "", show = "", ok } = await searchParams;
  const term = q.trim();
  const vendors = await db.vendor.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } });
  const base: Prisma.ProductWhereInput = { active: true };
  const where: Prisma.ProductWhereInput = { ...base,
    ...(show === "none" ? { vendorId: null, onPo: true } : show === "off" ? { onPo: false } : show ? { vendorId: show, onPo: true } : {}),
    ...(term ? { OR: [{ name: { contains: term, mode: "insensitive" } }, { sku: { contains: term, mode: "insensitive" } }, { section: { contains: term, mode: "insensitive" } }] } : {}) };
  const [products, counts] = await Promise.all([
    db.product.findMany({ where, orderBy: [{ section: "asc" }, { name: "asc" }], take: 600, select: { id: true, name: true, sku: true, section: true, vendorId: true, onPo: true, imageMime: true } }),
    db.product.groupBy({ by: ["vendorId", "onPo"], where: base, _count: true }),
  ]);
  const n = (id: string | null) => counts.filter((c) => c.onPo && c.vendorId === id).reduce((a, c) => a + c._count, 0);
  const off = counts.filter((c) => !c.onPo).reduce((a, c) => a + c._count, 0);
  const total = counts.reduce((a, c) => a + c._count, 0);
  const sections = new Map<string, typeof products>();
  for (const p of products) sections.set(p.section ?? "", [...(sections.get(p.section ?? "") ?? []), p]);
  const qs = (o: Record<string, string>) => `?${new URLSearchParams(Object.fromEntries(Object.entries({ q: term, show, ...o }).filter(([, v]) => v)))}`;
  const chip = (on: boolean) => `rounded-full border px-3 py-1.5 text-sm ${on ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 bg-white"}`;
  const back = `/settings/vendors/products${qs({})}`.replace(/\?$/, "");
  return (
    <div className="space-y-4 max-w-4xl pb-24">
      <Link href="/settings/vendors" className="text-sm text-violet-700 hover:underline">← Vendors &amp; materials</Link>
      <div>
        <h1 className="text-2xl font-bold text-slate-900">What goes on purchase orders</h1>
        <p className="mt-1 text-sm text-slate-600">Pick the vendor for each product. Set installation, labor and demo items to <b>Don&apos;t order</b> so they never go on a PO. Products left on <i>Automatic</i> go by the vendor&apos;s &quot;Supplies&quot; words. The same switch is on each item in the Price book.
          Use the dropdown on a section heading to set the whole section at once.</p>
      </div>
      {ok && <p className="rounded-md bg-green-50 border border-green-200 px-4 py-2 text-sm text-green-900">{ok}</p>}
      <div className="flex flex-wrap gap-2">
        <Link href={qs({ show: "" })} className={chip(!show)}>All <span className="opacity-60">{total}</span></Link>
        <Link href={qs({ show: "none" })} className={chip(show === "none")}>Ordered, no vendor yet <span className="opacity-60">{n(null)}</span></Link>
        <Link href={qs({ show: "off" })} className={chip(show === "off")}>Don&apos;t order <span className="opacity-60">{off}</span></Link>
        {vendors.map((v) => <Link key={v.id} href={qs({ show: v.id })} className={chip(show === v.id)}>{v.name} <span className="opacity-60">{n(v.id)}</span></Link>)}
      </div>
      <form className="flex gap-2">
        {show && <input type="hidden" name="show" value={show} />}
        <input name="q" defaultValue={term} placeholder="Search name, SKU or section" className="flex-1 rounded-md border border-slate-300 px-3 py-2 text-base sm:text-sm" />
        <button className="rounded-md bg-slate-900 px-4 text-sm text-white">Search</button>
      </form>
      {!products.length ? <p className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500">{total ? "No products match." : "The price book is empty. Products show up here once they're in Settings → Price book."}</p> : (
        <form action={saveProductVendorsAction} className="space-y-4">
          <input type="hidden" name="back" value={back} />
          {[...sections].map(([section, rows]) => (
            <section key={section} className="rounded-xl border border-slate-200 bg-white">
              <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-3">
                <h2 className="mr-auto font-semibold text-slate-900">{section || "No section"} <span className="text-sm font-normal text-slate-400">{rows.length}</span></h2>
                <select name={`s_${section}`} defaultValue="" className={sel} aria-label={`Vendor for all of ${section || "no section"}`}>
                  <option value="">Set all to…</option>{vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}<option value="none">Automatic</option><option value="off">Don&apos;t order</option></select>
              </div>
              <ul className="divide-y divide-slate-100">{rows.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-sm">
                  {p.imageMime ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={`/settings/price-book/photo/${p.id}`} alt="" loading="lazy" className="h-10 w-10 rounded-md border border-slate-200 object-cover" />
                  ) : <div className="h-10 w-10 rounded-md bg-slate-100" />}
                  <div className="min-w-0 flex-1"><p className="font-medium text-slate-900">{p.name}</p>{p.sku && <p className="text-xs text-slate-500">SKU {p.sku}</p>}</div>
                  <select name={`v_${p.id}`} defaultValue={!p.onPo ? "off" : p.vendorId ?? ""} className={`${sel} w-full sm:w-60 ${!p.onPo ? "bg-slate-100 text-slate-500" : p.vendorId ? "" : "text-slate-500"}`} aria-label={`Vendor for ${p.name}`}>
                    <option value="">Automatic</option>{vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}<option value="off">Don&apos;t order</option></select>
                </li>))}</ul>
            </section>
          ))}
          <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] flex justify-end">
            <button className="rounded-full bg-violet-700 px-6 py-3 text-sm font-semibold text-white shadow-lg">Save vendors</button>
          </div>
        </form>
      )}
    </div>
  );
}
