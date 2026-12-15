"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { assertCustomer, customerScope, ownQuote } from "@/lib/scope";
import { audit } from "@/lib/audit";
import { can } from "@/lib/permissions";
import { cleanDesign, EMPTY_DESIGN, packPergolas, pergolasOf } from "@/lib/pergola-design";
import { createDraftQuote } from "@/lib/quote-create";
import { syncPergolaLines } from "@/lib/pergola";
import { EMPTY_BBQ, EMPTY_FIREPIT, cleanBbq } from "@/lib/bbq-design";
import { syncBbqLines } from "@/lib/bbq";
import { designOption } from "@/lib/option-designs";

/*
 * Ryze Design Tool (David, 2026-12-03): reps can design a pergola before it belongs to anyone, then link it to a client
 * when they're done. A draft is the rep's own; managers (quotes Approve) can open anyone's.
 */

type Session = Awaited<ReturnType<typeof requireAccess>>;
const LOCKED = ["approved", "converted", "archived"];

async function ownDraft(s: Session, id: string) {
  const d = await db.pergolaDraft.findUnique({ where: { id }, select: { id: true, kind: true, createdById: true, linkedAt: true, quoteId: true, design: true, imageMime: true, imageData: true, title: true } });
  if (!d) throw new Error("Design not found");
  if (d.createdById !== s.user.id && !can(s.perms, "quotes", "approve")) throw new Error("This design belongs to someone else");
  return d;
}

/** Customers the person can see, by name, phone, email or address. */
export async function searchCustomers(q: string) {
  const s = await requireAccess("customers");
  const text = q.trim().slice(0, 80);
  if (text.length < 2) return [];
  const digits = text.replace(/\D/g, "");
  const rows = await db.customer.findMany({
    where: { AND: [customerScope(s), { archived: false }, { OR: [
      { displayName: { contains: text, mode: "insensitive" } },
      { email: { contains: text, mode: "insensitive" } },
      { billingStreet1: { contains: text, mode: "insensitive" } },
      ...(digits.length >= 3 ? [{ phone: { contains: digits } }, { phone2: { contains: digits } }] : []),
    ] }] },
    orderBy: { updatedAt: "desc" }, take: 8,
    select: { id: true, displayName: true, billingStreet1: true, billingCity: true, phone: true },
  });
  return rows.map((c) => ({ id: c.id, name: c.displayName, sub: [c.billingStreet1, c.billingCity].filter(Boolean).join(", ") || c.phone || "" }));
}

/** A client's quotes that can still take a pergola design (not approved or archived yet). */
export async function openQuotesFor(customerId: string) {
  const s = await requireAccess("quotes");
  await assertCustomer(s, customerId);
  const qs = await db.quote.findMany({ where: { customerId, status: { notIn: LOCKED } }, orderBy: { updatedAt: "desc" }, take: 10,
    select: { id: true, number: true, title: true, status: true, options: { select: { pergolaDesign: true, bbqDesign: true } } } });
  return qs.map((q) => ({ id: q.id, label: `#${q.number} · ${q.title ?? "Untitled quote"}`, status: q.status,
    hasDesign: q.options.some((o) => !!o.pergolaDesign), hasBbq: q.options.some((o) => !!o.bbqDesign) }));
}

/** "Start a new pergola" on the Design Tool page. */
export async function newPergolaDraft() {
  const s = await requireAccess("quotes", "edit");
  const d = await db.pergolaDraft.create({ data: { createdById: s.user.id, design: EMPTY_DESIGN } });
  redirect(`/design/pergola/${d.id}`);
}

/** Autosave from the designer, with its picture. */
export async function savePergolaDraft(id: string, json: string, snapshot: string | null): Promise<{ ok: boolean; error?: string }> {
  const s = await requireAccess("quotes", "edit");
  const d = await ownDraft(s, id).catch((e: Error) => e);
  if (d instanceof Error) return { ok: false, error: d.message };
  if (d.linkedAt) return { ok: false, error: "This design is already linked to a client. Open it from their quote to change it." };
  let raw: unknown;
  try { raw = JSON.parse(json); } catch { return { ok: false, error: "Couldn't read the design." }; }
  const m = snapshot?.match(/^data:(image\/(?:jpeg|png));base64,([A-Za-z0-9+/=]+)$/);
  const pic = m && m[2].length < 4_000_000 ? { imageMime: m[1], imageData: Buffer.from(m[2], "base64") } : {};
  await db.pergolaDraft.update({ where: { id }, data: { design: cleanDesign(raw), ...pic } });
  return { ok: true };
}

/**
 * Links a draft to a client: copies the design and picture onto one of their open quotes, or a new quote, and opens it.
 * Returns an error message, or redirects.
 */
export async function linkPergolaDraft(id: string, customerId: string, quoteId: string | null): Promise<string | void> {
  const s = await requireAccess("quotes", "edit");
  const d = await ownDraft(s, id).catch((e: Error) => e);
  if (d instanceof Error) return d.message;
  if (d.linkedAt && d.quoteId) redirect(`/quotes/${d.quoteId}`);
  await assertCustomer(s, customerId);
  let target: string;
  if (quoteId) {
    const q = await db.quote.findUnique({ where: { id: quoteId }, select: { customerId: true, status: true } });
    if (!q || q.customerId !== customerId) return "That quote isn't this client's.";
    if (LOCKED.includes(q.status)) return "That quote is already approved. Pick another one or start a new quote.";
    await ownQuote(s, quoteId);
    target = quoteId;
  } else {
    if (!can(s.perms, "quotes", "create")) return "Your role can't start new quotes. Pick one of the client's quotes.";
    target = (await createDraftQuote(s.user.id, customerId, d.title || "Pergola")).id;
  }
  // it becomes the (first) pergola of the option that has one (else the first option); any other pergolas there stay
  const opt = await designOption(target, null, "pergola");
  const list = pergolasOf(opt.pergolaDesign);
  list[0] = cleanDesign(d.design);
  await db.$transaction([
    db.quoteOption.update({ where: { id: opt.id }, data: { pergolaDesign: packPergolas(list) ?? undefined } }),
    ...(d.imageData && d.imageMime ? [db.quoteImage.deleteMany({ where: { quoteId: target, optionId: opt.id, source: "pergola3d" } }),
      db.quoteImage.create({ data: { quoteId: target, optionId: opt.id, source: "pergola3d", mime: d.imageMime, data: d.imageData } })] : []),
    db.pergolaDraft.update({ where: { id }, data: { customerId, quoteId: target, linkedAt: new Date() } }),
  ]);
  await syncPergolaLines(target, list, opt.id);
  const q = await db.quote.findUniqueOrThrow({ where: { id: target }, select: { number: true, customerId: true, opportunityId: true } });
  await db.activity.create({ data: { type: "note", body: `3D pergola design from the Ryze Design Tool linked to quote #${q.number}`, customerId: q.customerId, opportunityId: q.opportunityId, userId: s.user.id } }).catch(() => null);
  await audit(s.user.id, "quote", target, "pergola_design_linked", { draftId: id });
  revalidatePath("/design");
  redirect(`/quotes/${target}?option=${opt.id}`);
}

export async function deletePergolaDraft(formData: FormData) {
  const s = await requireAccess("quotes", "edit");
  const id = String(formData.get("id") ?? "");
  await ownDraft(s, id);
  await db.pergolaDraft.delete({ where: { id } });
  revalidatePath("/design");
  redirect("/design");
}

// ───────────── BBQ island & fire pit builder (2026-12-03) ─────────────

/** "Start a BBQ island" / "Start a fire pit" on the Design Tool page. */
export async function newBbqDraft(formData: FormData) {
  const s = await requireAccess("quotes", "edit");
  const firepit = formData.get("start") === "firepit";
  const d = await db.pergolaDraft.create({ data: { kind: "bbq", createdById: s.user.id, design: firepit ? EMPTY_FIREPIT : EMPTY_BBQ, title: firepit ? "Fire pit" : "Outdoor kitchen" } });
  redirect(`/design/bbq/${d.id}`);
}

export async function saveBbqDraft(id: string, json: string, snapshot: string | null): Promise<{ ok: boolean; error?: string }> {
  const s = await requireAccess("quotes", "edit");
  const d = await ownDraft(s, id).catch((e: Error) => e);
  if (d instanceof Error) return { ok: false, error: d.message };
  if (d.kind !== "bbq") return { ok: false, error: "This isn't a BBQ island design." };
  if (d.linkedAt) return { ok: false, error: "This design is already linked to a client. Open it from their quote to change it." };
  let raw: unknown;
  try { raw = JSON.parse(json); } catch { return { ok: false, error: "Couldn't read the design." }; }
  const m = snapshot?.match(/^data:(image\/(?:jpeg|png));base64,([A-Za-z0-9+/=]+)$/);
  const pic = m && m[2].length < 4_000_000 ? { imageMime: m[1], imageData: Buffer.from(m[2], "base64") } : {};
  await db.pergolaDraft.update({ where: { id }, data: { design: cleanBbq(raw), ...pic } });
  return { ok: true };
}

/** Links a BBQ draft to a client: copies the design and picture onto one of their open quotes, or a new quote, and opens it. */
export async function linkBbqDraft(id: string, customerId: string, quoteId: string | null): Promise<string | void> {
  const s = await requireAccess("quotes", "edit");
  const d = await ownDraft(s, id).catch((e: Error) => e);
  if (d instanceof Error) return d.message;
  if (d.linkedAt && d.quoteId) redirect(`/quotes/${d.quoteId}`);
  await assertCustomer(s, customerId);
  let target: string;
  if (quoteId) {
    const q = await db.quote.findUnique({ where: { id: quoteId }, select: { customerId: true, status: true } });
    if (!q || q.customerId !== customerId) return "That quote isn't this client's.";
    if (LOCKED.includes(q.status)) return "That quote is already approved. Pick another one or start a new quote.";
    await ownQuote(s, quoteId);
    target = quoteId;
  } else {
    if (!can(s.perms, "quotes", "create")) return "Your role can't start new quotes. Pick one of the client's quotes.";
    target = (await createDraftQuote(s.user.id, customerId, d.title || "Outdoor kitchen")).id;
  }
  const design = cleanBbq(d.design);
  const opt = await designOption(target, null, "bbq");
  await db.$transaction([
    db.quoteOption.update({ where: { id: opt.id }, data: { bbqDesign: design } }),
    ...(d.imageData && d.imageMime ? [db.quoteImage.deleteMany({ where: { quoteId: target, optionId: opt.id, source: "bbq3d" } }),
      db.quoteImage.create({ data: { quoteId: target, optionId: opt.id, source: "bbq3d", mime: d.imageMime, data: d.imageData } })] : []),
    db.pergolaDraft.update({ where: { id }, data: { customerId, quoteId: target, linkedAt: new Date() } }),
  ]);
  await syncBbqLines(target, design, opt.id);
  const q = await db.quote.findUniqueOrThrow({ where: { id: target }, select: { number: true, customerId: true, opportunityId: true } });
  await db.activity.create({ data: { type: "note", body: `3D BBQ island / fire pit design from the Ryze Design Tool linked to quote #${q.number}`, customerId: q.customerId, opportunityId: q.opportunityId, userId: s.user.id } }).catch(() => null);
  await audit(s.user.id, "quote", target, "bbq_design_linked", { draftId: id });
  revalidatePath("/design");
  redirect(`/quotes/${target}?option=${opt.id}`);
}
