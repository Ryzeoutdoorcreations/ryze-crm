"use client";
import { useCallback, useEffect, useRef, useState } from "react";

export type DeckSlide = { id: string; title: string; lines: string[]; imageUrl: string | null };

/** Full-screen slides for the in-home presentation: tap the sides, swipe, or use the arrow keys. Ends on the proposal. */
export function Deck({ slides, proposalUrl, customerFirst }: { slides: DeckSlide[]; proposalUrl: string; customerFirst: string }) {
  const all: DeckSlide[] = [...slides, { id: "end", title: `Your custom design, ${customerFirst}`, lines: ["Let's walk through your project and pricing together."], imageUrl: null }];
  const [i, setI] = useState(0);
  const go = useCallback((d: number) => setI((x) => Math.max(0, Math.min(all.length - 1, x + d))), [all.length]);
  const startX = useRef<number | null>(null);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (["ArrowRight", " ", "PageDown"].includes(e.key)) go(1); if (["ArrowLeft", "PageUp"].includes(e.key)) go(-1); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [go]);
  const last = i === all.length - 1;
  return (
    <main className="fixed inset-0 select-none overflow-hidden bg-black text-white"
      onPointerDown={(e) => { startX.current = e.clientX; }}
      onPointerUp={(e) => { if (startX.current === null) return; const dx = e.clientX - startX.current; startX.current = null; if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1); }}>
      {all.map((x, k) => (
        <section key={x.id} aria-hidden={k !== i} className={`absolute inset-0 transition-opacity duration-500 ${k === i ? "opacity-100" : "pointer-events-none opacity-0"}`}>
          {x.imageUrl ? <img src={x.imageUrl} alt="" className="absolute inset-0 h-full w-full object-cover" draggable={false} />
            : <div className="absolute inset-0 bg-[linear-gradient(120deg,#0b0b14,#3b0f7a_45%,#c2187a_80%,#22d3ee)]" />}
          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-black/10" />
          <img src="/ryze-logo.png" alt="Ryze" className="absolute left-5 top-5 h-14 w-14 rounded-xl bg-black object-contain ring-2 ring-white/70 sm:left-8 sm:top-8 sm:h-20 sm:w-20" draggable={false} />
          <div className="absolute inset-x-0 bottom-0 mx-auto max-w-5xl px-6 pb-28 sm:px-12 sm:pb-32">
            <h1 className="text-3xl font-bold leading-tight sm:text-6xl">{x.title}</h1>
            {x.lines.length > 0 && (
              <ul className="mt-5 space-y-2 text-lg text-white/90 sm:text-2xl">
                {x.lines.map((l, n) => <li key={n} className="flex gap-3">{x.lines.length > 1 && <span className="text-[#22d3ee]">●</span>}<span>{l}</span></li>)}
              </ul>
            )}
          </div>
        </section>
      ))}
      <div className="absolute inset-x-0 bottom-0 flex items-center gap-3 px-5 pb-6 sm:px-8">
        <button type="button" onClick={() => go(-1)} disabled={i === 0} className="grid h-12 w-12 place-items-center rounded-full bg-white/15 text-2xl backdrop-blur disabled:opacity-30" aria-label="Previous">‹</button>
        <div className="flex flex-1 justify-center gap-1.5">{all.map((x, k) => <button key={x.id} type="button" onClick={() => setI(k)} aria-label={`Slide ${k + 1}`} className={`h-2 rounded-full transition-all ${k === i ? "w-8 bg-white" : "w-2 bg-white/40"}`} />)}</div>
        {last ? <a href={proposalUrl} className="rounded-full bg-white px-6 py-3 font-semibold text-slate-900">See your proposal →</a>
          : <button type="button" onClick={() => go(1)} className="grid h-12 w-12 place-items-center rounded-full bg-white text-2xl text-slate-900" aria-label="Next">›</button>}
      </div>
      {!last && <a href={proposalUrl} className="absolute right-5 top-6 rounded-full bg-black/40 px-4 py-2 text-sm text-white/90 backdrop-blur sm:right-8 sm:top-9">Skip to proposal</a>}
    </main>
  );
}
