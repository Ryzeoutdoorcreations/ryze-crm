"use client";
import { pickableReps } from "@/lib/rep-pick";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useOptimistic, useState, useTransition } from "react";
import { CallButton } from "./call-button";

/**
 * Lead pipeline board (David, 2026-12-02): the leads from New leads laid out by where they stand.
 * Drag a card (computer, iPad) or use its "Move to" menu (phone). Dropping on Booked opens the booking form,
 * since a booking needs a time; dropping on Not interested asks why. Booked, Confirmed and Not interested leads can be moved
 * back too (David, 2026-12-08): moving a Booked or Confirmed lead back cancels its appointment, after a confirm sheet.
 * A cancelled appointment moves its lead back to Follow up on its own (src/lib/leads.ts). Office staff move a Booked card to Confirmed (drag, Move to, or its
 * Confirm button) once they've confirmed with the customer: the deal goes to Appointment Confirmed in the Sales pipeline, ready for a rep.
 * "Unconfirmed issued" (David + Ron, 2026-12-09): the customer never confirmed but the rep is still going. It lands in Confirmed
 * (and the Sales pipeline) the same way, with an amber ⚠ Unconfirmed issued tag on the card.
 * "Sales pipeline…" in Move to (Ron + David, 2026-12-10): a lead a rep is already working goes straight to the Sales pipeline,
 * at the stage picked and with a rep, without a booked or confirmed appointment.
 */
export type LeadColumnKey = "new" | "attempting" | "follow_up" | "booked" | "confirmed" | "lost";
/** The next call-back (Ron, 2026-12-11): shown on the card so nobody has to open the lead to see when to call. */
export type LeadFollowUp = { at: string; label: string; overdue: boolean };
export type LeadCard = { followUp?: LeadFollowUp | null; id: string; customerId: string; name: string; phone: string | null; source: string; city: string | null; since: string; late: boolean; note: string | null; appointmentId?: string | null;
  /** Sent to the rep without the customer confirming ("Unconfirmed issued"): shown as an amber tag */ unconfirmed?: boolean;
  /** Lead qualifying (src/lib/qualify.ts): the ⭐ badge, and a short line of the answers */ qualified?: boolean; qual?: string | null;
  /** Possible duplicate (same phone, email or name; src/lib/customer-merge.ts): the first match, and how many there are */ dup?: { id: string; name: string; why: string; more: number } | null };
export type LeadColumn = { key: LeadColumnKey; name: string; color: string; hint: string; count: number; cards: LeadCard[] };

/** Where a card can be moved to by hand, from each column. New is where leads arrive, so nothing moves back to it. */
const TARGETS: Record<LeadColumnKey, LeadColumnKey[]> = {
  new: ["attempting", "follow_up", "booked", "lost"], attempting: ["attempting", "follow_up", "booked", "lost"], follow_up: ["attempting", "follow_up", "booked", "lost"],
  booked: ["attempting", "follow_up", "confirmed", "lost"], confirmed: ["attempting", "follow_up", "booked", "lost"], lost: ["attempting", "follow_up"],
};
/** Columns whose leads have an appointment: moving them back (or out) changes it, which is the office's call. */
const HAS_APPT: LeadColumnKey[] = ["booked", "confirmed"];
type Ask = { id: string; name: string; from: LeadColumnKey; to: LeadColumnKey; note: string | null };

/** "5m ago" ticks over between the server drawing the board and the phone taking it over: shown with suppressHydrationWarning. */
function age(iso: string) {
  const m = Math.floor((Date.now() - new Date(iso).getTime()) / 60_000);
  return m < 1 ? "just now" : m < 60 ? `${m}m ago` : m < 48 * 60 ? `${Math.floor(m / 60)}h ago` : `${Math.floor(m / 1440)}d ago`;
}

/** Move to option that opens the Send to Sales pipeline sheet (it isn't a board column). */
const SALES = "__sales";
/** Columns of leads still being worked: their cards count tries (every 📞 Call tap, texts sent, and tries logged by hand). */
const WORKING: LeadColumnKey[] = ["new", "attempting", "follow_up"];
/** Calls and texts made outside RyzeOS (own phone, cell's texting app) can be logged by hand: each one is a try. */
const LOG_TRY: [string, string][] = [["no_answer", "Called, no answer"], ["voicemail", "Called, left voicemail"], ["texted", "Sent a text"], ["emailed", "Sent an email"], ["talked", "Talked, follow up later"]];

export function LeadBoard({ columns, canEdit, canConfirm, canFollowUp = false, canMerge = false, onMove, onConfirm, onUnconfirmed, onCallOutcome, onLogTry, sales }: { columns: LeadColumn[]; canEdit: boolean; canConfirm: boolean; /** Can schedule follow-ups (Calendar See) */ canFollowUp?: boolean; /** Can merge duplicate customers */ canMerge?: boolean;
  onMove: (opportunityId: string, to: LeadColumnKey, reason?: string) => Promise<void>; onConfirm: (appointmentId: string) => Promise<void>;
  onUnconfirmed: (appointmentId: string) => Promise<void>; onCallOutcome: (opportunityId: string, outcome: string) => Promise<void>;
  onLogTry: (opportunityId: string, outcome: string) => Promise<void>;
  /** Send to Sales pipeline: only for people who can move deals there (pipeline edit) */
  sales?: { stages: { key: string; name: string }[]; reps: { id: string; name: string; sales: boolean; me?: boolean }[]; defaultStage: string;
    onSend: (opportunityId: string, stageKey: string, repId: string | null) => Promise<void> } | null }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [cols, move] = useOptimistic(columns, (state, { id, to, unconfirmed }: { id: string; to: LeadColumnKey | typeof SALES; unconfirmed?: boolean }) => {
    const card = state.flatMap((c) => c.cards).find((c) => c.id === id);
    if (!card) return state;
    // Sent to the Sales pipeline: it leaves the board.
    if (to === SALES) return state.map((c) => c.cards.some((x) => x.id === id) ? { ...c, count: c.count - 1, cards: c.cards.filter((x) => x.id !== id) } : c);
    return state.map((c) => {
      const has = c.cards.some((x) => x.id === id);
      if (has && c.key !== to) return { ...c, count: c.count - 1, cards: c.cards.filter((x) => x.id !== id) };
      if (c.key === to && !has) return { ...c, count: c.count + 1, cards: [{ ...card, since: new Date().toISOString(), late: false, unconfirmed: !!unconfirmed }, ...c.cards] };
      return c;
    });
  });
  const [ask, setAsk] = useState<Ask | null>(null);
  const [reason, setReason] = useState("");
  /** Booked → Confirmed is the office's step (scheduling edit), and so is anything that changes an appointment; the rest is working the lead (leads edit). */
  const allowed = (from: LeadColumnKey, to: LeadColumnKey) => to !== from && TARGETS[from].includes(to)
    && (to === "confirmed" ? canConfirm : HAS_APPT.includes(from) ? canEdit && canConfirm : canEdit);
  const movable = (from: LeadColumnKey) => TARGETS[from].some((to) => allowed(from, to)) || (!!sales && canEdit && from !== "confirmed");

  /** Send to Sales pipeline sheet: pick the stage and the rep working it. */
  const [send, setSend] = useState<LeadCard | null>(null);
  const [stageKey, setStageKey] = useState(sales?.defaultStage ?? "");
  const [repId, setRepId] = useState("");
  const [sendError, setSendError] = useState<string | null>(null);
  function openSend(card: LeadCard) { setStageKey(sales?.defaultStage ?? ""); setRepId(""); setSendError(null); setSend(card); }
  function doSend() {
    const card = send;
    if (!card || !sales || !stageKey) return;
    setSend(null);
    start(async () => {
      move({ id: card.id, to: SALES });
      try { await sales.onSend(card.id, stageKey, repId || null); }
      catch (e) { setSendError(`${card.name} wasn't sent: ${(e as Error).message}`); router.refresh(); }
    });
  }

  function moveTo(id: string, from: LeadColumnKey, to: LeadColumnKey) {
    if (!id || !allowed(from, to)) return;
    const card = cols.find((c) => c.key === from)?.cards.find((c) => c.id === id);
    if (to === "confirmed") { if (card) confirm(card); return; }
    if (to === "booked" && from !== "confirmed") { router.push(`/new-leads?view=list&book=${id}#lead-${id}`); return; }
    // Anything that cancels or un-confirms an appointment, or closes a lead, gets a confirm sheet first.
    if (to === "lost" || HAS_APPT.includes(from)) { setReason(""); setAsk({ id, name: card?.name ?? "this lead", from, to, note: card?.note ?? null }); return; }
    start(async () => { move({ id, to }); await onMove(id, to); });
  }

  function go() {
    if (!ask) return;
    const { id, to } = ask, why = reason.trim();
    setAsk(null);
    start(async () => { move({ id, to }); await onMove(id, to, to === "lost" ? why : undefined); });
  }

  const colName = (k: LeadColumnKey) => cols.find((c) => c.key === k)?.name ?? k;
  const askText = (a: Ask) => a.from === "confirmed" && a.to === "booked"
    ? "Their appointment goes back to not confirmed, and they leave the Sales pipeline until the office confirms again."
    : HAS_APPT.includes(a.from) ? `This cancels their appointment${a.note?.startsWith("Appointment ") ? ` (${a.note.split(" · ")[0].slice(12)})` : ""}. The customer isn't messaged.`
    : "They'll leave the board after two weeks.";

  /** Move to menu on every card that can move: a native select, so it's a big easy list on a phone. */
  const moveMenu = (card: LeadCard, from: LeadColumnKey) => (
    <select value="" disabled={pending} aria-label="Move to" draggable={false} onMouseDown={(e) => e.stopPropagation()}
      onChange={(e) => e.target.value === SALES ? openSend(card) : moveTo(card.id, from, e.target.value as LeadColumnKey)}
      className="min-w-0 flex-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-2 text-xs text-slate-700">
      <option value="">Move to…</option>
      {cols.filter((c) => allowed(from, c.key) && c.key !== "confirmed").map((c) => <option key={c.key} value={c.key}>{c.name}</option>)}
      {sales && canEdit && from !== "confirmed" && <option value={SALES}>💼 Sales pipeline…</option>}
    </select>
  );

  function confirm(card: LeadCard) {
    if (!card.appointmentId) return;
    const apptId = card.appointmentId;
    start(async () => { move({ id: card.id, to: "confirmed" }); await onConfirm(apptId); });
  }

  /** The customer didn't confirm, but the rep is still going: off to Confirmed / Sales pipeline, tagged. Asks first. */
  const [unconf, setUnconf] = useState<LeadCard | null>(null);
  function issue() {
    const card = unconf;
    setUnconf(null);
    if (!card?.appointmentId) return;
    const apptId = card.appointmentId;
    start(async () => { move({ id: card.id, to: "confirmed", unconfirmed: true }); await onUnconfirmed(apptId); });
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
                className={`board-card rounded-lg border bg-white p-3 text-sm shadow-sm ${movable(col.key) ? "cursor-grab" : ""} ${card.late ? "border-red-300" : "border-slate-200"}`}>
                <div className="flex items-start gap-2">
                  <Link href={`/customers/${card.customerId}`} prefetch={false} className="min-w-0 flex-1 truncate font-medium text-slate-900 hover:text-violet-700">{card.name}</Link>
                  <span suppressHydrationWarning className={`shrink-0 text-xs ${card.late ? "font-medium text-red-700" : "text-slate-500"}`}>{age(card.since)}</span>
                </div>
                <p className="mt-0.5 truncate text-xs text-slate-500">{[card.source, card.city].filter(Boolean).join(" · ")}</p>
                {(card.qualified || card.qual) && <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-600">
                  {card.qualified && <span className="shrink-0 rounded-full bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-900 ring-1 ring-amber-300">⭐ Qualified</span>}
                  {!card.qualified && card.qual && <span className="truncate">{card.qual}</span>}</p>}
                {card.followUp && <p className={`mt-1.5 inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ${card.followUp.overdue ? "bg-red-50 text-red-800 ring-red-300" : "bg-amber-50 text-amber-900 ring-amber-300"}`}>⏰ {card.followUp.label}{card.followUp.overdue ? " · overdue" : ""}</p>}
                {!card.followUp && col.key === "follow_up" && canFollowUp && <Link href={`/schedule/new?type=followup&customer=${card.customerId}&from=leads`} prefetch={false} draggable={false}
                  className="mt-1.5 inline-flex rounded-full border border-dashed border-amber-400 px-2 py-0.5 text-xs font-medium text-amber-800 hover:bg-amber-50">⏰ Set call-back time</Link>}
                {card.dup && (canMerge
                  ? <Link href={`/merge?a=${card.customerId}&b=${card.dup.id}&back=${encodeURIComponent("/new-leads")}`} prefetch={false} draggable={false}
                      className="mt-1.5 flex items-center gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-2 py-1.5 text-xs text-amber-900 hover:bg-amber-100">
                      <span className="min-w-0 flex-1">⚠ Possible duplicate of <b>{card.dup.name}</b> ({card.dup.why}){card.dup.more ? ` +${card.dup.more}` : ""}</span>
                      <span className="shrink-0 font-semibold text-violet-700">Merge</span></Link>
                  : <p className="mt-1.5 truncate rounded-md bg-amber-50 px-2 py-1 text-xs text-amber-900">⚠ Possible duplicate of {card.dup.name} ({card.dup.why})</p>)}
                {card.note && <p className="mt-1 line-clamp-2 text-xs text-slate-600">{card.note}</p>}
                {card.unconfirmed && <p className="mt-1"><span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-900 ring-1 ring-amber-300">⚠ Unconfirmed issued</span></p>}
                {card.late && <p className="mt-1 text-xs text-red-700">Not contacted yet</p>}
                {col.key === "booked" && (
                  <div className="mt-2 flex gap-2">
                    {card.phone && <a href={`tel:${card.phone}`} draggable={false} className="rounded-md bg-violet-50 px-2.5 py-2 text-xs font-medium text-violet-700">📞 Call</a>}
                    {canConfirm && card.appointmentId
                      ? <button type="button" disabled={pending} onClick={() => confirm(card)} className="flex-1 rounded-md bg-teal-700 px-2.5 py-2 text-xs font-medium text-white">✓ Move to Confirmed</button>
                      : <span className="flex-1 self-center text-xs text-slate-500">{card.appointmentId ? "Office confirms it" : "No upcoming appointment"}</span>}
                  </div>
                )}
                {col.key === "booked" && canConfirm && card.appointmentId && (
                  <button type="button" disabled={pending} onClick={() => setUnconf(card)}
                    className="mt-2 w-full rounded-md border border-amber-400 bg-amber-50 px-2.5 py-2 text-xs font-medium text-amber-900">⚠ Unconfirmed issued (send rep anyway)</button>
                )}
                {movable(col.key) && (
                  <div className="mt-2 flex gap-2">
                    {col.key !== "booked" && card.phone && <CallButton phone={card.phone} opportunityId={card.id} name={card.name} onOutcome={canEdit && WORKING.includes(col.key) ? onCallOutcome : undefined}
                      className="rounded-md bg-violet-700 px-2.5 py-2 text-xs font-medium text-white">📞 Call</CallButton>}
                    {col.key !== "booked" && card.phone && (col.key === "follow_up"
                      // Follow up: the text opens with a personal follow-up Onyx wrote from the notes (the setter reads it and taps Send).
                      ? <Link href={`/texts/${card.customerId}?draft=1`} prefetch={false} draggable={false} className="rounded-md bg-violet-50 px-2.5 py-2 text-xs font-medium text-violet-700">✨ Text</Link>
                      : <Link href={`/texts/${card.customerId}`} prefetch={false} draggable={false} className="rounded-md bg-violet-50 px-2.5 py-2 text-xs font-medium text-violet-700">💬 Text</Link>)}
                    {moveMenu(card, col.key)}
                  </div>
                )}
                {canEdit && WORKING.includes(col.key) && (
                  <select value="" disabled={pending} aria-label="Log a try" draggable={false} onMouseDown={(e) => e.stopPropagation()}
                    onChange={(e) => { const outcome = e.target.value; if (outcome) start(async () => { await onLogTry(card.id, outcome); }); }}
                    className="mt-2 w-full rounded-md border border-dashed border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-600">
                    <option value="">＋ Log a call or text from your own phone…</option>
                    {LOG_TRY.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                  </select>
                )}
              </article>
            ))}
            {!col.cards.length && <p className="px-2 py-6 text-center text-xs text-slate-400">Nothing here</p>}
          </div>
        </section>
      ))}
      {sendError && (
        <div role="alert" className="fixed inset-x-4 bottom-24 z-[60] mx-auto flex max-w-md items-start gap-3 rounded-xl bg-red-700 px-4 py-3 text-sm text-white shadow-lg">
          <span className="flex-1">{sendError}</span>
          <button type="button" onClick={() => setSendError(null)} aria-label="Dismiss" className="font-semibold">✕</button>
        </div>
      )}
      {send && sales && (
        <div role="dialog" aria-modal="true" aria-label={`Send ${send.name} to the Sales pipeline`}>
          <div className="fixed inset-0 z-[60] bg-slate-900/55" onClick={() => setSend(null)} />
          <div className="confirm-pop-panel space-y-3 rounded-2xl bg-white p-5 shadow-xl">
            <h3 className="text-base font-semibold text-slate-900">Send {send.name} to the Sales pipeline?</h3>
            <p className="text-sm text-slate-600">For a lead a rep is already working. It leaves the Lead pipeline and shows in the Sales pipeline, no appointment needed.{send.appointmentId ? " Their appointment stays as it is." : ""}</p>
            <label className="block text-sm font-medium text-slate-700">Sales stage
              <select value={stageKey} onChange={(e) => setStageKey(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base">
                {sales.stages.map((s) => <option key={s.key} value={s.key}>{s.name}</option>)}
              </select>
            </label>
            <label className="block text-sm font-medium text-slate-700">Sales rep
              <select value={repId} onChange={(e) => setRepId(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base">
                <option value="">No rep yet</option>
                {pickableReps(sales.reps).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                {sales.reps.some((r) => !r.sales && !r.me) && <optgroup label="Managers">{sales.reps.filter((r) => !r.sales && !r.me).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</optgroup>}
              </select>
            </label>
            {repId && <p className="text-xs text-slate-500">{sales.reps.find((r) => r.id === repId)?.me ? "The deal shows under your name." : "The rep gets a phone alert and the deal shows under their name."}</p>}
            <div className="flex gap-2 pt-1">
              <button type="button" onClick={() => setSend(null)} className="flex-1 rounded-lg border border-slate-300 px-3 py-2.5 text-sm font-medium text-slate-700">Keep it</button>
              <button type="button" onClick={doSend} disabled={!stageKey} className="flex-1 rounded-lg bg-violet-700 px-3 py-2.5 text-sm font-medium text-white">💼 Send to Sales</button>
            </div>
          </div>
        </div>
      )}
      {unconf && (
        <div role="dialog" aria-modal="true" aria-label={`Mark ${unconf.name} Unconfirmed issued`}>
          <div className="fixed inset-0 z-[60] bg-slate-900/55" onClick={() => setUnconf(null)} />
          <div className="confirm-pop-panel space-y-3 rounded-2xl bg-white p-5 shadow-xl">
            <h3 className="text-base font-semibold text-slate-900">Send a rep to {unconf.name} without a confirmation?</h3>
            <p className="text-sm text-slate-600">The customer didn&apos;t confirm, but the appointment still runs. It goes to the Sales pipeline for a rep like a confirmed one, tagged <b>⚠ Unconfirmed issued</b> so the rep knows. If the customer confirms later, the tag comes off.</p>
            <div className="flex gap-2 pt-1">
              <button type="button" onClick={() => setUnconf(null)} className="flex-1 rounded-lg border border-slate-300 px-3 py-2.5 text-sm font-medium text-slate-700">Keep it</button>
              <button type="button" onClick={issue} className="flex-1 rounded-lg bg-amber-600 px-3 py-2.5 text-sm font-medium text-white">Unconfirmed issued</button>
            </div>
          </div>
        </div>
      )}
      {ask && (
        <div role="dialog" aria-modal="true" aria-label={`Move ${ask.name} to ${colName(ask.to)}`}>
          <div className="fixed inset-0 z-[60] bg-slate-900/55" onClick={() => setAsk(null)} />
          <div className="confirm-pop-panel space-y-3 rounded-2xl bg-white p-5 shadow-xl">
            <h3 className="text-base font-semibold text-slate-900">Move {ask.name} to {colName(ask.to)}?</h3>
            <p className="text-sm text-slate-600">{askText(ask)}</p>
            {ask.to === "lost" && (
              <input autoFocus value={reason} onChange={(e) => setReason(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") go(); }}
                placeholder="Why? (price, timing, went with someone else…)" className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-base" />
            )}
            <div className="flex gap-2 pt-1">
              <button type="button" onClick={() => setAsk(null)} className="flex-1 rounded-lg border border-slate-300 px-3 py-2.5 text-sm font-medium text-slate-700">Keep it</button>
              <button type="button" onClick={go} className={`flex-1 rounded-lg px-3 py-2.5 text-sm font-medium text-white ${ask.to === "lost" ? "bg-red-700" : "bg-violet-700"}`}>Move to {colName(ask.to)}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
