"use client";
/**
 * AXIS voice mode (David 2026-12-04, like ChatGPT's; the living 3D orb in ./onyx-orb since 2026-12-23): a full-screen orb and a hands-free spoken conversation.
 * You talk, AXIS notices when you stop, answers out loud, then listens again. Tap the orb (or, where the device can
 * cancel AXIS's own voice from the mic, just start talking) to cut AXIS off. Mute and X to end.
 *
 * Three ways to listen, best first:
 *  - "native": App Store app 1.4+ (ios/App/App/VoiceMode.swift). Mic always open with echo cancellation, so you can
 *    talk over AXIS to interrupt.
 *  - "dictation": older app builds (Dictation.swift). Listens between answers; tap the orb to interrupt.
 *  - "web": Safari, Chrome, Edge (the browser's speech recognition). On computers an echo-cancelled mic level also
 *    lets you interrupt by talking; on iPhone/iPad Safari you tap the orb.
 * Every turn is saved in the chat like a typed question. Answers are kept short in voice mode (ask's `voice` flag),
 * which keeps the AI and voice costs low; both still count toward Settings > AI assistant's monthly limit.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { PluginListenerHandle } from "@capacitor/core";
import { Dictation, hasNativeDictation, VoiceMode, hasNativeVoiceMode, crashGuard } from "@/lib/native-app";
import { OnyxCommandCenter, useOrbSettings } from "@/components/onyx-orb/command-center";
import type { OnyxOrbHandle } from "@/components/onyx-orb/onyx-orb";
import { clipLevels, LEVEL_STEP, pretendVoice, wordMeter } from "@/components/onyx-orb/audio";
import type { OrbState } from "@/components/onyx-orb/tokens";
import { speakable, isApple, playThroughSilentMode, stopSilentClip, voiceEl, unlockVoiceEl, pickVoice, sentencesOf } from "@/lib/speech";

/** `persona` (Onyx Simulator): which simulated person answered, so it's read in that person's voice and labelled. */
export type VoiceActivity = { kind: "working" | "thinking" | "saved"; text?: string };
/** `onActivity`: what Onyx is really doing (looking something up, saving, saved), so the orb can show it. */
export type VoiceAsk = (question: string, onText: (soFar: string) => void, onActivity?: (a: VoiceActivity) => void) => Promise<{ text: string; error?: boolean; aborted?: boolean; persona?: "homeowner" | "mod"; speaker?: string }>;
type Phase = "starting" | "listening" | "thinking" | "speaking" | "paused" | "error";
type Engine = "native" | "dictation" | "web" | "none";

type Recognition = { lang: string; interimResults: boolean; continuous: boolean; start(): void; stop(): void; abort(): void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null };
const recognitionClass = () => (typeof window === "undefined" ? null
  : ((window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition }).SpeechRecognition
    ?? (window as unknown as { webkitSpeechRecognition?: new () => Recognition }).webkitSpeechRecognition ?? null));
/**
 * Safety net: if the app closed while the native voice mode was starting (a crash in 1.4's first TestFlight build),
 * this flag is still set next time, and the older Dictation way is used instead of crashing again.
 */
const markNativeStarting = (on: boolean) => (on ? crashGuard.start("voiceMode") : crashGuard.ok("voiceMode"));
const engineFor = (): Engine => (hasNativeVoiceMode() && !crashGuard.tripped("voiceMode") ? "native"
  : hasNativeDictation() ? (crashGuard.tripped("dictation") ? "none" : "dictation") : recognitionClass() ? "web" : "none");
/** Phones and tablets: no talking over AXIS in the browser (the mic would hear the speaker), tap instead. */
const touchDevice = () => typeof window !== "undefined" && (isApple() || window.matchMedia?.("(pointer: coarse)").matches);

const blobToBase64 = (b: Blob) => new Promise<string>((done, fail) => {
  const r = new FileReader();
  r.onload = () => done(String(r.result).replace(/^data:[^,]*,/, ""));
  r.onerror = () => fail(r.error);
  r.readAsDataURL(b);
});
const words = (t: string) => t.toLowerCase().replace(/[^a-z0-9' ]/g, " ").split(/\s+/).filter(Boolean);

/**
 * Reads an answer aloud while it's still being written: each finished sentence is sent off for its voice clip right
 * away, and the clips play in order. Natural voice (Google) when set up, otherwise the device's own voice.
 */
class Speaker {
  private clips: Promise<string | Blob | null>[] = [];
  private texts: string[] = [];
  private used = 0;
  private finished = false;
  private wake: (() => void) | null = null;
  private stopped = false;
  started = false;
  /** Mute Onyx: answers stay on screen, no clip is made or played. */
  quiet = false;
  private release: (() => void) | null = null;
  private levels: Float32Array | null = null;
  private words = wordMeter();
  private fake = pretendVoice();
  private playing: "clip" | "builtin" | null = null;
  /** How loud the voice is this instant, for the orb. */
  level() {
    if (this.playing === "clip") return this.levels?.[Math.floor((voiceEl?.currentTime ?? 0) / LEVEL_STEP)] ?? 0;
    if (this.playing === "builtin") return this.words.heard() ? this.words.read() : this.fake.read();
    return 0;
  }
  /** Mute or unmute partway through an answer. */
  setQuiet(on: boolean) {
    this.quiet = on;
    if (!on) return;
    window.speechSynthesis?.cancel();
    try { voiceEl?.pause(); } catch {}
    if (this.native) void VoiceMode.stopPlaying().catch(() => {});
    this.release?.();
  }
  /** Onyx Simulator: read in the homeowner's or MOD's voice instead of Onyx's. */
  persona?: "homeowner" | "mod";
  done: Promise<void>;
  constructor(private natural: boolean, private native: boolean, private onStart: () => void) { this.done = this.run(); }

  /** The whole answer so far; complete sentences get queued. */
  feed(full: string, final = false) {
    if (this.stopped) return;
    const rest = full.slice(this.used);
    let cut = rest.length;
    if (!final) {
      // Up to the last sentence end that has more text after it (so "$1,234.50" or "3.5" never get split).
      const ends = [...rest.matchAll(/[.!?](?=\s+["(A-Z0-9])/g)];
      const last = ends[ends.length - 1];
      cut = last ? last.index! + 1 : 0;
      // After the first sentence, wait for a decent chunk, so a long answer is a few clips, not many.
      if (this.texts.length > 0 && cut < 120) cut = 0;
    }
    if (cut > 0) {
      const piece = speakable(rest.slice(0, cut));
      this.used += cut;
      if (piece) {
        // First clip: just the first sentence, so the voice starts as soon as possible.
        const parts = this.texts.length === 0 ? (() => { const s = sentencesOf(piece); return s.length > 1 ? [s[0], s.slice(1).join(" ")] : [piece]; })() : [piece];
        for (const p of parts) this.queue(p);
      }
    }
    if (final) { this.finished = true; this.wake?.(); }
  }
  private queue(text: string) {
    this.texts.push(text);
    this.clips.push(this.natural && !this.quiet
      ? fetch("/api/ai/speak", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, persona: this.persona }) })
        .then((r) => (r.ok ? r.blob() : null)).catch(() => null)
      : Promise.resolve(null));
    this.wake?.();
  }
  stop() {
    this.stopped = true; this.finished = true; this.wake?.();
    window.speechSynthesis?.cancel();
    try { voiceEl?.pause(); } catch {}
    if (this.native) void VoiceMode.stopPlaying().catch(() => {});
    stopSilentClip();
  }
  private async run() {
    for (let i = 0; ; i++) {
      while (i >= this.clips.length && !this.finished) await new Promise<void>((r) => { this.wake = r; });
      if (this.stopped || i >= this.clips.length) break;
      const clip = await this.clips[i];
      if (this.stopped) break;
      if (!this.started) { this.started = true; this.onStart(); }
      if (this.quiet) continue;
      try {
        if (clip instanceof Blob && this.native) {
          const data = await blobToBase64(clip);
          markNativeStarting(true);
          try { await Promise.race([VoiceMode.play({ data }), new Promise<void>((r) => { this.release = r; })]); } finally { markNativeStarting(false); }
        }
        else if (clip instanceof Blob) await this.playHtml(clip);
        else await this.playBuiltIn(this.texts[i]);
      } catch {
        if (!this.stopped && !this.quiet) await this.playBuiltIn(this.texts[i]).catch(() => {});
      }
    }
    this.playing = null;
    stopSilentClip();
  }
  private playHtml(clip: Blob) {
    const el = voiceEl;
    if (!el) return Promise.reject(new Error("no player"));
    const url = URL.createObjectURL(clip);
    this.levels = null; this.playing = "clip";
    void clipLevels(clip).then((l) => { this.levels = l; }).catch(() => { if (this.playing === "clip") this.playing = "builtin"; });
    return new Promise<void>((done, fail) => {
      this.release = () => { URL.revokeObjectURL(url); done(); };
      el.onended = () => { URL.revokeObjectURL(url); done(); };
      el.onpause = () => { if (this.stopped) { URL.revokeObjectURL(url); done(); } };
      el.onerror = () => fail(new Error("the clip wouldn't play"));
      el.src = url;
      el.play().catch(fail);
    });
  }
  private playBuiltIn(text: string) {
    const synth = window.speechSynthesis;
    if (!synth || typeof SpeechSynthesisUtterance === "undefined") return Promise.resolve();
    this.playing = "builtin";
    return new Promise<void>((done) => {
      this.release = done;
      const u = new SpeechSynthesisUtterance(text);
      u.onboundary = () => this.words.word();
      const v = pickVoice(); if (v) u.voice = v;
      u.lang = v?.lang ?? "en-US";
      u.onend = () => done(); u.onerror = () => done();
      synth.speak(u);
    });
  }
}

/**
 * Optional for other screens (Onyx Simulator): `badge` replaces "Onyx voice", `children` shows under the captions
 * (e.g. who you're talking to).
 */
export function VoiceModeScreen({ ask, stopAnswer, naturalVoice, onClose, badge = "Onyx voice", children, intro }:
  { ask: VoiceAsk; stopAnswer: () => void; naturalVoice: boolean; onClose: () => void; badge?: string; children?: ReactNode;
    /** Read this aloud first, then listen (Onyx Simulator: the homeowner's last line, so the rep hears where things stand). */
    intro?: { text: string; persona?: "homeowner" | "mod"; speaker?: string } }) {
  const [phase, setPhase] = useState<Phase>("starting");
  const [muted, setMuted] = useState(false);
  const [caption, setCaption] = useState("");
  const [youSaid, setYouSaid] = useState("");
  const [problem, setProblem] = useState("");
  const [who, setWho] = useState("");
  const [quiet, setQuiet] = useState(false);
  const quietRef = useRef(false); quietRef.current = quiet;
  const [settings, saveSettings] = useOrbSettings();
  /** What Onyx is really doing right now, shown by the orb on top of the phase. */
  const [doing, setDoing] = useState<{ state: OrbState; text?: string } | null>(null);
  const doingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showDoing = useCallback((state: OrbState | null, text?: string, ms?: number) => {
    if (doingTimer.current) clearTimeout(doingTimer.current);
    setDoing(state ? { state, text } : null);
    if (ms) doingTimer.current = setTimeout(() => setDoing(null), ms);
  }, []);
  useEffect(() => () => { if (doingTimer.current) clearTimeout(doingTimer.current); }, []);
  const engine = useRef<Engine>("none");
  const phaseRef = useRef<Phase>("starting"); phaseRef.current = phase;
  const mutedRef = useRef(false); mutedRef.current = muted;
  const open = useRef(true);
  const turn = useRef(0);
  const speaker = useRef<Speaker | null>(null);
  const answerText = useRef("");
  const empties = useRef(0);
  const subs = useRef<Promise<PluginListenerHandle>[]>([]);
  const recog = useRef<Recognition | null>(null);
  const level = useRef(0);
  const orb = useRef<OnyxOrbHandle>(null);
  const heard = useRef(wordMeter());
  const micStream = useRef<MediaStream | null>(null);
  const audioCtx = useRef<AudioContext | null>(null);
  const loudSince = useRef(0);
  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const dropSubs = () => { subs.current.forEach((p) => void p.then((h) => h.remove())); subs.current = []; };

  /** Stops whatever AXIS is doing (thinking or talking) without leaving voice mode. */
  const cutOff = useCallback(() => {
    turn.current++;
    speaker.current?.stop(); speaker.current = null;
    stopAnswer();
    showDoing(null);
  }, [stopAnswer, showDoing]);

  /** After a long quiet spell, stop listening (saves battery) until the orb is tapped. */
  const armIdle = useCallback(() => {
    if (idleTimer.current) clearTimeout(idleTimer.current);
    idleTimer.current = setTimeout(() => {
      if (!open.current || phaseRef.current !== "listening") return;
      if (engine.current === "native") void VoiceMode.setMuted({ muted: true }).catch(() => {});
      else { try { recog.current?.abort(); } catch {} void Dictation.stop().catch(() => {}); }
      setPhase("paused");
    }, 90_000);
  }, []);

  // ───────── One turn: send what you said, read the answer aloud, then listen again ─────────
  const listenRef = useRef<() => void>(() => {});
  const handleUtterance = useCallback(async (text: string) => {
    const said = text.trim();
    if (!said || !open.current) return;
    cutOff();
    const my = ++turn.current;
    empties.current = 0;
    setYouSaid(said); setCaption(""); setProblem(""); setPhase("thinking");
    answerText.current = "";
    const sp = new Speaker(naturalVoice, engine.current === "native", () => { if (turn.current === my) setPhase("speaking"); });
    sp.quiet = quietRef.current;
    speaker.current = sp;
    const r = await ask(said, (soFar) => {
      if (turn.current !== my) return;
      answerText.current = soFar;
      setCaption(speakable(soFar));
      sp.feed(soFar);
    }, (a) => {
      if (turn.current !== my) return;
      if (a.kind === "working") { showDoing("executing", a.text); orb.current?.pulse(); }
      else if (a.kind === "saved") showDoing("complete", "Done", 1500);
      else showDoing(null);
    });
    if (turn.current !== my || r.aborted) return;
    if (r.error) showDoing("error", undefined, 2200);
    if (r.persona) sp.persona = r.persona;
    setWho(r.speaker ?? "");
    answerText.current = r.text;
    setCaption(speakable(r.text));
    sp.feed(r.text, true);
    await sp.done;
    // Muted: leave the answer up long enough to read (tap the orb to move on).
    if (sp.quiet) await new Promise((r2) => setTimeout(r2, Math.min(14_000, 1500 + r.text.length * 45)));
    if (turn.current !== my || !open.current) return;
    speaker.current = null;
    setYouSaid("");
    if (mutedRef.current) { setPhase("paused"); return; }
    listenRef.current();
  }, [ask, cutOff, naturalVoice, showDoing]);

  /** Your words while AXIS is busy: in the app with echo cancellation, talking over AXIS cuts it off. */
  const maybeBargeIn = useCallback((partial: string) => {
    const p = phaseRef.current;
    if (p !== "speaking" && p !== "thinking") return false;
    const heard = words(partial);
    if (heard.length < 2) return false;
    // Leftover echo of AXIS's own words isn't you talking.
    const axis = new Set(words(answerText.current));
    const echo = heard.filter((w) => axis.has(w)).length / heard.length;
    if (axis.size && echo > 0.7) return false;
    cutOff();
    setYouSaid(""); setCaption(""); setPhase("listening");
    return true;
  }, [cutOff]);

  // ───────── Listening, per engine ─────────
  const listen = useCallback(() => {
    if (!open.current || mutedRef.current) return;
    if (engine.current === "none") { setPhase("paused"); return; } // typing still works
    setPhase("listening"); setCaption(""); armIdle();
    const kind = engine.current;
    if (kind === "native") { void VoiceMode.setMuted({ muted: false }).catch(() => {}); return; }
    const heardNothing = () => {
      if (!open.current || phaseRef.current !== "listening") return;
      // Three quiet tries in a row: wait for a tap instead of listening forever.
      if (++empties.current >= 3) setPhase("paused"); else listenRef.current();
    };
    if (kind === "dictation") {
      dropSubs();
      subs.current.push(Dictation.addListener("result", (e) => { crashGuard.ok("dictation"); if (phaseRef.current === "listening") setCaption(e.text.trim()); }));
      subs.current.push(Dictation.addListener("end", (e) => {
        crashGuard.ok("dictation");
        dropSubs();
        if (!open.current || phaseRef.current !== "listening") return;
        const said = e.text.trim();
        if (said) void handleUtterance(said); else heardNothing();
      }));
      crashGuard.start("dictation");
      Dictation.start({ lang: "en-US" }).then(() => setTimeout(() => crashGuard.ok("dictation"), 3000)).catch((err: { code?: string; message?: string }) => {
        crashGuard.ok("dictation");
        dropSubs();
        setProblem(err.code === "denied" ? "RyzeOS isn't allowed to use the microphone. Turn on Microphone and Speech Recognition for RyzeOS in the iPhone Settings app." : err.message || "Couldn't start listening.");
        setPhase("error");
      });
      return;
    }
    const R = recognitionClass();
    if (!R) return;
    const r = new R();
    r.lang = "en-US"; r.interimResults = true; r.continuous = false;
    let finalText = "", interim = "", failed = "";
    let pause: ReturnType<typeof setTimeout> | null = null;
    r.onresult = (e) => {
      interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) finalText += res[0].transcript; else interim += res[0].transcript;
      }
      setCaption((finalText + interim).trim());
      // A short pause after you talk ends your turn (some browsers wait much longer on their own).
      if (pause) clearTimeout(pause);
      pause = setTimeout(() => { try { r.stop(); } catch {} }, 1300);
    };
    r.onerror = (e) => { if (e.error !== "no-speech" && e.error !== "aborted") failed = e.error; };
    r.onend = () => {
      if (pause) clearTimeout(pause);
      if (recog.current === r) recog.current = null;
      if (!open.current || phaseRef.current !== "listening") return;
      if (failed === "not-allowed" || failed === "service-not-allowed") {
        setProblem(isApple() ? "Safari can't use the microphone. Turn on Dictation (Settings → General → Keyboard), and allow the microphone for ryzeos.net (aA → Website Settings)." : "The microphone is blocked. Allow it for this site in your browser settings, then try again.");
        setPhase("error"); return;
      }
      if (failed === "network") { setProblem("Voice needs an internet connection. Check your signal and tap the orb to try again."); setPhase("paused"); return; }
      const said = (finalText + interim).trim();
      if (said) void handleUtterance(said); else heardNothing();
    };
    recog.current = r;
    // Some browsers only start listening from a tap: then wait for one.
    try { r.start(); } catch { recog.current = null; setPhase("paused"); }
  }, [armIdle, handleUtterance]);
  listenRef.current = listen;

  /** Stop listening right now (mute or leaving); nothing heard is sent. */
  const stopListening = () => {
    if (idleTimer.current) clearTimeout(idleTimer.current);
    const kind = engine.current;
    if (kind === "native") void VoiceMode.setMuted({ muted: true }).catch(() => {});
    if (kind === "dictation") { dropSubs(); void Dictation.stop().catch(() => {}); }
    if (recog.current) { const r = recog.current; recog.current = null; try { r.abort(); } catch {} }
  };

  /** First turn: read the intro aloud (if any), then listen. */
  const begin = () => {
    if (!intro?.text) { listen(); return; }
    const my = ++turn.current;
    setCaption(speakable(intro.text)); setWho(intro.speaker ?? ""); setPhase("thinking");
    const sp = new Speaker(naturalVoice, engine.current === "native", () => { if (turn.current === my) setPhase("speaking"); });
    sp.persona = intro.persona;
    sp.quiet = quietRef.current;
    speaker.current = sp;
    sp.feed(intro.text, true);
    void sp.done.then(() => {
      if (turn.current !== my || !open.current) return;
      speaker.current = null;
      if (mutedRef.current) { setPhase("paused"); return; }
      listenRef.current();
    });
  };

  // ───────── Start and end ─────────
  useEffect(() => {
    open.current = true;
    const kind = engineFor();
    engine.current = kind;
    if (kind === "none") { setProblem(hasNativeDictation() ? "Voice stopped working in this version of the app. Update RyzeOS from the App Store or TestFlight, then try again." : "Voice mode isn't supported in this browser. Try Safari, Chrome or Edge, or the RyzeOS app."); setPhase("error"); return; }
    if (kind === "native") {
      subs.current.push(VoiceMode.addListener("partial", (e) => {
        if (mutedRef.current) return;
        if (phaseRef.current === "listening" || phaseRef.current === "paused") { if (phaseRef.current === "paused") setPhase("listening"); setCaption(e.text); armIdle(); return; }
        if (maybeBargeIn(e.text)) setCaption(e.text);
      }));
      subs.current.push(VoiceMode.addListener("utterance", (e) => { if (!mutedRef.current) void handleUtterance(e.text); }));
      subs.current.push(VoiceMode.addListener("level", (e) => { level.current = phaseRef.current === "speaking" ? e.out : phaseRef.current === "listening" ? e.mic : 0; }));
      subs.current.push(VoiceMode.addListener("ended", (e) => { cutOff(); setProblem(`Voice mode stopped (a call or another app took over the audio${e.reason ? `, ${e.reason}` : ""}). Tap the orb to start again.`); setPhase("error"); }));
      markNativeStarting(true);
      VoiceMode.start({ lang: "en-US", pauseSeconds: 1.2 }).then(() => {
        // Clear the crash flag once it has kept running for a few seconds.
        setTimeout(() => markNativeStarting(false), 4000);
        if (open.current) begin();
      }).catch((err: { code?: string; message?: string }) => {
        markNativeStarting(false);
        setProblem(err.code === "denied" ? "RyzeOS isn't allowed to use the microphone. Turn on Microphone and Speech Recognition for RyzeOS in the iPhone Settings app." : err.message || "Couldn't start voice mode.");
        setPhase("error");
      });
    } else {
      begin();
      // On computers: an echo-cancelled mic level for the orb, and talking over AXIS interrupts it.
      if (kind === "web" && !touchDevice() && navigator.mediaDevices?.getUserMedia) {
        void navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }).then((stream) => {
          if (!open.current) { stream.getTracks().forEach((t) => t.stop()); return; }
          micStream.current = stream;
          const ctx = new AudioContext(); audioCtx.current = ctx;
          const an = ctx.createAnalyser(); an.fftSize = 1024;
          ctx.createMediaStreamSource(stream).connect(an);
          const buf = new Float32Array(an.fftSize);
          const tick = () => {
            if (!open.current || audioCtx.current !== ctx) return;
            an.getFloatTimeDomainData(buf);
            let sum = 0; for (const v of buf) sum += v * v;
            const lvl = Math.max(0, Math.min(1, (20 * Math.log10(Math.max(Math.sqrt(sum / buf.length), 1e-5)) + 55) / 45));
            const p = phaseRef.current;
            if (p === "listening") level.current = lvl;
            // Loud, steady talking for a quarter second while AXIS talks = you're interrupting.
            if (p === "speaking" && !mutedRef.current && lvl > 0.55) {
              if (!loudSince.current) loudSince.current = performance.now();
              else if (performance.now() - loudSince.current > 250) { loudSince.current = 0; cutOff(); listenRef.current(); }
            } else loudSince.current = 0;
            setTimeout(tick, 50);
          };
          tick();
        }).catch(() => {});
      }
    }
    return () => {
      open.current = false;
      turn.current++;
      if (idleTimer.current) clearTimeout(idleTimer.current);
      speaker.current?.stop(); speaker.current = null;
      dropSubs();
      if (kind === "native") void VoiceMode.stop().catch(() => {});
      if (kind === "dictation") void Dictation.stop().catch(() => {});
      if (recog.current) { try { recog.current.abort(); } catch {} recog.current = null; }
      micStream.current?.getTracks().forEach((t) => t.stop()); micStream.current = null;
      void audioCtx.current?.close().catch(() => {}); audioCtx.current = null;
    };
    // Runs once when voice mode opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ───────── The orb moves with your voice while listening and with Onyx's while it talks ─────────
  const amplitude = useCallback(() => {
    const p = phaseRef.current;
    if (p === "speaking") return engine.current === "native" ? level.current : speaker.current?.level() ?? 0;
    if (p !== "listening" || mutedRef.current) return 0;
    // Phones in the browser and older apps don't share the mic's level, only the words as they're heard.
    return engine.current === "native" || micStream.current ? level.current : heard.current.read();
  }, []);
  useEffect(() => { if (phaseRef.current === "listening" && caption) heard.current.word(); }, [caption]);

  // ───────── Buttons ─────────
  const tapOrb = () => {
    const p = phaseRef.current;
    if (engine.current !== "native") unlockVoiceEl();
    if (p === "speaking" || p === "thinking") { cutOff(); setYouSaid(""); listen(); return; }
    if (p === "paused" || p === "error") {
      if (muted) setMuted(false);
      empties.current = 0; setProblem("");
      if (engine.current === "native" && p === "error") {
        void VoiceMode.start({ lang: "en-US", pauseSeconds: 1.2 }).then(() => listenRef.current()).catch(() => setPhase("error"));
        return;
      }
      mutedRef.current = false;
      listen(); return;
    }
    // Listening in the browser or older app: tap to send what you've said now.
    if (p === "listening" && engine.current === "web") { try { recog.current?.stop(); } catch {} }
    if (p === "listening" && engine.current === "dictation") void Dictation.stop().catch(() => {});
  };
  const toggleMute = () => {
    const next = !muted;
    setMuted(next); mutedRef.current = next;
    if (next) { stopListening(); if (phaseRef.current === "listening") setPhase("paused"); }
    else if (phaseRef.current === "paused" || phaseRef.current === "listening") { empties.current = 0; listen(); }
    else if (engine.current === "native") void VoiceMode.setMuted({ muted: false }).catch(() => {});
  };

  const toggleQuiet = () => { const next = !quiet; setQuiet(next); speaker.current?.setQuiet(next); };
  /** Typed instead of said: same conversation, same spoken answer. */
  const typed = (text: string) => {
    if (engine.current !== "native") { unlockVoiceEl(); stopListening(); }
    void handleUtterance(text);
  };
  /** Tapping into the text box: stop listening, so the room isn't sent while you type. */
  const typing = () => { if (phaseRef.current === "listening") { stopListening(); setPhase("paused"); } };

  const label = muted && phase !== "speaking" && phase !== "thinking" ? "Microphone muted"
    : phase === "starting" ? "Starting…"
    : phase === "listening" ? "Listening"
    : phase === "thinking" ? "Thinking…"
    : phase === "speaking" ? (engine.current === "native" || !touchDevice() ? "Talk or tap to interrupt" : "Tap the orb to interrupt")
    : phase === "paused" ? "Tap the orb to talk" : "";

  const base: OrbState = phase === "listening" || phase === "thinking" || phase === "speaking" ? phase : phase === "error" ? "error" : "idle";
  // Real activity shows over thinking; "saved" and "error" also get their moment while the answer starts.
  const shown = doing && (phase === "thinking" || (phase === "speaking" && doing.state !== "executing")) ? doing : null;
  const simulator = badge !== "Onyx voice";
  return (
    <OnyxCommandCenter state={shown?.state ?? base} label={shown?.text ?? label} subtitle={simulator ? badge : undefined} orbRef={orb} amplitude={amplitude} autoTasks={false}
      onOrb={tapOrb} onClose={onClose} settings={settings} onSettings={saveSettings} bottomSpace={children ? 230 : 150}
      said={problem ? undefined : youSaid} who={who} caption={problem ? undefined : caption} note={problem}
      micOn={!muted} onMic={toggleMute} micLabel={muted ? "Unmute microphone" : "Mute microphone"}
      muted={quiet} onMute={simulator ? undefined : toggleQuiet} onSend={simulator ? undefined : typed} onTyping={typing}
      extra={children ? () => <div className="mb-4 text-center">{children}</div> : undefined} />
  );
}

/** Call on the tap that opens voice mode: phones only allow sound that a tap started. */
export function unlockVoiceModeAudio(naturalVoice: boolean) {
  unlockVoiceEl();
  if (isApple()) playThroughSilentMode();
  if (!naturalVoice) {
    try { const u = new SpeechSynthesisUtterance(" "); u.volume = 0; window.speechSynthesis?.speak(u); } catch {}
  }
}
