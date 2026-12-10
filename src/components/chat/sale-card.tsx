"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { collectedLabel, fundingLabel, money, monthLine, type SaleCard } from "@/lib/sale-card";
import { initials } from "./util";

/**
 * The 🎉 sale celebration in #show-me-the-money (David, 2026-12-02). A bold card instead of a chat bubble, with a
 * burst of confetti the first time someone sees a fresh one on this device.
 * bg-violet-700 makes it a "dark island", so it looks the same in dark mode (the gradient is inline for the same reason).
 */
const CONFETTI = ["#facc15", "#f472b6", "#34d399", "#60a5fa", "#fb923c", "#ffffff", "#a78bfa"];
const PIECES = Array.from({ length: 36 }, (_, i) => ({
  left: (i * 37) % 100, delay: (i % 9) * 0.09, dur: 1.6 + ((i * 13) % 10) / 10, color: CONFETTI[i % CONFETTI.length],
  w: 6 + (i % 3) * 2, h: i % 2 ? 10 : 6, drift: ((i * 29) % 60) - 30, spin: 180 + ((i * 47) % 540),
}));

const seenKey = (id: string) => `ryze_sale_seen_${id}`;

/** Confetti once per card per device, and only while it's fresh (posted in the last 12 hours). */
function useBurst(id: string, at: string, always?: boolean) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (always) { setOn(true); return; }
    if (Date.now() - new Date(at).getTime() > 12 * 3_600_000) return;
    try {
      if (localStorage.getItem(seenKey(id))) return;
      localStorage.setItem(seenKey(id), "1");
    } catch { /* private mode: just celebrate */ }
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    setOn(true);
  }, [id, at, always]);
  useEffect(() => {
    if (!on) return;
    const t = setTimeout(() => setOn(false), 4000);
    return () => clearTimeout(t);
  }, [on]);
  return on;
}

export function SaleCardView({ card, id, at, burst }: { card: SaleCard; id: string; at: string; burst?: boolean }) {
  const confetti = useBurst(id, at, burst) && !card.cancelled;
  const day = card.installAt ? new Date(card.installAt) : null;
  const install = day ? day.toLocaleDateString("en-US", { timeZone: "America/Phoenix", month: "short", day: "numeric" }) : null;
  const weekday = day ? day.toLocaleDateString("en-US", { timeZone: "America/Phoenix", weekday: "long" }) : null;
  const funding = fundingLabel(card);
  const collected = collectedLabel(card);
  // Tapping the card opens the quote it came from (older cards without the quote open the contract).
  const href = card.sample ? null : card.quoteId ? `/quotes/${card.quoteId}` : `/contracts/${card.contractId}`;
  const body = (
    <div className="relative w-full max-w-md overflow-hidden rounded-3xl bg-violet-700 p-4 text-left text-white shadow-lg sm:p-5"
      style={{ background: card.cancelled ? "linear-gradient(135deg,#475569,#334155)" : "linear-gradient(135deg,#4c1d95 0%,#7c3aed 55%,#c026d3 100%)" }}>
      <style>{`@keyframes ryzeConfetti{0%{transform:translate3d(0,-20px,0) rotate(0);opacity:1}100%{transform:translate3d(var(--dx),340px,0) rotate(var(--spin));opacity:0}}`}</style>
      {/* glow */}
      <div aria-hidden className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full" style={{ background: "radial-gradient(circle,rgba(250,204,21,.45),transparent 70%)" }} />
      {confetti && (
        <div aria-hidden className="pointer-events-none absolute inset-0 z-10">
          {PIECES.map((p, i) => (
            <span key={i} className="absolute top-0 block rounded-sm" style={{ left: `${p.left}%`, width: p.w, height: p.h, background: p.color,
              animation: `ryzeConfetti ${p.dur}s ease-out ${p.delay}s both`, ["--dx" as string]: `${p.drift}px`, ["--spin" as string]: `${p.spin}deg` }} />
          ))}
        </div>
      )}

      <div className="relative flex items-center justify-between gap-2">
        <span className="truncate whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider" style={{ background: "rgba(255,255,255,.16)" }}>
          {card.cancelled ? "Cancelled" : "💰 Show me the money"}
        </span>
        <span className="shrink-0 whitespace-nowrap text-xs" style={{ color: "rgba(255,255,255,.75)" }}>{card.sample ? "Sample" : `Contract #${card.contractNumber}`}</span>
      </div>

      <div className="relative mt-3 flex items-center gap-3">
        {card.repPhoto ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={card.repPhoto} alt={card.repName} className="h-14 w-14 shrink-0 rounded-full object-cover"
            style={{ boxShadow: "0 0 0 3px #facc15, 0 0 0 5px rgba(255,255,255,.35)" }} />
        ) : (
          <span className="inline-flex h-14 w-14 shrink-0 items-center justify-center rounded-full text-xl font-bold"
            style={{ background: "linear-gradient(135deg,#fde047,#f59e0b)", color: "#4c1d95", boxShadow: "0 0 0 3px rgba(255,255,255,.35)" }}>
            {initials(card.repName)}
          </span>
        )}
        <span className="min-w-0">
          <span className="block text-2xl font-extrabold leading-tight">{card.cancelled ? "Sale cancelled" : "🎉 SOLD!"}</span>
          <span className="block truncate text-base font-semibold">{card.repName}</span>
          {!card.cancelled && <span className="block truncate text-xs" style={{ color: "#fde68a" }}>🔥 {monthLine(card)}</span>}
        </span>
      </div>

      <div className={`relative mt-4 text-5xl font-black tracking-tight sm:text-6xl ${card.cancelled ? "line-through" : ""}`} style={{ textShadow: card.cancelled ? undefined : "0 2px 18px rgba(250,204,21,.45)" }}>
        {money(card.revenue)}
      </div>
      <div className="relative mt-1 text-[15px]">
        sold to <b className="font-semibold">{card.customerName}</b>{card.city ? <span style={{ color: "rgba(255,255,255,.75)" }}> · {card.city}</span> : null}
      </div>
      {card.what && <div className="relative mt-0.5 truncate text-sm" style={{ color: "rgba(255,255,255,.8)" }}>{card.what}</div>}

      <div className="relative mt-4 grid grid-cols-2 gap-2 text-center">
        <Stat label="Collected" value={collected?.value ?? "—"} sub={collected?.sub ?? "Updating soon"} />
        <Stat label="Install" value={install ?? "TBD"} sub={weekday ? `📅 ${weekday}` : "Picking soon"} />
        <Stat label="Discount" value={card.discount > 0 ? money(card.discount) : "None"} sub={card.discount > 0 ? `${card.discountPercent}% off` : "Full price 💪"} />
        <Stat label="Funding" value={funding.value} sub={funding.sub} />
      </div>
      {href && <div className="relative mt-3 text-center text-xs font-semibold" style={{ color: "rgba(255,255,255,.8)" }}>Tap to open the quote ›</div>}
    </div>
  );
  if (!href) return body;
  return <Link href={href} aria-label={`Open the quote for ${card.customerName}`} className="block w-full max-w-md rounded-3xl focus:outline-none focus-visible:ring-4 focus-visible:ring-amber-300 active:scale-[.99] transition-transform">{body}</Link>;
}

function Stat({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="min-w-0 rounded-2xl px-1.5 py-2" style={{ background: "rgba(255,255,255,.14)" }}>
      <div className="text-[10px] font-semibold uppercase tracking-wider" style={{ color: "rgba(255,255,255,.7)" }}>{label}</div>
      <div className="truncate text-[15px] font-bold leading-tight">{value}</div>
      <div className="truncate text-[11px]" style={{ color: "rgba(255,255,255,.75)" }}>{sub}</div>
    </div>
  );
}
