"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useOptimistic, useTransition } from "react";

/**
 * Lead pipeline board (David, 2026-12-02): the leads from New leads laid out by where they stand.
 * Drag a card (computer, iPad) or use its "Move to" menu (phone). Dropping on Booked opens the booking form,
 * since a booking needs a time; dropping on Not interested asks why. Office staff move a Booked card to Confirmed (drag, Move to, or its
 * Confirm button) once they've confirmed with the customer: the deal goes to Appointment Confirmed in the Sales pipeline, ready for a rep.
 */
export type LeadColumnKey = "new" | "attempting" | "follow_up" | "booked" | "confirmed" | "lost";
export type LeadCard = { id: string; customerId: string; name: string; phone: string | null; source: string; city: string | null; since: string; late: boolean; note: string | null; appointmentId?: string | null;
  /** Lead qualifying (src/lib/qualify.ts): the ⭐ badge, and a short line of the answers */ qualified?: boolean; qual?: string | null };
export type LeadColumn = { key: LeadColumnKey; name: string; color: string; hint: string; count: number; cards: LeadCard[] };

/** Where a card can be moved to by hand, from each column. New is where leads arrive; Confirmed and Not interested are the end. */
const TARGETS: Record<LeadColumnKey, LeadColumnKey[]> = {
  new: ["attempting", "follow_up", "booked", "lost"], attempting: ["attempting", "follow_up", "booked", "lost"], follow_up: ["attempting", "follow_up", "booked", "lost"],
  booked: ["confirmed"], confirmed: [], lost: [],
};

/** "5m ago" ticks over between the server drawing the board and the phone taking it over: shown with suppressHydrationWarning. */
function age(iso: string) {
  const m = Math.floor((Date.now() - new Date(iso).getTime()) / 60_000);
  return m < 1 ? "just now" : m < 60 ? `${m}m ago` : m < 48 * 60 ? `${Math.floor(m / 60)}h ago` : `${Math.floor(m / 1440)}d ago`;
}

export function LeadBoard({ columns, canEdit, canConfirm, onMove, onConfirm }: { columns: LeadColumn[]; canEdit: boolean; canConfirm: boolean;
  onMove: (opportunityId: string, to: LeadColumnKey, reason?: string) => Promise<void>; onConfirm: (appointmentId: string) => Promise<void> }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [cols, move] = useOptimistic(columns, (state, { id, to }: { id: string; to: LeadColumnKey }) => {
    const card = state.flatMap((c) => c.cards).find((c) => c.id === id);
    if (!card) return state;
    return state.map((c) => {
      const has = c.cards.some((x) => x.id === id);
      if (has && c.key !== to) return { ...c, count: c.count - 1, cards: c.cards.filter((x) => x.id !== id) };
      if (c.key === to && !has) return { ...c, count: c.count + 1, cards: [{ ...card, since: new Date().toISOString(), late: false }, ...c.cards] };
      return c;
    });
  });
  /** Booked → Confirmed is the office's step (scheduling edit); the rest is working the lead (leads edit). */
  const allowed = (from: LeadColumnKey, to: LeadColumnKey) => to !== from && TARGETS[from].includes(to) && (to === "confirmed" ? canConfirm : canEdit);
  const movable = (from: LeadColumnKey) => TARGETS[from].some((to) => allowed(from, to));

  function moveTo(id: string, from: LeadColumnKey, to: LeadColumnKey) {
    if (!id || !allowed(from, to)) return;
    if (to === "confirmed") { const card = cols.find((c) => c.key === from)?.cards.find((c) => c.id === id); if (card) confirm(card); return; }
    if (to === "booked") { router.push(`/new-leads?view=list&book=${id}#lead-${id}`); return; }
    let reason: string | undefined;
    if (to === "lost") {
      reason = window.prompt("Why aren't they interested? (price, timing, went with someone else, no response...)") ?? undefined;
      if (reason === undefined) return;
    }
    start(async () => { move({ id, to }); await onMove(id, to, reason); });
  }

  function confirm(card: LeadCard) {
    if (!card.appointmentId) return;
    const apptId = card.appointmentId;
    start(async () => { move({ id: card.id, to: "confirmed" }); await onConfirm(apptId); });
  }

  return (
    <div className={`-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-4 sm:mx-0 sm:px-0 ${pending ? "opacity-90" : ""}`}>
      {cols.map((col) => (
        <section key={col.key}
          onDragOver={(e) => { if (cols.some((c) => allowed(c.key, col.key))) e.preventDefault(); }}
          onDrop={(e) => { e.preventDefault(); const [id, from] = e.dataTransfer.getData("text/plain").split("|"); moveTo(id, from as LeadColumnKey, col.key); }}
          className="flex max-h-[calc(100dvh-16rem)] w-[85vw] max-w-xs shrink-0 snap-start flex-col rounded-xl bg-slate-100 sm:w-72">
          <header className="border-b border-slate-200 px-3 py-2">
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: col.color }} />
              <h2 className="text-sm font-semibold text-slate-900">{col.name}</h2>
              <span className="ml-auto text-xs text-slate-500">{col.count}</span>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">{col.hint}{col.count > col.cards.length ? ` · latest ${col.cards.length}` : ""}</p>
          </header>
          <div className="space-y-2 overflow-y-auto p-2">
            {col.cards.map((card) => (
              <article key={card.id} draggable={movable(col.key)} onDragStart={(e) => e.dataTransfer.setData("text/plain", `${card.id}|${col.key}`)}
                className={`rounded-lg border bg-white p-3 text-sm shadow-sm ${movable(col.key) ? "cursor-grab" : ""} ${card.late ? "border-red-300" : "border-slate-200"}`}>
                <div className="flex items-start gap-2">
                  <Link href={`/customers/${card.customerId}`} prefetch={false} className="min-w-0 flex-1 truncate font-medium text-slate-900 hover:text-violet-700">{card.name}</Link>
                  <span suppressHydrationWarning className={`shrink-0 text-xs ${card.late ? "font-medium text-red-700" : "text-slate-500"}`}>{age(card.since)}</span>
                </div>
                <p className="mt-0.5 truncate text-xs text-slate-500">{[card.source, card.city].filter(Boolean).join(" · ")}</p>
                {(card.qualified || card.qual) && <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-600">
                  {card.qualified && <span className="shrink-0 rounded-full bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-900 ring-1 ring-amber-300">⭐ Qualified</span>}
                  {!card.qualified && card.qual && <span className="truncate">{card.qual}</span>}</p>}
                {card.note && <p className="mt-1 line-clamp-2 text-xs text-slate-600">{card.note}</p>}
                {card.late && <p className="mt-1 text-xs text-red-700">Not contacted yet</p>}
                {col.key === "booked" && (
                  <div className="mt-2 flex gap-2">
                    {card.phone && <a href={`tel:${card.phone}`} draggable={false} className="rounded-md bg-violet-50 px-2.5 py-1.5 text-xs font-medium text-violet-700">📞 Call</a>}
                    {canConfirm && card.appointmentId
                      ? <button type="button" disabled={pending} onClick={() => confirm(card)} className="flex-1 rounded-md bg-teal-700 px-2.5 py-1.5 text-xs font-medium text-white">✓ Move to Confirmed</button>
                      : <span className="flex-1 self-center text-xs text-slate-500">{card.appointmentId ? "Office confirms it" : "No upcoming appointment"}</span>}
                  </div>
                )}
                {movable(col.key) && col.key !== "booked" && (
                  <div className="mt-2 flex gap-2">
                    {card.phone && <a href={`tel:${card.phone}`} draggable={false} className="rounded-md bg-violet-700 px-2.5 py-1.5 text-xs font-medium text-white">📞 Call</a>}
                    {card.phone && <Link href={`/texts/${card.customerId}`} prefetch={false} draggable={false} className="rounded-md bg-violet-50 px-2.5 py-1.5 text-xs font-medium text-violet-700">💬 Text</Link>}
                    <select value="" disabled={pending} aria-label="Move to" draggable={false} onMouseDown={(e) => e.stopPropagation()}
                      onChange={(e) => moveTo(card.id, col.key, e.target.value as LeadColumnKey)}
                      className="min-w-0 flex-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs text-slate-700">
                      <option value="">Move to…</option>
                      {cols.filter((c) => allowed(col.key, c.key)).map((c) => <option key={c.key} value={c.key}>{c.name}</option>)}
                    </select>
                  </div>
                )}
              </article>
            ))}
            {!col.cards.length && <p className="px-2 py-6 text-center text-xs text-slate-400">Nothing here</p>}
          </div>
        </section>
      ))}
    </div>
  );
}
