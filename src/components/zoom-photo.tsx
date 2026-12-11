"use client";

import { useCallback, useEffect, useRef } from "react";

const MAX = 6;
const DOUBLE_TAP_ZOOM = 2.5;

type Pt = { x: number; y: number };

/**
 * Full-screen photo viewer with pinch-to-zoom and pan that stays where you leave it (no snap back when you let go).
 * Double-tap (or double-click) zooms in on that spot, and again to zoom back out. Mouse wheel / trackpad pinch zoom on a
 * computer, and drag to move around. Swipe down (when not zoomed), Esc, the Close button, or a tap on the dark area closes it.
 *
 * Gestures are handled here with pointer events (touch-action: none), so this works in the iPhone/iPad app too, where
 * the page itself can't be pinch-zoomed.
 */
export function ZoomPhoto({ src, onClose, saveHref }: { src: string; onClose: () => void; saveHref?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const img = useRef<HTMLImageElement>(null);
  const bg = useRef<HTMLDivElement>(null);
  // Live view, kept outside React state so every finger move doesn't redraw.
  const view = useRef({ s: 1, x: 0, y: 0 });
  const pointers = useRef(new Map<number, Pt>());
  const gesture = useRef<{ kind: "pan" | "pinch" | "swipe"; s: number; x: number; y: number; mid: Pt; dist: number; moved: boolean } | null>(null);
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
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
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
      gesture.current = { kind: "pinch", s: v.s, x: v.x, y: v.y, mid: { x: (a.x + c.x) / 2, y: (a.y + c.y) / 2 }, dist: Math.hypot(a.x - c.x, a.y - c.y) || 1, moved: true };
    } else if (pts.length === 1) {
      gesture.current = { kind: v.s > 1.01 ? "pan" : "swipe", s: v.s, x: v.x, y: v.y, mid: pts[0], dist: 0, moved: gesture.current?.moved ?? false };
    } else gesture.current = null;
  };

  const onDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest("[data-zoom-ui]")) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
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
    if (g.kind === "pan") {
      v.x = g.x + dx;
      v.y = g.y + dy;
      clamp();
      apply();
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

  return (
    <div className="fixed inset-0 z-[60] flex flex-col" role="dialog" aria-modal="true" aria-label="Photo" style={{ touchAction: "none" }}>
      <div ref={bg} className="absolute inset-0 bg-black" />
      <div data-zoom-ui className="relative z-10 flex justify-between p-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        {saveHref ? <a href={saveHref} className="rounded-full bg-white/15 px-4 py-1.5 text-sm text-white">Save</a> : <span />}
        <button type="button" onClick={onClose} className="rounded-full bg-white/15 px-4 py-1.5 text-sm text-white">Close</button>
      </div>
      <div ref={box} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
        className="relative flex min-h-0 flex-1 cursor-grab select-none items-center justify-center overflow-hidden active:cursor-grabbing"
        style={{ touchAction: "none" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img ref={img} src={src} alt="Photo" draggable={false} className="max-h-full max-w-full object-contain will-change-transform" style={{ transformOrigin: "center center", WebkitUserSelect: "none", WebkitTouchCallout: "none" }} />
      </div>
      <div data-zoom-ui className="relative z-10 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-1 text-center text-xs text-white/50">Pinch or double-tap to zoom</div>
    </div>
  );
}
