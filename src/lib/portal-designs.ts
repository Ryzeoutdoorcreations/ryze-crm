/**
 * "My Design" tab of the customer portal (David 2026-12-16): the homeowner's design in 2D and 3D, with measurements.
 *  - Site drawings: the drawing picture (2D, with its dimension labels), View in 3D (the same yard model the rep sees, view only),
 *    and a list of what's in it with square / linear feet.
 *  - Pergola and outdoor kitchen / fire pit 3D designs: the same picture + turn-around 3D + measurements the proposal shows.
 *  - Old ArcSite drawings: the picture.
 * Which proposals: the approved ones (the option the customer picked), else the newest proposal they were sent.
 * Customer-safe only: no prices, costs or internal notes leave the server.
 */
import "server-only";
import { db } from "./db";
import { categoryOf, cleanDrawing, cleanProductDraw, fmtMeasure, isReference, measureAll, type DrawingData } from "./site-drawing";
import { symbolsForDrawing } from "./site-drawings";
import { pergolaChoices } from "./pergola";
import { bbqChoices, kitchenProducts } from "./bbq";
import { designPalette, pergolaImageSource, pergolasOf } from "./pergola-design";
import { bbqPalette, cleanBbq } from "./bbq-design";
import type { YardDesigns, YardProduct } from "@/components/site-drawing/yard-3d";
import type { DrawSymbol } from "./site-drawing";

const img = (id: string) => `/portal/design/${id}`;

export type PortalDrawing = { id: string; name: string; imageUrl: string; data: DrawingData; products: YardProduct[]; symbols: DrawSymbol[];
  designs: YardDesigns; measurements: { name: string; value: string }[] };

export async function portalDesigns(customerId: string, quotes: { id: string; number: number; title: string | null; status: string }[]) {
  const approved = quotes.filter((q) => q.status === "approved" || q.status === "converted");
  const chosen = approved.length ? approved : quotes.slice(0, 1);
  if (!chosen.length) return [];
  const [pChoices, bChoices, kp, sym] = await Promise.all([pergolaChoices(), bbqChoices(), kitchenProducts(false), symbolsForDrawing()]);
  const out = [];
  for (const q0 of chosen) {
    const q = await db.quote.findUnique({ where: { id: q0.id }, select: { approvedOptionId: true,
      options: { orderBy: { order: "asc" }, select: { id: true, selected: true, pergolaDesign: true, bbqDesign: true } },
      images: { where: { lineItemId: null }, select: { id: true, optionId: true, source: true }, orderBy: { createdAt: "asc" } } } });
    if (!q) continue;
    const opt = q.options.find((o) => o.id === q.approvedOptionId) ?? q.options.find((o) => o.selected) ?? q.options[0] ?? null;
    const pics = q.images.filter((i) => !i.optionId || i.optionId === opt?.id);

    // pergolas (one picture each) and the outdoor kitchen / fire pit
    const pergolas = (opt ? pergolasOf(opt.pergolaDesign) : []).filter((d) => d.width).map((design, n) => {
      const pic = pics.find((i) => i.source === pergolaImageSource(n));
      return { design, palette: designPalette(design, pChoices), imageUrl: pic ? img(pic.id) : null };
    });
    const bd = opt?.bbqDesign ? cleanBbq(opt.bbqDesign) : null;
    const bbqPic = pics.find((i) => i.source === "bbq3d");
    const bbq = bd && (bd.islands.length || bd.firepits.length)
      ? { design: bd, palette: bbqPalette(bd, bChoices), imageUrl: bbqPic ? img(bbqPic.id) : null, accessories: kp.accessories.map((a) => ({ ...a, price: 0, description: null })) } : null;

    // site drawings
    const drawings: PortalDrawing[] = [];
    // pictures only (old ArcSite drawings, or a drawing picture whose drawing is gone)
    const pictures = pics.filter((i) => i.source?.startsWith("arcsite:")).map((i) => ({ id: i.id, url: img(i.id), label: "ArcSite design" }));
    for (const pic of pics.filter((i) => i.source?.startsWith("sitemap:"))) {
      const d = await db.siteDrawing.findFirst({ where: { id: pic.source!.slice(8), customerId }, select: { id: true, name: true, data: true } });
      if (!d) { pictures.push({ id: pic.id, url: img(pic.id), label: "Site drawing" }); continue; }
      const data = cleanDrawing(d.data);
      const ids = [...new Set(data.shapes.flatMap((s) => s.items.map((i) => i.productId)))];
      const prods = ids.length ? await db.product.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, unit: true, section: true, drawing: true } }) : [];
      const byId = new Map(prods.map((p) => [p.id, p]));
      // measurements: each area / line the customer is getting, same names added up
      const m = measureAll(data.shapes), sums = new Map<string, { n: number; kind: "area" | "line" }>();
      for (const s of data.shapes) {
        if ((s.kind !== "area" && s.kind !== "line") || isReference(s.category) || s.design) continue;
        const name = (s.label?.trim() || byId.get(s.items[0]?.productId ?? "")?.name || categoryOf(s.category).label).trim();
        if (!name) continue;
        const key = `${name}|${s.kind}`, cur = sums.get(key) ?? { n: 0, kind: s.kind };
        cur.n += m.get(s.id)?.measure ?? 0; sums.set(key, cur);
      }
      const measurements = [...sums].filter(([, v]) => v.n >= 1).map(([k, v]) => ({ name: k.split("|")[0], value: fmtMeasure(v.n, v.kind) }));
      drawings.push({ id: d.id, name: d.name, imageUrl: img(pic.id), data: { ...data, trace: undefined, shapes: data.shapes.map((s) => ({ ...s, notes: null })) },
        // no swatch pictures (those are staff pages); the 3D view uses its built-in look for each material
        products: prods.map((p) => ({ id: p.id, name: p.name, unit: p.unit, section: p.section, draw: cleanProductDraw(p.drawing), symbol: sym.byProduct.get(p.id) ?? null })),
        symbols: sym.symbols,
        designs: { pergola: pergolas[0] ? { design: pergolas[0].design, palette: pergolas[0].palette, quote: q0.number,
            more: pergolas.slice(1).map((p, k) => ({ design: p.design, palette: p.palette, index: k + 1 })) } : null,
          bbq: bbq ? { design: bbq.design, palette: bbq.palette, accessories: bbq.accessories.map((a) => ({ ...a, cost: 0 })), quote: q0.number } : null },
        measurements });
    }
    if (drawings.length || pergolas.length || bbq || pictures.length)
      out.push({ quoteId: q0.id, title: q0.title ?? `Proposal #${q0.number}`, drawings, pergolas, bbq, pictures });
  }
  return out;
}
export type PortalDesign = Awaited<ReturnType<typeof portalDesigns>>[number];
