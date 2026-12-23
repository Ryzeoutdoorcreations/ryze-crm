"use client";
/**
 * Design preview for the Onyx orb: every state on a button, with the sound faked or real. It never calls Onyx, the
 * database or any paid service; the one reply it "speaks" is written below and read by the device's own voice.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { DEFAULT_ORB_SETTINGS, OnyxCommandCenter, STATE_LABEL, type OrbSettings } from "./command-center";
import { elementMeter, micMeter, pretendVoice, type Meter } from "./audio";
import type { AmplitudeSource } from "./engine";
import { ORB_STATES, type OrbState } from "./tokens";

const REPLY = "This is the design preview, so I'm not connected to your live data yet. Approve the look and I'll answer here for real.";
const ABOUT: Record<OrbState, string> = {
  idle: "Slow turning and breathing",
  listening: "Rings open up and move with the sound",
  thinking: "Particles speed up and fall into the core",
  speaking: "Energy ripples outward with the voice",
  executing: "Bursts travel outward, one per task",
  complete: "One Ryze green pulse, then back to idle",
  error: "Two soft red pulses, then back to idle",
};
const SAVE = "onyx-orb-settings";
type Source = "pretend" | "mic" | "slider" | "file";

export function OnyxOrbLab({ logoUrl }: { logoUrl?: string }) {
  const [state, setState] = useState<OrbState>("idle");
  const [replay, setReplay] = useState(0);
  const [source, setSource] = useState<Source>("pretend");
  const [slider, setSlider] = useState(0.5);
  const [micOn, setMicOn] = useState(false);
  const [muted, setMuted] = useState(false);
  const [caption, setCaption] = useState("");
  const [note, setNote] = useState("");
  const [pills, setPills] = useState(true);
  const [settings, setSettings] = useState<OrbSettings>(DEFAULT_ORB_SETTINGS);
  const meter = useRef<Meter | null>(null);
  const sliderNow = useRef(slider); sliderNow.current = slider;
  const mutedNow = useRef(muted); mutedNow.current = muted;
  const run = useRef(0);
  const player = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    try { const s = JSON.parse(localStorage.getItem(SAVE) ?? "null"); if (s) setSettings({ ...DEFAULT_ORB_SETTINGS, ...s }); } catch {}
    const runs = run; return () => { runs.current++; meter.current?.stop(); window.speechSynthesis?.cancel(); };
  }, []);
  const saveSettings = (s: OrbSettings) => { setSettings(s); try { localStorage.setItem(SAVE, JSON.stringify(s)); } catch {} };

  // One steady function for the orb; it reads whichever sound source is on right now.
  const amplitude = useCallback<AmplitudeSource>(() => meter.current?.read() ?? 0, []);
  const listenTo = (m: Meter | null) => { if (meter.current !== m) meter.current?.stop(); meter.current = m; };
  /** Stops whatever is playing out, so a tap always wins. */
  const halt = () => { run.current++; window.speechSynthesis?.cancel(); listenTo(null); setMicOn(false); setCaption(""); setNote(""); };
  const show = (s: OrbState) => { setState(s); setReplay((n) => n + 1); };

  const openMic = async (my: number) => {
    try {
      const m = await micMeter();
      if (run.current !== my) { m.stop(); return false; }
      listenTo(m); setMicOn(true); setSource("mic");
      return true;
    } catch (e) {
      if (run.current !== my) return false;
      listenTo(pretendVoice()); setSource("pretend"); setMicOn(true);
      setNote((e as DOMException)?.name === "NotAllowedError" ? "The microphone is blocked here, so the orb is following a pretend voice." : "No microphone here, so the orb is following a pretend voice.");
      return true;
    }
  };
  const startSource = (s: Source) => {
    if (s === "slider") listenTo({ read: () => sliderNow.current, stop: () => {} });
    else listenTo(pretendVoice());
  };

  /** Reads the sample reply aloud with the device's voice (or silently when muted), the orb moving along. */
  const speak = (my: number) => new Promise<void>((done) => {
    show("speaking"); setCaption(REPLY);
    const fake = pretendVoice();
    let heard = 0, over = false;
    const end = () => { if (over) return; over = true; if (run.current === my) listenTo(null); done(); };
    // Browsers don't share the sound of their own voice, only when each word starts, so each word kicks the level.
    listenTo({ read: () => { const t = (performance.now() - heard) / 1000; return heard ? Math.max(0, 0.95 * Math.exp(-t * 4.2)) : fake.read(); }, stop: () => {} });
    const synth = window.speechSynthesis;
    if (mutedNow.current || !synth || typeof SpeechSynthesisUtterance === "undefined") { setTimeout(end, 7000); return; }
    const u = new SpeechSynthesisUtterance(REPLY);
    u.lang = "en-US"; u.onboundary = () => { heard = performance.now(); }; u.onend = end; u.onerror = () => setTimeout(end, 4000);
    synth.speak(u);
    setTimeout(end, 14000);
  });
  const wait = (ms: number, my: number) => new Promise<boolean>((r) => setTimeout(() => r(run.current === my), ms));

  const answer = async () => {
    const my = run.current;
    show("thinking");
    if (!(await wait(2600, my))) return;
    await speak(my);
    if (run.current === my) { setCaption(""); show("idle"); }
  };
  const pick = (s: OrbState) => {
    halt();
    const my = run.current;
    show(s);
    if (s === "listening" || s === "speaking") { if (source === "mic") void openMic(my); else startSource(source); }
  };
  const mic = async () => {
    if (micOn) { halt(); void answer(); return; }
    halt();
    const my = run.current;
    if (await openMic(my)) show("listening");
  };
  const send = (text: string) => { halt(); setCaption(`“${text}”`); void answer(); };
  const mute = () => { const m = !muted; setMuted(m); if (m) window.speechSynthesis?.cancel(); };
  const everything = async () => {
    halt();
    const my = run.current;
    for (const [s, ms] of [["idle", 3000], ["listening", 4500], ["thinking", 4500], ["speaking", 5000], ["executing", 6000], ["complete", 3400], ["idle", 1500], ["error", 4200]] as [OrbState, number][]) {
      show(s); listenTo(s === "listening" || s === "speaking" ? pretendVoice() : null); setCaption(ABOUT[s]);
      if (!(await wait(ms, my))) return;
    }
    setCaption(""); show("idle");
  };
  const playFile = (f: File | undefined) => {
    if (!f) return;
    halt();
    const el = new Audio(URL.createObjectURL(f)); player.current = el;
    const my = run.current;
    try { listenTo(elementMeter(el)); } catch { setNote("This browser can't read that sound file."); return; }
    setSource("file"); show("speaking");
    el.onended = () => { if (run.current === my) { listenTo(null); show("idle"); } };
    el.play().catch(() => { if (run.current === my) { setNote("That file wouldn't play. Try an MP3 or WAV."); show("idle"); } });
  };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest?.("input, textarea") || e.metaKey || e.ctrlKey || e.altKey) return;
      const s = ORB_STATES[Number(e.key) - 1]; if (s) pick(s);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  const stateButton = (s: OrbState, small = false) => (
    <button key={s} type="button" aria-pressed={state === s} onClick={() => pick(s)}
      className={`min-h-11 shrink-0 rounded-full border px-4 text-base capitalize outline-none focus-visible:ring-2 focus-visible:ring-[#2eebff] ${state === s ? "border-white bg-white font-medium text-black" : `border-white/25 text-white hover:border-white/60 ${small ? "bg-black/50" : ""}`}`}>{s}</button>
  );
  return (
    <div className="min-h-[100dvh] bg-black text-white lg:grid lg:h-[100dvh] lg:grid-cols-[minmax(0,1fr)_22rem]">
      <OnyxCommandCenter className="h-[82dvh] min-h-[34rem] lg:h-full" state={state} replay={replay} amplitude={amplitude} caption={caption} note={note} status="Design preview" logoUrl={logoUrl}
        micOn={micOn} onMic={() => void mic()} muted={muted} onMute={mute} onSend={send} settings={settings} onSettings={saveSettings}
        onSettled={() => setState("idle")}
        extra={(full) => full && (
          <div className="mb-3 flex items-center gap-2">
            {pills && <div className="flex min-w-0 flex-1 gap-2 overflow-x-auto p-0.5 [scrollbar-width:none]">{ORB_STATES.map((s) => stateButton(s, true))}</div>}
            <button type="button" onClick={() => setPills(!pills)} className="mx-auto min-h-11 shrink-0 rounded-full px-3 text-sm text-white/75 outline-none focus-visible:ring-2 focus-visible:ring-[#2eebff]">{pills ? "Hide" : "Show test buttons"}</button>
          </div>
        )} />

      <aside aria-label="Test controls" className="space-y-7 border-t border-white/15 px-5 pb-[calc(env(safe-area-inset-bottom)+2rem)] pt-6 lg:overflow-y-auto lg:border-l lg:border-t-0">
        <div>
          <h1 className="text-xl font-semibold">Test every state</h1>
          <p className="mt-1 min-h-6 text-base text-white/70">{ABOUT[state]}.</p>
          <div className="mt-4 flex flex-wrap gap-2">{ORB_STATES.map((s) => stateButton(s))}</div>
          <button type="button" onClick={() => void everything()} className="mt-4 min-h-12 w-full rounded-full bg-[linear-gradient(100deg,#0891b2,#2563eb_35%,#7c3aed_65%,#c2187a)] px-5 text-base font-medium text-white outline-none focus-visible:ring-2 focus-visible:ring-white">Play all of them in order</button>
        </div>
        <div>
          <h2 className="text-lg font-semibold">Sound for listening and speaking</h2>
          <div className="mt-3 grid grid-cols-3 gap-1 rounded-xl bg-white/10 p-1">
            {([["pretend", "Pretend"], ["mic", "My mic"], ["slider", "By hand"]] as [Source, string][]).map(([v, text]) => (
              <button key={v} type="button" aria-pressed={source === v}
                onClick={() => { const s = state === "speaking" ? "speaking" : "listening"; halt(); setSource(v); show(s); if (v === "mic") void openMic(run.current); else startSource(v); }}
                className={`min-h-11 rounded-lg text-sm outline-none focus-visible:ring-2 focus-visible:ring-[#2eebff] ${source === v ? "bg-white font-medium text-black" : "text-white/80"}`}>{text}</button>
            ))}
          </div>
          {source === "slider" && (
            <label className="mt-4 block text-base text-white/80">Loudness: {Math.round(slider * 100)}%
              <input type="range" min={0} max={1} step={0.01} value={slider} onChange={(e) => setSlider(Number(e.target.value))} className="mt-2 h-11 w-full accent-[#2eebff]" />
            </label>
          )}
          <label className="mt-4 flex min-h-12 cursor-pointer items-center justify-center rounded-full border border-white/25 px-4 text-base focus-within:ring-2 focus-within:ring-[#2eebff] hover:border-white/60">Play a sound file
            <input type="file" accept="audio/*" className="sr-only" onChange={(e) => { playFile(e.target.files?.[0]); e.target.value = ""; }} />
          </label>
          <p className="mt-2 text-sm leading-5 text-white/65">The orb follows the file&apos;s real sound, the same way it will follow Onyx&apos;s voice. The microphone is only measured for loudness, never recorded.</p>
        </div>
        <p className="hidden text-sm text-white/65 lg:block">Keys 1 to 7 switch states: {ORB_STATES.map((s, i) => `${i + 1} ${STATE_LABEL[s] === "Ready" ? "idle" : s}`).join(", ")}.</p>
      </aside>
    </div>
  );
}
