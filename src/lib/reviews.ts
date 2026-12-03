/**
 * Google review requests through NiceJob (David 2026-12-01): when a job is completed, the customer is handed to NiceJob,
 * and NiceJob's "Get Reviews" campaign texts/emails them the Google review link.
 *
 * NiceJob's own API is only open to approved software partners (OAuth apps), so RyzeOS reaches it through Zapier,
 * whose NiceJob app has an "Enroll Contact" action. Two ways, both set up in Settings > Google reviews:
 *  - Zapier pulls (works on Zapier's free plan): a "Webhooks by Zapier · Retrieve Poll" trigger reads
 *    /api/public/nicejob?key=… every few minutes. Whatever is due is handed over once and marked sent.
 *  - RyzeOS pushes (Zapier paid plans): set Netlify env NICEJOB_ZAPIER_HOOK_URL to a "Catch Hook" URL and each
 *    request is posted there the moment it is due. The pull feed then stays empty so nobody gets two.
 *
 * One ReviewRequest row per completed job (jobId is unique), so a job moving back and forth never asks twice.
 * Customers can be switched off ("Don't send review request" on the customer page). There is an on/off switch and
 * a delay in Settings. Requests not picked up within 7 days of being due expire, so connecting NiceJob late never
 * sends a pile of old ones.
 */
import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { db } from "./db";
import { audit } from "./audit";
import { siteUrl } from "./email";
import { PROPERTY_ORDER } from "@/lib/properties";

const KEY = "reviews.nicejob";
const POLLED_KEY = "reviews.lastPolledAt";
const EXPIRE_MS = 7 * 86_400_000;
const TZ = "America/Phoenix";

/** postFiveStars: new 5-star reviews post a card in #general (David 2026-12-02; src/lib/review-posts.ts). */
export type ReviewSettings = { enabled: boolean; delayHours: number; postFiveStars: boolean };
export const DEFAULT_REVIEW_SETTINGS: ReviewSettings = { enabled: true, delayHours: 2, postFiveStars: true };
/** The delays offered in Settings (hours). */
export const DELAYS: [number, string][] = [[0, "Right away"], [2, "2 hours later"], [24, "The next day"], [48, "2 days later"], [72, "3 days later"], [168, "A week later"]];

export async function reviewSettings(): Promise<ReviewSettings> {
  const v = ((await db.setting.findUnique({ where: { key: KEY } }))?.value ?? {}) as Partial<ReviewSettings>;
  return { enabled: typeof v.enabled === "boolean" ? v.enabled : DEFAULT_REVIEW_SETTINGS.enabled,
    delayHours: typeof v.delayHours === "number" && v.delayHours >= 0 ? v.delayHours : DEFAULT_REVIEW_SETTINGS.delayHours,
    postFiveStars: typeof v.postFiveStars === "boolean" ? v.postFiveStars : DEFAULT_REVIEW_SETTINGS.postFiveStars };
}
export async function saveReviewSettings(value: ReviewSettings, userId: string) {
  await db.setting.upsert({ where: { key: KEY }, update: { value, updatedById: userId }, create: { key: KEY, value, updatedById: userId } });
}

/** Zapier "Catch Hook" URL, if Ryze is on a Zapier plan with webhooks. Only Zapier's own hook addresses are used. */
export function hookUrl() {
  const u = process.env.NICEJOB_ZAPIER_HOOK_URL?.trim();
  if (!u) return null;
  try { const p = new URL(u); return p.protocol === "https:" && /(^|\.)zapier\.com$/.test(p.hostname) ? u : null; } catch { return null; }
}

/** The key in the pull feed's address; derived from AUTH_SECRET so there is nothing extra to set up. */
export const feedKey = () => createHmac("sha256", process.env.AUTH_SECRET ?? "").update("ryze-nicejob").digest("hex").slice(0, 32);
export function feedKeyOk(given: string | null) {
  if (!process.env.AUTH_SECRET || !given) return false;
  const a = Buffer.from(given), b = Buffer.from(feedKey());
  return a.length === b.length && timingSafeEqual(a, b);
}
export const feedUrl = () => `${siteUrl()}/api/public/nicejob?key=${feedKey()}`;
/** Where Zapier sends new reviews ("Review Created or Updated" → Webhooks POST). Same key as the feed. */
export const reviewHookUrl = () => `${siteUrl()}/api/public/nicejob/review?key=${feedKey()}`;

/** Is anything set up to hand requests to NiceJob? */
export async function reviewConnection() {
  const hook = hookUrl();
  const polled = (await db.setting.findUnique({ where: { key: POLLED_KEY } }))?.value;
  const lastPolledAt = typeof polled === "string" ? new Date(polled) : null;
  const pollingLive = !!lastPolledAt && Date.now() - lastPolledAt.getTime() < 2 * 86_400_000;
  return { mode: hook ? "push" as const : "pull" as const, connected: !!hook || pollingLive, lastPolledAt,
    badHook: !!process.env.NICEJOB_ZAPIER_HOOK_URL?.trim() && !hook };
}

const fmt = (d: Date) => d.toLocaleString("en-US", { timeZone: TZ, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/** One line for the customer and job pages, e.g. "Sent to NiceJob Dec 3, 2:10 PM". */
export function reviewStatusLabel(r: { status: string; reason: string | null; dueAt: Date; sentAt: Date | null }) {
  switch (r.status) {
    case "sent": return { text: `Sent to NiceJob ${fmt(r.sentAt ?? r.dueAt)}`, tone: "green" as const };
    case "waiting": return { text: r.dueAt > new Date() ? `Goes to NiceJob ${fmt(r.dueAt)}` : `Waiting for NiceJob to pick it up${r.reason ? ` (${r.reason})` : ""}`, tone: "amber" as const };
    case "blocked": return { text: "Not sent: review requests are switched off for this customer", tone: "slate" as const };
    case "expired": return { text: `Not sent: ${r.reason ?? "NiceJob didn't pick it up within 7 days"}`, tone: "red" as const };
    case "failed": return { text: `Failed: ${r.reason ?? "unknown error"}`, tone: "red" as const };
    default: return { text: `Not sent: ${r.reason ?? r.status}`, tone: "slate" as const };
  }
}

const SPLIT = /[\s/&]+/;
/** What Zapier gets for one request (the same in the pull feed and the push). Field names are what you map in Zapier. */
async function payload(r: { id: string; test: boolean; testEmail: string | null; testName: string | null; createdAt: Date; sentAt: Date | null; dueAt: Date;
  customer: { id: string; displayName: string; firstName: string | null; lastName: string | null; email: string | null; phone: string | null;
    billingStreet1: string | null; billingCity: string | null; billingState: string | null; billingZip: string | null;
    properties: { street1: string | null; city: string | null; state: string | null; zip: string | null }[] } | null;
  job: { number: number; title: string | null; completedAt: Date | null } | null }) {
  const c = r.customer;
  const name = r.test ? (r.testName || "Test Customer") : c?.displayName ?? "";
  const first = r.test ? name.split(SPLIT)[0] : c?.firstName?.trim() || name.split(SPLIT)[0] || "";
  const last = r.test ? name.split(SPLIT).slice(1).join(" ") : c?.lastName?.trim() || (c?.firstName ? "" : name.split(SPLIT).slice(1).join(" "));
  const digits = (c?.phone ?? "").replace(/\D/g, "").slice(-10);
  const home = c?.properties[0];
  return {
    id: r.id,
    email: r.test ? r.testEmail ?? "" : c?.email ?? "",
    phone: !r.test && digits.length === 10 ? `+1${digits}` : "",
    first_name: first, last_name: last, full_name: name,
    address: r.test ? "" : home?.street1 ?? c?.billingStreet1 ?? "", city: r.test ? "" : home?.city ?? c?.billingCity ?? "",
    state: r.test ? "" : home?.state ?? c?.billingState ?? "", zip: r.test ? "" : home?.zip ?? c?.billingZip ?? "",
    job_number: r.job ? String(r.job.number) : "", job_title: r.job?.title ?? "",
    completed_at: (r.job?.completedAt ?? r.dueAt).toISOString(),
    customer_link: c ? `${siteUrl()}/customers/${c.id}` : "",
    test: r.test,
  };
}
const withPeople = {
  customer: { select: { id: true, displayName: true, firstName: true, lastName: true, email: true, phone: true, reviewOptOut: true, isTest: true,
    billingStreet1: true, billingCity: true, billingState: true, billingZip: true, properties: { select: { street1: true, city: true, state: true, zip: true }, take: 1, orderBy: PROPERTY_ORDER } } },
  job: { select: { number: true, title: true, completedAt: true } },
} as const;

/** Pushes one due request to the Zapier hook. Keeps it waiting (to retry next hour) if Zapier didn't take it. */
async function push(id: string) {
  const url = hookUrl();
  if (!url) return false;
  const r = await db.reviewRequest.findUnique({ where: { id }, include: withPeople });
  if (!r || r.status !== "waiting") return false;
  if (r.customer?.reviewOptOut) { await db.reviewRequest.update({ where: { id }, data: { status: "blocked" } }); return false; }
  // Claim it first so two runs at once can't both post it.
  const claimed = await db.reviewRequest.updateMany({ where: { id, status: "waiting" }, data: { status: "sent", sentAt: new Date(), via: "zapier-hook", reason: null } });
  if (!claimed.count) return false;
  try {
    const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(await payload(r)), signal: AbortSignal.timeout(15_000) });
    if (!res.ok) throw new Error(`Zapier answered ${res.status}`);
    return true;
  } catch (e) {
    await db.reviewRequest.update({ where: { id }, data: { status: "waiting", sentAt: null, via: null, reason: `last try failed: ${(e as Error).message}`.slice(0, 300) } });
    return false;
  }
}

type Who = { userId?: string | null };

/**
 * A job was just completed: line up its review request. Called from moveProject (src/lib/sales-flow.ts) when a job
 * enters Completed/Payment Pending, or Closed Out without having been through it. Never throws.
 */
export async function queueJobReview(jobId: string, who: Who = {}) {
  try {
    const job = await db.job.findUnique({ where: { id: jobId }, select: { id: true, number: true, customerId: true, serviceCall: { select: { id: true } },
      reviewRequest: { select: { id: true } }, customer: { select: { email: true, reviewOptOut: true, isTest: true, mergedIntoId: true } } } });
    // Service-call work (warranty repairs) doesn't get a review request, and a job only ever gets one.
    if (!job || job.serviceCall || job.reviewRequest || job.customer.isTest) return null;
    const s = await reviewSettings();
    const base = { customerId: job.customerId, jobId: job.id, dueAt: new Date(Date.now() + s.delayHours * 3_600_000), createdById: who.userId ?? null };
    const [status, reason] = !s.enabled ? ["skipped", "review requests were turned off in Settings"]
      : job.customer.reviewOptOut ? ["blocked", null]
      : !job.customer.email?.trim() ? ["skipped", "no email on file (NiceJob needs one)"]
      : ["waiting", null];
    let row;
    try { row = await db.reviewRequest.create({ data: { ...base, status, reason } }); }
    catch (e) { if ((e as { code?: string }).code === "P2002") return null; throw e; }
    await db.activity.create({ data: { type: "job_note", jobId: job.id, customerId: job.customerId, userId: null,
      body: status === "waiting" ? `⭐ Google review request ${s.delayHours ? `goes to NiceJob ${fmt(base.dueAt)}` : "sent to NiceJob"}`
        : `⭐ No Google review request: ${status === "blocked" ? "switched off for this customer" : reason}` } });
    if (status === "waiting" && !s.delayHours) await push(row.id);
    return row;
  } catch (e) { console.error("review request", e); return null; }
}

/** "Send review request now" on the customer page (e.g. a customer from before RyzeOS). */
export async function sendReviewNow(customerId: string, userId: string) {
  const c = await db.customer.findUniqueOrThrow({ where: { id: customerId }, select: { email: true, reviewOptOut: true, displayName: true } });
  if (c.reviewOptOut) throw new Error("Review requests are switched off for this customer. Switch them back on first.");
  if (!c.email?.trim()) throw new Error("Add the customer's email first. NiceJob needs one.");
  const recent = await db.reviewRequest.findFirst({ where: { customerId, status: { in: ["waiting", "sent"] }, createdAt: { gt: new Date(Date.now() - 86_400_000) } } });
  if (recent) throw new Error("A review request already went out for this customer in the last day.");
  const row = await db.reviewRequest.create({ data: { customerId, status: "waiting", dueAt: new Date(), createdById: userId } });
  await audit(userId, "customer", customerId, "review_request_now");
  await db.activity.create({ data: { type: "review_request", customerId, userId, body: "⭐ Google review request sent to NiceJob by hand" } }).catch(() => {});
  await push(row.id);
  return row;
}

/** Settings > Google reviews > Send a test: one request to the given person, to try the Zap end to end. */
export async function sendTestReview(email: string, name: string, userId: string) {
  const row = await db.reviewRequest.create({ data: { status: "waiting", dueAt: new Date(), test: true, testEmail: email, testName: name || null, createdById: userId } });
  const pushed = await push(row.id);
  return { pushed, mode: hookUrl() ? "push" : "pull" };
}

/** "Don't send review request" on the customer page. Switching it on stops anything still waiting. */
export async function setReviewOptOut(customerId: string, off: boolean, note: string | null, userId: string) {
  await db.customer.update({ where: { id: customerId }, data: off
    ? { reviewOptOut: true, reviewOptOutNote: note?.trim().slice(0, 500) || null, reviewOptOutAt: new Date(), reviewOptOutById: userId }
    : { reviewOptOut: false, reviewOptOutNote: null, reviewOptOutAt: null, reviewOptOutById: null } });
  if (off) await db.reviewRequest.updateMany({ where: { customerId, status: "waiting" }, data: { status: "blocked" } });
  await audit(userId, "customer", customerId, off ? "review_optout_on" : "review_optout_off", note ? { note } : undefined);
}

/**
 * The pull feed Zapier's "Retrieve Poll" reads: everything due goes out once (marked sent as it is handed over),
 * newest first, plus what went out in the last 3 days so Zapier's "seen it already" list stays steady.
 */
export async function pollFeed() {
  const now = new Date();
  await db.setting.upsert({ where: { key: POLLED_KEY }, update: { value: now.toISOString() }, create: { key: POLLED_KEY, value: now.toISOString() } });
  if (hookUrl()) return []; // pushing instead: never hand the same request over twice
  const due = await db.reviewRequest.findMany({ where: { status: "waiting", dueAt: { lte: now, gt: new Date(now.getTime() - EXPIRE_MS) } }, include: withPeople, take: 100 });
  for (const r of due) {
    if (r.customer?.reviewOptOut) { await db.reviewRequest.update({ where: { id: r.id }, data: { status: "blocked" } }); continue; }
    await db.reviewRequest.updateMany({ where: { id: r.id, status: "waiting" }, data: { status: "sent", sentAt: now, via: "zapier-poll", reason: null } });
  }
  const out = await db.reviewRequest.findMany({ where: { via: "zapier-poll", status: "sent", sentAt: { gt: new Date(now.getTime() - 3 * 86_400_000) } },
    include: withPeople, orderBy: { sentAt: "desc" }, take: 100 });
  return Promise.all(out.map(payload));
}

/** Hourly (runAutomations): pushes what's due, expires what nobody picked up within 7 days. Returns how many went out. */
export async function sweepReviewRequests() {
  const now = new Date(), cutoff = new Date(now.getTime() - EXPIRE_MS);
  await db.reviewRequest.updateMany({ where: { status: "waiting", dueAt: { lte: cutoff } },
    data: { status: "expired", reason: hookUrl() ? "Zapier didn't accept it within 7 days" : "NiceJob (Zapier) wasn't connected within 7 days" } });
  if (!hookUrl()) return 0;
  let sent = 0;
  for (const r of await db.reviewRequest.findMany({ where: { status: "waiting", dueAt: { lte: now } }, select: { id: true }, take: 100 })) if (await push(r.id)) sent++;
  return sent;
}
