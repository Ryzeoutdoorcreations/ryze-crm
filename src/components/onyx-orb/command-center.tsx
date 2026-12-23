"use client";
/**
 * Onyx command center: the orb with its controls around it (design approved by David 2026-12-23). Display only: whoever
 * uses it says what state Onyx is in and what the buttons do. Used by voice mode (../voice-mode.tsx) and /onyx-lab.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode, type Ref } from "react";
import { OnyxOrb, type OnyxOrbHandle } from "./onyx-orb";
import type { AmplitudeSource } from "./engine";
import type { OrbQuality, OrbQualitySetting, OrbState } from "./tokens";

export type OrbSettings = { quality: OrbQualitySetting; motion: "system" | "full" | "reduced"; stats: boolean };
export const DEFAULT_ORB_SETTINGS: OrbSettings = { quality: "auto", motion: "system", stats: false };

export const STATE_LABEL: Record<OrbState, string> = {
  idle: "Ready", listening: "Listening", thinking: "Thinking", speaking: "Speaking", executing: "Executing", complete: "Complete", error: "Something went wrong",
};

const Icon = ({ d, slash }: { d: string; slash?: boolean }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className="h-6 w-6" aria-hidden="true"><path d={d} />{slash && <path d="M4 4l16 16" />}</svg>
);
const MIC = "M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21";
const SOUND = "M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4zM15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11";
const GEAR = "M4 7h9M17 7h3M4 17h3M11 17h9M15 9.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM9 19.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z";
const GROW = "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5", SHRINK = "M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5";
const SEND = "M12 19V5M6 11l6-6 6 6", CLOSE = "M6 6l12 12M18 6L6 18";

const round = "grid h-12 w-12 shrink-0 place-items-center rounded-full outline-none transition-colors focus-visible:ring-2 focus-visible:ring-[#2eebff]";
const quiet = `${round} bg-white/10 text-white hover:bg-white/20`;

function Choice<T extends string>({ label, value, options, onPick }: { label: string; value: T; options: [T, string][]; onPick: (v: T) => void }) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm text-white/70">{label}</legend>
      <div className="grid auto-cols-fr grid-flow-col gap-1 rounded-xl bg-white/10 p-1">
        {options.map(([v, text]) => (
          <button key={v} type="button" aria-pressed={v === value} onClick={() => onPick(v)}
            className={`min-h-11 rounded-lg px-1 text-sm outline-none focus-visible:ring-2 focus-visible:ring-[#2eebff] ${v === value ? "bg-white font-medium text-black" : "text-white/80 hover:text-white"}`}>{text}</button>
        ))}
      </div>
    </fieldset>
  );
}

const SAVE = "onyx-orb-settings";
/** The orb settings on this device, remembered. */
export function useOrbSettings() {
  const [settings, setSettings] = useState<OrbSettings>(DEFAULT_ORB_SETTINGS);
  useEffect(() => { try { const s = JSON.parse(localStorage.getItem(SAVE) ?? "null"); if (s) setSettings({ ...DEFAULT_ORB_SETTINGS, ...s }); } catch {} }, []);
  const save = useCallback((s: OrbSettings) => { setSettings(s); try { localStorage.setItem(SAVE, JSON.stringify(s)); } catch {} }, []);
  return [settings, save] as const;
}

export type CommandCenterProps = {
  state: OrbState;
  replay?: number;
  amplitude?: AmplitudeSource | null;
  autoTasks?: boolean;
  /** What was said or is being answered, shown under the orb. */
  caption?: string;
  /** Your own words, in quotes above the caption. */
  said?: string;
  /** Who is talking, when it isn't Onyx (the simulator's homeowner or manager). */
  who?: string;
  note?: string;
  /** Replaces the state's own name under the orb. */
  label?: string;
  subtitle?: string;
  orbRef?: Ref<OnyxOrbHandle>;
  /** Tapping the orb. */
  onOrb?: () => void;
  /** Covers the whole page from the start, with an X that calls this (voice mode). */
  onClose?: () => void;
  /** Pixels kept clear under the orb. */
  bottomSpace?: number;
  onTyping?: () => void;
  /** Small text at the top right, e.g. "Online". */
  status?: string;
  micOn: boolean; onMic: () => void; micLabel?: string;
  muted?: boolean; onMute?: () => void;
  onSend?: (text: string) => void;
  settings: OrbSettings; onSettings: (s: OrbSettings) => void;
  onSettled?: (from: OrbState) => void;
  logoUrl?: string;
  /** Extra controls above the text box (the preview's state buttons). */
  extra?: (full: boolean) => ReactNode;
  className?: string;
};

export function OnyxCommandCenter({ state, replay, amplitude, autoTasks, caption, said, who, note, label, subtitle = "Ryze intelligence", orbRef, onOrb, onClose, bottomSpace, onTyping, status, micOn, onMic, micLabel, muted, onMute, onSend, settings, onSettings, onSettled, logoUrl, extra, className = "" }: CommandCenterProps) {
  const root = useRef<HTMLDivElement>(null);
  const cover = !!onClose; // voice mode always covers the page; the button then asks for the device's real full screen
  const [canFull, setCanFull] = useState(!cover);
  useEffect(() => { if (cover) setCanFull(!!document.fullscreenEnabled); }, [cover]);
  const [full, setFull] = useState(false);
  const [panel, setPanel] = useState(false);
  const [text, setText] = useState("");
  const [stats, setStats] = useState<{ fps: number; quality: OrbQuality } | null>(null);

  // Real full screen where the device has it; iPhones don't, so there it covers the whole page instead.
  const toggleFull = useCallback(() => {
    if (full) { if (document.fullscreenElement) void document.exitFullscreen().catch(() => {}); setFull(false); return; }
    setFull(true);
    void root.current?.requestFullscreen?.().catch(() => {});
  }, [full]);
  useEffect(() => {
    let was = false;
    const change = () => { const on = document.fullscreenElement === root.current; if (was && !on) setFull(false); was = on; };
    document.addEventListener("fullscreenchange", change);
    return () => document.removeEventListener("fullscreenchange", change);
  }, []);
  useEffect(() => {
    if (!full && !panel) return;
    const key = (e: KeyboardEvent) => { if (e.key !== "Escape") return; if (panel) setPanel(false); else setFull(false); };
    window.addEventListener("keydown", key);
    if (!full) return () => window.removeEventListener("keydown", key);
    const before = document.body.style.overflow; document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", key); document.body.style.overflow = before; };
  }, [full, panel]);

  const tone = state === "complete" ? "#73f427" : state === "error" ? "#ff6b78" : "#7df1ff";
  return (
    <div ref={root} role={cover ? "dialog" : "region"} aria-label={cover ? "Onyx voice mode" : "Onyx command center"}
      className={`isolate flex flex-col overflow-hidden bg-black text-white ${full || cover ? "fixed inset-0 z-[70]" : `relative ${className}`}`}>
      {/* The orb centers itself above the caption and controls. */}
      <OnyxOrb ref={orbRef} state={state} replay={replay} amplitude={amplitude} autoTasks={autoTasks} quality={settings.quality} motion={settings.motion} logoUrl={logoUrl}
          onSettled={onSettled} onStats={setStats} bottomSpace={bottomSpace ?? (full && extra ? 190 : 130)} className="!absolute inset-0 -z-10" />

      <header className={`flex items-start justify-between gap-3 px-5 sm:px-7 ${full || cover ? "pt-[calc(env(safe-area-inset-top)+1.25rem)]" : "pt-5 sm:pt-6"}`}>
        <div>
          <p className="text-2xl font-semibold leading-none tracking-[0.32em] sm:text-3xl">ONYX</p>
          <p className="mt-2 text-sm text-[#7df1ff]">{subtitle}</p>
        </div>
        <div className="flex items-center gap-2">
          {status && <span className="mr-1 hidden text-sm text-white/70 sm:inline">{status}</span>}
          <button type="button" className={quiet} onClick={() => setPanel((p) => !p)} aria-label="Orb settings" aria-expanded={panel}><Icon d={GEAR} /></button>
          {canFull && <button type="button" className={quiet} onClick={toggleFull} aria-label={full ? "Leave full screen" : "Full screen"}><Icon d={full ? SHRINK : GROW} /></button>}
          {onClose && <button type="button" className={`${round} bg-white text-black hover:bg-white/85`} onClick={onClose} aria-label="End voice mode"><Icon d={CLOSE} /></button>}
        </div>
      </header>
      {settings.stats && stats && <p className="px-5 pt-2 text-sm tabular-nums text-white/60 sm:px-7">{stats.fps} frames a second, {stats.quality} quality</p>}

      {onOrb ? <button type="button" onClick={onOrb} aria-label={label || STATE_LABEL[state]} className="min-h-0 w-full flex-1 cursor-pointer outline-none [-webkit-tap-highlight-color:transparent] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white/40" />
        : <div className="min-h-0 flex-1" />}

      <div className={`mx-auto w-full max-w-2xl px-4 sm:px-6 ${full || cover ? "pb-[calc(env(safe-area-inset-bottom)+1.25rem)]" : "pb-5"}`}>
        <div className="mb-4 text-center [text-shadow:0_1px_12px_#000,0_0_3px_#000]">
          <p key={state} role="status" className="onyx-in min-h-7 text-lg font-medium" style={{ color: tone }}>{label ?? STATE_LABEL[state]}</p>
          {said && <p className="mx-auto mt-1 line-clamp-2 max-w-lg text-sm text-white/70">“{said}”</p>}
          {caption && who && <p className="mt-2 text-sm font-medium text-white/70">{who}</p>}
          {caption && <p className="mx-auto mt-1 line-clamp-4 max-w-lg text-base leading-6 text-white">{caption}</p>}
          {note && <p role="alert" className="mx-auto mt-1 max-w-lg text-sm leading-5 text-amber-200">{note}</p>}
        </div>
        {extra?.(full)}
        <form className={`flex items-center gap-2 ${onSend ? "" : "justify-center gap-6"}`} onSubmit={(e) => { e.preventDefault(); const t = text.trim(); if (!t || !onSend) return; setText(""); (document.activeElement as HTMLElement | null)?.blur?.(); onSend(t); }}>
          <button type="button" onClick={onMic} aria-pressed={micOn} aria-label={micLabel ?? (micOn ? "Stop listening" : "Talk to Onyx")}
            className={`${round} ${micOn ? "bg-[#2eebff] text-black" : "bg-white/10 text-white hover:bg-white/20"}`}><Icon d={MIC} slash={cover && !micOn} /></button>
          {onSend && <div className="relative min-w-0 flex-1">
            {/* Inline colors: dark mode repaints text boxes otherwise. */}
            <input value={text} onFocus={onTyping} onChange={(e) => setText(e.target.value)} aria-label="Message Onyx" placeholder="Message Onyx" enterKeyHint="send" autoComplete="off"
              style={{ background: "rgb(20 21 30 / 0.85)", color: "#fff" }} className="h-12 w-full rounded-full border border-white/20 pl-5 pr-14 text-base outline-none placeholder:text-white/60 focus:border-[#2eebff]" />
            {text.trim() && <button type="submit" aria-label="Send" className="absolute right-1 top-1 grid h-10 w-10 place-items-center rounded-full bg-white text-black"><Icon d={SEND} /></button>}
          </div>}
          {onMute && <button type="button" onClick={onMute} aria-pressed={muted} aria-label={muted ? "Unmute Onyx" : "Mute Onyx"}
            className={`${round} ${muted ? "bg-red-500 text-white" : "bg-white/10 text-white hover:bg-white/20"}`}><Icon d={SOUND} slash={muted} /></button>}
        </form>
      </div>

      {panel && (
        <>
          <button type="button" aria-label="Close settings" className="absolute inset-0 z-10 cursor-default bg-black/50" onClick={() => setPanel(false)} />
          <div role="dialog" aria-label="Orb settings" className="onyx-in absolute inset-x-3 bottom-3 z-20 space-y-5 rounded-3xl border border-white/15 bg-[#0e0f17] p-5 sm:inset-x-auto sm:bottom-auto sm:right-6 sm:top-24 sm:w-[25rem]">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">Orb settings</h2>
              <button type="button" className="min-h-11 rounded-lg px-3 text-[#7df1ff] outline-none focus-visible:ring-2 focus-visible:ring-[#2eebff]" onClick={() => setPanel(false)}>Done</button>
            </div>
            <Choice label="Detail (Auto picks what this device can run smoothly)" value={settings.quality} onPick={(quality) => onSettings({ ...settings, quality })}
              options={[["auto", "Auto"], ["high", "High"], ["balanced", "Medium"], ["light", "Light"]]} />
            <Choice label="Motion" value={settings.motion} onPick={(motion) => onSettings({ ...settings, motion })}
              options={[["system", "Match device"], ["full", "Full"], ["reduced", "Reduced"]]} />
            <label className="flex min-h-11 items-center justify-between text-base">Show frames per second
              <input type="checkbox" checked={settings.stats} onChange={(e) => onSettings({ ...settings, stats: e.target.checked })} className="h-6 w-6 accent-[#2eebff]" />
            </label>
          </div>
        </>
      )}
      <style>{`@keyframes onyx-in { from { opacity: 0; transform: translateY(6px); } } .onyx-in { animation: onyx-in .35s ease-out; } @media (prefers-reduced-motion: reduce) { .onyx-in { animation: none; } }`}</style>
    </div>
  );
}
