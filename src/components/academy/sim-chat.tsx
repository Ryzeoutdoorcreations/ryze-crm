"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { endSimAction, simSayAction } from "@/app/(app)/academy/sim/actions";

type Turn = { role: "rep" | "customer" | "mod"; to?: "customer" | "mod"; text: string };

/**
 * The simulation conversation. "Talking to" switches between the homeowner and a simulated MOD call (a separate
 * manager role; the homeowner never plays the manager). End & get scored runs the evaluation.
 */
export function SimChat({ id, initial, ended, mine }: { id: string; initial: Turn[]; ended: boolean; mine: boolean }) {
  const [turns, setTurns] = useState<Turn[]>(initial);
  const [to, setTo] = useState<"customer" | "mod">(() => ([...initial].reverse().find((t) => t.role === "rep")?.to === "mod" ? "mod" : "customer"));
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  const [busy, start] = useTransition();
  const [ending, startEnd] = useTransition();
  const end = useRef<HTMLDivElement>(null);
  const router = useRouter();
  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [turns.length, busy]);

  const send = () => {
    const t = text.trim();
    if (!t || busy) return;
    setText(""); setErr("");
    setTurns((x) => [...x, { role: "rep", to, text: t }]);
    start(async () => {
      const r = await simSayAction(id, t, to);
      if ("error" in r) { setErr(r.error ?? "Try again."); setTurns((x) => x.slice(0, -1)); setText(t); }
      else setTurns((x) => [...x, { role: r.from === "mod" ? "mod" : "customer", text: r.reply }]);
    });
  };
  const finish = () => startEnd(async () => { const r = await endSimAction(id); if ("error" in r && r.error) setErr(r.error); else router.refresh(); });

  return (
    <div className="space-y-3">
      <div className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50 p-3">
        {turns.map((t, i) => (
          <div key={i} className={`flex ${t.role === "rep" ? "justify-end" : "justify-start"}`}>
            <p className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-3.5 py-2.5 text-[15px] ${t.role === "rep" ? (t.to === "mod" ? "rounded-br-md bg-amber-600 text-white" : "rounded-br-md bg-violet-700 text-white")
              : t.role === "mod" ? "rounded-bl-md border border-amber-300 bg-amber-50 text-amber-950" : "rounded-bl-md bg-white text-slate-800 shadow-sm"}`}>
              {t.role !== "rep" && <span className={`mb-0.5 block text-[11px] font-semibold uppercase tracking-wide ${t.role === "mod" ? "text-amber-700" : "text-slate-400"}`}>{t.role === "mod" ? "📞 MOD (simulated)" : "Homeowner (fictional)"}</span>}
              {t.role === "rep" && t.to === "mod" && <span className="mb-0.5 block text-[11px] font-semibold uppercase tracking-wide text-amber-100">You → MOD</span>}
              {t.text}
            </p>
          </div>
        ))}
        {busy && <p className="w-16 rounded-2xl bg-white px-3.5 py-2.5 text-slate-400 shadow-sm">…</p>}
        <div ref={end} />
      </div>
      {err && <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-800">{err}</p>}
      {!ended && mine && (
        <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-10 space-y-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-lg">
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 text-sm font-semibold" role="tablist" aria-label="Talking to">
            <button type="button" role="tab" aria-selected={to === "customer"} onClick={() => setTo("customer")} className={`rounded-lg py-2 ${to === "customer" ? "bg-white text-violet-800 shadow-sm" : "text-slate-600"}`}>🏠 Homeowner</button>
            <button type="button" role="tab" aria-selected={to === "mod"} onClick={() => setTo("mod")} className={`rounded-lg py-2 ${to === "mod" ? "bg-white text-amber-800 shadow-sm" : "text-slate-600"}`}>📞 Call MOD (simulated)</button>
          </div>
          <div className="flex gap-2">
            <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} placeholder={to === "mod" ? "Brief the MOD: scope, price, objection, intent…" : "What do you say to the homeowner?"}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
              className="min-w-0 flex-1 resize-none rounded-xl border border-slate-300 px-3 py-2 text-[15px]" aria-label="Your message" />
            <button onClick={send} disabled={busy || !text.trim()} className={`shrink-0 rounded-xl px-4 font-semibold text-white disabled:opacity-50 ${to === "mod" ? "bg-amber-600" : "bg-violet-700"}`}>Send</button>
          </div>
          <button onClick={finish} disabled={ending || busy} className="w-full rounded-xl border border-violet-300 py-2.5 text-sm font-semibold text-violet-800 disabled:opacity-50">{ending ? "Scoring…" : "End & get scored"}</button>
        </div>
      )}
    </div>
  );
}
