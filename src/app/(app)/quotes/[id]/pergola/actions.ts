"use server";
import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { ownQuote } from "@/lib/scope";
import { audit } from "@/lib/audit";
import { cleanDesign, MAX_PERGOLAS, packPergolas, pergolaImageSource, pergolasOf } from "@/lib/pergola-design";
import { syncPergolaLines } from "@/lib/pergola";
import { designOption } from "@/lib/option-designs";

const LOCKED = ["approved", "converted", "archived"];

/**
 * Saves the 3D pergola design on a quote option (the designer calls this a moment after each change) and its picture for
 * the proposal. Each option has its own design (David 2026-12-15). `index`: which pergola (0 = the first; an option can
 * have more than one, David 2026-12-05).
 */
export async function savePergolaDesign(quoteId: string, optionId: string, index: number, json: string, snapshot: string | null): Promise<{ ok: boolean; error?: string }> {
  const session = await requireAccess("quotes", "edit");
  await ownQuote(session, quoteId);
  const q = await db.quote.findUnique({ where: { id: quoteId }, select: { status: true } });
  if (!q) return { ok: false, error: "Quote not found." };
  if (LOCKED.includes(q.status)) return { ok: false, error: "This quote is already approved, so the design is locked. Copy the quote to change it." };
  let raw: unknown;
  try { raw = JSON.parse(json); } catch { return { ok: false, error: "Couldn't read the design." }; }
  const opt = await designOption(quoteId, optionId);
  const list = pergolasOf(opt.pergolaDesign);
  const n = Math.max(0, Math.min(Math.floor(index) || 0, list.length, MAX_PERGOLAS - 1));
  list[n] = cleanDesign(raw);
  const source = pergolaImageSource(n);
  const m = snapshot?.match(/^data:(image\/(?:jpeg|png));base64,([A-Za-z0-9+/=]+)$/);
  const pic = m && m[2].length < 4_000_000 ? { mime: m[1], data: Buffer.from(m[2], "base64") } : null;
  await db.$transaction([
    db.quoteOption.update({ where: { id: opt.id }, data: { pergolaDesign: packPergolas(list) ?? undefined } }),
    ...(pic ? [db.quoteImage.deleteMany({ where: { quoteId, optionId: opt.id, source } }),
      db.quoteImage.create({ data: { quoteId, optionId: opt.id, source, mime: pic.mime, data: pic.data } })] : []),
  ]);
  await syncPergolaLines(quoteId, list, opt.id);
  if (!opt.pergolaDesign) await audit(session.user.id, "quote", quoteId, "pergola_design_started", { optionId: opt.id });
  revalidatePath(`/quotes/${quoteId}`);
  return { ok: true };
}

/** Takes an extra pergola off an option (its picture and lines go too); the ones after it move up a number. */
export async function removePergolaDesign(quoteId: string, optionId: string, index: number): Promise<{ ok: boolean; error?: string }> {
  const session = await requireAccess("quotes", "edit");
  await ownQuote(session, quoteId);
  const q = await db.quote.findUnique({ where: { id: quoteId }, select: { status: true } });
  if (!q) return { ok: false, error: "Quote not found." };
  if (LOCKED.includes(q.status)) return { ok: false, error: "This quote is already approved, so the design is locked." };
  const opt = await designOption(quoteId, optionId);
  const list = pergolasOf(opt.pergolaDesign);
  if (index < 0 || index >= list.length) return { ok: false, error: "That pergola isn't on this quote." };
  if (list.length === 1) {
    // the only pergola (David 2026-12-19: reps need to take a pergola they didn't want off the quote): design, pictures and lines all go
    await db.$transaction([db.quoteOption.update({ where: { id: opt.id }, data: { pergolaDesign: Prisma.DbNull } }),
      db.quoteImage.deleteMany({ where: { quoteId, optionId: opt.id, source: { startsWith: "pergola3d" } } })]);
    await syncPergolaLines(quoteId, [], opt.id);
    await audit(session.user.id, "quote", quoteId, "pergola_design_removed", { index, optionId: opt.id });
    revalidatePath(`/quotes/${quoteId}`);
    return { ok: true };
  }
  const imgs = await db.quoteImage.findMany({ where: { quoteId, optionId: opt.id, source: { startsWith: "pergola3d" } }, select: { id: true, source: true } });
  list.splice(index, 1);
  // pictures follow their pergola: the ones after it move up a number
  const moves = imgs.flatMap((im) => {
    const k = im.source === "pergola3d" ? 0 : Number((im.source ?? "").split(":")[1]) - 1;
    if (k === index) return [db.quoteImage.delete({ where: { id: im.id } })];
    return k > index ? [db.quoteImage.update({ where: { id: im.id }, data: { source: pergolaImageSource(k - 1) } })] : [];
  });
  await db.$transaction([db.quoteOption.update({ where: { id: opt.id }, data: { pergolaDesign: packPergolas(list) ?? undefined } }), ...moves]);
  await syncPergolaLines(quoteId, list, opt.id);
  await audit(session.user.id, "quote", quoteId, "pergola_design_removed", { index, optionId: opt.id });
  revalidatePath(`/quotes/${quoteId}`);
  return { ok: true };
}
