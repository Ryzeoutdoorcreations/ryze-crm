/**
 * A customer texted Ryze. GoHighLevel's "Customer Replied" workflow posts here:
 *   POST /api/public/highlevel/text?key=<shown on Settings > Integrations>
 * We read that contact's conversation back from GoHighLevel (so the reply, pictures and anything sent from GoHighLevel all
 * line up), and only fall back to the text in the webhook if GoHighLevel can't be read.
 */
import { NextResponse } from "next/server";
import { highlevelKeyOk, noteTextWebhook, recordText, syncContactTexts } from "@/lib/customer-texts";
import { ghlContact } from "@/lib/highlevel";
import { integrationOn } from "@/lib/integration-switch";

type Body = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v).trim() : "");
const obj = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? (v as Body) : undefined);

export async function POST(req: Request) {
  const url = new URL(req.url);
  if (!highlevelKeyOk(req.headers.get("x-ryze-key") ?? url.searchParams.get("key"))) return NextResponse.json({ error: "Wrong or missing key" }, { status: 401 });
  // Switched off: ignore it (texts sent while off are read back from HighLevel once it's switched on again).
  if (!(await integrationOn("highlevel"))) return NextResponse.json({ ok: true, skipped: "HighLevel is switched off in RyzeOS" });
  let b: Body;
  try { b = (await req.json()) as Body; } catch { return NextResponse.json({ error: "Send JSON" }, { status: 400 }); }
  const msg = obj(b.message);
  const contactId = str(b.contact_id) || str(b.contactId) || str(obj(b.contact)?.id);
  let phone = str(b.phone) || str(obj(b.contact)?.phone);
  const body = str(msg?.body) || str(b.body) || str(obj(b.customData)?.message) || (typeof b.message === "string" ? b.message : "");
  await noteTextWebhook();
  if (!contactId && !phone) return NextResponse.json({ error: "No contact in the webhook" }, { status: 422 });
  try {
    if (contactId && !phone) phone = (await ghlContact(contactId))?.phone ?? "";
    const added = contactId ? await syncContactTexts(contactId, phone, { alert: true, limit: 20 }) : 0;
    return NextResponse.json({ ok: true, added });
  } catch (e) {
    // Can't read GoHighLevel (e.g. the key lacks the conversation scopes): keep the reply from the webhook itself.
    if (!body || !phone) return NextResponse.json({ error: (e as Error).message }, { status: 502 });
    await recordText({ contactId, phone, direction: "in", body, sentAt: new Date(), ghlMessageId: str(b.messageId) || null }, { alert: true });
    return NextResponse.json({ ok: true, fallback: (e as Error).message });
  }
}
