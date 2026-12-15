import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { cleanDesign, MAX_PERGOLAS, packPergolas, pergolaImageSource, pergolasOf, type PergolaDesign } from "@/lib/pergola-design";
import { cleanBbq, type BbqDesign } from "@/lib/bbq-design";
import { syncPergolaLines } from "@/lib/pergola";
import { syncBbqLines } from "@/lib/bbq";
import { designOption } from "@/lib/option-designs";

/*
 * Pergola / Outdoor kitchen / Fire pit builders inside the site drawing (David 2026-12-05).
 * While the drawing's quote is still a draft, a design built in the drawing saves straight onto that quote (the same
 * place the quote's own designer saves, so both always show the same design and its quote lines). Before the drawing
 * has a quote, it's kept as a design draft tied to the drawing, and "Make quote" copies it onto the quote.
 */

export type DesignKind = "pergola" | "bbq";

/**
 * The drawing's quote while it can still change (a draft), else null, with the designs of the drawing's own option
 * (each option has its own designs, David 2026-12-15).
 */
export async function drawingQuote(drawingId: string) {
  const d = await db.siteDrawing.findUnique({ where: { id: drawingId }, select: { quoteId: true, optionId: true } });
  if (!d?.quoteId) return null;
  const q = await db.quote.findUnique({ where: { id: d.quoteId }, select: { id: true, number: true, status: true } });
  if (!q || q.status !== "draft") return null;
  const opt = await designOption(q.id, d.optionId);
  return { ...q, optionId: opt.id, pergolaDesign: opt.pergolaDesign, bbqDesign: opt.bbqDesign };
}

/** The designs this drawing's Pergola / Outdoor kitchen / Fire pit tools open with. */
export async function drawingDesigns(drawingId: string): Promise<{ pergolas: PergolaDesign[]; bbq: BbqDesign | null; quote: number | null }> {
  const q = await drawingQuote(drawingId);
  const drafts = await db.pergolaDraft.findMany({ where: { drawingId, linkedAt: null }, orderBy: { updatedAt: "desc" }, select: { kind: true, design: true } });
  const draft = (k: DesignKind) => drafts.find((x) => x.kind === k)?.design ?? null;
  // a quote that was already sent: a new quote gets made next time, starting from what was sent
  const sent = q ? null : await db.siteDrawing.findUnique({ where: { id: drawingId }, select: { optionId: true } })
    .then((d) => (d?.optionId ? db.quoteOption.findUnique({ where: { id: d.optionId }, select: { pergolaDesign: true, bbqDesign: true } }) : null));
  const p = q ? q.pergolaDesign : draft("pergola") ?? sent?.pergolaDesign, b = q ? q.bbqDesign : draft("bbq") ?? sent?.bbqDesign;
  return { pergolas: pergolasOf(p), bbq: b ? cleanBbq(b) : null, quote: q?.number ?? null };
}

const picOf = (snapshot: string | null) => {
  const m = snapshot?.match(/^data:(image\/(?:jpeg|png));base64,([A-Za-z0-9+/=]+)$/);
  return m && m[2].length < 4_000_000 ? { mime: m[1], data: Buffer.from(m[2], "base64") } : null;
};

/** Saves a design built inside the drawing: onto the drawing's draft quote, else onto the drawing's own design draft. */
export async function storeDrawingDesign(drawingId: string, customerId: string, userId: string, kind: DesignKind, raw: unknown, snapshot: string | null, index = 0) {
  const pic = picOf(snapshot);
  // pergolas: one of the drawing's pergolas (David 2026-12-05: more than one), by number
  const at = (list: PergolaDesign[]) => { const n = Math.max(0, Math.min(Math.floor(index) || 0, list.length, MAX_PERGOLAS - 1)); list[n] = cleanDesign(raw); return n; };
  let source = kind === "pergola" ? "pergola3d" : "bbq3d";
  const q = await drawingQuote(drawingId);
  if (q) {
    if (kind === "pergola") {
      const list = pergolasOf(q.pergolaDesign), n = at(list);
      source = pergolaImageSource(n);
      await db.$transaction([db.quoteOption.update({ where: { id: q.optionId }, data: { pergolaDesign: packPergolas(list) ?? undefined } }),
        ...(pic ? [db.quoteImage.deleteMany({ where: { quoteId: q.id, optionId: q.optionId, source } }), db.quoteImage.create({ data: { quoteId: q.id, optionId: q.optionId, source, mime: pic.mime, data: pic.data } })] : [])]);
      await syncPergolaLines(q.id, list, q.optionId);
    } else {
      const design = cleanBbq(raw);
      await db.$transaction([db.quoteOption.update({ where: { id: q.optionId }, data: { bbqDesign: design } }),
        ...(pic ? [db.quoteImage.deleteMany({ where: { quoteId: q.id, optionId: q.optionId, source } }), db.quoteImage.create({ data: { quoteId: q.id, optionId: q.optionId, source, mime: pic.mime, data: pic.data } })] : [])]);
      await syncBbqLines(q.id, design, q.optionId);
    }
    return { quoteId: q.id as string | null };
  }
  const existing = await db.pergolaDraft.findFirst({ where: { drawingId, kind, linkedAt: null }, orderBy: { updatedAt: "desc" }, select: { id: true, design: true } });
  let design: unknown, n = 0;
  if (kind === "pergola") { const list = pergolasOf(existing?.design); n = at(list); design = packPergolas(list); } else design = cleanBbq(raw);
  // a draft keeps one picture: pergola 1's (the others get theirs once they're saved onto the quote)
  const img = pic && n === 0 ? { imageMime: pic.mime, imageData: pic.data } : {};
  const json = design as Prisma.InputJsonValue;
  if (existing) await db.pergolaDraft.update({ where: { id: existing.id }, data: { design: json, ...img } });
  else await db.pergolaDraft.create({ data: { kind, drawingId, customerId, createdById: userId, design: json, title: kind === "pergola" ? "Pergola" : "Outdoor kitchen", ...img } });
  return { quoteId: null };
}

/**
 * "Make quote": the drawing's design drafts go onto the drawing's option (design, picture and quote lines) and are marked
 * linked. An option that already has its own design keeps it unless the drawing has a newer one.
 */
export async function pushDrawingDesigns(drawingId: string, quoteId: string, optionId: string) {
  const drafts = await db.pergolaDraft.findMany({ where: { drawingId, linkedAt: null }, orderBy: { updatedAt: "desc" } });
  const done = new Set<string>();
  for (const d of drafts) {
    if (done.has(d.kind) || !d.design) continue;
    done.add(d.kind);
    const source = d.kind === "pergola" ? "pergola3d" : "bbq3d";
    const pic = d.imageData && d.imageMime ? [db.quoteImage.deleteMany({ where: { quoteId, optionId, source } }), db.quoteImage.create({ data: { quoteId, optionId, source, mime: d.imageMime, data: d.imageData } })] : [];
    if (d.kind === "pergola") {
      const list = pergolasOf(d.design);
      await db.$transaction([db.quoteOption.update({ where: { id: optionId }, data: { pergolaDesign: packPergolas(list) ?? undefined } }), ...pic]);
      await syncPergolaLines(quoteId, list, optionId);
    } else {
      const design = cleanBbq(d.design);
      await db.$transaction([db.quoteOption.update({ where: { id: optionId }, data: { bbqDesign: design } }), ...pic]);
      await syncBbqLines(quoteId, design, optionId);
    }
  }
  if (drafts.length) await db.pergolaDraft.updateMany({ where: { drawingId, linkedAt: null }, data: { quoteId, linkedAt: new Date() } });
}
