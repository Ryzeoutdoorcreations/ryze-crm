/**
 * Staff connect their own Google Calendar to RyzeOS (David, 2026-12-06). Each person taps "Connect Google Calendar"
 * in My account and signs in to Google once.
 *
 * RyzeOS → Google: their own appointments (running or shadowing), installs (crew, PM, or the rep's own deals), pergola
 * site visits and installs, booth shifts, tasks, calendar events and time off go on a separate "RyzeOS" calendar that
 * RyzeOS makes in their Google account. They update when things move and disappear when cancelled or deleted.
 * Only what that person can already see in RyzeOS is sent. Practice (test) customers never go.
 *
 * Google → RyzeOS: busy times on their main Google calendar block that time in RyzeOS. Only start and end are read
 * (Google's free/busy lookup), never the title or details. Each block is saved as TimeOff with source "google", so the
 * Open slots board, /book, the "rep already busy" check and the calendar treat it like time off. Their RyzeOS calendar
 * is a different calendar, so RyzeOS appointments never come back as busy blocks.
 *
 * Runs every 5 minutes (netlify/functions/sync-google-calendars.mts), right after connecting, and from "Sync now".
 *
 * Keys (Google Cloud OAuth client, Netlify env): GOOGLE_CALENDAR_CLIENT_ID, GOOGLE_CALENDAR_CLIENT_SECRET.
 * Redirect URI: https://ryzeos.net/api/public/google-calendar/callback (GOOGLE_CALENDAR_REDIRECT_URI to override).
 */
import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { integrationOn } from "./integration-switch";

const TZ = "America/Phoenix";
// GOOGLE_CALENDAR_TEST_BASE points both at a local stand-in for testing; never set it on Netlify.
const TEST_BASE = process.env.NODE_ENV !== "production" ? process.env.GOOGLE_CALENDAR_TEST_BASE?.trim() : "";
export const API = TEST_BASE ? `${TEST_BASE}/calendar/v3` : "https://www.googleapis.com/calendar/v3";
const TOKEN_URL = TEST_BASE ? `${TEST_BASE}/token` : "https://oauth2.googleapis.com/token";
export const GCAL_SCOPES = {
  push: "https://www.googleapis.com/auth/calendar.app.created",
  pull: "https://www.googleapis.com/auth/calendar.freebusy",
} as const;
/** How far back and ahead RyzeOS work is kept on their Google calendar. */
const PUSH_BACK_DAYS = 7, PUSH_AHEAD_DAYS = 120;
/** How far ahead Google busy times are read. */
const PULL_AHEAD_DAYS = 90;
/** Google writes per person per run, so a first sync of a busy calendar is spread over a few runs. */
const WRITES_PER_RUN = 80;

// ───────────── keys ─────────────

export const clientId = () => process.env.GOOGLE_CALENDAR_CLIENT_ID?.trim() ?? "";
const clientSecret = () => process.env.GOOGLE_CALENDAR_CLIENT_SECRET?.trim() ?? "";
export const gcalKeysSet = () => !!clientId() && !!clientSecret();
const site = () => (process.env.URL || "https://ryzeos.net").replace(/\/$/, "");
/** Must be typed exactly like this under "Authorized redirect URIs" in the Google Cloud OAuth client. */
export const gcalRedirectUri = () => process.env.GOOGLE_CALENDAR_REDIRECT_URI?.trim() || `${site()}/api/public/google-calendar/callback`;
export const gcalReady = async () => gcalKeysSet() && (await integrationOn("googlecalendar"));

// ───────────── encryption of the saved sign-in ─────────────

const cipherKey = () => createHash("sha256").update(`${process.env.AUTH_SECRET ?? ""}:google-calendar`).digest();
export function encrypt(s: string) {
  const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", cipherKey(), iv);
  const body = Buffer.concat([c.update(s, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), body].map((b) => b.toString("base64")).join(".");
}
export function decrypt(s: string): string | null {
  try {
    const [iv, tag, body] = s.split(".").map((p) => Buffer.from(p, "base64"));
    const d = createDecipheriv("aes-256-gcm", cipherKey(), iv);
    d.setAuthTag(tag);
    return Buffer.concat([d.update(body), d.final()]).toString("utf8");
  } catch { return null; }
}

// ───────────── sign in with Google (OAuth 2) ─────────────

const stateKey = () => new TextEncoder().encode(`${process.env.AUTH_SECRET ?? ""}:gcal-state`);

/**
 * The Google sign-in link for one person. The signed state says who is connecting, so it works even when the link
 * opens in Safari from the iPhone app (where they aren't signed in to RyzeOS). Good for an hour.
 */
export async function gcalAuthorizeUrl(user: { id: string; email: string }) {
  const state = await new SignJWT({ p: "gcal" }).setProtectedHeader({ alg: "HS256" }).setSubject(user.id).setIssuedAt().setExpirationTime("1h").sign(stateKey());
  const q = new URLSearchParams({
    client_id: clientId(), redirect_uri: gcalRedirectUri(), response_type: "code", access_type: "offline", prompt: "consent",
    include_granted_scopes: "true", scope: ["openid", "email", GCAL_SCOPES.push, GCAL_SCOPES.pull].join(" "), state, login_hint: user.email,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}

export async function gcalUserFromState(state: string) {
  try {
    const { payload } = await jwtVerify(state, stateKey());
    return payload.p === "gcal" && typeof payload.sub === "string" ? payload.sub : null;
  } catch { return null; }
}

type TokenReply = { access_token?: string; refresh_token?: string; expires_in?: number; scope?: string; id_token?: string; error?: string; error_description?: string };
export async function tokenCall(body: Record<string, string>): Promise<TokenReply & { ok: boolean }> {
  const res = await fetch(TOKEN_URL, {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, cache: "no-store",
    body: new URLSearchParams({ client_id: clientId(), client_secret: clientSecret(), ...body }),
  });
  const j = (await res.json().catch(() => ({}))) as TokenReply;
  return { ...j, ok: res.ok && !!j.access_token };
}

/** Finishes the sign-in: saves the connection, makes their RyzeOS calendar, then runs a first quick sync. */
export async function gcalFinishConnect(userId: string, code: string) {
  const t = await tokenCall({ code, grant_type: "authorization_code", redirect_uri: gcalRedirectUri() });
  if (!t.ok) throw new Error(`Google said: ${t.error_description || t.error || "the sign-in didn't work"}. Tap Connect Google Calendar again.`);
  const scopes = (t.scope ?? "").split(" ");
  const push = scopes.includes(GCAL_SCOPES.push), pull = scopes.includes(GCAL_SCOPES.pull);
  if (!push && !pull) throw new Error("Google didn't give RyzeOS any calendar access. Tap Connect again and leave both calendar boxes ticked.");
  let googleEmail: string | null = null;
  try { googleEmail = (JSON.parse(Buffer.from((t.id_token ?? "").split(".")[1] ?? "", "base64url").toString("utf8")) as { email?: string }).email ?? null; } catch { /* no email, fine */ }
  const old = await db.googleCalendarConnection.findUnique({ where: { userId } });
  const refresh = t.refresh_token ?? (old ? decrypt(old.refreshTokenEnc) : null);
  if (!refresh) throw new Error("Google didn't send a long-term sign-in. Tap Connect Google Calendar again.");
  // A different Google account than before: its calendar isn't the old one, so start the RyzeOS calendar fresh.
  const sameAccount = !!old && old.googleEmail === googleEmail;
  if (old && !sameAccount) await db.googleCalendarItem.deleteMany({ where: { userId } });
  const data = { googleEmail, refreshTokenEnc: encrypt(refresh), accessToken: t.access_token!, accessExpiresAt: new Date(Date.now() + ((t.expires_in ?? 3600) - 60) * 1000),
    push, pull, needsReconnect: false, lastError: null, calendarId: sameAccount ? old!.calendarId : null };
  await db.googleCalendarConnection.upsert({ where: { userId }, update: data, create: { userId, ...data } });
  return { googleEmail, push, pull };
}

/** Disconnect: removes the RyzeOS calendar from their Google account, cancels the sign-in, and clears their busy blocks. */
export async function gcalDisconnect(userId: string) {
  const c = await db.googleCalendarConnection.findUnique({ where: { userId } });
  if (!c) return;
  try {
    const token = await accessToken(c);
    if (c.calendarId) await gfetch(token, `/calendars/${encodeURIComponent(c.calendarId)}`, { method: "DELETE" }).catch(() => null);
    const refresh = decrypt(c.refreshTokenEnc);
    if (refresh) await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(refresh)}`, { method: "POST", cache: "no-store" }).catch(() => null);
  } catch { /* the sign-in was already gone; nothing to tidy at Google */ }
  await db.$transaction([
    db.timeOff.deleteMany({ where: { userId, source: "google" } }),
    db.googleCalendarItem.deleteMany({ where: { userId } }),
    db.googleCalendarConnection.delete({ where: { userId } }),
  ]);
}

export async function gcalSetOptions(userId: string, o: { push: boolean; pull: boolean }) {
  const c = await db.googleCalendarConnection.update({ where: { userId }, data: o });
  // Sending switched off: take the RyzeOS calendar out of their Google account so nothing stale is left there.
  if (!o.push && c.calendarId) {
    try { await gfetch(await accessToken(c), `/calendars/${encodeURIComponent(c.calendarId)}`, { method: "DELETE" }); } catch { /* already gone */ }
    await db.googleCalendarConnection.update({ where: { userId }, data: { calendarId: null } });
    await db.googleCalendarItem.deleteMany({ where: { userId } });
  }
  if (!o.pull) await db.timeOff.deleteMany({ where: { userId, source: "google" } });
}

// ───────────── Google API ─────────────

type Conn = NonNullable<Awaited<ReturnType<typeof db.googleCalendarConnection.findUnique>>>;
export class GoogleError extends Error { constructor(msg: string, public status: number) { super(msg); } }
class SignInGone extends Error {}

async function accessToken(c: Conn) {
  if (c.accessToken && c.accessExpiresAt && c.accessExpiresAt > new Date()) return c.accessToken;
  const refresh = decrypt(c.refreshTokenEnc);
  if (!refresh) throw new SignInGone("The saved Google sign-in can't be read. Tap Connect Google Calendar again.");
  const t = await tokenCall({ refresh_token: refresh, grant_type: "refresh_token" });
  if (!t.ok) {
    if (t.error === "invalid_grant" || t.error === "unauthorized_client") throw new SignInGone("Google sign-in expired or access was removed. Tap Connect Google Calendar again.");
    throw new Error(`Google sign-in failed: ${t.error_description || t.error || "no answer"}`);
  }
  const accessExpiresAt = new Date(Date.now() + ((t.expires_in ?? 3600) - 60) * 1000);
  await db.googleCalendarConnection.update({ where: { userId: c.userId }, data: { accessToken: t.access_token!, accessExpiresAt } });
  c.accessToken = t.access_token!; c.accessExpiresAt = accessExpiresAt;
  return t.access_token!;
}

export async function gfetch<T = unknown>(token: string, path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    method: init.method ?? "GET", cache: "no-store",
    headers: { Authorization: `Bearer ${token}`, ...(init.body ? { "Content-Type": "application/json" } : {}) },
    body: init.body ? JSON.stringify(init.body) : undefined,
  });
  if (res.status === 204) return undefined as T;
  const j = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
  if (!res.ok) throw new GoogleError(j.error?.message || `Google answered ${res.status}`, res.status);
  return j as T;
}

async function ensureCalendar(c: Conn, token: string) {
  if (c.calendarId) return c.calendarId;
  const cal = await gfetch<{ id: string }>(token, "/calendars", { method: "POST",
    body: { summary: "RyzeOS", description: "Your RyzeOS appointments, installs, tasks and time off. Kept up to date by RyzeOS; change things in RyzeOS, not here.", timeZone: TZ } });
  await db.googleCalendarConnection.update({ where: { userId: c.userId }, data: { calendarId: cal.id } });
  await db.googleCalendarItem.deleteMany({ where: { userId: c.userId } });
  c.calendarId = cal.id;
  return cal.id;
}

// ───────────── what goes on their Google calendar ─────────────

type GEvent = {
  summary: string; description?: string; location?: string;
  start: { dateTime: string; timeZone: string } | { date: string };
  end: { dateTime: string; timeZone: string } | { date: string };
  transparency?: "opaque" | "transparent";
};
type Wanted = { key: string; startAt: Date; body: GEvent };

const ymd = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: TZ });
const nextDay = (day: string) => ymd(new Date(new Date(`${day}T12:00:00-07:00`).getTime() + 86_400_000));
const timed = (s: Date, e: Date) => ({ start: { dateTime: s.toISOString(), timeZone: TZ }, end: { dateTime: e.toISOString(), timeZone: TZ } });
/** Whole Arizona days from start through the day the end falls in (an end at midnight belongs to the day before). */
const allDay = (s: Date, e?: Date | null) => {
  const last = e && e > s ? ymd(new Date(e.getTime() - 60_000)) : ymd(s);
  return { start: { date: ymd(s) }, end: { date: nextDay(last < ymd(s) ? ymd(s) : last) } };
};
const addr = (...parts: (string | null | undefined)[]) => parts.map((x) => x?.trim()).filter(Boolean).join(", ") || undefined;
const lines = (...l: (string | null | undefined | false)[]) => l.filter(Boolean).join("\n");
const TYPE: Record<string, string> = { sales: "Sales appointment", measure: "Measure", install: "Install", service: "Service call" };

/** Everything this person should see on their RyzeOS Google calendar right now. */
export async function wantedFor(userId: string, now = new Date()): Promise<Wanted[]> {
  const from = new Date(now.getTime() - PUSH_BACK_DAYS * 86_400_000), to = new Date(now.getTime() + PUSH_AHEAD_DAYS * 86_400_000);
  const u = await db.user.findUnique({ where: { id: userId }, select: { role: { select: { key: true, ownRecordsOnly: true } }, crewMember: { select: { id: true } } } });
  if (!u) return [];
  const inWindow = { startAt: { lt: to }, endAt: { gt: from } };
  // Installs: crew on the visit, PM on the job, or (Sales Reps) installs on their own deals, the same as their RyzeOS calendar.
  const visitWho: Prisma.VisitWhereInput[] = [{ job: { projectManagerId: userId } }];
  if (u.crewMember) visitWho.push({ assignments: { some: { crewMemberId: u.crewMember.id } } });
  if (u.role.key === "sales_rep") visitWho.push({ job: { OR: [{ opportunity: { ownerId: userId } }, { customer: { assignedToId: userId } }] } });
  const fromDay = ymd(from), toDay = ymd(to);
  const [appts, visits, tasks, events, off, shifts, pergolas] = await Promise.all([
    db.appointment.findMany({ where: { OR: [{ assignedToId: userId }, { shadows: { some: { id: userId } } }], status: { not: "cancelled" }, customer: { isTest: false }, ...inWindow },
      take: 1500, select: { id: true, type: true, status: true, startAt: true, endAt: true, assignedToId: true,
        customer: { select: { id: true, displayName: true, phone: true, billingStreet1: true, billingCity: true, billingZip: true } },
        opportunity: { select: { property: { select: { street1: true, city: true, zip: true } } } } } }),
    db.visit.findMany({ where: { startAt: { lt: to, gte: new Date(from.getTime() - 14 * 86_400_000) }, OR: visitWho, job: { customer: { isTest: false }, stage: { isLost: false } } },
      take: 1000, select: { id: true, title: true, allDay: true, startAt: true, endAt: true, completedAt: true, instructions: true,
        job: { select: { number: true, title: true, customerId: true, customer: { select: { displayName: true } }, property: { select: { street1: true, city: true, zip: true } } } } } }),
    db.task.findMany({ where: { completedAt: null, dueAt: { gte: from, lt: to }, OR: [{ assignees: { some: { userId } } }, { createdById: userId, assignees: { none: {} } }],
      AND: [{ OR: [{ customerId: null }, { customer: { isTest: false } }] }] }, take: 1000,
      select: { id: true, title: true, notes: true, dueAt: true, hasTime: true, customer: { select: { id: true, displayName: true } } } }),
    db.calendarEvent.findMany({ where: { ...inWindow, OR: [{ people: { some: { id: userId } } }, { people: { none: {} } }, { createdById: userId }] }, take: 1000,
      select: { id: true, title: true, startAt: true, endAt: true, allDay: true, location: true, notes: true, meeting: { select: { id: true } } } }),
    db.timeOff.findMany({ where: { userId, source: null, ...inWindow }, take: 500, select: { id: true, startAt: true, endAt: true, allDay: true, reason: true } }),
    db.eventShift.findMany({ where: { userId, event: { status: { not: "cancelled" }, startDay: { lte: toDay }, endDay: { gte: fromDay } } }, take: 300,
      select: { event: { select: { id: true, name: true, startDay: true, endDay: true, opensAt: true, closesAt: true, venue: true, street: true, city: true, zip: true, notes: true } } } }),
    db.pergolaInstall.findMany({ where: { installerId: userId, stage: { not: "cancelled" }, customer: { isTest: false }, OR: [{ siteVisitAt: { gte: from, lt: to } }, { installAt: { gte: from, lt: to } }] },
      take: 300, select: { id: true, siteVisitAt: true, installAt: true, items: true, customer: { select: { displayName: true, billingStreet1: true, billingCity: true, billingZip: true } } } }),
  ]);
  const out: Wanted[] = [];
  for (const a of appts) {
    const p = a.opportunity?.property;
    const label = TYPE[a.type] ?? "Appointment";
    out.push({ key: `appt:${a.id}`, startAt: a.startAt, body: { ...timed(a.startAt, a.endAt),
      summary: `${a.status === "no_show" ? "No show: " : ""}${label} · ${a.customer.displayName}${a.assignedToId !== userId ? " (ride-along)" : ""}`,
      location: p?.street1 ? addr(p.street1, p.city, p.zip) : addr(a.customer.billingStreet1, a.customer.billingCity, a.customer.billingZip),
      description: lines(a.customer.phone && `Phone: ${a.customer.phone}`, `Open in RyzeOS: ${site()}/customers/${a.customer.id}?appt=${a.id}`) } });
  }
  for (const v of visits) {
    if (!v.startAt || !v.job) continue;
    const span = v.endAt && ymd(v.endAt) !== ymd(v.startAt);
    const what = [v.title, v.job.title].find((x) => x && !/^install$/i.test(x));
    const body: GEvent = { ...(v.allDay || span || !v.endAt ? allDay(v.startAt, v.endAt) : timed(v.startAt, v.endAt)),
      summary: `${v.completedAt ? "✓ " : ""}Install · ${v.job.customer.displayName}${what ? ` · ${what}` : ""}`,
      location: addr(v.job.property?.street1, v.job.property?.city, v.job.property?.zip),
      description: lines(`Job #${v.job.number}`, v.instructions, `Open in RyzeOS: ${site()}/customers/${v.job.customerId}`) };
    out.push({ key: `visit:${v.id}`, startAt: v.startAt, body });
  }
  for (const t of tasks) {
    out.push({ key: `task:${t.id}`, startAt: t.dueAt, body: { ...(t.hasTime ? timed(t.dueAt, new Date(t.dueAt.getTime() + 30 * 60_000)) : allDay(t.dueAt)),
      summary: `Task · ${t.title}${t.customer ? ` (${t.customer.displayName})` : ""}`, transparency: t.hasTime ? "opaque" : "transparent",
      description: lines(t.notes, `Open in RyzeOS: ${site()}/schedule/item/task/${t.id}`) } });
  }
  for (const e of events) {
    out.push({ key: `event:${e.id}`, startAt: e.startAt, body: { ...(e.allDay ? allDay(e.startAt, e.endAt) : timed(e.startAt, e.endAt)),
      summary: e.title, location: e.location ?? undefined, description: lines(e.notes, e.meeting ? `Join in RyzeOS: ${site()}/meetings/${e.meeting.id}` : `Open in RyzeOS: ${site()}/schedule/item/event/${e.id}`) } });
  }
  for (const o of off) {
    out.push({ key: `off:${o.id}`, startAt: o.startAt, body: { ...(o.allDay ? allDay(o.startAt, o.endAt) : timed(o.startAt, o.endAt)),
      summary: `Time off${o.reason ? ` · ${o.reason}` : ""}` } });
  }
  for (const { event: ev } of shifts) {
    for (let d = ev.startDay < fromDay ? fromDay : ev.startDay; d <= ev.endDay && d <= toDay; d = nextDay(d)) {
      const s = new Date(`${d}T${ev.opensAt}:00-07:00`), e = new Date(`${d}T${ev.closesAt}:00-07:00`);
      out.push({ key: `booth:${ev.id}:${d}`, startAt: s, body: { ...(e > s ? timed(s, e) : allDay(s)), summary: `Event · ${ev.name}`,
        location: addr(ev.venue, ev.street, ev.city, ev.zip), description: lines(ev.notes, `Open in RyzeOS: ${site()}/events/${ev.id}`) } });
    }
  }
  for (const p of pergolas) {
    const where = addr(p.customer.billingStreet1, p.customer.billingCity, p.customer.billingZip);
    if (p.siteVisitAt && p.siteVisitAt >= from && p.siteVisitAt < to)
      out.push({ key: `pergola-visit:${p.id}`, startAt: p.siteVisitAt, body: { ...timed(p.siteVisitAt, new Date(p.siteVisitAt.getTime() + 60 * 60_000)),
        summary: `Pergola site visit · ${p.customer.displayName}`, location: where, description: `Open in RyzeOS: ${site()}/pergolas/${p.id}` } });
    if (p.installAt && p.installAt >= from && p.installAt < to)
      out.push({ key: `pergola:${p.id}`, startAt: p.installAt, body: { ...allDay(p.installAt), summary: `Pergola install · ${p.customer.displayName}`,
        location: where, description: lines(p.items.length ? p.items.join(", ") : null, `Open in RyzeOS: ${site()}/pergolas/${p.id}`) } });
  }
  return out;
}

const hashOf = (b: GEvent) => createHash("sha1").update(JSON.stringify(b)).digest("hex");
/** Google event ids may only use 0-9 and a-v; a hex hash fits. The same item always gets the same id, so a retry never doubles it. */
const eventIdFor = (userId: string, key: string) => createHash("sha1").update(`${userId}|${key}`).digest("hex");

// ───────────── sync one person ─────────────

export type SyncResult = { added: number; changed: number; removed: number; busy: number; more: boolean; error?: string };

async function pushFor(c: Conn, token: string, deadline: number): Promise<Omit<SyncResult, "busy">> {
  const calId = await ensureCalendar(c, token);
  const cal = `/calendars/${encodeURIComponent(calId)}/events`;
  const now = new Date(), windowStart = new Date(now.getTime() - PUSH_BACK_DAYS * 86_400_000);
  const [wanted, have] = await Promise.all([wantedFor(c.userId, now), db.googleCalendarItem.findMany({ where: { userId: c.userId } })]);
  const haveBy = new Map(have.map((h) => [h.key, h]));
  const wantKeys = new Set(wanted.map((w) => w.key));
  // Soonest first, so today's and tomorrow's work goes before next month's.
  const todo = wanted.map((w) => ({ w, h: haveBy.get(w.key), hash: hashOf(w.body) })).filter((x) => !x.h || x.h.hash !== x.hash)
    .sort((a, b) => Math.abs(a.w.startAt.getTime() - now.getTime()) - Math.abs(b.w.startAt.getTime() - now.getTime()));
  // Gone from RyzeOS (cancelled, deleted, reassigned). Old ones that only slid out of the window stay on Google as history.
  const gone = have.filter((h) => !wantKeys.has(h.key) && h.startAt >= windowStart);
  const stale = have.filter((h) => !wantKeys.has(h.key) && h.startAt < windowStart).map((h) => h.id);
  if (stale.length) await db.googleCalendarItem.deleteMany({ where: { id: { in: stale } } });
  let writes = 0, added = 0, changed = 0, removed = 0;
  const room = () => writes < WRITES_PER_RUN && Date.now() < deadline;

  for (const h of gone) {
    if (!room()) break;
    writes++;
    try { await gfetch(token, `${cal}/${h.eventId}`, { method: "DELETE" }); }
    catch (e) { if (!(e instanceof GoogleError && (e.status === 404 || e.status === 410))) throw e; }
    await db.googleCalendarItem.delete({ where: { id: h.id } });
    removed++;
  }
  for (const { w, h, hash } of todo) {
    if (!room()) break;
    writes++;
    let id = h?.eventId ?? eventIdFor(c.userId, w.key);
    const body = { ...w.body, status: "confirmed", reminders: { useDefault: true } };
    try {
      if (h) await gfetch(token, `${cal}/${id}`, { method: "PUT", body });
      else await gfetch(token, cal, { method: "POST", body: { ...body, id } });
    } catch (e) {
      if (!(e instanceof GoogleError)) throw e;
      if (e.status === 409) {
        // Made earlier but not remembered (or deleted, which Google keeps as cancelled): bring it back by updating it.
        await gfetch(token, `${cal}/${id}`, { method: "PUT", body });
      } else if (h && (e.status === 404 || e.status === 410)) {
        // Removed from Google by hand: add it again under a new id.
        id = eventIdFor(c.userId, `${w.key}:${Date.now()}`);
        await gfetch(token, cal, { method: "POST", body: { ...body, id } });
      } else throw e;
    }
    await db.googleCalendarItem.upsert({ where: { userId_key: { userId: c.userId, key: w.key } },
      update: { hash, startAt: w.startAt, eventId: id }, create: { userId: c.userId, key: w.key, eventId: id, hash, startAt: w.startAt } });
    if (h) changed++; else added++;
  }
  return { added, changed, removed, more: writes >= WRITES_PER_RUN || todo.length + gone.length > writes };
}

/** Reads their busy times from Google and makes the RyzeOS time-off blocks match. */
async function pullFor(c: Conn, token: string) {
  const now = new Date(), until = new Date(now.getTime() + PULL_AHEAD_DAYS * 86_400_000);
  const fb = await gfetch<{ calendars?: Record<string, { busy?: { start: string; end: string }[]; errors?: { reason: string }[] }> }>(token, "/freeBusy", { method: "POST",
    body: { timeMin: now.toISOString(), timeMax: until.toISOString(), timeZone: TZ, items: [{ id: "primary" }] } });
  const entry = fb.calendars?.primary ?? Object.values(fb.calendars ?? {})[0];
  if (entry?.errors?.length) throw new Error(`Google couldn't read your calendar (${entry.errors[0].reason}).`);
  const busy = (entry?.busy ?? []).map((b) => ({ startAt: new Date(b.start), endAt: new Date(b.end) })).filter((b) => b.endAt > b.startAt);
  const sig = (x: { startAt: Date; endAt: Date }) => `${x.startAt.getTime()}-${x.endAt.getTime()}`;
  const current = await db.timeOff.findMany({ where: { userId: c.userId, source: "google", endAt: { gt: now } }, select: { id: true, startAt: true, endAt: true } });
  const want = new Set(busy.map(sig)), have = new Set(current.map(sig));
  const drop = current.filter((x) => !want.has(sig(x))).map((x) => x.id);
  const add = busy.filter((b) => !have.has(sig(b)));
  // A whole day busy (or more) shows as all day.
  const isAllDay = (b: { startAt: Date; endAt: Date }) => b.endAt.getTime() - b.startAt.getTime() >= 86_400_000 - 60_000
    && b.startAt.toLocaleTimeString("en-GB", { timeZone: TZ, hour12: false }).startsWith("00:00");
  await db.$transaction([
    ...(drop.length ? [db.timeOff.deleteMany({ where: { id: { in: drop } } })] : []),
    ...(add.length ? [db.timeOff.createMany({ data: add.map((b) => ({ userId: c.userId, createdById: c.userId, source: "google", startAt: b.startAt, endAt: b.endAt, allDay: isAllDay(b) })) })] : []),
    // Old busy blocks aren't needed once they're over a month past.
    db.timeOff.deleteMany({ where: { userId: c.userId, source: "google", endAt: { lt: new Date(now.getTime() - 30 * 86_400_000) } } }),
  ]);
  return busy.length;
}

export async function syncGoogleCalendarFor(userId: string, deadline = Date.now() + 20_000): Promise<SyncResult> {
  const c = await db.googleCalendarConnection.findUnique({ where: { userId } });
  const empty: SyncResult = { added: 0, changed: 0, removed: 0, busy: 0, more: false };
  if (!c) return { ...empty, error: "Not connected." };
  if (!(await gcalReady())) return { ...empty, error: "Google Calendar is switched off in Settings → Integrations." };
  if (c.needsReconnect) return { ...empty, error: c.lastError ?? "Tap Connect Google Calendar again." };
  try {
    const token = await accessToken(c);
    const busy = c.pull ? await pullFor(c, token) : 0;
    let pushed: Omit<SyncResult, "busy"> = { added: 0, changed: 0, removed: 0, more: false };
    if (c.push) {
      try { pushed = await pushFor(c, token, deadline); }
      catch (e) {
        // Their RyzeOS calendar was deleted in Google: make a new one next time.
        if (e instanceof GoogleError && e.status === 404 && c.calendarId) {
          await db.googleCalendarConnection.update({ where: { userId }, data: { calendarId: null } });
          await db.googleCalendarItem.deleteMany({ where: { userId } });
          pushed = { ...pushed, more: true };
        } else throw e;
      }
    }
    await db.googleCalendarConnection.update({ where: { userId }, data: { lastSyncAt: new Date(), lastError: null } });
    return { ...pushed, busy };
  } catch (e) {
    const gone = e instanceof SignInGone || (e instanceof GoogleError && e.status === 401);
    const msg = gone ? (e instanceof SignInGone ? e.message : "Google sign-in expired or access was removed. Tap Connect Google Calendar again.") : (e as Error).message;
    await db.googleCalendarConnection.update({ where: { userId }, data: { lastSyncAt: new Date(), lastError: msg.slice(0, 500), ...(gone ? { needsReconnect: true } : {}) } });
    // Busy blocks we can no longer keep up to date would block slots that may be free, so they go.
    if (gone) await db.timeOff.deleteMany({ where: { userId, source: "google" } });
    return { ...empty, error: msg };
  }
}

/** Everyone connected, longest since their last sync first, until the time runs out. */
export async function syncAllGoogleCalendars(budgetMs = 22_000) {
  const deadline = Date.now() + budgetMs;
  if (!(await gcalReady())) return { people: 0, skipped: "Google Calendar keys not set or switched off" };
  const conns = await db.googleCalendarConnection.findMany({ where: { needsReconnect: false, user: { active: true, deletedAt: null } },
    orderBy: [{ lastSyncAt: { sort: "asc", nulls: "first" } }], select: { userId: true } });
  let people = 0, errors = 0;
  for (const c of conns) {
    if (Date.now() > deadline - 3000) break;
    const r = await syncGoogleCalendarFor(c.userId, deadline);
    people++; if (r.error) errors++;
  }
  return { people, of: conns.length, errors };
}

/** For My account and Settings > Integrations. */
export const gcalConnection = (userId: string) => db.googleCalendarConnection.findUnique({ where: { userId },
  select: { googleEmail: true, push: true, pull: true, needsReconnect: true, lastSyncAt: true, lastError: true, createdAt: true } });
export const gcalConnections = () => db.googleCalendarConnection.findMany({ orderBy: { createdAt: "asc" },
  select: { userId: true, googleEmail: true, push: true, pull: true, needsReconnect: true, lastSyncAt: true, lastError: true, user: { select: { name: true } } } });
