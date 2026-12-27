"use client";
import Link from "next/link";
import { useOptimistic, useTransition } from "react";

/** A card on a pipeline board: a sales deal or a production project. */
/** `phone` is the customer's phone: the card shows a 📞 Call button that opens the person's own phone dialer. */
export type Card = { id: string; href: string; title: string; value: number; meta: string; badge?: string | null; stageEnteredAt: string; alert?: string | null; phone?: string | null;
  /** ✨ Text: opens the customer's texts with an Onyx follow-up drafted (Follow-Up and Rehash deals) */
  textHref?: string | null;
  /** Sales deals: a 📞 Call tap is logged on the deal (POST /api/leads/call), the evidence Apex's follow-up check uses (2026-12-20). */
  logCall?: boolean };
/** `askReason` is the question shown when a card is dropped here (for example why a deal was lost). */
export type Column = { id: string; name: string; color: string; closed: boolean; staleAfterDays: number | null; count: number; total: number; cards: Card[]; askReason?: string };

/** Sent as a beacon so it still arrives while the phone's dialer takes over. */
function logCall(opportunityId: string) {
  const body = JSON.stringify({ opportunityId });
  const sent = typeof navigator !== "undefined" && navigator.sendBeacon?.("/api/leads/call", new Blob([body], { type: "application/json" }));
  if (!sent) fetch("/api/leads/call", { method: "POST", headers: { "content-type": "application/json" }, body, keepalive: true }).catch(() => {});
}

const usd = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);
/** Counted from "now", which differs by a few seconds between the server drawing the board and the phone taking it over, so
 * the label carries suppressHydrationWarning: a count that ticks over in between must not make React redraw the page. */
const days = (iso: string) => Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);

/** `hideValue`: no dollar amounts anywhere (the pergola installer's board).
 * `lane`: one of several boards stacked on a page (Sales pipeline By rep): shorter, and stages with nothing in them are left out
 * (a card can still be moved to any stage from its dropdown). */
export function Kanban({ columns, canEdit, onMove, hideValue, lane }: { columns: Column[]; canEdit: boolean; onMove: (cardId: string, stageId: string, reason?: string) => Promise<void>; hideValue?: boolean; lane?: boolean }) {
  const [pending, start] = useTransition();
  const [cols, move] = useOptimistic(columns, (state, { cardId, to }: { cardId: string; to: string }) => {
    const card = state.flatMap((c) => c.cards).find((c) => c.id === cardId);
    if (!card) return state;
    return state.map((c) => {
      const has = c.cards.some((x) => x.id === cardId);
      if (has && c.id !== to) return { ...c, count: c.count - 1, total: c.total - card.value, cards: c.cards.filter((x) => x.id !== cardId) };
      if (c.id === to && !has) return { ...c, count: c.count + 1, total: c.total + card.value, cards: [{ ...card, stageEnteredAt: new Date().toISOString() }, ...c.cards] };
      return c;
    });
  });

  function drop(e: React.DragEvent, col: Column) {
    e.preventDefault();
    const cardId = e.dataTransfer.getData("text/plain");
    // With several boards on the page, a card dropped on another rep's board stays where it was.
    if (cols.some((c) => c.cards.some((x) => x.id === cardId))) moveTo(cardId, col);
  }

  /** Shared by drag and drop and the stage dropdown on each card. */
  function moveTo(cardId: string, col: Column | undefined) {
    if (!cardId || !col || !canEdit) return;
    let reason: string | undefined;
    if (col.askReason) {
      reason = window.prompt(col.askReason) ?? undefined;
      if (reason === undefined) return;
    }
    start(async () => { move({ cardId, to: col.id }); await onMove(cardId, col.id, reason); });
  }

  return (
    <div className={`flex gap-3 overflow-x-auto ${lane ? "pb-2" : "pb-4"} ${pending ? "opacity-90" : ""}`}>
      {cols.filter((col) => !lane || col.count > 0).map((col) => (
        <section key={col.id} onDragOver={(e) => canEdit && e.preventDefault()} onDrop={(e) => drop(e, col)}
          className={`shrink-0 w-72 bg-slate-100 rounded-xl flex flex-col ${lane ? "max-h-96" : "max-h-[calc(100vh-10rem)]"}`}>
          <header className="px-3 py-2 border-b border-slate-200">
            <div className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{ background: col.color }} />
              <h2 className="font-semibold text-sm text-slate-900">{col.name}</h2><span className="ml-auto text-xs text-slate-500">{col.count}</span></div>
            <p className="text-xs text-slate-500 tabular-nums mt-0.5">{hideValue ? `${col.count} job${col.count === 1 ? "" : "s"}` : usd(col.total)}{col.closed && col.count > col.cards.length ? ` · showing latest ${col.cards.length}` : ""}</p>
          </header>
          <div className="p-2 space-y-2 overflow-y-auto">
            {col.cards.map((card) => {
              const inStage = days(card.stageEnteredAt);
              const stale = !col.closed && col.staleAfterDays != null && inStage > col.staleAfterDays;
              return (
                <article key={card.id} draggable={canEdit} onDragStart={(e) => e.dataTransfer.setData("text/plain", card.id)}
                  className={`board-card bg-white rounded-lg border p-3 text-sm shadow-sm ${canEdit ? "cursor-grab" : ""} ${stale || card.alert ? "border-red-300" : "border-slate-200"}`}>
                  <div className="flex items-start gap-2">
                    <Link href={card.href} prefetch={false} className="font-medium text-slate-900 hover:text-violet-700">{card.title}</Link>
                    {card.badge && <span className="ml-auto shrink-0 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">{card.badge}</span>}
                  </div>
                  <div className="flex justify-between mt-1 text-slate-600"><span className="tabular-nums">{hideValue ? "" : usd(card.value)}</span><span suppressHydrationWarning className={stale ? "text-red-600" : ""}>{inStage}d in stage</span></div>
                  <div className="text-xs text-slate-500 mt-1">{card.meta}</div>
                  {card.alert && <div className="text-xs text-red-600 mt-1">{card.alert}</div>}
                  {(canEdit || card.phone) && (
                    <div className="mt-2 flex gap-2">
                  {card.phone && (
                    <a href={`tel:${card.phone.replace(/[^\d+]/g, "")}`} draggable={false} onMouseDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); if (card.logCall) logCall(card.id); }}
                      aria-label={`Call ${card.title}`} title={`Call ${card.title}`}
                      className="shrink-0 inline-flex min-h-9 items-center rounded-md bg-violet-700 px-3 text-xs font-medium text-white hover:bg-violet-800">📞 Call</a>
                  )}
                  {card.textHref && (
                    <Link href={card.textHref} prefetch={false} draggable={false} onMouseDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}
                      aria-label={`Text ${card.title} (Onyx drafts it)`} title="Onyx drafts a follow-up text; you read it and tap Send"
                      className="shrink-0 inline-flex min-h-9 items-center rounded-md bg-violet-50 px-3 text-xs font-medium text-violet-700 hover:bg-violet-100">✨ Text</Link>
                  )}
                  {canEdit && (
                    <select value={col.id} disabled={pending} aria-label="Move to stage" draggable={false} onMouseDown={(e) => e.stopPropagation()}
                      onChange={(e) => moveTo(card.id, cols.find((c) => c.id === e.target.value))}
                      className="min-h-9 min-w-0 flex-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-700 hover:border-violet-300">
                      {cols.map((c) => <option key={c.id} value={c.id}>{c.id === col.id ? `Stage: ${c.name}` : `Move to ${c.name}`}</option>)}
                    </select>
                  )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
