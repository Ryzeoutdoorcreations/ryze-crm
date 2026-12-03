/**
 * New reviews from NiceJob (David, 2026-12-02). Zapier's NiceJob trigger "Review Created or Updated" posts each
 * review to /api/public/nicejob/review (src/app/api/public/nicejob/review/route.ts), and RyzeOS:
 *  - saves it (Review table) for the Reviews report, matched to the customer, their job and the job's sales rep;
 *  - posts a ⭐ card in #general when it's 5 stars, so the whole team sees it. Once per review: NiceJob's
 *    "updated" events update the saved review but never post again. Settings > Google reviews turns the post off.
 * The card shows the reviewer's first name and last initial only (the channel includes everyone on staff).
 */
import "server-only";
import { createHash } from "node:crypto";
import { db } from "./db";
import { fillTeamChannel, loadChannel, sendMessage, type ChatSession } from "./chat";
import type { PermissionMap } from "./permissions";
import { repPhotoUrl } from "./rep-profile";
import { reviewSettings } from "./reviews";
import { reviewText, shortName, type ReviewCard } from "./review-card";
import { PROPERTY_ORDER } from "@/lib/properties";

type Body = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v).trim() : "");
/** First non-empty value among these keys (Zapier field names vary with how the step was mapped). */
const pick = (b: Body, ...keys: string[]) => {
  const lower = Object.fromEntries(Object.entries(b).map(([k, v]) => [k.toLowerCase().replace(/[\s-]+/g, "_"), v]));
  for (const k of keys) { const v = str(lower[k]); if (v) return v; }
  return "";
};

/** "5", "5.0", "5 stars", "★★★★★", "five" → 5. */
export function parseRating(raw: string): number | null {
  if (!raw) return null;
  const starsCount = (raw.match(/★/g) ?? []).length;
  if (starsCount) return Math.min(5, starsCount);
  const words: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5 };
  const w = words[raw.toLowerCase().split(/\s/)[0]];
  if (w) return w;
  const n = parseFloat(raw);
  if (!isFinite(n)) return null;
  // Some sources score out of 10 or 100.
  const five = n > 10 ? n / 20 : n > 5 ? n / 2 : n;
  return Math.max(0, Math.min(5, Math.round(five)));
}

export type IncomingReview = { externalId: string; rating: number; reviewerName: string | null; text: string | null; source: string | null;
  reviewedAt: Date; email: string | null; phone: string | null };

/** Reads what Zapier sent. Returns null (with why) when there's no usable rating. */
export function readReview(b: Body): IncomingReview | { error: string } {
  const rating = parseRating(pick(b, "rating", "stars", "score", "star_rating", "review_rating", "value"));
  if (rating === null) return { error: "No star rating. In Zapier, map NiceJob's rating to a field named rating." };
  const name = pick(b, "name", "reviewer_name", "reviewer", "author", "author_name", "customer_name", "full_name")
    || [pick(b, "first_name"), pick(b, "last_name")].filter(Boolean).join(" ") || null;
  const text = pick(b, "text", "review", "body", "comment", "content", "message", "review_text").slice(0, 4000) || null;
  const source = pick(b, "source", "platform", "site", "network", "channel") || null;
  const when = new Date(pick(b, "created_at", "date", "reviewed_at", "published_at", "time"));
  const email = pick(b, "email", "reviewer_email", "customer_email").toLowerCase() || null;
  const phone = pick(b, "phone", "phone_number", "reviewer_phone").replace(/\D/g, "").slice(-10) || null;
  const given = pick(b, "id", "review_id", "external_id", "reviewid");
  const externalId = given ? `nicejob:${given}` : `fp:${createHash("sha256").update([name ?? "", text ?? "", source ?? "", isNaN(+when) ? "" : when.toISOString().slice(0, 10)].join("|")).digest("hex").slice(0, 32)}`;
  return { externalId, rating, reviewerName: name || null, text, source: source ? source[0].toUpperCase() + source.slice(1) : null,
    reviewedAt: isNaN(+when) ? new Date() : when, email, phone };
}

/** Finds the customer (email, then phone, then an exact name only one customer has), their job and the job's rep. */
async function match(r: IncomingReview) {
  let customer = r.email ? await db.customer.findFirst({ where: { email: { equals: r.email, mode: "insensitive" }, mergedIntoId: null }, select: { id: true } }) : null;
  if (!customer && r.phone?.length === 10) customer = await db.customer.findFirst({ where: { phone: { endsWith: r.phone }, mergedIntoId: null }, select: { id: true } });
  if (!customer && r.reviewerName) {
    const named = await db.customer.findMany({ where: { displayName: { equals: r.reviewerName, mode: "insensitive" }, mergedIntoId: null }, select: { id: true }, take: 2 });
    if (named.length === 1) customer = named[0];
  }
  if (!customer) return { customerId: null, jobId: null, repId: null };
  // The job we last asked about, else their latest finished job, else their latest job.
  const asked = await db.reviewRequest.findFirst({ where: { customerId: customer.id, jobId: { not: null }, status: "sent" }, orderBy: { sentAt: "desc" }, select: { jobId: true } });
  const job = asked?.jobId ? { id: asked.jobId }
    : await db.job.findFirst({ where: { customerId: customer.id, serviceCall: { is: null } }, orderBy: [{ completedAt: { sort: "desc", nulls: "last" } }, { number: "desc" }], select: { id: true } });
  const deal = job ? await db.job.findUnique({ where: { id: job.id }, select: { opportunity: { select: { ownerId: true } }, quote: { select: { opportunity: { select: { ownerId: true } } } } } }) : null;
  return { customerId: customer.id, jobId: job?.id ?? null, repId: deal?.opportunity?.ownerId ?? deal?.quote?.opportunity?.ownerId ?? null };
}

/** Saves a review (new or updated) and posts it to #general if it's 5 stars and hasn't been posted. */
export async function receiveReview(r: IncomingReview) {
  const existing = await db.review.findUnique({ where: { externalId: r.externalId } });
  const m = existing?.customerId ? { customerId: existing.customerId, jobId: existing.jobId, repId: existing.repId } : await match(r);
  const data = { rating: r.rating, reviewerName: r.reviewerName, text: r.text, source: r.source, ...m };
  const review = existing
    ? await db.review.update({ where: { id: existing.id }, data })
    : await db.review.upsert({ where: { externalId: r.externalId }, update: data, create: { externalId: r.externalId, reviewedAt: r.reviewedAt, ...data } });
  let posted = false;
  if (review.rating === 5 && !review.postedAt && (await reviewSettings()).postFiveStars) posted = await postReview(review.id);
  return { id: review.id, created: !existing, matched: !!m.customerId, posted };
}

/** The #general team channel (made the first time if someone deleted it). */
async function generalChannel(createdById: string) {
  const ch = await db.chatChannel.findFirst({ where: { kind: "channel", name: "general", archivedAt: null }, orderBy: { createdAt: "asc" }, select: { id: true } });
  if (ch) return ch.id;
  const made = await db.chatChannel.create({ data: { kind: "channel", name: "general", visibility: "team", description: "Company-wide news and questions", createdById }, select: { id: true } });
  await fillTeamChannel(made.id);
  return made.id;
}

export async function buildReviewCard(reviewId: string): Promise<ReviewCard | null> {
  const r = await db.review.findUnique({ where: { id: reviewId }, include: {
    customer: { select: { displayName: true, properties: { select: { city: true }, take: 1, orderBy: PROPERTY_ORDER } } },
    job: { select: { number: true, property: { select: { city: true } }, visits: { select: { assignments: { select: { crewMember: { select: { name: true } } } } } } } } } });
  if (!r) return null;
  const rep = r.repId ? await db.user.findUnique({ where: { id: r.repId }, select: { id: true, name: true, photoAt: true } }) : null;
  const crew = [...new Set(r.job?.visits.flatMap((v) => v.assignments.map((a) => a.crewMember.name)) ?? [])].slice(0, 3).join(", ") || null;
  return { type: "review", reviewId: r.id, rating: r.rating, reviewerName: shortName(r.reviewerName ?? r.customer?.displayName), text: r.text, source: r.source,
    repName: rep?.name ?? null, repPhoto: rep ? repPhotoUrl(rep, false) : null, crew, jobNumber: r.job?.number ?? null,
    city: r.job?.property?.city ?? r.customer?.properties[0]?.city ?? null };
}

/** Posts the card in #general, once. Never throws. */
export async function postReview(reviewId: string) {
  try {
    // Claim it first, so two deliveries of the same review can't both post.
    const claimed = await db.review.updateMany({ where: { id: reviewId, postedAt: null }, data: { postedAt: new Date() } });
    if (!claimed.count) return false;
    const card = await buildReviewCard(reviewId);
    const poster = await db.user.findFirst({ where: { role: { key: "owner" }, active: true, deletedAt: null }, orderBy: { createdAt: "asc" }, select: { id: true, name: true, role: { select: { key: true } } } });
    if (!card || !poster) { await db.review.update({ where: { id: reviewId }, data: { postedAt: null } }); return false; }
    const ch = await loadChannel(await generalChannel(poster.id));
    if (!ch) return false;
    const s: ChatSession = { user: { id: poster.id, name: poster.name, role: poster.role }, perms: {} as PermissionMap };
    await sendMessage(s, ch, reviewText(card), [], { card, refKey: `review:${reviewId}` });
    return true;
  } catch (e) {
    if ((e as { code?: string }).code !== "P2002") {
      console.error("review post failed", e);
      await db.review.update({ where: { id: reviewId }, data: { postedAt: null } }).catch(() => {});
    }
    return false;
  }
}

/** A made-up card for the Settings preview. */
export function sampleReviewCard(repName: string): ReviewCard {
  return { type: "review", reviewId: "sample", rating: 5, reviewerName: "Jordan R.", source: "Google", repName, repPhoto: null, crew: "Desert Turf Pros", jobNumber: 1042, city: "Gilbert",
    text: "Ryze did an amazing job on our backyard! The crew was on time, super clean, and the turf looks incredible. Highly recommend.", sample: true };
}
