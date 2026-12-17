"use client";
/**
 * "Report a bug" (David 2026-12-07). Open it from anywhere with
 *   window.dispatchEvent(new CustomEvent("ryze:report-bug", { detail: { note?: string } }))
 * (the More sheet's 🐞 button and the "This screen didn't load" page do). It takes a screenshot of the screen first,
 * then opens a sheet to write what went wrong, draw on the screenshot or swap in a photo, and send.
 *
 * While the app runs, this also keeps the last few errors (console errors, crashes, failed requests) and the screens
 * visited, so the report says what the phone was doing. Nothing leaves the phone unless a report is sent.
 */
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Capacitor } from "@capacitor/core";

type Log = { at: string; kind: string; text: string };
type Stroke = { color: string; width: number; pts: [number, number][] };

const LOGS: Log[] = [];
const PATHS: string[] = [];
const MAX_LOGS = 40;
const push = (kind: string, text: string) => {
  const t = text.replace(/\s+/g, " ").trim().slice(0, 600);
  if (!t) return;
  const last = LOGS.at(-1);
  if (last && last.text === t && last.kind === kind) return;
  LOGS.push({ at: new Date().toISOString().slice(11, 19), kind, text: t });
  if (LOGS.length > MAX_LOGS) LOGS.splice(0, LOGS.length - MAX_LOGS);
};
const str = (v: unknown): string => {
  if (v instanceof Error) return `${v.name}: ${v.message}${v.stack ? ` | ${v.stack.split("\n").slice(1, 4).map((l) => l.trim()).join(" | ")}` : ""}`;
  if (typeof v === "string") return v;
  try { return JSON.stringify(v); } catch { return String(v); }
};

let installed = false;
function installCapture() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  const origError = console.error.bind(console);
  console.error = (...args: unknown[]) => { try { push("console", args.map(str).join(" ")); } catch { /* never break logging */ } origError(...args); };
  window.addEventListener("error", (e) => push("crash", e.error ? str(e.error) : `${e.message} (${e.filename}:${e.lineno})`));
  window.addEventListener("unhandledrejection", (e) => push("promise", str(e.reason)));
  const origFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const method = init?.method ?? (input instanceof Request ? input.method : "GET");
    try {
      const r = await origFetch(input, init);
      if (r.status >= 500 || (r.status >= 400 && r.status !== 401 && r.status !== 404 && url.includes("/api/"))) push("request", `${method} ${url.replace(location.origin, "")} → ${r.status}`);
      return r;
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) push("request", `${method} ${url.replace(location.origin, "")} failed: ${str(e)}`);
      throw e;
    }
  };
}

/** A picture of what's on screen right now (the visible part of the page), or null if the phone can't make one. */
async function captureScreen(): Promise<string | null> {
  try {
    const { domToCanvas } = await import("modern-screenshot");
    const w = window.innerWidth, h = window.innerHeight, y = window.scrollY;
    const scale = Math.min(window.devicePixelRatio || 1, 2, 1400 / w);
    const bg = getComputedStyle(document.body).backgroundColor;
    const canvas = await domToCanvas(document.body, {
      width: w, height: h, scale, timeout: 4000,
      backgroundColor: bg && bg !== "rgba(0, 0, 0, 0)" ? bg : "#f8fafc",
      style: { marginTop: `-${y}px`, overflow: "hidden" },
      filter: (n) => !(n instanceof HTMLElement && n.dataset.bugIgnore !== undefined),
    });
    return canvas.toDataURL("image/jpeg", 0.8);
  } catch (e) {
    console.warn("bug reporter: screenshot failed", e);
    return null;
  }
}

/** A photo from the camera roll, shrunk so the report stays small. */
function readPhoto(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const s = Math.min(1, 1600 / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL("image/jpeg", 0.8));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("That picture couldn't be opened.")); };
    img.src = url;
  });
}

const COLORS = ["#ef4444", "#facc15", "#22c55e", "#3b82f6", "#111827"];

export function BugReporter() {
  const path = usePathname();
  useEffect(() => { installCapture(); }, []);
  useEffect(() => { if (PATHS.at(-1) !== path) { PATHS.push(path); if (PATHS.length > 8) PATHS.shift(); } }, [path]);

  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [shot, setShot] = useState<string | null>(null);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [draw, setDraw] = useState(false);
  const [color, setColor] = useState(COLORS[0]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [sent, setSent] = useState<{ id: string; number: number } | null>(null);
  const [where, setWhere] = useState<{ url: string; title: string } | null>(null);
  const capturing = useRef(false);

  const start = useCallback(async (prefill?: string) => {
    if (capturing.current) return;
    capturing.current = true;
    document.documentElement.style.cursor = "progress";
    // Let the menu that opened this finish closing, so it isn't in the picture.
    await new Promise((r) => setTimeout(r, 120));
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const pic = await captureScreen();
    document.documentElement.style.cursor = "";
    capturing.current = false;
    setWhere({ url: location.pathname + location.search, title: document.title });
    setShot(pic); setStrokes([]); setDraw(false); setErr(null); setSent(null); setNote(prefill ?? "");
    setOpen(true);
  }, []);

  useEffect(() => {
    const on = (e: Event) => void start((e as CustomEvent<{ note?: string } | undefined>).detail?.note);
    window.addEventListener("ryze:report-bug", on);
    return () => window.removeEventListener("ryze:report-bug", on);
  }, [start]);

  useEffect(() => {
    if (!open) return;
    const body = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const esc = (e: KeyboardEvent) => e.key === "Escape" && !busy && setOpen(false);
    window.addEventListener("keydown", esc);
    return () => { document.body.style.overflow = body; window.removeEventListener("keydown", esc); };
  }, [open, busy]);

  const send = async () => {
    if (note.trim().length < 3) { setErr("Write a few words about what went wrong."); return; }
    setBusy(true); setErr(null);
    try {
      const picture = shot ? await flatten(shot, strokes) : null;
      let appVersion: string | null = null;
      if (Capacitor.isNativePlatform()) appVersion = await import("@capacitor/app").then(({ App }) => App.getInfo()).then((i) => `${i.version} (${i.build})`).catch(() => null);
      const r = await fetch("/api/bugs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        note: note.trim(), shot: picture, logs: LOGS.slice(),
        context: {
          url: where?.url ?? location.pathname, title: where?.title ?? document.title, userAgent: navigator.userAgent,
          screen: `${window.innerWidth}×${window.innerHeight} @${window.devicePixelRatio || 1}x`, appVersion, inApp: Capacitor.isNativePlatform(),
          online: navigator.onLine, theme: document.documentElement.classList.contains("theme-dark") ? "dark" : document.documentElement.classList.contains("theme-system") ? "system" : "light",
          path: PATHS.slice(0, -1),
        },
      }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "Couldn't send it. Check your signal and try again.");
      setSent(d);
    } catch (e) { setErr(e instanceof Error && e.message !== "Failed to fetch" ? e.message : "Couldn't send it. Check your signal and try again."); }
    finally { setBusy(false); }
  };

  if (!open) return null;
  return (
    <div data-bug-ignore className="fixed inset-0 z-[70] flex items-stretch justify-center bg-black/50 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label="Report a bug">
      <div className="flex w-full flex-col overflow-hidden bg-white pt-[env(safe-area-inset-top)] text-slate-900 sm:max-h-[92vh] sm:max-w-xl sm:rounded-2xl sm:pt-0 sm:shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
          <h2 className="text-lg font-semibold">🐞 Report a bug</h2>
          <button type="button" aria-label="Close" disabled={busy} onClick={() => setOpen(false)} className="grid h-9 w-9 place-items-center rounded-full bg-slate-100 text-slate-600">✕</button>
        </div>
        {sent ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 py-10 text-center">
            <p className="text-5xl" aria-hidden>🙌</p>
            <p className="text-lg font-semibold">Thanks! Bug #{sent.number} is in.</p>
            <p className="max-w-sm text-sm text-slate-600">Claude is looking into it now. When the fix is approved and live, you&apos;ll get a notification.</p>
            <div className="mt-2 flex gap-2">
              <Link href={`/bugs/${sent.id}`} onClick={() => setOpen(false)} className="grid min-h-11 place-items-center rounded-lg border border-slate-300 px-4 text-sm font-medium text-violet-700">See the report</Link>
              <button type="button" onClick={() => setOpen(false)} className="min-h-11 rounded-lg bg-violet-700 px-5 text-sm font-medium text-white">Done</button>
            </div>
          </div>
        ) : (
          <>
            <div className="flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 py-4">
              <label className="block">
                <span className="text-sm font-medium text-slate-700">What went wrong?</span>
                <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={4} autoFocus={!shot}
                  placeholder="What you tapped, what you expected, and what happened instead."
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-base" />
              </label>
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-medium text-slate-700">Screenshot</span>
                  <div className="flex flex-wrap gap-2">
                    {shot && <button type="button" onClick={() => setDraw((d) => !d)} aria-pressed={draw}
                      className="min-h-9 rounded-full border border-slate-300 px-3 text-sm aria-pressed:border-violet-600 aria-pressed:bg-violet-600 aria-pressed:text-white">✏️ {draw ? "Drawing" : "Draw on it"}</button>}
                    <label className="grid min-h-9 cursor-pointer place-items-center rounded-full border border-slate-300 px-3 text-sm">
                      📷 {shot ? "Use another picture" : "Add a picture"}
                      <input type="file" accept="image/*" className="sr-only" onChange={async (e) => {
                        const f = e.target.files?.[0]; e.target.value = "";
                        if (!f) return;
                        try { setShot(await readPhoto(f)); setStrokes([]); } catch (x) { setErr((x as Error).message); }
                      }} />
                    </label>
                    {shot && <button type="button" onClick={() => { setShot(null); setStrokes([]); setDraw(false); }} className="min-h-9 rounded-full px-3 text-sm text-slate-500">Remove</button>}
                  </div>
                </div>
                {shot ? (
                  <>
                    {draw && (
                      <div className="flex flex-wrap items-center gap-2">
                        {COLORS.map((c) => <button key={c} type="button" aria-label={`Pen color ${c}`} aria-pressed={color === c} onClick={() => setColor(c)}
                          className="h-8 w-8 rounded-full ring-offset-2 aria-pressed:ring-2 aria-pressed:ring-violet-600" style={{ background: c }} />)}
                        <button type="button" disabled={!strokes.length} onClick={() => setStrokes((s) => s.slice(0, -1))} className="min-h-8 rounded-full border border-slate-300 px-3 text-sm disabled:opacity-40">↩︎ Undo</button>
                        <button type="button" disabled={!strokes.length} onClick={() => setStrokes([])} className="min-h-8 rounded-full px-3 text-sm text-slate-500 disabled:opacity-40">Clear</button>
                      </div>
                    )}
                    <Markup src={shot} strokes={strokes} setStrokes={setStrokes} draw={draw} color={color} />
                    <p className="text-xs text-slate-500">{draw ? "Circle or point at the problem with your finger." : "Tap Draw on it to circle the problem."}</p>
                  </>
                ) : (
                  <p className="rounded-lg border border-dashed border-slate-300 px-3 py-6 text-center text-sm text-slate-500">No screenshot. Add a picture if it helps show the problem.</p>
                )}
              </div>
              <p className="text-xs text-slate-500">Sent with it: the screen you were on ({where?.url}), your phone or computer type, the app version and recent error messages. It stays inside RyzeOS.</p>
            </div>
            <div className="border-t border-slate-100 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
              {err && <p className="mb-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{err}</p>}
              <button type="button" onClick={send} disabled={busy} className="min-h-12 w-full rounded-xl bg-violet-700 text-base font-semibold text-white disabled:opacity-60">{busy ? "Sending…" : "Send bug report"}</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/** The screenshot with a finger-drawing layer on top. Strokes are kept in picture pixels so Undo works. */
function Markup({ src, strokes, setStrokes, draw, color }: { src: string; strokes: Stroke[]; setStrokes: React.Dispatch<React.SetStateAction<Stroke[]>>; draw: boolean; color: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const current = useRef<Stroke | null>(null);
  useEffect(() => {
    const img = new Image();
    img.onload = () => setSize({ w: img.width, h: img.height });
    img.src = src;
  }, [src]);
  const paint = useCallback(() => {
    const c = canvas.current;
    if (!c || !size) return;
    const g = c.getContext("2d")!;
    g.clearRect(0, 0, c.width, c.height);
    for (const s of current.current ? [...strokes, current.current] : strokes) drawStroke(g, s);
  }, [strokes, size]);
  useEffect(paint, [paint]);
  const at = (e: React.PointerEvent): [number, number] => {
    const r = canvas.current!.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * size!.w, ((e.clientY - r.top) / r.height) * size!.h];
  };
  // Fits the sheet's width and at most about half the screen's height, keeping the picture's shape.
  const box = size ? { width: `min(100%, calc(55vh * ${size.w / size.h}))`, aspectRatio: `${size.w} / ${size.h}` } : { width: "100%", minHeight: "8rem" };
  return (
    <div className="relative mx-auto overflow-hidden rounded-lg border border-slate-200 bg-slate-100" style={box}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="Screenshot of the screen" className="absolute inset-0 h-full w-full" />
      {size && (
        <canvas ref={canvas} width={size.w} height={size.h}
          className={`absolute inset-0 h-full w-full ${draw ? "cursor-crosshair touch-none" : "pointer-events-none"}`}
          onPointerDown={(e) => { if (!draw) return; e.currentTarget.setPointerCapture(e.pointerId); current.current = { color, width: Math.max(4, size.w / 160), pts: [at(e)] }; paint(); }}
          onPointerMove={(e) => { if (!current.current) return; current.current.pts.push(at(e)); paint(); }}
          onPointerUp={() => { const s = current.current; current.current = null; if (s) setStrokes((l) => [...l, s]); }}
          onPointerCancel={() => { current.current = null; paint(); }} />
      )}
    </div>
  );
}

function drawStroke(g: CanvasRenderingContext2D, s: Stroke) {
  g.strokeStyle = s.color; g.lineWidth = s.width; g.lineCap = "round"; g.lineJoin = "round";
  g.beginPath();
  s.pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  if (s.pts.length === 1) g.lineTo(s.pts[0][0] + 0.1, s.pts[0][1]);
  g.stroke();
}

/** The screenshot with the drawing burned in, as a JPEG data URL. */
async function flatten(src: string, strokes: Stroke[]): Promise<string> {
  const img = new Image();
  await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = () => rej(new Error("Screenshot couldn't be read.")); img.src = src; });
  const c = document.createElement("canvas");
  c.width = img.width; c.height = img.height;
  const g = c.getContext("2d")!;
  g.drawImage(img, 0, 0);
  strokes.forEach((s) => drawStroke(g, s));
  return c.toDataURL("image/jpeg", 0.78);
}
