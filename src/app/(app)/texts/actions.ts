"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { countTextAsTry, createLead } from "@/lib/leads";
import { readTextMediaToken, saveTextMedia, textMediaUrl, TEXT_MEDIA_PER_TEXT } from "@/lib/text-media";
import { assertTextCustomer, canSendTexts, claimTexts, seesUnknownTexts, sendCustomerText, syncCustomerTexts, syncTextsSoon, textCustomerScope, textsAllowed } from "@/lib/customer-texts";

export type TextRow = { id: string; direction: "in" | "out"; body: string; media: string[]; status: string | null; error: string | null; at: string; by: string | null };

async function session() {
  const s = await getSession();
  if (!s) redirect("/login");
  if (!textsAllowed(s.perms)) redirect("/");
  return s;
}

const toRow = (m: { id: string; direction: string; body: string; mediaUrls: string[]; status: string | null; error: string | null; sentAt: Date; user: { name: string } | null }): TextRow =>
  ({ id: m.id, direction: m.direction === "in" ? "in" : "out", body: m.body, media: m.mediaUrls, status: m.status, error: m.error, at: m.sentAt.toISOString(), by: m.user?.name ?? null });

/** The last 100 texts with a customer (oldest first), marking their replies read. sync = also check GoHighLevel first. */
export async function customerTexts(customerId: string, sync = false): Promise<{ rows: TextRow[]; optOut: boolean }> {
  const s = await session();
  await assertTextCustomer(s, customerId);
  if (sync) await syncCustomerTexts(customerId);
  const [list, c] = await Promise.all([
    db.textMessage.findMany({ where: { customerId }, include: { user: { select: { name: true } } }, orderBy: { sentAt: "desc" }, take: 100 }),
    db.customer.findUnique({ where: { id: customerId }, select: { textOptOut: true } }),
  ]);
  if (list.some((m) => m.direction === "in" && !m.readAt)) await db.textMessage.updateMany({ where: { customerId, direction: "in", readAt: null }, data: { readAt: new Date() } });
  return { rows: list.reverse().map(toRow), optOut: !!c?.textOptOut };
}

/** Texts with a number that isn't a customer yet (office staff and managers). */
export async function numberTexts(phone: string): Promise<TextRow[]> {
  const s = await session();
  if (!seesUnknownTexts(s.perms)) redirect("/texts");
  const list = await db.textMessage.findMany({ where: { customerId: null, phone }, include: { user: { select: { name: true } } }, orderBy: { sentAt: "desc" }, take: 100 });
  await db.textMessage.updateMany({ where: { customerId: null, phone, direction: "in", readAt: null }, data: { readAt: new Date() } });
  return list.reverse().map(toRow);
}

/** Saves a picture picked or taken in the conversation, ready to go out with the next text. */
export async function uploadTextPictureAction(customerId: string, form: FormData): Promise<{ error?: string; url?: string }> {
  const s = await session();
  if (!canSendTexts(s.perms)) return { error: "Your role can read texts but not send them." };
  await assertTextCustomer(s, customerId);
  const f = form.get("file");
  if (!(f instanceof File) || !f.size) return { error: "Pick a picture." };
  try { return { url: (await saveTextMedia(Buffer.from(await f.arrayBuffer()), f.type, customerId, s.user.id)).url }; }
  catch (e) { return { error: (e as Error).message }; }
}

/** Sends a text to a customer from their conversation, with any pictures uploaded for it (MMS). */
export async function sendTextAction(customerId: string, body: string, pictures: string[] = []): Promise<{ error?: string; row?: TextRow }> {
  const s = await session();
  if (!canSendTexts(s.perms)) return { error: "Your role can read texts but not send them." };
  await assertTextCustomer(s, customerId);
  try {
    // Only pictures uploaded for this customer, with links rebuilt here (never a link from the browser as is).
    const ids = [...new Set(pictures.map(readTextMediaToken).filter((x): x is string => !!x))].slice(0, TEXT_MEDIA_PER_TEXT);
    const found = ids.length ? await db.textMedia.findMany({ where: { id: { in: ids }, customerId }, select: { id: true, mime: true } }) : [];
    const media = ids.map((id) => found.find((m) => m.id === id)).filter((m) => !!m).map(textMediaUrl);
    if (pictures.length && !media.length) return { error: "That picture didn't upload. Add it again." };
    const m = await sendCustomerText(customerId, body, s.user.id, media);
    await audit(s.user.id, "customer", customerId, "text", { textId: m.id, ...(media.length ? { pictures: media.length } : {}) });
    // Texting a lead counts as a try on the Lead pipeline (one per burst of texts).
    if (await countTextAsTry(customerId, s.user.id).catch((e) => { console.error("text try failed", e); return false; })) { revalidatePath("/new-leads"); revalidatePath("/leads"); }
    await db.textMessage.updateMany({ where: { customerId, direction: "in", readAt: null }, data: { readAt: new Date() } });
    return { row: toRow({ ...m, user: { name: s.user.name } }) };
  } catch (e) { return { error: (e as Error).message }; }
}

/** Unknown number → new lead (and its texts move onto the new customer). */
export async function makeLeadFromNumberAction(formData: FormData) {
  const s = await session();
  if (!seesUnknownTexts(s.perms)) redirect("/texts");
  const phone = String(formData.get("phone") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  const res = await createLead({ name: name || undefined, phone, source: String(formData.get("source") ?? "") || "Text", notes: "Texted Ryze first." }, s.user.id);
  await claimTexts(res.customer.id, phone);
  redirect(`/texts/${res.customer.id}`);
}

/** Unknown number → an existing customer, found by name, phone or email. */
export async function attachNumberAction(formData: FormData) {
  const s = await session();
  if (!seesUnknownTexts(s.perms)) redirect("/texts");
  const phone = String(formData.get("phone") ?? "");
  const q = String(formData.get("q") ?? "").trim();
  const back = `/texts/number/${encodeURIComponent(phone)}`;
  if (!q) redirect(`${back}?error=${encodeURIComponent("Type the customer's name, phone or email.")}`);
  const digits = q.replace(/\D/g, "");
  const found = await db.customer.findMany({ where: { mergedIntoId: null, isTest: false, ...textCustomerScope(s),
    OR: [{ displayName: { contains: q, mode: "insensitive" } }, { email: { equals: q.toLowerCase() } }, ...(digits.length >= 7 ? [{ phone: { contains: digits.slice(-7) } }] : [])] },
    select: { id: true, displayName: true }, take: 6 });
  if (found.length !== 1) redirect(`${back}?error=${encodeURIComponent(found.length ? `${found.length} customers match: ${found.map((f) => f.displayName).join(", ")}. Type more of the name.` : "No customer matches that.")}`);
  await db.textMessage.updateMany({ where: { customerId: null, phone }, data: { customerId: found[0].id } });
  await db.activity.create({ data: { type: "note", body: `Texts from ${phone} were attached to this customer.`, customerId: found[0].id, userId: s.user.id } });
  redirect(`/texts/${found[0].id}`);
}

/** The Texts inbox asks GoHighLevel for anything new (unless someone just did). Returns how many texts came in. */
export async function checkTextsNowAction(): Promise<number> {
  await session();
  return (await syncTextsSoon("inbox", 15_000)).added ?? 0;
}
