import Link from "next/link";
import { db } from "@/lib/db";
import { can } from "@/lib/permissions";
import { swatchUrl } from "@/lib/selections";
import { requirePriceBookAdmin } from "../price-book/actions";
import { addOptionsAction, deleteGroupAction, deleteOptionAction, linkSectionAction, saveGroupAction, saveOptionAction, setLinkedProductsAction, unlinkProductAction } from "./actions";
import { ProductPicker } from "./product-picker";

export const dynamic = "force-dynamic";
const input = "rounded-md border border-slate-300 px-2 py-1.5 text-sm";
const btn = "rounded-md bg-violet-700 px-3 py-1.5 text-sm font-medium text-white";

export default async function SelectionsPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; g?: string }> }) {
  const { perms } = await requirePriceBookAdmin();
  const sp = await searchParams;
  const canDelete = can(perms, "settings", "delete") || can(perms, "quotes", "delete");
  const [groups, sectionRows, allProducts] = await Promise.all([
    db.selectionGroup.findMany({ orderBy: [{ order: "asc" }, { name: "asc" }], include: {
      options: { orderBy: [{ order: "asc" }, { name: "asc" }], select: { id: true, name: true, description: true, unitPriceDiff: true, imageMime: true, updatedAt: true, active: true } },
      products: { orderBy: { name: "asc" }, select: { id: true, name: true, section: true } } } }),
    db.product.findMany({ where: { section: { not: null } }, distinct: ["section"], select: { section: true }, orderBy: { section: "asc" } }),
    db.product.findMany({ where: { active: true }, orderBy: [{ name: "asc" }], select: { id: true, name: true, section: true } }),
  ]);
  const sections = sectionRows.map((r) => r.section!);
  return (
    <div className="max-w-5xl space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Colors &amp; materials</h1>
        <p className="text-sm text-slate-600">Make a group for each choice the customer makes on the proposal (Paver color, Paver pattern, Gravel color, Stone type) and add a swatch photo for each option. Then link the group to price book items: every quote line for those items shows a <b>Choose your color</b> row the customer can tap through. A swatch can add a price per unit (for premium colors); leave it at 0 for no charge.</p>
      </div>
      {sp.ok && <p className="rounded-md border border-green-200 bg-green-50 px-4 py-2 text-sm text-green-900">{sp.ok}</p>}
      {sp.error && <p className="rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">{sp.error}</p>}

      <form action={saveGroupAction} className="flex flex-wrap items-end gap-2 rounded-xl border border-slate-200 bg-white p-4">
        <label className="text-xs text-slate-600">New group<input name="name" required placeholder="e.g. Paver color" className={`${input} block w-64`} /></label>
        <button className={btn}>Add group</button>
      </form>

      {groups.map((g) => (
        <details key={g.id} id={`g-${g.id}`} open={sp.g === g.id} className="group rounded-xl border border-slate-200 bg-white">
          <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 hover:bg-slate-50">
            <span className="text-slate-400 transition group-open:rotate-90">▶</span>
            <span className="flex -space-x-2">{g.options.filter((o) => o.imageMime).slice(0, 5).map((o) => <img key={o.id} src={swatchUrl(o)!} alt="" className="h-9 w-9 rounded-full border-2 border-white object-cover" />)}
              {!g.options.some((o) => o.imageMime) && <span className="h-9 w-9 rounded-full bg-slate-100" />}</span>
            <span className="flex-1 font-semibold text-slate-900">{g.name}</span>
            <span className="text-sm text-slate-500">{g.options.length} swatch{g.options.length === 1 ? "" : "es"} · {g.products.length} item{g.products.length === 1 ? "" : "s"}</span>
          </summary>
          <div className="space-y-4 border-t border-slate-100 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <form action={saveGroupAction} className="flex items-center gap-2"><input type="hidden" name="id" value={g.id} />
              <input name="name" defaultValue={g.name} className={`${input} w-56 font-semibold`} /><button className="rounded-md border border-slate-300 px-2 py-1.5 text-xs">Rename</button></form>
            {canDelete && (
              <details className="ml-auto text-sm"><summary className="cursor-pointer text-red-700">Delete group…</summary>
                <form action={deleteGroupAction} className="mt-1 flex items-center gap-2"><input type="hidden" name="id" value={g.id} />
                  <span className="text-red-900">Delete {g.name} and its swatches?</span><button className="rounded-md bg-red-700 px-2 py-1 text-white">Yes, delete</button></form></details>
            )}
          </div>

          <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6">
            {g.options.map((o) => (
              <details key={o.id} className={`rounded-lg border ${o.active ? "border-slate-200" : "border-dashed border-slate-300 opacity-60"}`}>
                <summary className="cursor-pointer list-none">
                  {o.imageMime ? <img src={swatchUrl(o)!} alt="" className="aspect-square w-full rounded-t-lg object-cover" /> : <span className="grid aspect-square w-full place-items-center rounded-t-lg bg-slate-100 text-xs text-slate-500">No photo</span>}
                  <span className="block truncate px-2 pt-1 text-sm font-medium text-slate-900">{o.name}</span>
                  <span className="block px-2 pb-1.5 text-xs text-slate-500">{Number(o.unitPriceDiff) ? `+$${Number(o.unitPriceDiff).toFixed(2)} per unit` : "No extra charge"}{o.active ? "" : " · hidden"}</span>
                </summary>
                <form action={saveOptionAction} className="space-y-2 border-t border-slate-100 p-2 text-xs text-slate-600">
                  <input type="hidden" name="id" value={o.id} />
                  <label className="block">Name<input name="name" defaultValue={o.name} className={`${input} block w-full`} /></label>
                  <label className="block">Note for the customer<input name="description" defaultValue={o.description ?? ""} className={`${input} block w-full`} /></label>
                  <label className="block">Extra per unit ($)<input name="unitPriceDiff" type="number" step="0.01" defaultValue={Number(o.unitPriceDiff)} className={`${input} block w-full`} /></label>
                  <label className="block">{o.imageMime ? "Replace photo" : "Photo"}<input name="photo" type="file" accept="image/*" className="block w-full text-xs" /></label>
                  {o.imageMime && <label className="flex items-center gap-1"><input type="checkbox" name="removePhoto" /> remove photo</label>}
                  <label className="flex items-center gap-1"><input type="checkbox" name="active" defaultChecked={o.active} /> show to customers</label>
                  <button className={`${btn} w-full`}>Save</button>
                </form>
                <form action={deleteOptionAction} className="px-2 pb-2"><input type="hidden" name="id" value={o.id} /><button className="text-xs text-red-700 underline">Delete swatch</button></form>
              </details>
            ))}
          </div>

          <form action={addOptionsAction} className="space-y-2 rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
            <input type="hidden" name="groupId" value={g.id} />
            <p className="text-sm font-medium text-slate-800">Add swatches</p>
            <p>Fastest: choose several photos at once and each becomes a swatch named after its file (toscana.jpg becomes Toscana). Or type a name for a single swatch.</p>
            <div className="flex flex-wrap items-end gap-2">
              <label>Photos<input name="photos" type="file" accept="image/*" multiple className="block text-sm" /></label>
              <label>Name (single swatch)<input name="name" className={`${input} block w-44`} /></label>
              <label>Extra per unit ($)<input name="unitPriceDiff" type="number" step="0.01" placeholder="0" className={`${input} block w-28`} /></label>
              <button className={btn}>Add</button>
            </div>
          </form>

          <div className="space-y-2 text-sm">
            <p className="font-medium text-slate-800">Offered with</p>
            {g.products.length ? (
              <ul className="flex flex-wrap gap-1.5">{g.products.map((p) => (
                <li key={p.id} className="flex items-center gap-1 rounded-full bg-slate-100 py-0.5 pl-3 pr-1 text-xs text-slate-700">{p.name}
                  <form action={unlinkProductAction}><input type="hidden" name="groupId" value={g.id} /><input type="hidden" name="productId" value={p.id} />
                    <button title="Unlink" className="rounded-full px-1.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700">×</button></form></li>))}</ul>
            ) : <p className="text-slate-500">No price book items yet.</p>}
            <ProductPicker groupId={g.id} products={allProducts} linked={g.products.map((p) => p.id)} action={setLinkedProductsAction} />
            <form action={linkSectionAction} className="flex flex-wrap items-center gap-2">
              <input type="hidden" name="groupId" value={g.id} />
              <span className="text-slate-600">Or link every item in a section</span>
              <select name="section" className={input}><option value="">Choose…</option>{sections.map((x) => <option key={x}>{x}</option>)}</select>
              <button className="rounded-md border border-slate-300 px-3 py-1.5 text-sm">Link</button>
              <span className="text-xs text-slate-500">You can also tick it on an item in the <Link href="/settings/price-book" className="text-violet-700 underline">price book</Link>.</span>
            </form>
          </div>
          </div>
        </details>
      ))}
      {!groups.length && <p className="text-sm text-slate-500">No groups yet. Start with one like Paver color.</p>}
    </div>
  );
}
