import "server-only";
import { db } from "@/lib/db";
import { cleanDesign, type PergolaDesign } from "@/lib/pergola-design";
import { cleanBbq, type BbqDesign } from "@/lib/bbq-design";
import { syncPergolaLines } from "@/lib/pergola";
import { syncBbqLines } from "@/lib/bbq";

/*
 * Pergola / Outdoor kitchen / Fire pit builders inside the site drawing (David 2026-12-05).
 * While the drawing's quote is still a draft, a design built in the drawing saves straight onto that quote (the same
 * place the quote's own designer saves, so both always show the same design and its quote lines). Before the drawing
 * has a quote, it's kept as a design draft tied to the drawing, and "Make quote" copies it onto the quote.
 */

export type DesignKind = "pergola" | "bbq";

/** The drawing's quote while it can still change (a draft), else null. */
export async function drawingQuote(drawingId: string) {
  const d = await db.siteDrawing.findUnique({ where: { id: drawingId }, select: { quoteId: true, optionId: true } });
  if (!d?.quoteId) return null;
  const q = await db.quote.findUnique({ where: { id: d.quoteId }, select: { id: true, number: true, status: true, pergolaDesign: true, bbqDesign: true } });
  return q && q.status === "draft" ? { ...q, optionId: d.optionId } : null;
}

/** The designs this drawing's Pergola / Outdoor kitchen / Fire pit tools open with. */
export async function drawingDesigns(drawingId: string): Promise<{ pergola: PergolaDesign | null; bbq: BbqDesign | null; quote: number | null }> {
  const q = await drawingQuote(drawingId);
  const drafts = await db.pergolaDraft.findMany({ where: { drawingId, linkedAt: null }, orderBy: { updatedAt: "desc" }, select: { kind: true, design: true } });
  const draft = (k: DesignKind) => drafts.find((x) => x.kind === k)?.design ?? null;
  // a quote that was already sent: a new quote gets made next time, starting from what was sent
  const sent = q ? null : await db.siteDrawing.findUnique({ where: { id: drawingId }, select: { quoteId: true } })
    .then((d) => (d?.quoteId ? db.quote.findUnique({ where: { id: d.quoteId }, select: { pergolaDesign: true, bbqDesign: true } }) : null));
  const p = q ? q.pergolaDesign : draft("pergola") ?? sent?.pergolaDesign, b = q ? q.bbqDesign : draft("bbq") ?? sent?.bbqDesign;
  return { pergola: p ? cleanDesign(p) : null, bbq: b ? cleanBbq(b) : null, quote: q?.number ?? null };
}

const picOf = (snapshot: string | null) => {
  const m = snapshot?.match(/^data:(image\/(?:jpeg|png));base64,([A-Za-z0-9+/=]+)$/);
  return m && m[2].length < 4_000_000 ? { mime: m[1], data: Buffer.from(m[2], "base64") } : null;
};

/** Saves a design built inside the drawing: onto the drawing's draft quote, else onto the drawing's own design draft. */
export async function storeDrawingDesign(drawingId: string, customerId: string, userId: string, kind: DesignKind, raw: unknown, snapshot: string | null) {
  const pic = picOf(snapshot);
  const source = kind === "pergola" ? "pergola3d" : "bbq3d";
  const q = await drawingQuote(drawingId);
  if (q) {
    if (kind === "pergola") {
      const design = cleanDesign(raw);
      await db.$transaction([db.quote.update({ where: { id: q.id }, data: { pergolaDesign: design } }),
        ...(pic ? [db.quoteImage.deleteMany({ where: { quoteId: q.id, source } }), db.quoteImage.create({ data: { quoteId: q.id, source, mime: pic.mime, data: pic.data } })] : [])]);
      await syncPergolaLines(q.id, design, q.optionId);
    } else {
      const design = cleanBbq(raw);
      await db.$transaction([db.quote.update({ where: { id: q.id }, data: { bbqDesign: design } }),
        ...(pic ? [db.quoteImage.deleteMany({ where: { quoteId: q.id, source } }), db.quoteImage.create({ data: { quoteId: q.id, source, mime: pic.mime, data: pic.data } })] : [])]);
      await syncBbqLines(q.id, design, q.optionId);
    }
    return { quoteId: q.id as string | null };
  }
  const design = kind === "pergola" ? cleanDesign(raw) : cleanBbq(raw);
  const img = pic ? { imageMime: pic.mime, imageData: pic.data } : {};
  const existing = await db.pergolaDraft.findFirst({ where: { drawingId, kind, linkedAt: null }, orderBy: { updatedAt: "desc" }, select: { id: true } });
  if (existing) await db.pergolaDraft.update({ where: { id: existing.id }, data: { design, ...img } });
  else await db.pergolaDraft.create({ data: { kind, drawingId, customerId, createdById: userId, design, title: kind === "pergola" ? "Pergola" : "Outdoor kitchen", ...img } });
  return { quoteId: null };
}

/**
 * "Make quote": the drawing's design drafts go onto the quote (design, picture and quote lines in the drawing's option)
 * and are marked linked. A quote that already has its own design keeps it unless the drawing has a newer one.
 */
export async function pushDrawingDesigns(drawingId: string, quoteId: string, optionId: string) {
  const drafts = await db.pergolaDraft.findMany({ where: { drawingId, linkedAt: null }, orderBy: { updatedAt: "desc" } });
  const done = new Set<string>();
  for (const d of drafts) {
    if (done.has(d.kind) || !d.design) continue;
    done.add(d.kind);
    const source = d.kind === "pergola" ? "pergola3d" : "bbq3d";
    const pic = d.imageData && d.imageMime ? [db.quoteImage.deleteMany({ where: { quoteId, source } }), db.quoteImage.create({ data: { quoteId, source, mime: d.imageMime, data: d.imageData } })] : [];
    if (d.kind === "pergola") {
      const design = cleanDesign(d.design);
      await db.$transaction([db.quote.update({ where: { id: quoteId }, data: { pergolaDesign: design } }), ...pic]);
      await syncPergolaLines(quoteId, design, optionId);
    } else {
      const design = cleanBbq(d.design);
      await db.$transaction([db.quote.update({ where: { id: quoteId }, data: { bbqDesign: design } }), ...pic]);
      await syncBbqLines(quoteId, design, optionId);
    }
  }
  if (drafts.length) await db.pergolaDraft.updateMany({ where: { drawingId, linkedAt: null }, data: { quoteId, linkedAt: new Date() } });
}
