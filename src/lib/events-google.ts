/**
 * Events follow the events team's Google calendar (David, 2026-12-08: "build an auto pull from his calendar into ryze events").
 *
 * The events team keeps every booth on Arash's Google calendar (arash@ryzeoutdoorcreations.com) with its hours and
 * address. A manager connects that calendar once in Events → Google calendar (signing in with any Google account that can
 * see it: Arash's own, or David's, who has access to it). Every 10 minutes (netlify/functions/sync-events-calendar.mts):
 *
 *  - A new event on the calendar becomes a RyzeOS Event (one per date of a repeating event, like the December list).
 *  - An event already in RyzeOS for that day with a matching name (e.g. the December list, "AFW Marana" = "Marana AFW") is
 *    linked instead of doubled. Its cost, staffing, contacts, notes and name stay as they are; only the hours follow Google.
 *  - When the date, hours, title or address change in Google, just that part changes in RyzeOS. Edits made in RyzeOS stick
 *    until Google changes that same part ("follow Google" when they disagree, David 2026-12-03).
 *  - Cancelled or deleted in Google: removed from RyzeOS, or marked Cancelled if people are scheduled, clocked in or
 *    leads came from it, so nothing is lost. If it comes back in Google it's un-cancelled.
 *  - Meetings other people invite Arash to, out-of-office and focus time, events with no address (switchable), titles with a
 *    skip word ("meeting", "dentist"...), and events someone deleted in RyzeOS are left out.
 *  - Past events are never touched.
 * Read only: RyzeOS never changes the Google calendar. New addresses get their map spot from the hourly automations
 * (locateNewEvents). Uses the same Google Cloud keys as staff calendars (GOOGLE_CALENDAR_CLIENT_ID / _SECRET) and the
 * same redirect URI; this connection needs two extra read-only permissions on the Google consent screen.
 * Saved as one Setting row ("events.googleCalendar").
 */
import "server-only";
import { SignJWT, jwtVerify } from "jose";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { GoogleError, clientId, decrypt, encrypt, gcalKeysSet, gcalReady, gcalRedirectUri, gfetch, tokenCall } from "./google-calendar";
import { TZ, addDay, todayAz } from "./events";
import { alertEventChange } from "./event-alerts";

export const EVENTS_GCAL_SCOPES = {
  list: "https://www.googleapis.com/auth/calendar.calendarlist.readonly",
  events: "https://www.googleapis.com/auth/calendar.events.readonly",
} as const;
const KEY = "events.googleCalendar";
/** The events team's calendar (David, 2026-12-03). */
export const DEFAULT_EVENTS_CALENDAR = "arash@ryzeoutdoorcreations.com";
export const DEFAULT_SKIP_WORDS = "meeting, interview, 1:1, one on one, dentist, doctor, birthday, out of office, vacation, pto, lunch";
/** How far ahead the calendar is read. */
const AHEAD_DAYS = 365;
/** Linked events missing from the list are looked up one by one; at most this many per run. */
const LOOKUPS_PER_RUN = 40;

export type SyncCounts = { added: number; linked: number; updated: number; removed: number; cancelled: number; skipped: number };
export type EventsGcal = {
  googleEmail: string | null;
  /** Encrypted long-term Google sign-in; "" once disconnected (the options below are kept for next time). */
  refreshTokenEnc: string;
  accessToken?: string | null;
  accessExpiresAt?: string | null;
  calendarId: string;
  calendarName?: string | null;
  connectedById?: string | null;
  connectedAt?: string | null;
  needsReconnect?: boolean;
  lastSyncAt?: string | null;
  lastError?: string | null;
  last?: SyncCounts | null;
  skipWords: string;
  needAddress: boolean;
  /** Google event ids someone deleted in RyzeOS, so they don't come back. */
  ignored: string[];
};

// ───────────── saved connection ─────────────

export async function eventsGcal(): Promise<EventsGcal | null> {
  const row = await db.setting.findUnique({ where: { key: KEY } });
  const v = (typeof row?.value === "string" ? JSON.parse(row.value) : row?.value) as Partial<EventsGcal> | null | undefined;
  if (!v || typeof v !== "object") return null;
  return { googleEmail: null, refreshTokenEnc: "", calendarId: DEFAULT_EVENTS_CALENDAR, skipWords: DEFAULT_SKIP_WORDS, needAddress: true, ignored: [], ...v };
}
export const isConnected = (c: EventsGcal | null): c is EventsGcal => !!c?.refreshTokenEnc;

/** Read fresh and merge, so a sync finishing doesn't undo options someone just saved (and the other way round). */
export async function patchEventsGcal(p: Partial<EventsGcal>, userId?: string | null) {
  const cur = await eventsGcal();
  const value = { ...(cur ?? { googleEmail: null, refreshTokenEnc: "", calendarId: DEFAULT_EVENTS_CALENDAR, skipWords: DEFAULT_SKIP_WORDS, needAddress: true, ignored: [] }), ...p };
  const json = value as unknown as Prisma.InputJsonValue;
  await db.setting.upsert({ where: { key: KEY }, update: { value: json, ...(userId ? { updatedById: userId } : {}) }, create: { key: KEY, value: json, updatedById: userId ?? null } });
  return value as EventsGcal;
}

// ───────────── sign in with Google ─────────────

const stateKey = () => new TextEncoder().encode(`${process.env.AUTH_SECRET ?? ""}:gcal-events-state`);

/** Google sign-in link for connecting the events calendar. The signed state says which RyzeOS manager started it. */
export async function eventsGcalAuthorizeUrl(userId: string) {
  const state = await new SignJWT({ p: "gcal-events" }).setProtectedHeader({ alg: "HS256" }).setSubject(userId).setIssuedAt().setExpirationTime("1h").sign(stateKey());
  const q = new URLSearchParams({
    client_id: clientId(), redirect_uri: gcalRedirectUri(), response_type: "code", access_type: "offline", prompt: "consent select_account",
    include_granted_scopes: "true", scope: ["openid", "email", EVENTS_GCAL_SCOPES.list, EVENTS_GCAL_SCOPES.events].join(" "), state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}

/** The RyzeOS user who started an events-calendar sign-in, or null when the state is for something else (or too old). */
export async function eventsGcalUserFromState(state: string) {
  try {
    const { payload } = await jwtVerify(state, stateKey());
    return payload.p === "gcal-events" && typeof payload.sub === "string" ? payload.sub : null;
  } catch { return null; }
}

export async function eventsGcalFinishConnect(userId: string, code: string) {
  const t = await tokenCall({ code, grant_type: "authorization_code", redirect_uri: gcalRedirectUri() });
  if (!t.ok) throw new Error(`Google said: ${t.error_description || t.error || "the sign-in didn't work"}. Tap Connect again.`);
  if (!(t.scope ?? "").split(" ").includes(EVENTS_GCAL_SCOPES.events)) throw new Error("Google didn't let RyzeOS read calendar events. Tap Connect again and tick every box Google shows.");
  let googleEmail: string | null = null;
  try { googleEmail = (JSON.parse(Buffer.from((t.id_token ?? "").split(".")[1] ?? "", "base64url").toString("utf8")) as { email?: string }).email ?? null; } catch { /* fine */ }
  const old = await eventsGcal();
  const refresh = t.refresh_token ?? (old?.refreshTokenEnc && old.googleEmail === googleEmail ? decrypt(old.refreshTokenEnc) : null);
  if (!refresh) throw new Error("Google didn't send a long-term sign-in. Tap Connect again.");
  const c = await patchEventsGcal({
    googleEmail, refreshTokenEnc: encrypt(refresh), accessToken: t.access_token!, accessExpiresAt: new Date(Date.now() + ((t.expires_in ?? 3600) - 60) * 1000).toISOString(),
    connectedById: userId, connectedAt: new Date().toISOString(), needsReconnect: false, lastError: null,
  }, userId);
  // Name the calendar for the page (and fall back to their own if Arash's isn't one they can see).
  const cals = await eventsGcalCalendars().catch(() => null);
  if (cals) {
    const pick = cals.find((x) => x.id === c.calendarId) ?? cals.find((x) => x.id === DEFAULT_EVENTS_CALENDAR);
    if (pick) await patchEventsGcal({ calendarId: pick.id, calendarName: pick.name });
  }
  return { googleEmail };
}

export async function eventsGcalDisconnect(userId: string) {
  const c = await eventsGcal();
  if (!isConnected(c)) return;
  const refresh = decrypt(c.refreshTokenEnc);
  if (refresh) await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(refresh)}`, { method: "POST", cache: "no-store" }).catch(() => null);
  // Events already pulled in stay, and stay linked, so connecting again carries on without doubling them.
  await patchEventsGcal({ refreshTokenEnc: "", accessToken: null, accessExpiresAt: null, needsReconnect: false, lastError: null }, userId);
}

class SignInGone extends Error {}

async function accessToken(c: EventsGcal) {
  if (c.accessToken && c.accessExpiresAt && new Date(c.accessExpiresAt) > new Date()) return c.accessToken;
  const refresh = decrypt(c.refreshTokenEnc);
  if (!refresh) throw new SignInGone("The saved Google sign-in can't be read. Tap Reconnect.");
  const t = await tokenCall({ refresh_token: refresh, grant_type: "refresh_token" });
  if (!t.ok) {
    if (t.error === "invalid_grant" || t.error === "unauthorized_client") throw new SignInGone("Google sign-in expired or access was removed. Tap Reconnect.");
    throw new Error(`Google sign-in failed: ${t.error_description || t.error || "no answer"}`);
  }
  const accessExpiresAt = new Date(Date.now() + ((t.expires_in ?? 3600) - 60) * 1000).toISOString();
  await patchEventsGcal({ accessToken: t.access_token!, accessExpiresAt });
  c.accessToken = t.access_token!; c.accessExpiresAt = accessExpiresAt;
  return t.access_token!;
}

/** Calendars the connected Google account can see, for the picker. */
export async function eventsGcalCalendars() {
  const c = await eventsGcal();
  if (!isConnected(c)) return [];
  const r = await gfetch<{ items?: { id: string; summary?: string; summaryOverride?: string; primary?: boolean }[] }>(await accessToken(c), "/users/me/calendarList?minAccessRole=reader&maxResults=250");
  return (r.items ?? []).map((x) => ({ id: x.id, name: x.summaryOverride || x.summary || x.id, primary: !!x.primary }))
    .sort((a, b) => Number(b.id === DEFAULT_EVENTS_CALENDAR) - Number(a.id === DEFAULT_EVENTS_CALENDAR) || Number(b.primary) - Number(a.primary) || a.name.localeCompare(b.name));
}

// ───────────── reading Google events ─────────────

type GTime = { date?: string; dateTime?: string };
export type GItem = {
  id: string; status?: string; summary?: string; location?: string; description?: string; eventType?: string;
  start?: GTime; end?: GTime; organizer?: { email?: string; self?: boolean };
};
/** What one Google event says, in RyzeOS terms. `cal` is the calendar it came from. */
export type GWant = { gid: string; cal: string; name: string; startDay: string; endDay: string; opensAt: string | null; closesAt: string | null; location: string | null; notes: string | null };
type Rules = { calendarId: string; googleEmail: string | null; skipWords: string; needAddress: boolean; ignored: string[] };

const ymd = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: TZ });
const hm = (d: Date) => d.toLocaleTimeString("en-GB", { timeZone: TZ, hour12: false, hour: "2-digit", minute: "2-digit" }).replace(/^24/, "00");
const words = (s: string) => s.split(/[,\n]/).map((w) => w.trim().toLowerCase()).filter(Boolean);
const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const plain = (html?: string) => (html ?? "").replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|div|li)>/gi, "\n").replace(/<[^>]+>/g, "")
  .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
  .replace(/\n{3,}/g, "\n\n").trim();

/** Why a Google event is left out, or null when it should be a RyzeOS event. */
export function skipReason(g: GItem, r: Rules): string | null {
  if (g.status === "cancelled") return "cancelled";
  if (g.eventType && g.eventType !== "default") return "not an event";
  const owner = (r.calendarId === "primary" ? r.googleEmail ?? "" : r.calendarId).toLowerCase();
  const org = g.organizer?.email?.toLowerCase();
  // Meetings someone else invited Arash to (the tactical meeting...) aren't booths.
  if (org && owner.includes("@") && org !== owner && !(r.calendarId === "primary" && g.organizer?.self)) return "invite";
  const name = (g.summary ?? "").trim();
  if (!name) return "no title";
  if (r.ignored.includes(g.id)) return "hidden";
  const t = name.toLowerCase();
  if (words(r.skipWords).some((w) => new RegExp(`(^|[^a-z0-9])${escRe(w)}($|[^a-z0-9])`).test(t))) return "skip word";
  if (r.needAddress && !(g.location ?? "").trim()) return "no address";
  return null;
}

export function toWant(g: GItem, r: Rules): GWant | null {
  if (skipReason(g, r)) return null;
  let startDay: string, endDay: string, opensAt: string | null = null, closesAt: string | null = null;
  if (g.start?.dateTime && g.end?.dateTime) {
    const s = new Date(g.start.dateTime), e = new Date(g.end.dateTime);
    if (!(e > s)) return null;
    startDay = ymd(s); endDay = ymd(new Date(e.getTime() - 60_000));
    opensAt = hm(s); closesAt = hm(e);
    // Runs past midnight (one night, e.g. 6 PM – 1 AM): one day, closing at midnight. A long run over several days: those days, same hours each.
    if (endDay !== startDay && e.getTime() - s.getTime() < 86_400_000) { endDay = startDay; closesAt = "23:59"; }
    if (closesAt <= opensAt) closesAt = "23:59";
  } else if (g.start?.date) {
    startDay = g.start.date;
    endDay = g.end?.date ? addDay(g.end.date, -1) : startDay;
    if (endDay < startDay) endDay = startDay;
  } else return null;
  const notes = plain(g.description).slice(0, 1500) || null;
  return { gid: g.id, cal: r.calendarId, name: (g.summary ?? "").replace(/\s+/g, " ").trim().slice(0, 200), startDay, endDay, opensAt, closesAt,
    location: (g.location ?? "").replace(/\s+/g, " ").trim() || null, notes };
}

// ───────────── addresses ─────────────

const STREET_WORD = /\b(st|street|rd|road|ave|avenue|blvd|boulevard|dr|drive|way|ln|lane|pkwy|parkway|hwy|highway|ct|court|pl|place|cir|circle|loop|trl|trail)\b\.?/i;
const titleIfShouting = (s: string) => (s === s.toUpperCase() && /[A-Z]{3}/.test(s) ? s.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase()) : s);

/** "1933 S Ballpark Way, Goodyear, AZ 85338" → street / city / zip; "Peoria Sports Complex" → venue. Arizona assumed. */
export function parseLocation(raw: string | null) {
  const out = { venue: null as string | null, street: null as string | null, city: null as string | null, zip: null as string | null };
  let s = (raw ?? "").replace(/\s+/g, " ").trim();
  if (!s) return out;
  s = s.replace(/,?\s*(USA|United States)\.?$/i, "");
  out.zip = s.match(/\b(\d{5})(?:-\d{4})?\b(?!.*\b\d{5}\b)/)?.[1] ?? null;
  const parts = s.split(/\s*[,|\n]\s*/).map((p) => p.replace(/\b\d{5}(-\d{4})?\b/g, "").replace(/\b(AZ|Arizona)\b\.?/gi, "").replace(/\s+/g, " ").trim().replace(/^[-–,\s]+|[-–,\s]+$/g, ""))
    .filter(Boolean);
  const i = parts.findIndex((p) => /^\d/.test(p) || (/\d/.test(p) && STREET_WORD.test(p)));
  if (i === -1) { out.venue = parts[0] ?? null; out.city = parts[1] ?? null; }
  else { out.venue = i > 0 ? parts.slice(0, i).join(", ") : null; out.street = parts[i]; out.city = parts[i + 1] ?? null; }
  for (const k of ["venue", "street", "city"] as const) out[k] = out[k] ? titleIfShouting(out[k]!).slice(0, 200) : null;
  return out;
}

// ───────────── matching RyzeOS events already there ─────────────

const STOP = new Set(["the", "and", "of", "a", "at", "in", "az"]);
const tokens = (s: string) => new Set(s.toLowerCase().replace(/&/g, " and ").replace(/['’]/g, "").replace(/\b(19|20)\d{2}\b/g, " ").replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter((t) => t && !STOP.has(t)));
/** 1 = same words in any order; 0.9 = every word of one is in the other (2+ words); otherwise word overlap. */
export function nameScore(a: string, b: string) {
  const A = tokens(a), B = tokens(b);
  if (!A.size || !B.size) return 0;
  const inter = [...A].filter((t) => B.has(t)).length;
  if (inter === A.size && inter === B.size) return 1;
  if (inter === Math.min(A.size, B.size) && inter >= 2) return 0.9;
  return inter / (A.size + B.size - inter);
}
const streetNo = (s: string | null) => s?.match(/^\s*(\d{2,6})\b/)?.[1] ?? null;

type Have = { id: string; name: string; startDay: string; opensAt: string; street: string | null };
/** The unlinked RyzeOS event on the same day that is this Google event, if any. */
export function findMatch(w: GWant, pool: Have[]) {
  let best: Have | null = null, bestScore = 0;
  const no = streetNo(parseLocation(w.location).street);
  for (const h of pool) {
    if (h.startDay !== w.startDay) continue;
    let score = nameScore(w.name, h.name);
    // Same street number and opening time on the same day is the same booth, whatever the name says.
    if (score < 0.6 && no && no === streetNo(h.street) && w.opensAt && w.opensAt === h.opensAt) score = 0.6;
    if (score >= 0.6 && score > bestScore) { best = h; bestScore = score; }
  }
  return best;
}

// ───────────── the sync ─────────────

type Prev = Partial<GWant> & { removed?: boolean };
/** Key order doesn't survive the database (jsonb), so compare sorted. */
const stable = (o: object) => JSON.stringify(Object.entries(o).filter(([k, v]) => k !== "removed" && v !== undefined).sort(([a], [b]) => a.localeCompare(b)));
const sameLoc = (a?: string | null, b?: string | null) => (a ?? "").toLowerCase() === (b ?? "").toLowerCase();

async function listGoogle(token: string, cal: string, from: string, to: string) {
  const items: GItem[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < 8; page++) {
    const q = new URLSearchParams({ singleEvents: "true", showDeleted: "false", maxResults: "2500", orderBy: "startTime",
      timeMin: new Date(`${from}T00:00:00-07:00`).toISOString(), timeMax: new Date(`${to}T23:59:59-07:00`).toISOString(), timeZone: TZ,
      ...(pageToken ? { pageToken } : {}) });
    const r = await gfetch<{ items?: GItem[]; nextPageToken?: string }>(token, `/calendars/${encodeURIComponent(cal)}/events?${q}`);
    items.push(...(r.items ?? []));
    if (!r.nextPageToken) break;
    pageToken = r.nextPageToken;
  }
  return items;
}

const EV_SELECT = { id: true, name: true, status: true, startDay: true, endDay: true, opensAt: true, closesAt: true, venue: true, street: true, city: true, zip: true,
  locationSource: true, googleEventId: true, googleData: true, _count: { select: { shifts: true, timeEntries: true, opportunities: true, contacts: true } } } as const;
type Ev = Prisma.EventGetPayload<{ select: typeof EV_SELECT }>;

/** Address fields for a Google location, clearing the map spot when it moved (unless someone stood at the booth and set it). */
function addressData(loc: string | null, ev: Pick<Ev, "locationSource"> | null) {
  const p = parseLocation(loc);
  return { venue: p.venue, street: p.street, city: p.city, zip: p.zip, state: "AZ",
    ...(ev && ev.locationSource === "device" ? {} : { latitude: null, longitude: null, locationSource: null }) };
}

export type EventsSyncResult = SyncCounts & { error?: string };

export async function syncEventsCalendar(now = new Date()): Promise<EventsSyncResult> {
  const zero: SyncCounts = { added: 0, linked: 0, updated: 0, removed: 0, cancelled: 0, skipped: 0 };
  const c = await eventsGcal();
  if (!isConnected(c)) return { ...zero, error: "The events Google calendar isn't connected." };
  if (!(await gcalReady())) return { ...zero, error: "Google Calendar is switched off in Settings → Integrations." };
  if (c.needsReconnect) return { ...zero, error: c.lastError ?? "Tap Reconnect." };
  const n = { ...zero };
  try {
    const token = await accessToken(c);
    const rules: Rules = { calendarId: c.calendarId, googleEmail: c.googleEmail, skipWords: c.skipWords, needAddress: c.needAddress, ignored: c.ignored ?? [] };
    const today = todayAz(now), until = addDay(today, AHEAD_DAYS);
    const items = await listGoogle(token, c.calendarId, today, until);
    const wants: GWant[] = [];
    for (const g of items) { const w = toWant(g, rules); if (w) wants.push(w); else if (skipReason(g, rules) !== "cancelled") n.skipped++; }
    // Every RyzeOS event from today on (incl. ones that started earlier and run through today).
    const evs = await db.event.findMany({ where: { endDay: { gte: today } }, select: EV_SELECT });
    const byGid = new Map(evs.filter((e) => e.googleEventId).map((e) => [e.googleEventId!, e]));
    const pool: Have[] = evs.filter((e) => !e.googleEventId).map((e) => ({ id: e.id, name: e.name, startDay: e.startDay, opensAt: e.opensAt, street: e.street }));
    const seen = new Set<string>();

    const apply = async (w: GWant, ev: Ev | undefined) => {
      seen.add(w.gid);
      if (ev) {
        const prev = (ev.googleData ?? {}) as Prev;
        const data: Prisma.EventUpdateInput = {};
        if (prev.name !== w.name) data.name = w.name;
        if (prev.startDay !== w.startDay || prev.endDay !== w.endDay) { data.startDay = w.startDay; data.endDay = w.endDay; }
        if ((prev.opensAt !== w.opensAt || prev.closesAt !== w.closesAt) && w.opensAt && w.closesAt) { data.opensAt = w.opensAt; data.closesAt = w.closesAt; }
        if (!sameLoc(prev.location, w.location) && w.location) Object.assign(data, addressData(w.location, ev));
        if (prev.removed && ev.status === "cancelled") data.status = "confirmed";
        const changed = Object.keys(data).length > 0;
        if (changed || stable(prev) !== stable(w)) {
          const after = await db.event.update({ where: { id: ev.id }, data: { ...data, googleData: w as unknown as Prisma.InputJsonValue } });
          // Tell the brand ambassadors on it (the event's team) what moved.
          if (changed && ev._count.shifts) await alertEventChange(ev, after, null);
        }
        if (changed) n.updated++;
        return;
      }
      const match = findMatch(w, pool);
      if (match) {
        // Already in RyzeOS (the December list, or added by hand): link it. Keep its name, cost and the rest; hours follow Google;
        // the address only fills in when RyzeOS has none.
        pool.splice(pool.indexOf(match), 1);
        const cur = evs.find((e) => e.id === match.id)!;
        const hasAddr = !!(cur.street || cur.city || cur.venue || cur.zip);
        const after = await db.event.update({ where: { id: match.id }, data: {
          googleEventId: w.gid, googleData: w as unknown as Prisma.InputJsonValue, endDay: w.endDay,
          ...(w.opensAt && w.closesAt ? { opensAt: w.opensAt, closesAt: w.closesAt } : {}),
          ...(!hasAddr && w.location ? addressData(w.location, cur) : {}),
        } }).catch((e) => { if ((e as { code?: string }).code !== "P2002") throw e; return null; });
        if (after && cur._count.shifts) await alertEventChange(cur, after, null);
        n.linked++;
        return;
      }
      try {
        await db.event.create({ data: {
          name: w.name, startDay: w.startDay, endDay: w.endDay, opensAt: w.opensAt ?? "09:00", closesAt: w.closesAt ?? "17:00", status: "confirmed",
          ...addressData(w.location, null), googleEventId: w.gid, googleData: w as unknown as Prisma.InputJsonValue,
          notes: [w.notes, "Added from the events Google calendar. Cost still to fill in."].filter(Boolean).join("\n\n"),
        } });
        n.added++;
      } catch (e) {
        // Another run (Sync now + the timer) added it a moment ago.
        if ((e as { code?: string }).code !== "P2002") throw e;
      }
    };

    for (const w of wants) await apply(w, byGid.get(w.gid));

    // Linked events Google didn't list: look each one up. Gone or cancelled → remove; moved past the window → follow it.
    const missing = evs.filter((e) => e.googleEventId && !seen.has(e.googleEventId) && (e.googleData as Prev | null)?.cal === c.calendarId && !(e.googleData as Prev | null)?.removed);
    // A glitch (Google answering with nothing at all) must never empty the Events list.
    if (!(items.length === 0 && missing.length > 3)) {
      for (const ev of missing.slice(0, LOOKUPS_PER_RUN)) {
        let g: GItem | null = null;
        try { g = await gfetch<GItem>(token, `/calendars/${encodeURIComponent(c.calendarId)}/events/${encodeURIComponent(ev.googleEventId!)}?timeZone=${TZ}`); }
        catch (e) { if (!(e instanceof GoogleError && (e.status === 404 || e.status === 410))) throw e; }
        const w = g ? toWant(g, rules) : null;
        if (w) { await apply(w, ev); continue; }
        const busy = ev._count.shifts + ev._count.timeEntries + ev._count.opportunities + ev._count.contacts > 0;
        if (busy) {
          const after = await db.event.update({ where: { id: ev.id }, data: { status: "cancelled", googleData: { ...((ev.googleData ?? {}) as object), removed: true } } });
          if (ev._count.shifts) await alertEventChange(ev, after, null);
          n.cancelled++;
        } else {
          await db.event.delete({ where: { id: ev.id } });
          n.removed++;
        }
      }
    }
    await patchEventsGcal({ lastSyncAt: new Date().toISOString(), lastError: null, last: n });
    return n;
  } catch (e) {
    const gone = e instanceof SignInGone || (e instanceof GoogleError && e.status === 401);
    const notFound = e instanceof GoogleError && (e.status === 404 || e.status === 403);
    const msg = gone ? (e instanceof SignInGone ? e.message : "Google sign-in expired or access was removed. Tap Reconnect.")
      : notFound ? `The Google account ${c.googleEmail ?? ""} can't see the calendar "${c.calendarName || c.calendarId}". Pick another calendar below, or reconnect with an account that can see it.`
      : (e as Error).message;
    await patchEventsGcal({ lastSyncAt: new Date().toISOString(), lastError: msg.slice(0, 500), ...(gone ? { needsReconnect: true } : {}) });
    return { ...n, error: msg };
  }
}

/** From the timer: only when keys are set, the switch is on and the calendar is connected. */
export async function syncEventsCalendarIfConnected() {
  if (!gcalKeysSet()) return { skipped: "Google keys not set" };
  const c = await eventsGcal();
  if (!isConnected(c) || c.needsReconnect) return { skipped: "Events calendar not connected" };
  return syncEventsCalendar();
}

/** Someone deleted an event that came from Google: remember it so the next sync doesn't bring it back. */
export async function hideGoogleEvent(googleEventId: string) {
  const c = await eventsGcal();
  if (!c) return;
  await patchEventsGcal({ ignored: [...new Set([...(c.ignored ?? []), googleEventId])].slice(-2000) });
}
