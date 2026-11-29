"use client";
import { useEffect, useRef, useState } from "react";

/** A message that is only a GIPHY link shows as the GIF itself. */
export const GIF_RE = /^https:\/\/(media\d*|i)\.giphy\.com\/\S+\.(gif|webp)$/i;
export const isGif = (body: string) => GIF_RE.test(body.trim());

type Gif = { id: string; title: string; preview: string; url: string; w: number; h: number };

/** Search GIPHY and tap a GIF to send it. */
export function GifPicker({ onPick, onClose }: { onPick: (url: string) => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const [gifs, setGifs] = useState<Gif[]>([]);
  const [state, setState] = useState<"loading" | "ok" | "setup" | "error">("loading");
  const [err, setErr] = useState("");
  const seq = useRef(0);
  useEffect(() => {
    const n = ++seq.current;
    const t = setTimeout(async () => {
      try {
        const r = await fetch(`/api/messages/gifs?q=${encodeURIComponent(q.trim())}`);
        const j = await r.json();
        if (n !== seq.current) return;
        if (j.setup) return setState("setup");
        if (j.error) { setErr(j.error); return setState("error"); }
        setGifs(j.gifs); setState("ok");
      } catch { if (n === seq.current) { setErr("Couldn't reach GIF search."); setState("error"); } }
    }, q ? 350 : 0);
    return () => clearTimeout(t);
  }, [q]);
  return (
    <div className="border-t border-slate-200 bg-white">
      <div className="flex items-center gap-2 px-2 pt-2 md:px-4">
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search GIFs" enterKeyHint="search"
          className="min-w-0 flex-1 rounded-full border border-slate-300 px-4 py-2 text-base focus:border-violet-500 focus:outline-none" />
        <button type="button" onClick={onClose} className="rounded-full border border-slate-300 px-3 py-2 text-sm text-slate-600">Close</button>
      </div>
      <div className="h-64 overflow-y-auto overscroll-contain p-2 md:px-4">
        {state === "setup" && <p className="p-4 text-center text-sm text-slate-500">GIF search needs a free GIPHY key. An owner adds it in Netlify as <b>GIPHY_API_KEY</b>.</p>}
        {state === "error" && <p className="p-4 text-center text-sm text-red-600">{err}</p>}
        {state === "loading" && <p className="p-4 text-center text-sm text-slate-400">Loading GIFs…</p>}
        {state === "ok" && !gifs.length && <p className="p-4 text-center text-sm text-slate-500">No GIFs found.</p>}
        <div className="columns-2 gap-2 sm:columns-3 lg:columns-4">
          {gifs.map((g) => (
            <button key={g.id} type="button" onClick={() => onPick(g.url)} className="mb-2 block w-full overflow-hidden rounded-xl bg-slate-100" title={g.title}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={g.preview} alt={g.title || "GIF"} loading="lazy" className="w-full" style={{ aspectRatio: `${g.w} / ${g.h}` }} />
            </button>
          ))}
        </div>
      </div>
      <div className="px-3 pb-1 text-right text-[10px] font-semibold uppercase tracking-wide text-slate-400">Powered by GIPHY</div>
    </div>
  );
}
