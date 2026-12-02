import type { ReviewCard } from "@/lib/review-card";
import { initials } from "./util";

/**
 * ⭐ A new 5-star review in #general (David, 2026-12-02). A gold "dark island" card (inline colors) so it looks the
 * same in light and dark mode, like the sale card next to it.
 */
export function ReviewCardView({ card }: { card: ReviewCard }) {
  return (
    <div className="relative w-full max-w-md overflow-hidden rounded-3xl p-4 text-white shadow-lg sm:p-5"
      style={{ background: "linear-gradient(135deg,#78350f 0%,#b45309 50%,#f59e0b 100%)" }}>
      <div aria-hidden className="pointer-events-none absolute -right-8 -top-10 h-40 w-40 rounded-full" style={{ background: "radial-gradient(circle,rgba(255,255,255,.35),transparent 70%)" }} />
      <div className="relative flex items-center justify-between gap-2">
        <span className="truncate whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider" style={{ background: "rgba(255,255,255,.18)" }}>
          ⭐ New {card.source ?? ""} review
        </span>
        <span className="shrink-0 whitespace-nowrap text-xs" style={{ color: "rgba(255,255,255,.8)" }}>{card.sample ? "Sample" : card.jobNumber ? `Job #${card.jobNumber}` : ""}</span>
      </div>
      <div className="relative mt-3 text-4xl tracking-wider sm:text-5xl" style={{ color: "#fde047", textShadow: "0 2px 14px rgba(0,0,0,.25)" }} aria-label={`${card.rating} stars`}>
        {"★".repeat(card.rating)}
      </div>
      {card.text && (
        <blockquote className="relative mt-3 rounded-2xl px-3.5 py-3 text-[15px] leading-snug" style={{ background: "rgba(255,255,255,.14)" }}>
          “{card.text.length > 600 ? `${card.text.slice(0, 597)}…` : card.text}”
        </blockquote>
      )}
      <div className="relative mt-2 text-sm font-semibold">— {card.reviewerName}{card.city ? <span className="font-normal" style={{ color: "rgba(255,255,255,.8)" }}> · {card.city}</span> : null}</div>
      {(card.repName || card.crew) && (
        <div className="relative mt-4 flex items-center gap-3 rounded-2xl px-3 py-2.5" style={{ background: "rgba(0,0,0,.18)" }}>
          {card.repName && (card.repPhoto ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={card.repPhoto} alt={card.repName} className="h-10 w-10 shrink-0 rounded-full object-cover" style={{ boxShadow: "0 0 0 2px #fde047" }} />
          ) : (
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold" style={{ background: "#fde047", color: "#78350f" }}>{initials(card.repName)}</span>
          ))}
          <span className="min-w-0 text-sm leading-tight">
            {card.repName && <span className="block truncate"><span style={{ color: "rgba(255,255,255,.75)" }}>Sold by </span><b>{card.repName}</b></span>}
            {card.crew && <span className="block truncate"><span style={{ color: "rgba(255,255,255,.75)" }}>Installed by </span><b>{card.crew}</b></span>}
          </span>
          <span className="ml-auto shrink-0 text-xl" aria-hidden>👏</span>
        </div>
      )}
    </div>
  );
}
