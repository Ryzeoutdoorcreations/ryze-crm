import Link from "next/link";
import { db } from "@/lib/db";
import { Prisma } from "@prisma/client";
import { requireAccess } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { cleanDesign, designChecklist, ft } from "@/lib/pergola-design";
import { bbqChecklist } from "@/lib/bbq-design";
import { DrawingStart } from "@/components/design/drawing-start";
import { LIB_OBJECTS, LIB_OUTLINES } from "@/lib/shape-library";
import { cleanBbq, ft as bbqFt, islandLength, legLength } from "@/lib/bbq-design";
import { deletePergolaDraft, newBbqDraft, newPergolaDraft, searchCustomers } from "./actions";

export const metadata = { title: "Ryze Design Tool" };
export const dynamic = "force-dynamic";

const card = "rounded-2xl border border-slate-200 bg-white p-5 space-y-3";
const when = (d: Date) => d.toLocaleString("en-US", { timeZone: "America/Phoenix", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/**
 * Ryze Design Tool (David, 2026-12-03): one place for the design tools. The 3D pergola designer can start without a client
 * and be linked to one when it's done. Site drawings (the ArcSite-style tool) start from a client; that card turns on by
 * itself once the drawing tool is installed (its SiteDrawing table exists). The 3D BBQ island & fire pit builder works like the
 * pergola designer (drafts are PergolaDraft rows with kind "bbq").
 */
export default async function DesignToolPage() {
  const s = await requireAccess("quotes");
  const manager = can(s.perms, "quotes", "approve");
  const edit = can(s.perms, "quotes", "edit");
  const drawingsReady = Prisma.dmmf.datamodel.models.some((m) => m.name === "SiteDrawing");
  const [drafts, linked] = await Promise.all([
    db.pergolaDraft.findMany({ where: { linkedAt: null, drawingId: null, ...(manager ? {} : { createdById: s.user.id }) }, orderBy: { updatedAt: "desc" }, take: 30,
      select: { id: true, kind: true, design: true, updatedAt: true, imageMime: true, createdById: true, createdBy: { select: { name: true } } } }),
    db.pergolaDraft.findMany({ where: { linkedAt: { not: null }, createdById: s.user.id }, orderBy: { linkedAt: "desc" }, take: 5,
      select: { id: true, quoteId: true, linkedAt: true, customerId: true } }),
  ]);
  const quotes = linked.length ? await db.quote.findMany({ where: { id: { in: linked.map((l) => l.quoteId!).filter(Boolean) } }, select: { id: true, number: true, customer: { select: { displayName: true } } } }) : [];

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">📐 Ryze Design Tool</h1>
        <p className="text-sm text-slate-600">Design it with the client, then link it to their quote.</p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <section className={card}>
          <div className="flex items-start gap-3">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-violet-100 text-2xl" aria-hidden>🏗️</span>
            <div><h2 className="text-lg font-semibold text-slate-900">3D Pergola Designer</h2>
              <p className="text-sm text-slate-600">Size, posts, colors, lattice or solid top, fans and lights, attached or freestanding. Show the client in 3D.</p></div>
          </div>
          {edit ? <form action={newPergolaDraft}><button className="min-h-12 w-full rounded-xl bg-violet-700 px-4 text-base font-semibold text-white active:bg-violet-800">Start a new pergola</button></form>
            : <p className="text-sm text-slate-500">Your role can view designs but not start one.</p>}
          <p className="text-xs text-slate-500">No client needed to start. Tap <b>Link to a client</b> in the designer when you&apos;re done.</p>
        </section>

        <section className={card}>
          <div className="flex items-start gap-3">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-orange-100 text-2xl" aria-hidden>🍖</span>
            <div><h2 className="text-lg font-semibold text-slate-900">3D BBQ Island &amp; Fire Pit Builder</h2>
              <p className="text-sm text-slate-600">Straight or L islands, a second island, bar seating, stucco or stacked stone side by side, countertops, and the grill and doors from the price book. Fire pits too.</p></div>
          </div>
          {edit ? <div className="grid grid-cols-2 gap-2">
            <form action={newBbqDraft}><input type="hidden" name="start" value="island" /><button className="min-h-12 w-full rounded-xl bg-violet-700 px-3 text-base font-semibold text-white active:bg-violet-800">Start a BBQ island</button></form>
            <form action={newBbqDraft}><input type="hidden" name="start" value="firepit" /><button className="min-h-12 w-full rounded-xl border border-violet-300 bg-white px-3 text-base font-semibold text-violet-800 active:bg-violet-50">Start a fire pit</button></form>
          </div> : <p className="text-sm text-slate-500">Your role can view designs but not start one.</p>}
          <p className="text-xs text-slate-500">You can add a fire pit to an island design (or an island to a fire pit) inside the builder.</p>
        </section>

        <section className={card}>
          <div className="flex items-start gap-3">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-sky-100 text-2xl" aria-hidden>🗺️</span>
            <div><h2 className="text-lg font-semibold text-slate-900">Site drawings</h2>
              <p className="text-sm text-slate-600">Trace the yard on the satellite map or bring in a Moasure file, then turn it into a quote.</p></div>
          </div>
          {drawingsReady ? <DrawingStart search={searchCustomers} />
            : <p className="rounded-xl bg-slate-50 px-3 py-3 text-sm text-slate-600">Coming soon. It&apos;s being built now and will show up here.</p>}
        </section>

        <section className={card} data-testid="shapes-library-card">
          <div className="flex items-start gap-3">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-emerald-100 text-2xl" aria-hidden>🔷</span>
            <div><h2 className="text-lg font-semibold text-slate-900">Shapes library</h2>
              <p className="text-sm text-slate-600">{LIB_OUTLINES.length + LIB_OBJECTS.length} ready-made shapes for site drawings: rectangles, L and U shapes, circles, kidney and freeform pools, spas, curved beds, paths, patio sets, cars, sheds and more.</p></div>
          </div>
          <p className="text-sm text-slate-600">Open a site drawing and tap <b>Library</b> in the tools. Pick a shape, type its size, and it lands at real size, ready to fill with turf, pavers or rock.</p>
          {manager && <Link href="/settings/drawing-shapes" className="flex min-h-12 w-full items-center justify-center rounded-xl border border-violet-300 bg-white px-3 text-base font-semibold text-violet-800 active:bg-violet-50">Add Ryze&apos;s own shapes</Link>}
        </section>
      </div>

      <section className="space-y-2">
        <h2 className="px-1 font-semibold text-slate-900">Designs not linked to a client yet</h2>
        {drafts.length ? (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {drafts.map((d) => {
              const bbq = d.kind === "bbq";
              const des = cleanDesign(bbq ? null : d.design), b = cleanBbq(bbq ? d.design : null);
              const checks = bbq ? bbqChecklist(b) : designChecklist(des), done = checks.filter((c) => c.done).length;
              const label = bbq ? [...b.islands.map((i) => (i.length === null ? "Island" : i.shape === "L" ? `L island ${bbqFt(islandLength(i))} × ${bbqFt(legLength(i))}` : `${bbqFt(islandLength(i))} island`)),
                ...b.firepits.map((p) => (p.style ? `${bbqFt(p.length)} × ${bbqFt(p.style === "square" ? p.length : p.width)} fire pit` : "Fire pit"))].join(" + ") || "Outdoor kitchen"
                : `${des.width && des.depth ? `${ft(des.width)} × ${ft(des.depth)}` : "Size not set"}${des.top ? ` · ${des.top === "solid" ? "Solid" : "Lattice"}` : ""}`;
              return (
                <li key={d.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
                  <Link href={`/design/${bbq ? "bbq" : "pergola"}/${d.id}`} className="block">
                    {d.imageMime
                      // eslint-disable-next-line @next/next/no-img-element
                      ? <img src={`/design/pergola/${d.id}/image?v=${d.updatedAt.getTime()}`} alt={bbq ? "BBQ island design" : "Pergola design"} className="aspect-[16/10] w-full bg-[#dfe9f3] object-cover" />
                      : <div className="grid aspect-[16/10] w-full place-items-center bg-[#dfe9f3] text-3xl" aria-hidden>{bbq ? "🍖" : "🏗️"}</div>}
                    <div className="px-4 py-3">
                      <p className="font-medium text-slate-900">{bbq ? "🍖 " : "🏗️ "}{label}</p>
                      <p className="text-xs text-slate-500">{done} of {checks.length} done · {when(d.updatedAt)}{manager && d.createdById !== s.user.id ? ` · ${d.createdBy.name}` : ""}</p>
                    </div>
                  </Link>
                  {edit && (
                    <details className="confirm-pop border-t border-slate-100">
                      <summary className="cursor-pointer px-4 py-2 text-sm text-red-700">Delete</summary>
                      <form action={deletePergolaDraft} className="confirm-pop-panel rounded-2xl border border-slate-200 bg-white p-5 text-sm shadow-xl">
                        <input type="hidden" name="id" value={d.id} />
                        <p className="font-medium text-slate-900">Delete this design?</p>
                        <p className="mt-1 text-slate-500">It isn&apos;t linked to a client, so nothing else changes. This can&apos;t be undone.</p>
                        <button className="mt-3 w-full rounded-lg bg-red-600 px-4 py-2 font-medium text-white">Yes, delete it</button>
                      </form>
                    </details>)}
                </li>);
            })}
          </ul>
        ) : <p className="rounded-2xl border border-dashed border-slate-300 bg-white px-4 py-6 text-center text-sm text-slate-500">None right now. Designs you start here wait in this list until you link them to a client.</p>}
      </section>

      {!!linked.length && (
        <section className="space-y-2">
          <h2 className="px-1 font-semibold text-slate-900">Recently linked</h2>
          <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
            {linked.map((l) => { const q = quotes.find((x) => x.id === l.quoteId); return q ? (
              <li key={l.id}><Link href={`/quotes/${q.id}`} className="flex items-center justify-between gap-3 px-4 py-3">
                <span className="font-medium text-slate-900">{q.customer.displayName} · quote #{q.number}</span><span className="text-xs text-slate-500">{when(l.linkedAt!)}</span></Link></li>) : null; })}
          </ul>
        </section>)}
    </div>
  );
}
