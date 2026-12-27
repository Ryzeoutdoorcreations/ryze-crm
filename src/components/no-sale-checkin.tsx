"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LIKELIHOOD, OBJECTIONS } from "@/lib/qualify";
import { NO_SALE_MOD } from "@/lib/no-sale-mod";
import { debriefQuotesAction, saveCheckinAction } from "@/app/(app)/leads/qualify-actions";
import type { DebriefQuote } from "@/lib/quote-send";
import { ModCallFields, type ModPerson } from "./mod-call";

const pill = (on: boolean) => `rounded-full border px-3.5 py-2 text-sm transition ${on ? "border-violet-700 bg-violet-700 text-white" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`;
const q = "text-sm font-medium text-slate-800";

/**
 * "How did it go?" after a sales appointment ran (David, 2026-12-05). Sold just closes the card;
 * No sale with a draft quote sends it to the customer on Save, or the rep says why not (David 2026-12-27).
 * No sale asks: both decision makers there, the objection, follow-up scheduled (with date), price quoted, how likely.
 */
export function NoSaleCheckin({ appointmentId, title, when, price, tomorrow, onDone, plain, modPeople }: { appointmentId: string; title: string; when: string; price?: number | null; tomorrow: string;
  /** Sold asks "closed with a MOD call?" and who took it (David 2026-12-16). */ modPeople?: ModPerson[];
  /** The pop-up shows its own "saved" screen instead of the card's. */ onDone?: (message: string) => void; /** No card border (inside the pop-up). */ plain?: boolean }) {
  const router = useRouter();
  const [mode, setMode] = useState<"ask" | "no_sale" | "sold">("ask");
  const [mod, setMod] = useState<boolean | null>(null);
  const [modBy, setModBy] = useState("");
  const [dm, setDm] = useState<boolean | null>(null);
  const [objection, setObjection] = useState("");
  const [note, setNote] = useState("");
  const [follow, setFollow] = useState<boolean | null>(null);
  const [day, setDay] = useState(tomorrow);
  const [time, setTime] = useState("");
  const [quoted, setQuoted] = useState(price ? String(Math.round(price)) : "");
  const [likely, setLikely] = useState<number | null>(null);
  const [nsMod, setNsMod] = useState<keyof typeof NO_SALE_MOD | "">("");
  const [nsModBy, setNsModBy] = useState("");
  const [nsModNote, setNsModNote] = useState("");
  /** Draft quotes to send with this debrief; null while they load. */
  const [quotes, setQuotes] = useState<DebriefQuote[] | null>(null);
  const [quoteId, setQuoteId] = useState("");
  const [hold, setHold] = useState(false);
  const [holdWhy, setHoldWhy] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [pending, start] = useTransition();

  const loadQuotes = async () => {
    const list = await debriefQuotesAction(appointmentId).catch(() => null);
    setQuotes(list ?? []);
    setQuoteId((id) => (list?.some((x) => x.id === id) ? id : list?.[0]?.id ?? ""));
  };
  const quote = quotes?.find((x) => x.id === quoteId) ?? null;
  const holding = hold || !!quote?.block;

  const send = (outcome: "sold" | "no_sale") => start(async () => {
    setError("");
    const amount = Number(quoted.replace(/[$,\s]/g, ""));
    if (outcome === "sold" && modPeople) {
      if (mod === null) { setError("Did you close it with a MOD call?"); return; }
      if (mod && !modBy) { setError("Who took the MOD call?"); return; }
    }
    if (outcome === "no_sale") {
      if (!nsMod) { setError("Did you call the MOD before leaving?"); return; }
      if (nsMod !== "none" && !nsModBy) { setError("Who did you call?"); return; }
      if (nsMod === "none" && !nsModNote.trim()) { setError("Say why there was no MOD call."); return; }
      if (quote && holding && !holdWhy.trim()) { setError("Say why the quote isn't going out yet."); return; }
    }
    const r = await saveCheckinAction(appointmentId, outcome === "sold" ? { outcome, ...(modPeople ? { modCall: mod, modCallById: mod ? modBy : null } : {}) } : {
      outcome, decisionMakers: dm, objection: objection || null, objectionNote: note || null,
      followUpDay: follow === null ? undefined : follow ? day : null, followUpTime: follow ? time || null : null,
      priceQuoted: amount > 0 ? amount : null, likelihood: likely,
      noSaleMod: nsMod ? { result: nsMod, byId: nsMod === "none" ? null : nsModBy, note: nsModNote.trim() || null } : null },
      outcome === "no_sale" && quote ? { quoteId: quote.id, send: !holding, reason: holding ? holdWhy.trim() : null } : null);
    if ("error" in r) { setError(r.error); if (r.quotes) await loadQuotes(); return; }
    const message = outcome === "sold" ? "🎉 Nice work! Marked as sold."
      : `${follow ? "Saved. The follow-up is on your to-dos." : "Saved. Thanks!"}${r.quote ? ` ${r.quote.ok ? "" : "⚠ "}${r.quote.message}` : ""}`;
    if (onDone) onDone(message); else setDone(message);
    router.refresh();
  });

  if (done) return <div className="rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-900">{done}</div>;
  return (
    <div data-tour="no-sale-checkin" className={plain ? "space-y-4" : "space-y-4 rounded-xl border-2 border-amber-300 bg-amber-50 p-4"}>
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">Appointment check-in</p>
        <p className="font-semibold text-slate-900">{title}: how did it go?</p>
        <p className="text-sm text-slate-600">{when}</p>
      </div>
      {mode === "ask" ? (
        <div className="grid grid-cols-2 gap-2">
          <button type="button" disabled={pending} onClick={() => (modPeople ? setMode("sold") : send("sold"))} className="rounded-lg bg-green-600 px-3 py-3 text-base font-semibold text-white disabled:opacity-60">✅ Sold</button>
          <button type="button" disabled={pending} onClick={() => { setMode("no_sale"); void loadQuotes(); }} className="rounded-lg bg-slate-800 px-3 py-3 text-base font-semibold text-white disabled:opacity-60">No sale</button>
        </div>
      ) : mode === "sold" ? (
        <div className="space-y-4">
          <p className="rounded-lg bg-green-50 px-3 py-2 text-sm font-medium text-green-900">🎉 Sold! One more question.</p>
          <ModCallFields people={modPeople ?? []} used={mod} byId={modBy} onUsed={(v) => { setMod(v); setError(""); }} onBy={(id) => { setModBy(id); setError(""); }} />
          {error && <p className="text-sm text-red-700">{error}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={pending} onClick={() => send("sold")} className="rounded-lg bg-green-600 px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-60">{pending ? "Saving…" : "Save sale"}</button>
            <button type="button" disabled={pending} onClick={() => { setMode("ask"); setError(""); }} className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm text-slate-700">Back</button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div><p className={q}>Were both decision makers there?</p>
            <div className="mt-1.5 flex gap-2">
              <button type="button" onClick={() => setDm(true)} className={pill(dm === true)}>Yes</button>
              <button type="button" onClick={() => setDm(false)} className={pill(dm === false)}>No</button></div></div>
          <div><p className={q}>What was the objection?</p>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {Object.entries(OBJECTIONS).map(([k, v]) => <button key={k} type="button" onClick={() => setObjection(k)} className={pill(objection === k)}>{v}</button>)}</div>
            <input value={note} onChange={(e) => setNote(e.target.value)} placeholder={objection === "other" ? "What was it?" : "Details (optional)"}
              className="mt-2 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm" /></div>
          <div><p className={q}>Did you call the MOD before leaving?</p>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {Object.entries(NO_SALE_MOD).map(([k, v]) => <button key={k} type="button" onClick={() => { setNsMod(k as keyof typeof NO_SALE_MOD); setError(""); }} className={pill(nsMod === k)}>{v}</button>)}</div>
            {nsMod && nsMod !== "none" && <div className="mt-2"><p className="text-xs text-slate-600">{nsMod === "answered" ? "Who did you talk to?" : "Who did you call first?"}</p>
              <div className="mt-1 flex flex-wrap gap-2">
                {(modPeople ?? []).map((x) => <button key={x.id} type="button" onClick={() => setNsModBy(x.id)} className={pill(nsModBy === x.id)}>{x.name}</button>)}
                {!(modPeople ?? []).length && <p className="text-sm text-slate-500">No MOD managers yet. An Owner or Admin can pick them in Settings › Users.</p>}</div></div>}
            {nsMod === "none" && <input value={nsModNote} onChange={(e) => setNsModNote(e.target.value)} placeholder="Why not? (required)"
              className="mt-2 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm" />}</div>
          <div><p className={q}>Do you have a follow-up scheduled?</p>
            <div className="mt-1.5 flex gap-2">
              <button type="button" onClick={() => setFollow(true)} className={pill(follow === true)}>Yes</button>
              <button type="button" onClick={() => setFollow(false)} className={pill(follow === false)}>No</button></div>
            {follow && <div className="mt-2 flex flex-wrap gap-2">
              <label className="text-xs text-slate-600">Date<input type="date" value={day} onChange={(e) => setDay(e.target.value)} className="block rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm" /></label>
              <label className="text-xs text-slate-600">Time (optional)<input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="block rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm" /></label>
            </div>}</div>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className={`${q} block`}>Price quoted
              <span className="relative mt-1.5 block"><span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-slate-400">$</span>
                <input value={quoted} onChange={(e) => setQuoted(e.target.value)} inputMode="numeric" placeholder="0" className="w-full rounded-md border border-slate-300 bg-white py-2 pl-6 pr-3 text-sm font-normal" /></span></label>
            <div><p className={q}>How likely is it to still close?</p>
              <div className="mt-1.5 flex gap-1.5">
                {Object.entries(LIKELIHOOD).map(([k, v]) => <button key={k} type="button" title={v} aria-label={`${k}: ${v}`} onClick={() => setLikely(Number(k))} className={`${pill(likely === Number(k))} w-10 px-0`}>{k}</button>)}</div>
              <p className="mt-1 text-xs text-slate-500">{likely ? LIKELIHOOD[likely as keyof typeof LIKELIHOOD] : "1 = not happening, 5 = very likely"}</p></div>
          </div>
          {quote && (
            <div data-testid="debrief-quote" className="space-y-3 rounded-xl border border-violet-200 bg-violet-50 p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className={q}>{quote.block ? "This quote can't go out yet" : holding ? "The quote stays a draft" : "Saving sends this quote to the customer"}</p>
                  <p className="text-sm text-slate-700">Quote #{quote.number} · <b>${quote.total.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</b></p>
                  {quote.title && <p className="truncate text-xs text-slate-500">{quote.title}</p>}
                </div>
                <Link href={`/quotes/${quote.id}`} className="shrink-0 py-1 text-sm font-medium text-violet-700 underline">Open quote</Link>
              </div>
              {quotes!.length > 1 && <div><p className="text-xs text-slate-600">There is more than one draft. Which one?</p>
                <div className="mt-1 flex flex-wrap gap-2">{quotes!.map((x) => <button key={x.id} type="button" onClick={() => { setQuoteId(x.id); setError(""); }} className={pill(x.id === quoteId)}>#{x.number} · ${Math.round(x.total).toLocaleString("en-US")}</button>)}</div></div>}
              {quote.block ? <p className="text-sm text-amber-800">{quote.block}</p> : (
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => { setHold(false); setError(""); }} className={pill(!hold)}>Send by {quote.by}</button>
                  <button type="button" onClick={() => { setHold(true); setError(""); }} className={pill(hold)}>Don&apos;t send yet</button>
                </div>)}
              {holding && <input value={holdWhy} onChange={(e) => setHoldWhy(e.target.value)} aria-label="Why the quote isn't going out yet" placeholder="Why isn't it going out yet? (required)"
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm" />}
            </div>
          )}
          {error && <p className="text-sm text-red-700">{error}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={pending || !quotes} onClick={() => send("no_sale")} className="rounded-lg bg-violet-700 px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-60">{pending ? "Saving…" : quote && !holding ? "Save and send quote" : "Save"}</button>
            <button type="button" disabled={pending} onClick={() => { setMode("ask"); setError(""); }} className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm text-slate-700">Back</button>
          </div>
        </div>
      )}
      {mode === "ask" && error && <p className="text-sm text-red-700">{error}</p>}
    </div>
  );
}
