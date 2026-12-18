/**
 * Texting through HighLevel (GoHighLevel), using a sub-account Private Integration token.
 * Netlify env vars: GHL_TOKEN, GHL_LOCATION_ID (and optionally GHL_API_VERSION).
 * A text goes to the matching HighLevel contact (found or created by phone), from the sub-account's number,
 * so it also shows in HighLevel's Conversations like any other text.
 */
import { e164 } from "./phone";
import { integrationOn, switchedOffMessage } from "./integration-switch";

const BASE = process.env.GHL_BASE_URL || "https://services.leadconnectorhq.com";
const VERSION = process.env.GHL_API_VERSION || "2021-07-28";

export const ghlKeysSet = () => !!(process.env.GHL_TOKEN?.trim() && process.env.GHL_LOCATION_ID?.trim());
/** Keys set and not switched off in Settings > Integrations. */
export const ghlReady = async () => ghlKeysSet() && await integrationOn("highlevel");
const headers = (token = process.env.GHL_TOKEN!.trim()) => ({ Authorization: `Bearer ${token}`, Version: VERSION, "Content-Type": "application/json", Accept: "application/json" });

/**
 * The LSA → GoHighLevel check can use its own Private Integration token with only the contacts.readonly scope
 * (Netlify env GHL_LSA_READONLY_TOKEN). When it isn't set, the check uses the texting token GHL_TOKEN. Nothing here creates
 * or checks a token's scopes: GoHighLevel decides what a token may do, so a read-only token makes any write fail at GoHighLevel.
 */
export const LSA_TOKEN_ENV = "GHL_LSA_READONLY_TOKEN";
export function lsaGhlToken(): { which: "readonly" | "texting" | null; token: string } {
  const ro = process.env[LSA_TOKEN_ENV]?.trim();
  if (ro) return { which: "readonly", token: ro };
  const t = process.env.GHL_TOKEN?.trim();
  return t ? { which: "texting", token: t } : { which: null, token: "" };
}
/** A token for the LSA check (read-only or texting) and the location id are set. */
export const lsaGhlKeysSet = () => !!(lsaGhlToken().which && process.env.GHL_LOCATION_ID?.trim());
/** LSA check keys set and HighLevel not switched off in Settings > Integrations. */
export const lsaGhlReady = async () => lsaGhlKeysSet() && await integrationOn("highlevel");
const why = (j: unknown, status: number) => {
  const o = j as { message?: string | string[]; error?: string; msg?: string };
  return (Array.isArray(o?.message) ? o.message.join(", ") : o?.message) ?? o?.msg ?? o?.error ?? `HTTP ${status}`;
};

async function call<T>(path: string, init: RequestInit = {}) {
  if (!(await integrationOn("highlevel"))) throw new Error(switchedOffMessage("highlevel"));
  const res = await fetch(`${BASE}${path}`, { ...init, headers: headers(), signal: AbortSignal.timeout(15_000) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`HighLevel: ${why(j, res.status)}`);
  return j as T;
}

/** Finds or creates the HighLevel contact for this phone number. */
export async function contactFor(phone: string, name?: string) {
  const [firstName, ...rest] = (name ?? "").split(/\s+/).filter(Boolean);
  const r = await call<{ contact?: { id: string } }>("/contacts/upsert", { method: "POST", body: JSON.stringify({
    locationId: process.env.GHL_LOCATION_ID!.trim(), phone, ...(firstName ? { firstName, lastName: rest.join(" ") || undefined } : {}), source: "RyzeOS" }) });
  if (!r.contact?.id) throw new Error("HighLevel didn't return a contact for that number.");
  return r.contact.id;
}

/** Sends a text. `attachments` (public image URLs) make it a picture message (MMS). */
export async function ghlSendText(to: string, text: string, name?: string, knownContactId?: string | null, attachments?: string[]) {
  const num = e164(to);
  if (!num) throw new Error("That phone number doesn't look right.");
  const contactId = knownContactId || await contactFor(num, name);
  const r = await call<{ messageId?: string; conversationId?: string }>("/conversations/messages", { method: "POST",
    body: JSON.stringify({ type: "SMS", contactId, ...(text.trim() ? { message: text.trim().slice(0, 1000) } : {}), ...(attachments?.length ? { attachments } : {}) }) });
  return { id: r.messageId ?? "", contactId, conversationId: r.conversationId ?? null, phone: num };
}

// ── Reading texts back (two-way texting). Needs the token's "View Conversations" and "View Conversation Messages" scopes.
export type GhlConversation = { id: string; contactId: string; phone?: string | null; fullName?: string | null; contactName?: string | null; lastMessageDate?: number | string | null; type?: string | null };
export type GhlMessage = { id: string; direction?: string; status?: string; type?: number; messageType?: string; body?: string; attachments?: string[];
  dateAdded?: string; userId?: string; contactId?: string; conversationId?: string; source?: string; meta?: { error?: string } };
const loc = () => encodeURIComponent(process.env.GHL_LOCATION_ID!.trim());

/** Conversations, newest first; for one contact when contactId is given. */
export async function ghlConversations(p: { contactId?: string; limit?: number } = {}) {
  const q = `locationId=${loc()}&limit=${p.limit ?? 20}&sortBy=last_message_date&sort=desc${p.contactId ? `&contactId=${encodeURIComponent(p.contactId)}` : ""}`;
  return (await call<{ conversations?: GhlConversation[] }>(`/conversations/search?${q}`)).conversations ?? [];
}

/** The latest messages in one conversation (any channel; the caller keeps the texts). */
export async function ghlMessages(conversationId: string, limit = 50) {
  const r = await call<{ messages?: { messages?: GhlMessage[] } | GhlMessage[] }>(`/conversations/${encodeURIComponent(conversationId)}/messages?limit=${limit}`);
  const list = Array.isArray(r.messages) ? r.messages : r.messages?.messages ?? [];
  return list;
}
export const isSms = (m: GhlMessage) => m.messageType ? m.messageType === "TYPE_SMS" : m.type === 2;

export type GhlContact = { id: string; phone?: string | null; firstName?: string | null; lastName?: string | null; contactName?: string | null; email?: string | null; source?: string | null; dnd?: boolean };
export async function ghlContact(id: string) {
  return (await call<{ contact?: GhlContact }>(`/contacts/${encodeURIComponent(id)}`)).contact ?? null;
}
/** The contact with this phone number, without creating one. */
export async function ghlContactByPhone(phone: string) {
  const num = e164(phone);
  if (!num) return null;
  try { return (await call<{ contact?: GhlContact | null }>(`/contacts/search/duplicate?locationId=${loc()}&number=${encodeURIComponent(num)}`)).contact ?? null; }
  catch { return null; }
}

/** Contacts added since `since`, newest first (full contact records: source, tags, attributionSource, address…). Needs "View Contacts". */
export async function ghlSearchContacts(since: Date, max = 300) {
  const out: Record<string, unknown>[] = [];
  for (let page = 1; out.length < max && page <= 5; page++) {
    const r = await call<{ contacts?: Record<string, unknown>[] }>("/contacts/search", { method: "POST", body: JSON.stringify({
      locationId: process.env.GHL_LOCATION_ID!.trim(), page, pageLimit: 100,
      filters: [{ field: "dateAdded", operator: "range", value: { gte: since.toISOString() } }], sort: [{ field: "dateAdded", direction: "desc" }] }) });
    const list = r.contacts ?? [];
    out.push(...list);
    if (list.length < 100) break;
  }
  return out.slice(0, max);
}

/** For Settings → Integrations: are the keys set, and does HighLevel accept them? */
export async function ghlStatus() {
  const keys = { GHL_TOKEN: !!process.env.GHL_TOKEN?.trim(), GHL_LOCATION_ID: !!process.env.GHL_LOCATION_ID?.trim() };
  if (!ghlKeysSet()) return { keys, ok: null as boolean | null, error: null as string | null, readTexts: false, readError: null as string | null };
  try {
    await call(`/contacts/?locationId=${encodeURIComponent(process.env.GHL_LOCATION_ID!.trim())}&limit=1`);
    // Two-way texting also needs to read conversations; an older token may only have contact and send scopes.
    const read = await ghlConversations({ limit: 1 }).then(() => null, (e: Error) => e.message);
    return { keys, ok: true, error: null, readTexts: read === null, readError: read };
  } catch (e) { return { keys, ok: false, error: (e as Error).message, readTexts: false, readError: null }; }
}

// ── Used only by the LSA → GoHighLevel sync (src/lib/lsa-ghl), which is off by default. Token scopes it needs:
// contacts.readonly (lookup, Version v3) in review mode; contacts.write (create, add tags, notes) only if writes are ever enabled.
// Uses lsaGhlToken(): GHL_LSA_READONLY_TOKEN when set, else GHL_TOKEN.
// Errors carry the HTTP status ("HighLevel 429: …") so the sync can tell a rate limit from a real failure.
async function lsaCall<T>(path: string, init: RequestInit = {}, version?: string) {
  if (!(await integrationOn("highlevel"))) throw new Error(switchedOffMessage("highlevel"));
  const { token } = lsaGhlToken();
  if (!token || !process.env.GHL_LOCATION_ID?.trim()) throw new Error("HighLevel keys aren't set");
  const res = await fetch(`${BASE}${path}`, { ...init, headers: { ...headers(token), ...(version ? { Version: version } : {}) }, signal: AbortSignal.timeout(15_000) });
  const bad = Symbol();
  const j = await res.json().catch(() => bad);
  if (!res.ok) throw new Error(`HighLevel ${res.status}: ${why(j === bad ? {} : j, res.status)}`);
  // A 2xx that isn't a JSON object is never read as "nothing found" (unexpected HTTP status, not a HighLevel 4xx).
  if (j === bad || !j || typeof j !== "object" || Array.isArray(j)) throw new Error("HighLevel answered with something that couldn't be read");
  return j as T;
}
/** Most contacts read for one phone or email (5 pages of 20). More than this → `truncated`, and the sync asks a person. */
export const LOOKUP_MAX = 100;
/**
 * EVERY contact matching one phone (E.164, primary or additional phones) or one email (exact, case-insensitive, primary
 * or additional emails): GET /contacts/lookup, Version v3, scope contacts.readonly (GoHighLevel docs, read 2026-12-18).
 * Pages of 20 via nextCursor. Unlike the duplicate search (one result), this shows when several contacts share a value.
 */
export async function ghlLookupContacts(p: { phone: string } | { email: string }): Promise<{ ids: string[]; truncated: boolean }> {
  const q = "phone" in p ? `phone=${encodeURIComponent(p.phone)}` : `email=${encodeURIComponent(p.email)}`;
  const ids: string[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < LOOKUP_MAX / 20; page++) {
    const r = await lsaCall<unknown>(`/contacts/lookup?locationId=${loc()}&${q}&limit=20${cursor ? `&nextCursor=${encodeURIComponent(cursor)}` : ""}`, {}, "v3");
    const pg = lookupPage(r);
    ids.push(...pg.ids);
    if (!pg.next) return { ids: [...new Set(ids)], truncated: false };
    cursor = pg.next;
  }
  return { ids: [...new Set(ids)], truncated: true };
}
/** One lookup page: { contacts: [{ id, … }], nextCursor? }. Anything else throws (never read as "no contacts"). */
export function lookupPage(r: unknown): { ids: string[]; next: string | null } {
  const o = r as { contacts?: unknown; nextCursor?: unknown } | null;
  if (!o || typeof o !== "object" || !Array.isArray(o.contacts)) throw new Error("HighLevel's contact lookup answered with something that couldn't be read");
  const ids = o.contacts.map((c) => (c && typeof c === "object" ? (c as { id?: unknown }).id : undefined));
  if (!ids.every((id): id is string => typeof id === "string" && !!id.trim())) throw new Error("HighLevel's contact lookup answered with something that couldn't be read");
  if (o.nextCursor !== undefined && o.nextCursor !== null && (typeof o.nextCursor !== "string" || !o.nextCursor)) throw new Error("HighLevel's contact lookup answered with something that couldn't be read");
  return { ids, next: typeof o.nextCursor === "string" ? o.nextCursor : null };
}
/**
 * POST /contacts/ (create). Never changes an existing contact: with duplicates off GoHighLevel answers 400 and saves
 * nothing. No Idempotency-Key exists, so a timed-out create must never be retried blindly (the sync sends it to review).
 */
export async function ghlCreateContact(body: Record<string, unknown>) {
  const r = await lsaCall<{ contact?: { id?: string } }>("/contacts/", { method: "POST", body: JSON.stringify(body) });
  return { contactId: r.contact?.id ?? "" };
}
/** Adds tags, keeping the contact's other tags. */
export async function ghlAddTags(contactId: string, tags: string[]) {
  await lsaCall(`/contacts/${encodeURIComponent(contactId)}/tags`, { method: "POST", body: JSON.stringify({ tags }) });
}
export async function ghlAddNote(contactId: string, body: string) {
  await lsaCall(`/contacts/${encodeURIComponent(contactId)}/notes`, { method: "POST", body: JSON.stringify({ body }) });
}
