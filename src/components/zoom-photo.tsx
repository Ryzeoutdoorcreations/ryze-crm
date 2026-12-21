"use client";

import { createPortal } from "react-dom";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

const MAX = 6;
const DOUBLE_TAP_ZOOM = 2.5;
/** Space between photos while sliding from one to the next. */
const GAP = 24;
const SLIDE_MS = 240;

type Pt = { x: number; y: number };

/**
 * Full-screen photo viewer with pinch-to-zoom and pan that stays where you leave it (no snap back when you let go).
 * Double-tap (or double-click) zooms in on that spot, and again to zoom back out. Mouse wheel / trackpad pinch zoom on a
 * computer, and drag to move around. Swipe down (when not zoomed), Esc, the Close button, or a tap on the dark area closes it.
 *
 * Give it `photos` (every photo in the conversation, in order) and it slides between them: swipe left/right when not zoomed,
 * the ‹ › buttons, or the arrow keys. While zoomed in, a drag moves around the photo instead. "3 of 12" shows where you are.
 *
 * Gestures are handled here with pointer events (touch-action: none), so this works in the iPhone/iPad app too, where
 * the page itself can't be pinch-zoomed.
 */
export function ZoomPhoto({ src: start, photos, onClose, saveHref }: {
  src: string; photos?: string[]; onClose: () => void; saveHref?: (src: string) => string;
}) {
  // Which photo is showing. Kept as the photo itself (not a number) so it stays put if older messages load in above.
  const [src, setSrc] = useState(start);
  const list = useMemo(() => (photos?.includes(src) ? photos : [src]), [photos, src]);
  const idx = list.indexOf(src);
  const track = useRef<HTMLDivElement>(null);
  const slide = useRef(0);
  const sliding = useRef(false);
  const box = useRef<HTMLDivElement>(null);
  const img = useRef<HTMLImageElement>(null);
  const bg = useRef<HTMLDivElement>(null);
  // Live view, kept outside React state so every finger move doesn't redraw.
  const view = useRef({ s: 1, x: 0, y: 0 });
  const pointers = useRef(new Map<number, Pt>());
  const gesture = useRef<{ kind: "pan" | "pinch" | "swipe"; s: number; x: number; y: number; mid: Pt; dist: number; moved: boolean; axis?: "x" | "y"; t: number } | null>(null);
  const lastTap = useRef<{ t: number; p: Pt } | null>(null);
  const swipe = useRef(0);

  const apply = useCallback((animate = false) => {
    const el = img.current;
    if (!el) return;
    const { s, x, y } = view.current;
    el.style.transition = animate ? "transform 220ms ease-out" : "none";
    el.style.transform = `translate3d(${x}px, ${y + swipe.current}px, 0) scale(${s})`;
    if (bg.current) {
      bg.current.style.transition = animate ? "opacity 220ms ease-out" : "none";
      bg.current.style.opacity = String(Math.max(0.3, 1 - Math.abs(swipe.current) / 400));
    }
  }, []);

  const moveTrack = useCallback((x: number, animate = false) => {
    slide.current = x;
    const t = track.current;
    if (!t) return;
    t.style.transition = animate ? `transform ${SLIDE_MS}ms ease-out` : "none";
    t.style.transform = `translate3d(${x}px, 0, 0)`;
  }, []);

  /** Slides to the next (1) or previous (-1) photo. Off the end, it springs back. */
  const go = useCallback((d: number) => {
    if (sliding.current) return;
    const next = list[idx + d];
    const w = (box.current?.clientWidth ?? 0) + GAP;
    if (!next) { moveTrack(0, true); return; }
    sliding.current = true;
    moveTrack(-d * w, true);
    setTimeout(() => {
      // The photo being left may have been zoomed (arrow keys work while zoomed): put it back for next time.
      if (img.current) img.current.style.transform = "";
      setSrc(next);
    }, SLIDE_MS);
  }, [list, idx, moveTrack]);
  const goRef = useRef(go);
  goRef.current = go;

  // Once the new photo is in the middle, line the strip back up without animating, before the screen paints.
  useLayoutEffect(() => { moveTrack(0); sliding.current = false; }, [src, moveTrack]);

  // Load the photos two either side ahead of time, so sliding through them doesn't flash.
  useEffect(() => {
    for (const d of [-2, 2]) { const u = list[idx + d]; if (u) new Image().src = u; }
  }, [list, idx]);

  /** Keeps the photo from being dragged off screen: an edge can't come further in than the screen's edge. */
  const clamp = useCallback(() => {
    const el = img.current, b = box.current;
    if (!el || !b) return;
    const v = view.current;
    const mx = Math.max(0, (el.offsetWidth * v.s - b.clientWidth) / 2);
    const my = Math.max(0, (el.offsetHeight * v.s - b.clientHeight) / 2);
    v.x = Math.min(mx, Math.max(-mx, v.x));
    v.y = Math.min(my, Math.max(-my, v.y));
  }, []);

  /** Point relative to the middle of the viewer. */
  const local = useCallback((clientX: number, clientY: number): Pt => {
    const r = box.current!.getBoundingClientRect();
    return { x: clientX - r.left - r.width / 2, y: clientY - r.top - r.height / 2 };
  }, []);

  /** Zoom to `s` keeping the spot under `p` in place. */
  const zoomAt = useCallback((p: Pt, s: number, animate = false) => {
    const v = view.current;
    const next = Math.min(MAX, Math.max(1, s));
    v.x = p.x - ((p.x - v.x) * next) / v.s;
    v.y = p.y - ((p.y - v.y) * next) / v.s;
    v.s = next;
    if (next === 1) { v.x = 0; v.y = 0; }
    clamp();
    apply(animate);
  }, [apply, clamp]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight") goRef.current(1);
      else if (e.key === "ArrowLeft") goRef.current(-1);
    };
    window.addEventListener("keydown", onKey);
    // iPhone Safari's own pinch gesture would zoom the page underneath.
    const stop = (e: Event) => e.preventDefault();
    document.addEventListener("gesturestart", stop);
    document.addEventListener("gesturechange", stop);
    const b = box.current;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      // Trackpad pinch arrives as ctrl+wheel with small steps; a mouse wheel has bigger ones.
      const factor = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0025));
      zoomAt(local(e.clientX, e.clientY), view.current.s * factor);
    };
    b?.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("gesturestart", stop);
      document.removeEventListener("gesturechange", stop);
      b?.removeEventListener("wheel", onWheel);
    };
  }, [onClose, zoomAt, local]);

  // A new photo starts un-zoomed.
  useEffect(() => { view.current = { s: 1, x: 0, y: 0 }; swipe.current = 0; apply(); }, [src, apply]);

  const begin = () => {
    const pts = [...pointers.current.values()];
    const v = view.current;
    if (pts.length >= 2) {
      const [a, c] = pts;
      gesture.current = { kind: "pinch", s: v.s, x: v.x, y: v.y, mid: { x: (a.x + c.x) / 2, y: (a.y + c.y) / 2 }, dist: Math.hypot(a.x - c.x, a.y - c.y) || 1, moved: true, t: Date.now() };
    } else if (pts.length === 1) {
      gesture.current = { kind: v.s > 1.01 ? "pan" : "swipe", s: v.s, x: v.x, y: v.y, mid: pts[0], dist: 0, moved: gesture.current?.moved ?? false, t: Date.now() };
    } else gesture.current = null;
  };

  const onDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest("[data-zoom-ui]")) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (sliding.current) return;
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    if (pointers.current.size === 0) gesture.current = null;
    pointers.current.set(e.pointerId, local(e.clientX, e.clientY));
    begin();
  };

  const onMove = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, local(e.clientX, e.clientY));
    const g = gesture.current;
    if (!g) return;
    const pts = [...pointers.current.values()];
    const v = view.current;
    if (g.kind === "pinch" && pts.length >= 2) {
      if (slide.current) moveTrack(0, true);
      const [a, c] = pts;
      const mid = { x: (a.x + c.x) / 2, y: (a.y + c.y) / 2 };
      // Allow a little under 1x while pinching so it feels springy; it settles at 1x when let go.
      const s = Math.min(MAX, Math.max(0.6, (g.s * Math.hypot(a.x - c.x, a.y - c.y)) / g.dist));
      v.x = mid.x - ((g.mid.x - g.x) * s) / g.s;
      v.y = mid.y - ((g.mid.y - g.y) * s) / g.s;
      v.s = s;
      if (s >= 1) clamp();
      apply();
      return;
    }
    const p = pts[0];
    const dx = p.x - g.mid.x, dy = p.y - g.mid.y;
    if (Math.hypot(dx, dy) > 8) g.moved = true;
    // A swipe at normal size goes the way the finger first moved: sideways slides to another photo, down closes.
    if (g.kind === "swipe" && g.moved && !g.axis) g.axis = Math.abs(dx) > Math.abs(dy) && list.length > 1 ? "x" : "y";
    if (g.kind === "pan") {
      v.x = g.x + dx;
      v.y = g.y + dy;
      clamp();
      apply();
    } else if (g.kind === "swipe" && g.axis === "x") {
      // Past the first or last photo it only gives a little, so you can feel the end.
      const end = (dx > 0 && idx === 0) || (dx < 0 && idx === list.length - 1);
      moveTrack(end ? dx / 3 : dx);
    } else if (g.kind === "swipe" && g.moved && e.pointerType !== "mouse") {
      swipe.current = dy;
      apply();
    }
  };

  const onUp = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId)) return;
    const p = local(e.clientX, e.clientY);
    pointers.current.delete(e.pointerId);
    const g = gesture.current;
    if (pointers.current.size > 0) { begin(); return; } // one finger lifted from a pinch: keep going from here
    gesture.current = null;
    const v = view.current;
    if (v.s < 1) { v.s = 1; v.x = 0; v.y = 0; apply(true); }
    if (slide.current) {
      // Far enough (a fifth of the screen) or a quick flick moves on; otherwise it springs back.
      const w = box.current?.clientWidth ?? 1;
      const fast = Math.abs(slide.current) / Math.max(1, Date.now() - (g?.t ?? 0)) > 0.5;
      if (Math.abs(slide.current) > w / 5 || (fast && Math.abs(slide.current) > 30)) go(slide.current < 0 ? 1 : -1);
      else moveTrack(0, true);
      return;
    }
    if (swipe.current) {
      if (Math.abs(swipe.current) > 110) { onClose(); return; }
      swipe.current = 0;
      apply(true);
      return;
    }
    if (!g || g.moved || e.type === "pointercancel") return;
    // A tap: two quick taps zoom in or out; one tap on the dark area (not the photo) while not zoomed closes.
    const now = Date.now();
    const prev = lastTap.current;
    if (prev && now - prev.t < 320 && Math.hypot(p.x - prev.p.x, p.y - prev.p.y) < 40) {
      lastTap.current = null;
      zoomAt(p, v.s > 1.01 ? 1 : DOUBLE_TAP_ZOOM, true);
      return;
    }
    lastTap.current = { t: now, p };
    if (v.s <= 1.01 && e.target !== img.current) {
      const t = now;
      // Wait a moment in case it's a double-tap.
      setTimeout(() => { if (lastTap.current?.t === t) onClose(); }, 320);
    }
  };

  // Drawn straight onto the page (not inside the conversation), so the app's top bar and bottom tabs can't cover the
  // Save / Close buttons and the counter on a computer.
  return createPortal(
    <div className="fixed inset-0 z-[60] flex flex-col" role="dialog" aria-modal="true" aria-label="Photo" style={{ touchAction: "none" }}>
      <div ref={bg} className="absolute inset-0 bg-black" />
      <div data-zoom-ui className="relative z-10 flex justify-between p-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        {saveHref ? <a href={saveHref(src)} className="rounded-full bg-white/15 px-4 py-1.5 text-sm text-white">Save</a> : <span />}
        {list.length > 1 && <span className="self-center text-sm tabular-nums text-white/80" aria-live="polite">{idx + 1} of {list.length}</span>}
        <button type="button" onClick={onClose} className="rounded-full bg-white/15 px-4 py-1.5 text-sm text-white">Close</button>
      </div>
      <div ref={box} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
        className="relative flex min-h-0 flex-1 cursor-grab select-none items-center justify-center overflow-hidden active:cursor-grabbing"
        style={{ touchAction: "none" }}>
        {/* The photo and the ones either side of it, on a strip that slides. Keyed by place in the list so a photo
            keeps its loaded picture as it moves into the middle. */}
        <div ref={track} className="absolute inset-0 will-change-transform">
          {[-1, 0, 1].map((d) => {
            const u = list[idx + d];
            if (!u) return null;
            return (
              <div key={idx + d} className="absolute inset-0 flex items-center justify-center" style={{ transform: d ? `translate3d(calc(${d * 100}% + ${d * GAP}px), 0, 0)` : undefined }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img ref={d === 0 ? img : undefined} src={u} alt={d === 0 ? "Photo" : ""} aria-hidden={d !== 0 || undefined} draggable={false}
                  className="max-h-full max-w-full object-contain will-change-transform" style={{ transformOrigin: "center center", WebkitUserSelect: "none", WebkitTouchCallout: "none" }} />
              </div>
            );
          })}
        </div>
        {list.length > 1 && (
          <>
            <button type="button" data-zoom-ui onClick={() => go(-1)} disabled={idx === 0} aria-label="Previous photo"
              className="absolute left-3 top-1/2 z-10 hidden h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-white/15 text-2xl text-white hover:bg-white/25 disabled:opacity-0 md:grid">‹</button>
            <button type="button" data-zoom-ui onClick={() => go(1)} disabled={idx === list.length - 1} aria-label="Next photo"
              className="absolute right-3 top-1/2 z-10 hidden h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-white/15 text-2xl text-white hover:bg-white/25 disabled:opacity-0 md:grid">›</button>
          </>
        )}
      </div>
      <div data-zoom-ui className="relative z-10 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-1 text-center text-xs text-white/50">{list.length > 1 ? "Swipe for more photos · pinch or double-tap to zoom" : "Pinch or double-tap to zoom"}</div>
    </div>,
    document.body,
  );
}
