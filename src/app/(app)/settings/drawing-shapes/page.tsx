import Link from "next/link";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { drawingFills, drawingLineLooks, drawingSymbols, libraryHidden } from "@/lib/site-drawings";
import { getSetting } from "@/lib/settings";
import { FillsEditor } from "./fills";
import { LineLooks } from "./line-looks";
import { categoryOf, isOutline, isReference, type DrawSymbol } from "@/lib/site-drawing";
import { symbolOf } from "@/components/site-drawing/geometry";
import { createSymbol, deleteSymbol } from "@/app/(app)/drawings/actions";
import { SymbolProducts } from "./symbol-products";
import { BuiltInLibrary, SymbolLibrary } from "./library-options";

export const dynamic = "force-dynamic";
export const metadata = { title: "Drawing shapes" };

const ft = (n: number) => { const i = Math.round(n * 12); return i % 12 ? `${Math.floor(i / 12)}' ${i % 12}"` : `${i / 12}'`; };

/** A small picture of the shape, the way it shows on site drawings. */
function Preview({ s }: { s: Omit<DrawSymbol, "id" | "name"> }) {
  if (!s.parts.length) return <div className="flex h-28 w-36 items-center justify-center rounded-xl border border-dashed border-slate-300 text-xs text-slate-400">Not drawn yet</div>;
  const pad = Math.max(s.w, s.h) * 0.08 + 0.5;
  return (
    <svg viewBox={`${-s.w / 2 - pad} ${-s.h / 2 - pad} ${s.w + pad * 2} ${s.h + pad * 2}`} className="h-28 w-36 rounded-xl border border-slate-200 bg-[#fbfaf7]">
      {s.parts.map((p, i) => {
        if (p.kind === "text") return p.pts[0] ? <text key={i} x={p.pts[0][0]} y={p.pts[0][1] + 0.35} textAnchor="middle" fontSize={1} fill="#111827">{p.label}</text> : null;
        if (p.kind === "count") return <g key={i}>{p.pts.map(([x, y], j) => <circle key={j} cx={x} cy={y} r={0.6} fill={categoryOf(p.category).color} />)}</g>;
        const c = categoryOf(p.category), closed = p.kind === "area";
        return <path key={i} d={`M${p.pts.map((q) => q.join(",")).join("L")}${closed ? "Z" : ""}`} vectorEffect="non-scaling-stroke"
          fill={closed ? (p.category === "cutout" ? "#bae6fd" : isOutline(p.category) || isReference(p.category) ? "#fff" : `${c.color}55`) : "none"} stroke={p.color ?? (closed || isReference(p.category) || isOutline(p.category) ? "#111827" : c.color)} strokeWidth={1.5} />;
      })}
    </svg>);
}

export default async function DrawingShapesPage() {
  await requireAccess("quotes", "approve");
  const [list, products, looks, fills, fillsSet, libHidden] = await Promise.all([
    drawingSymbols(),
    db.product.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true, section: true, unit: true } }),
    drawingLineLooks(),
    drawingFills(),
    getSetting("drawings.fills"),
    libraryHidden(),
  ]);
  const groups = [...new Set(list.map((x) => x.group).filter((g): g is string => !!g))];
  // items drawn as lines (by the foot), plus any other item that already has a look
  const lineItems = products.filter((x) => x.unit === "LINFT" || looks[x.id]);
  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <header>
        <h1 className="text-2xl font-bold text-slate-900">Drawing shapes</h1>
        <p className="mt-1 text-sm text-slate-500">Draw a shape once (a 12 ft outdoor kitchen, a fire pit, a standard patio layout). It shows in the <b>Shapes library</b> on every site drawing (the Library button), next to the built-in shapes. Attach it to price book items and it comes in priced; when a rep picks that item, it&apos;s placed as this shape at its real size, and they can turn it.</p>
        <nav className="mt-2 flex flex-wrap gap-2 text-sm font-semibold"><a href="#library" className="rounded-full bg-violet-50 px-3 py-1.5 text-violet-700">Built-in shapes library ↓</a><a href="#fills" className="rounded-full bg-violet-50 px-3 py-1.5 text-violet-700">Fill colours &amp; textures ↓</a><a href="#line-looks" className="rounded-full bg-violet-50 px-3 py-1.5 text-violet-700">Line looks ↓</a></nav>
      </header>
      <form action={createSymbol} className="flex flex-wrap items-end gap-2 rounded-2xl border border-slate-200 bg-white p-4">
        <label className="min-w-0 flex-1 text-xs font-medium text-slate-600">New shape
          <input name="name" required placeholder="e.g. Outdoor kitchen 12 ft" className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2.5 text-base sm:text-sm" /></label>
        <button className="rounded-xl bg-violet-700 px-4 py-2.5 text-sm font-semibold text-white">＋ Draw it</button>
      </form>
      {!list.length && <p className="rounded-2xl bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">No custom shapes yet.</p>}
      <ul className="space-y-3">{list.map((s) => {
        const sym = symbolOf(s.data);
        return (
          <li key={s.id} className="rounded-2xl border border-slate-200 bg-white p-4" data-testid="drawing-shape">
            <div className="flex flex-wrap gap-4">
              <Link href={`/settings/drawing-shapes/${s.id}`} aria-label={`Edit ${s.name}`}><Preview s={sym} /></Link>
              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1"><h2 className="truncate text-base font-bold text-slate-900">{s.name}</h2>
                    <p className="text-xs text-slate-500">{sym.parts.length ? `${ft(sym.w)} × ${ft(sym.h)}` : "Not drawn yet"}</p></div>
                  <Link href={`/settings/drawing-shapes/${s.id}`} className="rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-800">✏️ Edit drawing</Link>
                  <details className="confirm-pop">
                    <summary className="cursor-pointer list-none rounded-xl border border-red-200 px-3 py-2 text-sm font-semibold text-red-700">Delete</summary>
                    <form action={deleteSymbol} className="confirm-pop-panel rounded-2xl border border-slate-200 bg-white p-5 text-sm shadow-xl">
                      <input type="hidden" name="id" value={s.id} />
                      <p className="font-medium text-slate-900">Delete &quot;{s.name}&quot;?</p>
                      <p className="mt-1 text-slate-500">Items attached to it go back to plain symbols on drawings.</p>
                      <button className="mt-3 w-full rounded-xl bg-red-600 px-3 py-2.5 font-semibold text-white">Yes, delete it</button>
                    </form>
                  </details>
                </div>
                <SymbolProducts symbolId={s.id} products={products} chosen={s.productIds} />
                <SymbolLibrary id={s.id} group={s.group ?? null} hidden={!!s.hideInLibrary} asOutlines={!!s.asOutlines} groups={groups} />
              </div>
            </div>
          </li>);
      })}</ul>

      <section className="space-y-2 pt-4" id="library">
        <h2 className="text-xl font-bold text-slate-900">Built-in shapes library</h2>
        <p className="text-sm text-slate-500">Ready-made outlines (rectangle, L-shape, kidney pool, curved beds…) and objects (patio sets, cars, sheds, hot tubs) reps can drop on a drawing. Outlines are filled with products like anything drawn; pools and spas go down as water; objects are never priced.</p>
        <BuiltInLibrary hidden={libHidden} />
      </section>

      <section className="space-y-2 pt-4" id="fills">
        <h2 className="text-xl font-bold text-slate-900">Fill colours &amp; textures</h2>
        <p className="text-sm text-slate-500">What the <b>Fill</b> tool offers on site drawings (existing grass, pool water, concrete…). Reps pick one, then tap inside an area. These aren&apos;t priced; products keep their own look (Price book › Design tool).</p>
        <FillsEditor initial={fills} custom={!!String(fillsSet ?? "")} />
      </section>

      <section className="space-y-2 pt-4" id="line-looks">
        <h2 className="text-xl font-bold text-slate-900">Line looks</h2>
        <p className="text-sm text-slate-500">Pick the colour and style each item&apos;s line starts with on drawings (e.g. drain pipe blue and dashed, paver border orange). Reps can still change a line from the Line button.</p>
        <LineLooks products={lineItems} initial={looks} />
      </section>
    </div>
  );
}
