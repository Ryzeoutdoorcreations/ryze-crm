"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { endRoleplayAction, sayAction } from "@/app/(app)/academy/roleplay/actions";

type Turn = { role: "rep" | "customer"; text: string };

/** The practice appointment chat. Tip: the keyboard's mic button lets reps talk instead of type. */
export function RoleplayChat({ id, initial, ended, mine }: { id: string; initial: Turn[]; ended: boolean; mine: boolean }) {
  const [turns, setTurns] = useState<Turn[]>(initial);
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
    setTurns((x) => [...x, { role: "rep", text: t }]);
    start(async () => {
      const r = await sayAction(id, t);
      if ("error" in r) { setErr(r.error ?? "Try again."); setTurns((x) => x.slice(0, -1)); setText(t); }
      else setTurns((x) => [...x, { role: "customer", text: r.reply }]);
    });
  };
  const finish = () => startEnd(async () => { const r = await endRoleplayAction(id); if ("error" in r && r.error) setErr(r.error); else router.refresh(); });

  return (
    <div className="space-y-3">
      <div className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50 p-3">
        {turns.map((t, i) => (
          <div key={i} className={`flex ${t.role === "rep" ? "justify-end" : "justify-start"}`}>
            <p className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-3.5 py-2.5 text-[15px] ${t.role === "rep" ? "rounded-br-md bg-violet-700 text-white" : "rounded-bl-md bg-white text-slate-800 shadow-sm"}`}>
              {t.role === "customer" && <span className="mb-0.5 block text-[11px] font-semibold uppercase tracking-wide text-slate-400">Homeowner</span>}{t.text}
            </p>
          </div>
        ))}
        {busy && <p className="w-16 rounded-2xl bg-white px-3.5 py-2.5 text-slate-400 shadow-sm">…</p>}
        <div ref={end} />
      </div>
      {err && <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-800">{err}</p>}
      {!ended && mine && (
        <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-10 space-y-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-lg">
          <div className="flex gap-2">
            <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} placeholder="What do you say? (tap the mic on your keyboard to talk)"
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
              className="min-w-0 flex-1 resize-none rounded-xl border border-slate-300 px-3 py-2 text-[15px]" />
            <button onClick={send} disabled={busy || !text.trim()} className="shrink-0 rounded-xl bg-violet-700 px-4 font-semibold text-white disabled:opacity-50">Send</button>
          </div>
          <button onClick={finish} disabled={ending || busy} className="w-full rounded-xl border border-violet-300 py-2.5 text-sm font-semibold text-violet-800 disabled:opacity-50">{ending ? "Coaching…" : "End & get coached"}</button>
        </div>
      )}
    </div>
  );
}
