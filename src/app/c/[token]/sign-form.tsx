"use client";
import { useEffect, useRef, useState } from "react";

/** Name, a signature drawn with a finger or mouse, and the agreement checkbox. */
export function SignForm({ action, token, present = false, agreement, button = "Sign contract" }: { action: (f: FormData) => void; token: string; present?: boolean;
  /** The agreement checkbox text and the button label (change orders word them differently). */
  agreement?: string; button?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [data, setData] = useState("");
  const drawing = useRef(false);

  useEffect(() => {
    const c = canvas.current!;
    const scale = window.devicePixelRatio || 1;
    c.width = c.offsetWidth * scale; c.height = c.offsetHeight * scale;
    const ctx = c.getContext("2d")!;
    ctx.scale(scale, scale); ctx.lineWidth = 2.2; ctx.lineCap = "round"; ctx.strokeStyle = "#0f172a";
  }, []);

  const point = (e: React.PointerEvent) => { const r = canvas.current!.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] as const; };
  const down = (e: React.PointerEvent) => { drawing.current = true; canvas.current!.setPointerCapture(e.pointerId); const ctx = canvas.current!.getContext("2d")!; const [x, y] = point(e); ctx.beginPath(); ctx.moveTo(x, y); };
  const move = (e: React.PointerEvent) => { if (!drawing.current) return; const ctx = canvas.current!.getContext("2d")!; const [x, y] = point(e); ctx.lineTo(x, y); ctx.stroke(); };
  const up = () => { if (!drawing.current) return; drawing.current = false; setData(canvas.current!.toDataURL("image/png")); };
  const clear = () => { const c = canvas.current!; c.getContext("2d")!.clearRect(0, 0, c.width, c.height); setData(""); };

  return (
    <form action={action} className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
      <input type="hidden" name="token" value={token} />
      {present && <input type="hidden" name="present" value="1" />}
      <input type="hidden" name="signature" value={data} />
      <label className="block text-sm font-medium">Your full name<input name="name" required autoComplete="name" className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2" /></label>
      <div>
        <div className="flex justify-between text-sm font-medium"><span>Sign below</span><button type="button" onClick={clear} className="text-violet-700">Clear</button></div>
        <canvas ref={canvas} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerLeave={up}
          className="mt-1 h-40 w-full touch-none rounded-md border border-dashed border-slate-400 bg-slate-50" aria-label="Signature pad" />
      </div>
      <label className="flex gap-2 text-sm"><input type="checkbox" name="agree" required className="mt-1" />
        <span>{agreement ?? "I have read this contract and agree to its scope, price and terms. I understand my typed name and drawn signature are my electronic signature."}</span></label>
      <button disabled={!data} className="w-full sm:w-auto rounded-md bg-violet-700 text-white px-6 py-2.5 font-medium disabled:opacity-40">{button}</button>
      {!data && <p className="text-xs text-slate-500">Draw your signature in the box to enable signing.</p>}
    </form>
  );
}
