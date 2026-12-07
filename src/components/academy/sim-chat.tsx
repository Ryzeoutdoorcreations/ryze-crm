"use client";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { endSimAction, simSayAction, simStatusAction } from "@/app/(app)/academy/sim/actions";
import { VoiceModeScreen, unlockVoiceModeAudio, type VoiceAsk } from "@/components/voice-mode";
import { hasNativeVoiceMode } from "@/lib/native-app";

type Turn = { role: "rep" | "customer" | "mod"; to?: "customer" | "mod"; text: string };

/**
 * The simulation conversation. "Talking to" switches between the homeowner and a simulated MOD call (a separate
 * manager role; the homeowner never plays the manager). End & get scored runs the evaluation.
 * 🎙 Talk (David 2026-12-06): the same hands-free voice mode as Onyx. The rep talks out loud; the homeowner and the
 * MOD answer out loud, each in their own voice. Every spoken turn lands in the transcript, so scoring is the same.
 */
export function SimChat({ id, initial, ended, mine, naturalVoice = false, scoringNow = false, situational = false }: { id: string; initial: Turn[]; ended: boolean; mine: boolean; naturalVoice?: boolean; scoringNow?: boolean; situational?: boolean }) {
  // Culture & Onboarding situations: Onyx plays the other person, and there is no homeowner or MOD call.
  const other = situational ? "🎭 Onyx (scenario)" : "🏠 Homeowner (fictional)";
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
  // ───────── Voice ─────────
  const [voice, setVoice] = useState(false);
  const toRef = useRef(to); toRef.current = to;
  const voiceAsk = useCallback<VoiceAsk>(async (said) => {
    const target = toRef.current;
    setErr("");
    setTurns((x) => [...x, { role: "rep", to: target, text: said }]);
    const r = await simSayAction(id, said, target);
    if ("error" in r) {
      setTurns((x) => x.slice(0, -1));
      return { text: r.error ?? "That didn't go through. Try again.", error: true };
    }
    const mod = r.from === "mod";
    setTurns((x) => [...x, { role: mod ? "mod" : "customer", text: r.reply }]);
    return { text: r.reply, persona: mod ? "mod" : "homeowner", speaker: mod ? "📞 MOD (simulated)" : other };
  }, [id, other]);
  const noop = useCallback(() => {}, []);
  const openVoice = () => {
    // The app's native voice mode plays the voices itself; page audio here would interrupt its microphone.
    if (!hasNativeVoiceMode()) unlockVoiceModeAudio(naturalVoice);
    setVoice(true);
  };
  const last = turns[turns.length - 1];
  const intro = last && last.role !== "rep"
    ? { text: last.text, persona: last.role === "mod" ? "mod" as const : "homeowner" as const, speaker: last.role === "mod" ? "📞 MOD (simulated)" : other }
    : undefined;

  // Scoring runs in the background (it can take up to a minute); check back every few seconds.
  const [scoring, setScoring] = useState(scoringNow);
  useEffect(() => {
    if (!scoring) return;
    let stop = false;
    const tick = async () => {
      if (stop) return;
      const r = await simStatusAction(id).catch(() => ({ state: "scoring" as const, error: undefined }));
      if (stop) return;
      if (r.state === "done") { router.refresh(); return; }
      if (r.state === "error") { setScoring(false); setErr(r.error ?? "Try again."); return; }
      setTimeout(tick, 3000);
    };
    const t = setTimeout(tick, 3000);
    return () => { stop = true; clearTimeout(t); };
  }, [scoring, id, router]);
  const finish = () => startEnd(async () => {
    setErr("");
    const r = await endSimAction(id);
    if ("error" in r && r.error) setErr(r.error);
    else if ("scoring" in r && r.scoring) setScoring(true);
    else router.refresh();
  });

  return (
    <div className="space-y-3">
      <div className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50 p-3">
        {turns.map((t, i) => (
          <div key={i} className={`flex ${t.role === "rep" ? "justify-end" : "justify-start"}`}>
            <p className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-3.5 py-2.5 text-[15px] ${t.role === "rep" ? (t.to === "mod" ? "rounded-br-md bg-amber-600 text-white" : "rounded-br-md bg-violet-700 text-white")
              : t.role === "mod" ? "rounded-bl-md border border-amber-300 bg-amber-50 text-amber-950" : "rounded-bl-md bg-white text-slate-800 shadow-sm"}`}>
              {t.role !== "rep" && <span className={`mb-0.5 block text-[11px] font-semibold uppercase tracking-wide ${t.role === "mod" ? "text-amber-700" : "text-slate-400"}`}>{t.role === "mod" ? "📞 MOD (simulated)" : situational ? "Onyx (scenario)" : "Homeowner (fictional)"}</span>}
              {t.role === "rep" && t.to === "mod" && <span className="mb-0.5 block text-[11px] font-semibold uppercase tracking-wide text-amber-100">You → MOD</span>}
              {t.text}
            </p>
          </div>
        ))}
        {busy && <p className="w-16 rounded-2xl bg-white px-3.5 py-2.5 text-slate-400 shadow-sm">…</p>}
        <div ref={end} />
      </div>
      {err && <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-800">{err}</p>}
      {!ended && mine && scoring && (
        <div className="rounded-2xl border border-violet-200 bg-violet-50 p-4 text-center text-violet-900" role="status">
          <p className="font-semibold">Scoring your simulation…</p>
          <p className="mt-1 text-sm">Onyx is checking every part of the conversation against the rubric. This usually takes under a minute; you can leave this page and come back.</p>
        </div>
      )}
      {!ended && mine && !scoring && (
        <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-10 space-y-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-lg">
          {!situational && <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 text-sm font-semibold" role="tablist" aria-label="Talking to">
            <button type="button" role="tab" aria-selected={to === "customer"} onClick={() => setTo("customer")} className={`rounded-lg py-2 ${to === "customer" ? "bg-white text-violet-800 shadow-sm" : "text-slate-600"}`}>🏠 Homeowner</button>
            <button type="button" role="tab" aria-selected={to === "mod"} onClick={() => setTo("mod")} className={`rounded-lg py-2 ${to === "mod" ? "bg-white text-amber-800 shadow-sm" : "text-slate-600"}`}>📞 Call MOD (simulated)</button>
          </div>}
          <div className="flex gap-2">
            <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} placeholder={situational ? "What would you say or do next, and why?" : to === "mod" ? "Brief the MOD: scope, price, objection, intent…" : "What do you say to the homeowner?"}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
              className="min-w-0 flex-1 resize-none rounded-xl border border-slate-300 px-3 py-2 text-[15px]" aria-label="Your message" />
            <button onClick={send} disabled={busy || !text.trim()} className={`shrink-0 rounded-xl px-4 font-semibold text-white disabled:opacity-50 ${to === "mod" ? "bg-amber-600" : "bg-violet-700"}`}>Send</button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={openVoice} disabled={busy || ending} className="rounded-xl bg-slate-900 py-2.5 text-sm font-semibold text-white disabled:opacity-50">🎙 Talk out loud</button>
            <button onClick={finish} disabled={ending || busy} className="rounded-xl border border-violet-300 py-2.5 text-sm font-semibold text-violet-800 disabled:opacity-50">{ending ? "Ending…" : "End & get scored"}</button>
          </div>
        </div>
      )}
      {voice && (
        <VoiceModeScreen ask={voiceAsk} stopAnswer={noop} naturalVoice={naturalVoice} badge="Onyx Simulator" intro={intro} onClose={() => setVoice(false)}>
          {!situational && <div className="mx-auto grid max-w-sm grid-cols-2 gap-1 rounded-xl bg-white/10 p-1 text-sm font-semibold" role="tablist" aria-label="Talking to">
            <button type="button" role="tab" aria-selected={to === "customer"} onClick={() => setTo("customer")} className={`rounded-lg py-2 ${to === "customer" ? "bg-white text-violet-800" : "text-white/70"}`}>🏠 Homeowner</button>
            <button type="button" role="tab" aria-selected={to === "mod"} onClick={() => setTo("mod")} className={`rounded-lg py-2 ${to === "mod" ? "bg-amber-400 text-amber-950" : "text-white/70"}`}>📞 Call MOD</button>
          </div>}
          <button type="button" onClick={() => { setVoice(false); finish(); }} disabled={ending} className="mt-3 text-sm font-semibold text-white/70 underline underline-offset-4">End &amp; get scored</button>
        </VoiceModeScreen>
      )}
    </div>
  );
}
