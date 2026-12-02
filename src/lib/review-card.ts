/**
 * The ⭐ new 5-star review card RyzeOS posts in #general (David, 2026-12-02).
 * Shared by the server (src/lib/review-posts.ts) and the card in Messages (src/components/chat/review-card.tsx).
 */
export type ReviewCard = {
  type: "review";
  reviewId: string;
  rating: number;
  /** First name and last initial, e.g. "Maria L." */
  reviewerName: string;
  text: string | null;
  /** e.g. "Google" */
  source: string | null;
  /** The sales rep on the matched job, if any */
  repName: string | null;
  repPhoto?: string | null;
  /** The crew/subcontractor(s) on the matched job */
  crew?: string | null;
  jobNumber: number | null;
  city: string | null;
  /** Settings preview only */
  sample?: boolean;
};

export const stars = (n: number) => "★".repeat(Math.max(0, Math.min(5, n))) + "☆".repeat(Math.max(0, 5 - Math.max(0, Math.min(5, n))));

/** "Maria Lopez" → "Maria L." (customers' full names stay off the company-wide channel). */
export function shortName(name: string | null | undefined) {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "A customer";
  return parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.` : parts[0];
}

/** Plain text: conversation preview, search and the phone notification. */
export function reviewText(c: ReviewCard) {
  const quote = c.text ? ` “${c.text.length > 140 ? `${c.text.slice(0, 137)}…` : c.text}”` : "";
  return `⭐⭐⭐⭐⭐ New ${c.rating}-star${c.source ? ` ${c.source}` : ""} review from ${c.reviewerName}!${quote}${c.repName ? ` (${c.repName}'s customer)` : ""}`;
}
