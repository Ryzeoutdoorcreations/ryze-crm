/** Customer page: the customer's RyzeOS site drawings (the built-in ArcSite), newest first, with ＋ New. */
import Link from "next/link";
import { db } from "@/lib/db";
import { cleanDrawing, measureAll, isReference, categoryOf, fmtMeasure, type ShapeKind } from "@/lib/site-drawing";
import { date } from "@/lib/format";

export async function SiteDrawingsCard({ customerId, canCreate, deleted }: { customerId: string; canCreate: boolean; deleted?: boolean }) {
  const rows = await db.siteDrawing.findMany({ where: { customerId }, orderBy: { updatedAt: "desc" }, select: { id: true, name: true, data: true, updatedAt: true, imageMime: true, quoteId: true } });
  if (!rows.length && !canCreate) return null;
  const quotes = await db.quote.findMany({ where: { id: { in: rows.map((r) => r.quoteId).filter(Boolean) as string[] } }, select: { id: true, number: true } });
  return (
    <section id="drawings" className="scroll-mt-20">
      <div className="mb-2 flex items-center justify-between px-1">
        <h2 className="text-base font-bold text-slate-900">Site drawings{rows.length > 0 && <span className="ml-1.5 font-normal text-slate-400">{rows.length}</span>}</h2>
        {canCreate && <Link href={`/drawings/new?customer=${customerId}`} className="text-sm font-medium text-violet-700">＋ New</Link>}
      </div>
      {deleted && <p className="mb-2 rounded-md border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-900">Drawing deleted.</p>}
      {rows.length ? (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">{rows.map((r) => {
          const shapes = cleanDrawing(r.data).shapes, m = measureAll(shapes);
          const sum = new Map<string, { n: number; kind: ShapeKind }>();
          for (const s of shapes) if (!isReference(s.category)) { const k = categoryOf(s.category).label; sum.set(k, { n: (sum.get(k)?.n ?? 0) + m.get(s.id)!.measure, kind: s.kind }); }
          const q = quotes.find((x) => x.id === r.quoteId);
          return (
            <li key={r.id}><Link href={`/drawings/${r.id}`} prefetch={false} className="flex items-center gap-3 px-4 py-3 hover:bg-slate-50 active:bg-slate-100">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {r.imageMime ? <img loading="lazy" src={`/drawings/${r.id}/image?v=${r.updatedAt.getTime()}`} alt="" className="h-12 w-16 shrink-0 rounded-md border border-slate-200 object-cover" />
                : <span className="flex h-12 w-16 shrink-0 items-center justify-center rounded-md bg-slate-100 text-xl">📐</span>}
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold text-slate-900">{r.name}</span>
                <span className="block truncate text-sm text-slate-500">{[...sum].map(([k, v]) => `${k} ${v.kind === "count" ? `× ${v.n}` : fmtMeasure(v.n, v.kind)}`).join(" · ") || "Nothing drawn yet"}</span>
              </span>
              <span className="shrink-0 text-right text-xs text-slate-500">{q ? `Quote #${q.number}` : "No quote yet"}<span className="block">{date(r.updatedAt)}</span></span>
            </Link></li>);
        })}</ul>
      ) : <Link href={`/drawings/new?customer=${customerId}`} className="block rounded-xl border border-dashed border-slate-300 bg-white px-4 py-4 text-sm text-slate-500 hover:border-violet-300">
          📐 Draw the yard on the satellite map (or bring in a Moasure measurement) and turn it into a quote.</Link>}
    </section>
  );
}
