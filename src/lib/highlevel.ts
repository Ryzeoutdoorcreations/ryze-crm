/**
 * Texting through HighLevel (GoHighLevel), using a sub-account Private Integration token.
 * Netlify env vars: GHL_TOKEN, GHL_LOCATION_ID (and optionally GHL_API_VERSION).
 * A text goes to the matching HighLevel contact (found or created by phone), from the sub-account's number,
 * so it also shows in HighLevel's Conversations like any other text.
 */
import { e164 } from "./ringcentral";

const BASE = process.env.GHL_BASE_URL || "https://services.leadconnectorhq.com";
const VERSION = process.env.GHL_API_VERSION || "2021-07-28";

export const ghlReady = () => !!(process.env.GHL_TOKEN?.trim() && process.env.GHL_LOCATION_ID?.trim());
const headers = () => ({ Authorization: `Bearer ${process.env.GHL_TOKEN!.trim()}`, Version: VERSION, "Content-Type": "application/json", Accept: "application/json" });
const why = (j: unknown, status: number) => {
  const o = j as { message?: string | string[]; error?: string; msg?: string };
  return (Array.isArray(o?.message) ? o.message.join(", ") : o?.message) ?? o?.msg ?? o?.error ?? `HTTP ${status}`;
};

async function call<T>(path: string, init: RequestInit = {}) {
  const res = await fetch(`${BASE}${path}`, { ...init, headers: headers(), signal: AbortSignal.timeout(15_000) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`HighLevel: ${why(j, res.status)}`);
  return j as T;
}

/** Finds or creates the HighLevel contact for this phone number. */
async function contactFor(phone: string, name?: string) {
  const [firstName, ...rest] = (name ?? "").split(/\s+/).filter(Boolean);
  const r = await call<{ contact?: { id: string } }>("/contacts/upsert", { method: "POST", body: JSON.stringify({
    locationId: process.env.GHL_LOCATION_ID!.trim(), phone, ...(firstName ? { firstName, lastName: rest.join(" ") || undefined } : {}), source: "Ryze CRM" }) });
  if (!r.contact?.id) throw new Error("HighLevel didn't return a contact for that number.");
  return r.contact.id;
}

export async function ghlSendText(to: string, text: string, name?: string) {
  const num = e164(to);
  if (!num) throw new Error("That phone number doesn't look right.");
  const contactId = await contactFor(num, name);
  const r = await call<{ messageId?: string; conversationId?: string }>("/conversations/messages", { method: "POST",
    body: JSON.stringify({ type: "SMS", contactId, message: text.trim().slice(0, 1000) }) });
  return { id: r.messageId ?? "" };
}

/** For Settings → Integrations: are the keys set, and does HighLevel accept them? */
export async function ghlStatus() {
  const keys = { GHL_TOKEN: !!process.env.GHL_TOKEN?.trim(), GHL_LOCATION_ID: !!process.env.GHL_LOCATION_ID?.trim() };
  if (!ghlReady()) return { keys, ok: null as boolean | null, error: null as string | null };
  try {
    await call(`/contacts/?locationId=${encodeURIComponent(process.env.GHL_LOCATION_ID!.trim())}&limit=1`);
    return { keys, ok: true, error: null };
  } catch (e) { return { keys, ok: false, error: (e as Error).message }; }
}
