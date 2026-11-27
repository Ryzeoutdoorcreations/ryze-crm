"use client";
import Link from "next/link";
import { useOptimistic, useTransition } from "react";
import { moveOpportunity } from "./actions";

export type Card = { id: string; customerId: string; customer: string; value: number; owner: string | null; source: string | null; stageEnteredAt: string; nextActionAt: string | null };
export type Column = { id: string; name: string; color: string; closed: boolean; staleAfterDays: number | null; count: number; total: number; cards: Card[] };

const usd = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);
const days = (iso: string) => Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);

export function Board({ columns, canEdit }: { columns: Column[]; canEdit: boolean }) {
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
    if (!cardId || !canEdit) return;
    let reason: string | undefined;
    if (col.name === "Closed Lost") {
      reason = window.prompt("Why was this lost? (price, timing, went with competitor, no response...)") ?? undefined;
      if (reason === undefined) return;
    }
    start(async () => { move({ cardId, to: col.id }); await moveOpportunity(cardId, col.id, reason); });
  }

  return (
    <div className={`flex gap-3 overflow-x-auto pb-4 ${pending ? "opacity-90" : ""}`}>
      {cols.map((col) => (
        <section key={col.id} onDragOver={(e) => canEdit && e.preventDefault()} onDrop={(e) => drop(e, col)}
          className="shrink-0 w-72 bg-slate-100 rounded-xl flex flex-col max-h-[calc(100vh-10rem)]">
          <header className="px-3 py-2 border-b border-slate-200">
            <div className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{ background: col.color }} />
              <h2 className="font-semibold text-sm text-slate-900">{col.name}</h2><span className="ml-auto text-xs text-slate-500">{col.count}</span></div>
            <p className="text-xs text-slate-500 tabular-nums mt-0.5">{usd(col.total)}{col.closed && col.count > col.cards.length ? ` · showing latest ${col.cards.length}` : ""}</p>
          </header>
          <div className="p-2 space-y-2 overflow-y-auto">
            {col.cards.map((card) => {
              const inStage = days(card.stageEnteredAt);
              const stale = !col.closed && col.staleAfterDays != null && inStage > col.staleAfterDays;
              const overdue = card.nextActionAt && new Date(card.nextActionAt) < new Date();
              return (
                <article key={card.id} draggable={canEdit} onDragStart={(e) => e.dataTransfer.setData("text/plain", card.id)}
                  className={`bg-white rounded-lg border p-3 text-sm shadow-sm ${canEdit ? "cursor-grab" : ""} ${stale || overdue ? "border-red-300" : "border-slate-200"}`}>
                  <Link href={`/customers/${card.customerId}`} className="font-medium text-slate-900 hover:text-violet-700">{card.customer}</Link>
                  <div className="flex justify-between mt-1 text-slate-600"><span className="tabular-nums">{usd(card.value)}</span><span className={stale ? "text-red-600" : ""}>{inStage}d in stage</span></div>
                  <div className="text-xs text-slate-500 mt-1">{[card.owner ?? "Unassigned", card.source].filter(Boolean).join(" · ")}</div>
                  {overdue && <div className="text-xs text-red-600 mt-1">Follow-up overdue</div>}
                </article>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
