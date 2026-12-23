"use client";
/**
 * <OnyxOrb>: Onyx's living orb. Fills whatever box it's put in.
 *
 *   <OnyxOrb state="listening" amplitude={mic.read} />
 *
 * `amplitude` is a function read once a frame (0 = silent, 1 = loud), so sound never re-renders React. Use the meters in
 * ./audio for the microphone or an <audio> element. For real work, call `ref.current.pulse()` once per task done.
 */
import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type CSSProperties } from "react";
import type { AmplitudeSource, OnyxOrbEngine } from "./engine";
import type { OrbQuality, OrbQualitySetting, OrbState } from "./tokens";

export type OnyxOrbHandle = { pulse: (color?: string) => void; engine: () => OnyxOrbEngine | null };
export type OnyxOrbProps = {
  state?: OrbState;
  /** Change this to play Complete or Error again while already in that state. */
  replay?: number;
  amplitude?: AmplitudeSource | null;
  quality?: OrbQualitySetting;
  /** "system" follows the device's Reduce Motion setting. */
  motion?: "system" | "full" | "reduced";
  /** Executing sends bursts on its own rhythm; false = only when pulse() is called. */
  autoTasks?: boolean;
  transparent?: boolean;
  zoom?: number;
  /** Pixels at the bottom to keep clear for controls. */
  bottomSpace?: number;
  logoUrl?: string;
  className?: string;
  style?: CSSProperties;
  onSettled?: (from: OrbState) => void;
  onStats?: (s: { fps: number; quality: OrbQuality }) => void;
};

export function usePrefersReducedMotion() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const q = window.matchMedia("(prefers-reduced-motion: reduce)");
    const read = () => setOn(q.matches);
    read(); q.addEventListener("change", read);
    return () => q.removeEventListener("change", read);
  }, []);
  return on;
}

export const OnyxOrb = forwardRef<OnyxOrbHandle, OnyxOrbProps>(function OnyxOrb(
  { state = "idle", replay = 0, amplitude = null, quality = "auto", motion = "system", autoTasks = true, transparent, zoom = 1, bottomSpace = 0, logoUrl, className = "", style, onSettled, onStats }, ref) {
  const box = useRef<HTMLDivElement>(null);
  const engine = useRef<OnyxOrbEngine | null>(null);
  const [failed, setFailed] = useState(false);
  const system = usePrefersReducedMotion();
  const calm = motion === "reduced" || (motion === "system" && system);
  // Always the newest props, for the engine that loads a moment later.
  const live = useRef({ state, amplitude, quality, calm, autoTasks, zoom, bottomSpace, onSettled, onStats });
  live.current = { state, amplitude, quality, calm, autoTasks, zoom, bottomSpace, onSettled, onStats };

  useImperativeHandle(ref, () => ({ pulse: (c) => engine.current?.pulse(c), engine: () => engine.current }), []);

  useEffect(() => {
    const el = box.current; if (!el) return;
    let gone = false, tidy = () => {};
    // three.js is only downloaded when an orb is actually on screen. A fresh canvas each time: a used one can't be reopened.
    void import("./engine").then(({ OnyxOrbEngine }) => {
      if (gone) return;
      const canvas = document.createElement("canvas");
      canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block";
      const p = live.current;
      let orb: OnyxOrbEngine;
      try {
        orb = new OnyxOrbEngine(canvas, { logoUrl, transparent, quality: p.quality, reducedMotion: p.calm, zoom: p.zoom, bottomSpace: p.bottomSpace,
          onSettled: (s) => live.current.onSettled?.(s), onStats: (s) => live.current.onStats?.(s) });
      } catch { setFailed(true); return; }
      el.appendChild(canvas);
      engine.current = orb;
      orb.autoTasks = p.autoTasks; orb.setAmplitude(p.amplitude); orb.setState(p.state);
      const size = () => orb.resize(el.clientWidth, el.clientHeight);
      const ro = new ResizeObserver(size); ro.observe(el); size();
      const io = new IntersectionObserver(([e]) => orb.setOnScreen(e.isIntersecting)); io.observe(el);
      const point = (e: PointerEvent) => {
        if (e.pointerType !== "mouse") return;
        const r = el.getBoundingClientRect();
        orb.lookAt(((e.clientX - r.left) / r.width) * 2 - 1, ((e.clientY - r.top) / r.height) * 2 - 1);
      };
      window.addEventListener("pointermove", point, { passive: true });
      orb.start();
      tidy = () => { ro.disconnect(); io.disconnect(); window.removeEventListener("pointermove", point); orb.dispose(); canvas.remove(); engine.current = null; };
    }).catch(() => { if (!gone) setFailed(true); });
    return () => { gone = true; tidy(); };
  }, [logoUrl, transparent]);

  useEffect(() => { engine.current?.setState(state); }, [state, replay]);
  useEffect(() => { engine.current?.setAmplitude(amplitude); }, [amplitude]);
  useEffect(() => { engine.current?.setQuality(quality); }, [quality]);
  useEffect(() => { engine.current?.setReducedMotion(calm); }, [calm]);
  useEffect(() => { engine.current?.setZoom(zoom); }, [zoom]);
  useEffect(() => { engine.current?.setBottomSpace(bottomSpace); }, [bottomSpace]);
  useEffect(() => { if (engine.current) engine.current.autoTasks = autoTasks; }, [autoTasks]);

  // The screen's own text says what Onyx is doing, so the picture is hidden from screen readers.
  return (
    <div ref={box} aria-hidden="true" className={`relative overflow-hidden ${className}`} style={{ background: transparent ? undefined : "#000", ...style }}>
      {failed && (
        <div className="absolute inset-0 grid place-items-center">
          {/* No 3D on this device: the logo on a still glow. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={logoUrl ?? "/ryze-logo.png"} alt="" className="h-40 w-40 rounded-full" style={{ boxShadow: "0 0 60px #7a35e0, 0 0 140px #2287f4" }} />
        </div>
      )}
    </div>
  );
});
