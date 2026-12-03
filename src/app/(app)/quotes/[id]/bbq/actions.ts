"use server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { ownQuote } from "@/lib/scope";
import { audit } from "@/lib/audit";
import { cleanBbq } from "@/lib/bbq-design";
import { syncBbqLines } from "@/lib/bbq";

const LOCKED = ["approved", "converted", "archived"];

/** Saves the BBQ island & fire pit design on a quote (the builder calls this a moment after each change) and its picture for the proposal. */
export async function saveBbqDesign(quoteId: string, json: string, snapshot: string | null): Promise<{ ok: boolean; error?: string }> {
  const session = await requireAccess("quotes", "edit");
  await ownQuote(session, quoteId);
  const q = await db.quote.findUnique({ where: { id: quoteId }, select: { status: true, bbqDesign: true } });
  if (!q) return { ok: false, error: "Quote not found." };
  if (LOCKED.includes(q.status)) return { ok: false, error: "This quote is already approved, so the design is locked. Copy the quote to change it." };
  let raw: unknown;
  try { raw = JSON.parse(json); } catch { return { ok: false, error: "Couldn't read the design." }; }
  const design = cleanBbq(raw);
  const m = snapshot?.match(/^data:(image\/(?:jpeg|png));base64,([A-Za-z0-9+/=]+)$/);
  const pic = m && m[2].length < 4_000_000 ? { mime: m[1], data: Buffer.from(m[2], "base64") } : null;
  await db.$transaction([
    db.quote.update({ where: { id: quoteId }, data: { bbqDesign: design } }),
    ...(pic ? [db.quoteImage.deleteMany({ where: { quoteId, source: "bbq3d" } }),
      db.quoteImage.create({ data: { quoteId, source: "bbq3d", mime: pic.mime, data: pic.data } })] : []),
  ]);
  await syncBbqLines(quoteId, design);
  if (!q.bbqDesign) await audit(session.user.id, "quote", quoteId, "bbq_design_started");
  revalidatePath(`/quotes/${quoteId}`);
  return { ok: true };
}
