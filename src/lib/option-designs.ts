import "server-only";
import { db } from "./db";

/*
 * Each quote option has its own 3D pergola and BBQ island / fire pit design (David 2026-12-15: a copied quote, or Option B,
 * gets its own design to change without touching the original). Designs live on QuoteOption.pergolaDesign / bbqDesign;
 * their pictures are QuoteImage rows with that option's id and source "pergola3d", "pergola3d:2"… or "bbq3d".
 */

/** A design picture (3D pergola / BBQ), not the option's drawing picture. */
export const isDesignPic = (source: string | null | undefined) => !!source && (source === "bbq3d" || source === "pergola3d" || source.startsWith("pergola3d:"));

/**
 * The option a design screen works on: `optionId` when it's one of this quote's options, else (with `prefer`) the first
 * option that already has that kind of design, else the first option (an "Option A" is made when the quote has none yet).
 */
export async function designOption(quoteId: string, optionId?: string | null, prefer?: "pergola" | "bbq") {
  const select = { id: true, name: true, order: true, pergolaDesign: true, bbqDesign: true } as const;
  const options = await db.quoteOption.findMany({ where: { quoteId }, orderBy: [{ order: "asc" }, { id: "asc" }], select });
  const found = (optionId && options.find((o) => o.id === optionId))
    || (prefer && options.find((o) => (prefer === "pergola" ? o.pergolaDesign : o.bbqDesign))) || options[0];
  if (found) return { ...found, count: options.length };
  const made = await db.quoteOption.create({ data: { quoteId, name: "Option A", order: 0, selected: true }, select });
  return { ...made, count: 1 };
}

/**
 * The option whose design the crew / installer / gallery use: the one the customer approved, else the selected one,
 * else the first option that has a design of this kind.
 */
export function chosenOption<T extends { id: string; selected?: boolean; pergolaDesign?: unknown; bbqDesign?: unknown }>(options: T[], approvedOptionId: string | null | undefined, kind?: "pergola" | "bbq") {
  const approved = approvedOptionId ? options.find((o) => o.id === approvedOptionId) : undefined;
  if (approved) return approved;
  const has = (o: T) => (kind === "pergola" ? !!o.pergolaDesign : kind === "bbq" ? !!o.bbqDesign : true);
  return options.find((o) => o.selected && has(o)) ?? options.find(has) ?? options[0];
}

/**
 * Copies one option's own pictures onto another option (copy quote / copy option): its 3D design pictures and ArcSite
 * drawing pictures. Site drawing pictures come with their drawings (copyOptionDrawings); line photos stay behind.
 */
export async function copyOptionPics(fromQuoteId: string, fromOptionId: string, toQuoteId: string, toOptionId: string) {
  const pics = await db.quoteImage.findMany({ where: { quoteId: fromQuoteId, optionId: fromOptionId, lineItemId: null, NOT: { source: { startsWith: "sitemap:" } } },
    orderBy: { createdAt: "asc" }, select: { source: true, mime: true, data: true } });
  for (const p of pics) await db.quoteImage.create({ data: { quoteId: toQuoteId, optionId: toOptionId, source: p.source, mime: p.mime, data: p.data } });
}

/**
 * Copies the RyzeOS site drawings that filled in one option onto another option, as new drawings of their own, so the
 * copy's drawing can be changed without touching the original. The drawing picture on the quote comes along too.
 */
export async function copyOptionDrawings(fromOptionId: string, toQuoteId: string, toOptionId: string, userId: string, rename?: (name: string) => string) {
  const drawings = await db.siteDrawing.findMany({ where: { optionId: fromOptionId } });
  for (const d of drawings) {
    const copy = await db.siteDrawing.create({ data: { customerId: d.customerId, propertyId: d.propertyId, opportunityId: d.opportunityId,
      name: (rename ? rename(d.name) : d.name).slice(0, 80), data: d.data ?? {}, quoteId: toQuoteId, optionId: toOptionId,
      imageMime: d.imageMime, imageData: d.imageData, traceMime: d.traceMime, traceData: d.traceData, createdById: userId, updatedById: userId } });
    const pic = d.quoteId ? await db.quoteImage.findFirst({ where: { quoteId: d.quoteId, optionId: fromOptionId, source: `sitemap:${d.id}` }, orderBy: { createdAt: "desc" }, select: { mime: true, data: true } }) : null;
    if (pic) await db.quoteImage.create({ data: { quoteId: toQuoteId, optionId: toOptionId, source: `sitemap:${copy.id}`, mime: pic.mime, data: pic.data } });
  }
  return drawings.length;
}
