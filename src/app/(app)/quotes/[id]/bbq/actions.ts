"use server";
import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { ownQuote } from "@/lib/scope";
import { audit } from "@/lib/audit";
import { cleanBbq, EMPTY_BBQ } from "@/lib/bbq-design";
import { syncBbqLines } from "@/lib/bbq";
import { designOption } from "@/lib/option-designs";

const LOCKED = ["approved", "converted", "archived"];

/**
 * Saves the BBQ island & fire pit design on a quote option (the builder calls this a moment after each change) and its
 * picture for the proposal. Each option has its own design (David 2026-12-15).
 */
export async function saveBbqDesign(quoteId: string, optionId: string, json: string, snapshot: string | null): Promise<{ ok: boolean; error?: string }> {
  const session = await requireAccess("quotes", "edit");
  await ownQuote(session, quoteId);
  const q = await db.quote.findUnique({ where: { id: quoteId }, select: { status: true } });
  if (!q) return { ok: false, error: "Quote not found." };
  if (LOCKED.includes(q.status)) return { ok: false, error: "This quote is already approved, so the design is locked. Copy the quote to change it." };
  let raw: unknown;
  try { raw = JSON.parse(json); } catch { return { ok: false, error: "Couldn't read the design." }; }
  const opt = await designOption(quoteId, optionId);
  const design = cleanBbq(raw);
  const m = snapshot?.match(/^data:(image\/(?:jpeg|png));base64,([A-Za-z0-9+/=]+)$/);
  const pic = m && m[2].length < 4_000_000 ? { mime: m[1], data: Buffer.from(m[2], "base64") } : null;
  // every island and fire pit taken out in the builder: no design left, so the quote stops asking for its materials
  if (!design.islands.length && !design.firepits.length) {
    await clearBbq(quoteId, opt.id);
    revalidatePath(`/quotes/${quoteId}`);
    return { ok: true };
  }
  await db.$transaction([
    db.quoteOption.update({ where: { id: opt.id }, data: { bbqDesign: design } }),
    ...(pic ? [db.quoteImage.deleteMany({ where: { quoteId, optionId: opt.id, source: "bbq3d" } }),
      db.quoteImage.create({ data: { quoteId, optionId: opt.id, source: "bbq3d", mime: pic.mime, data: pic.data } })] : []),
  ]);
  await syncBbqLines(quoteId, design, opt.id);
  if (!opt.bbqDesign) await audit(session.user.id, "quote", quoteId, "bbq_design_started", { optionId: opt.id });
  revalidatePath(`/quotes/${quoteId}`);
  return { ok: true };
}

/** The design, its picture and its quote lines (and the BBQ island delivery fee) all come off the option. */
async function clearBbq(quoteId: string, optionId: string) {
  await db.$transaction([
    db.quoteOption.update({ where: { id: optionId }, data: { bbqDesign: Prisma.DbNull } }),
    db.quoteImage.deleteMany({ where: { quoteId, optionId, source: "bbq3d" } }),
  ]);
  await syncBbqLines(quoteId, { ...EMPTY_BBQ, islands: [], firepits: [], items: [] }, optionId);
}

/**
 * "Remove design" on the quote page (David 2026-12-19: rep Brian couldn't send a quote because of an unfinished fire pit
 * he didn't want). Takes the whole BBQ island / fire pit design off this option so the quote can go out.
 */
export async function removeBbqDesign(quoteId: string, optionId: string): Promise<{ ok: boolean; error?: string }> {
  const session = await requireAccess("quotes", "edit");
  await ownQuote(session, quoteId);
  const q = await db.quote.findUnique({ where: { id: quoteId }, select: { status: true } });
  if (!q) return { ok: false, error: "Quote not found." };
  if (LOCKED.includes(q.status)) return { ok: false, error: "This quote is already approved, so the design is locked." };
  const opt = await designOption(quoteId, optionId);
  if (!opt.bbqDesign) return { ok: true };
  await clearBbq(quoteId, opt.id);
  await audit(session.user.id, "quote", quoteId, "bbq_design_removed", { optionId: opt.id });
  revalidatePath(`/quotes/${quoteId}`);
  return { ok: true };
}
