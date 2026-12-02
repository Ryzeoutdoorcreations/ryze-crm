"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Capacitor, type PluginListenerHandle } from "@capacitor/core";
import { Dictation, hasNativeDictation } from "@/lib/native-app";

type Msg = { role: "user" | "assistant"; text: string; status?: string; model?: "quick" | "deep"; error?: boolean; pending?: boolean; stopped?: boolean };
type Chat = { id: string; title: string; updated: number; msgs: Msg[] };
const newId = () => Math.random().toString(36).slice(2, 10);
const titleOf = (msgs: Msg[]) => { const q = msgs.find((m) => m.role === "user")?.text.trim() ?? "New chat"; return q.length > 48 ? `${q.slice(0, 46).trimEnd()}…` : q; };
function whenLabel(t: number) {
  const d = new Date(t), today = new Date(); today.setHours(0, 0, 0, 0);
  const days = Math.floor((today.getTime() - new Date(d).setHours(0, 0, 0, 0)) / 86400000);
  return days <= 0 ? "Today" : days === 1 ? "Yesterday" : days < 7 ? "Previous 7 days" : "Older";
}

/* ───────── Small line icons, like ChatGPT's ───────── */
const Icon = ({ d, className = "h-[18px] w-[18px]" }: { d: string; className?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true"><path d={d} /></svg>);
const I = {
  copy: "M9 9h10v10H9zM5 15V5h10",
  check: "M5 12.5l4.5 4.5L19 7.5",
  speaker: "M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11",
  stopSquare: "M7 7h10v10H7z",
  redo: "M4 12a8 8 0 0 1 14-5.3L20 9M20 4v5h-5M20 12a8 8 0 0 1-14 5.3L4 15M4 20v-5h5",
  brain: "M12 5a3 3 0 0 0-5.8 1A3 3 0 0 0 4 11a3 3 0 0 0 2 5 3 3 0 0 0 6 1zM12 5a3 3 0 0 1 5.8 1A3 3 0 0 1 20 11a3 3 0 0 1-2 5 3 3 0 0 1-6 1zM12 5v12",
  pencil: "M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4",
  menu: "M4 7h16M4 12h16M4 17h10",
  newChat: "M12 20h8M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z",
  mic: "M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21",
  up: "M12 19V5M5.5 11.5L12 5l6.5 6.5",
  down: "M12 5v14M5.5 12.5L12 19l6.5-6.5",
  trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13",
  close: "M6 6l12 12M18 6L6 18",
};

/* ───────── Voice: the phone's or computer's own speech, free ───────── */
type Recognition = { lang: string; interimResults: boolean; continuous: boolean; start(): void; stop(): void; abort(): void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null };
const recognitionClass = () => (typeof window === "undefined" ? null
  : ((window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition }).SpeechRecognition
    ?? (window as unknown as { webkitSpeechRecognition?: new () => Recognition }).webkitSpeechRecognition ?? null));

/** What gets read aloud: the answer without links, bullets or markdown symbols. */
const speakable = (t: string) => t.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/#(\d)/g, "number $1").replace(/[*_`#>]/g, "").replace(/\s*[·|]\s*|\s+[—–]\s+/g, ", ").replace(/^\s*([-•]|\d+[.)])\s+/gm, "")
  .split(/\n+/).map((l) => l.trim()).filter(Boolean).map((l) => (/[.!?:;,]$/.test(l) ? l : `${l}.`)).join(" ").replace(/\s+/g, " ").trim();

/** iPhone or iPad (iPadOS reports itself as a Mac with a touch screen). */
const isApple = () => typeof navigator !== "undefined" && (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));

/**
 * iPhones mute web audio in Silent mode unless the page asks for "playback" audio (like a music app). Two ways, both free:
 * Safari 16.4+'s audioSession setting, and quietly playing a silent clip, which switches older iPhones over too.
 * Both have to start from a tap.
 */
let silentClip: HTMLAudioElement | null = null;
function silentWavUrl() {
  const rate = 8000, n = rate / 2; // half a second of silence
  const buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
  const str = (o: number, t: string) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
  str(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); str(8, "WAVE"); str(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, "data"); v.setUint32(40, n * 2, true);
  return URL.createObjectURL(new Blob([buf], { type: "audio/wav" }));
}
function playThroughSilentMode() {
  try { const nav = navigator as Navigator & { audioSession?: { type: string } }; if (nav.audioSession) nav.audioSession.type = "playback"; } catch {}
  try {
    if (!silentClip) { silentClip = new Audio(silentWavUrl()); silentClip.loop = true; silentClip.setAttribute("playsinline", ""); }
    void silentClip.play().catch(() => {});
  } catch {}
}
function stopSilentClip() { try { silentClip?.pause(); } catch {} }

/** One audio player for the natural voice. iPhones only let it play later if it was started by a tap, so taps "unlock" it. */
let voiceEl: HTMLAudioElement | null = null;
function unlockVoiceEl() {
  try {
    if (!voiceEl) { voiceEl = new Audio(); voiceEl.setAttribute("playsinline", ""); }
    if (!voiceEl.paused) return;
    voiceEl.src = silentWavUrl();
    void voiceEl.play().then(() => voiceEl?.pause()).catch(() => {});
  } catch {}
}

function pickVoice(): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis?.getVoices() ?? [];
  // Only voices already on the device: "Enhanced" voices that aren't downloaded, and some online voices, play nothing.
  const en = voices.filter((v) => v.lang?.toLowerCase().replace("_", "-").startsWith("en-us") && v.localService !== false);
  return en.find((v) => v.default) ?? en.find((v) => /samantha|google us english|aria|jenny/i.test(v.name) && !/enhanced|premium/i.test(v.name)) ?? en.find((v) => !/enhanced|premium/i.test(v.name)) ?? null;
}

/** Splits at the end of a sentence only, never inside "$1,234.50" or "3.5". */
const sentencesOf = (text: string) => text.split(/(?<=[.!?])\s+(?=[A-Z"(])/).map((x) => x.trim()).filter(Boolean);

/** Short pieces: Chrome stops reading after about 15 seconds of one long utterance. */
function chunks(text: string) {
  const out: string[] = [];
  for (const sentence of sentencesOf(text)) {
    const last = out[out.length - 1];
    if (last && last.length + sentence.length < 180) out[out.length - 1] = `${last} ${sentence}`; else out.push(sentence);
  }
  return out.map((c) => c.trim()).filter(Boolean);
}

/** Clips for the natural voice: a short first one so reading starts quickly, then bigger ones (at most 6). */
function voiceParts(text: string) {
  const sentences = sentencesOf(text);
  if (!sentences.length) return [];
  const out = [sentences[0]];
  for (const sentence of sentences.slice(1)) {
    const last = out[out.length - 1];
    if (out.length > 1 && (last.length + sentence.length < 450 || out.length >= 6)) out[out.length - 1] = `${last} ${sentence}`; else out.push(sentence);
  }
  return out;
}

/* ───────── Answer formatting: paragraphs, bullets, bold and in-app links ───────── */
function inline(text: string, key: string) {
  const out: React.ReactNode[] = [];
  const re = /\[([^\]]+)\]\((\/[^)\s]*)\)|\*\*([^*]+)\*\*|`([^`]+)`/g;
  let last = 0, m: RegExpExecArray | null, i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    if (m[1]) out.push(<Link key={`${key}-${i++}`} href={m[2]} className="font-medium text-violet-700 underline decoration-violet-300 underline-offset-2">{m[1]}</Link>);
    else if (m[3]) out.push(<strong key={`${key}-${i++}`} className="font-semibold">{m[3]}</strong>);
    else out.push(<code key={`${key}-${i++}`} className="rounded bg-slate-100 px-1 py-0.5 text-[0.9em]">{m[4]}</code>);
    last = re.lastIndex;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}
function Answer({ text }: { text: string }) {
  const blocks = text.split(/\n{2,}/);
  return (
    <div className="space-y-3">
      {blocks.map((b, bi) => {
        const lines = b.split("\n").filter((l) => l.trim());
        const h = lines.length === 1 && /^#{1,4}\s+/.exec(lines[0]);
        if (h) return <h3 key={bi} className="pt-1 text-[17px] font-semibold text-slate-900">{inline(lines[0].replace(/^#{1,4}\s+/, ""), `${bi}`)}</h3>;
        const numbered = lines.length > 0 && lines.every((l) => /^\s*\d+[.)]\s+/.test(l));
        if (numbered) return (
          <ol key={bi} className="list-decimal space-y-1.5 pl-6 marker:text-slate-500">
            {lines.map((l, li) => <li key={li} className="pl-1">{inline(l.replace(/^\s*\d+[.)]\s+/, ""), `${bi}-${li}`)}</li>)}
          </ol>
        );
        const bullets = lines.length > 0 && lines.every((l) => /^\s*([-•*]|\d+[.)])\s+/.test(l));
        if (bullets) return (
          <ul key={bi} className="list-disc space-y-1.5 pl-6 marker:text-slate-400">
            {lines.map((l, li) => <li key={li} className="pl-1">{inline(l.replace(/^\s*([-•*]|\d+[.)])\s+/, ""), `${bi}-${li}`)}</li>)}
          </ul>
        );
        return <p key={bi} className="whitespace-pre-wrap">{lines.map((l, li) => <span key={li}>{li > 0 && <br />}{inline(l.replace(/^\s*[-•*]\s+/, "• "), `${bi}-${li}`)}</span>)}</p>;
      })}
    </div>
  );
}

export function AssistantChat({ userId, firstName, suggestions, naturalVoice = false }: { userId: string; firstName: string; suggestions: string[]; naturalVoice?: boolean }) {
  const storeKey = `ryze-ai:${userId}`;
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [readAloud, setReadAloud] = useState(false);
  const [speakingIdx, setSpeakingIdx] = useState<number | null>(null);
  const [micSupported, setMicSupported] = useState(true);
  const [micHint, setMicHint] = useState("");
  const [micFix, setMicFix] = useState(false);
  const recog = useRef<Recognition | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const viaVoice = useRef(false);

  // Past chats live on this device (per person), like ChatGPT's chat list, so they survive switching screens.
  const [chats, setChats] = useState<Chat[]>([]);
  const [chatId, setChatId] = useState(newId);
  const [showHistory, setShowHistory] = useState(false);
  const loaded = useRef(false);
  useEffect(() => {
    let list: Chat[] = [];
    try { const saved = JSON.parse(localStorage.getItem(`${storeKey}:chats`) ?? "null"); if (Array.isArray(saved)) list = saved; } catch {}
    try {
      // The old single conversation becomes the first saved chat.
      const old = JSON.parse(localStorage.getItem(storeKey) ?? "null");
      if (Array.isArray(old) && old.length && !list.length) list = [{ id: newId(), title: titleOf(old), updated: Date.now(), msgs: old.filter((m: Msg) => !m.pending) }];
      localStorage.removeItem(storeKey);
    } catch {}
    setChats(list);
    // Pick up where you left off if the last chat was in the past hour; otherwise start fresh, like ChatGPT.
    const recent = list[0];
    if (recent && Date.now() - recent.updated < 60 * 60 * 1000) { setChatId(recent.id); setMsgs(recent.msgs); }
    loaded.current = true;
    try { setReadAloud(localStorage.getItem("ryze-ai:readAloud") === "1"); } catch {}
    setMicSupported(!!recognitionClass() || hasNativeDictation());
    window.speechSynthesis?.getVoices(); // loads the voice list early on Chrome
  }, [storeKey]);
  useEffect(() => {
    if (!loaded.current) return;
    const done = msgs.filter((m) => !m.pending);
    setChats((all) => {
      const same = all.find((c) => c.id === chatId);
      if (same && JSON.stringify(same.msgs) === JSON.stringify(done.slice(-40))) return all; // just opened, nothing new
      const rest = all.filter((c) => c.id !== chatId);
      const next = done.length ? [{ id: chatId, title: all.find((c) => c.id === chatId)?.title || titleOf(done), updated: Date.now(), msgs: done.slice(-40) }, ...rest] : rest;
      const kept = next.slice(0, 30);
      try { localStorage.setItem(`${storeKey}:chats`, JSON.stringify(kept)); } catch {}
      return kept;
    });
  }, [msgs, chatId, storeKey]);
  // Follow the answer as it streams in, unless you've scrolled up to read something.
  const [atBottom, setAtBottom] = useState(true);
  useEffect(() => {
    const onScroll = () => setAtBottom(window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 160);
    onScroll(); window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  const followRef = useRef(true); followRef.current = atBottom;
  useEffect(() => { if (followRef.current && msgs.length) bottom.current?.scrollIntoView({ block: "end" }); }, [msgs]);
  const toBottom = () => bottom.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  useEffect(() => () => { window.speechSynthesis?.cancel(); recog.current?.abort(); }, []);
  useEffect(() => { const b = box.current; if (b) { b.style.height = "auto"; b.style.height = `${Math.min(b.scrollHeight, 140)}px`; } }, [input]);

  const speakRun = useRef(0);
  const [soundHint, setSoundHint] = useState(false);
  const stopSpeaking = () => { speakRun.current++; window.speechSynthesis?.cancel(); stopSilentClip(); try { voiceEl?.pause(); } catch {} setSpeakingIdx(null); };
  const speakBuiltIn = useCallback((text: string, idx: number) => {
    const synth = window.speechSynthesis;
    if (!synth || typeof SpeechSynthesisUtterance === "undefined") { setMicHint("This browser can't read answers aloud."); return; }
    const run = ++speakRun.current;
    const parts = chunks(speakable(text));
    if (!parts.length) return;
    const voice = pickVoice();
    let i = 0;
    const next = () => {
      if (run !== speakRun.current) return;
      if (i >= parts.length) { stopSilentClip(); setSpeakingIdx((cur) => (cur === idx ? null : cur)); return; }
      const u = new SpeechSynthesisUtterance(parts[i++]);
      if (voice) u.voice = voice;
      u.lang = voice?.lang ?? "en-US";
      u.rate = 1; u.volume = 1;
      u.onend = next;
      u.onerror = (e) => { if (e.error !== "interrupted" && e.error !== "canceled") next(); };
      synth.speak(u);
    };
    setSpeakingIdx(idx);
    if (isApple()) { playThroughSilentMode(); setSoundHint(true); }
    synth.resume(); // Chrome can get stuck "paused"
    // Safari drops a speak() that comes right after cancel(), so only cancel when something is playing, then wait a moment.
    if (synth.speaking || synth.pending) { synth.cancel(); setTimeout(next, 150); } else next();
  }, []);
  /**
   * Natural voice (Google) when it's set up: plays as a normal audio clip, so it works on Silent too.
   * To start fast, the first sentence is its own short clip, and all clips are made at the same time while the first plays.
   * Falls back to the built-in voice and says why.
   */
  const speak = useCallback((text: string, idx: number) => {
    if (!naturalVoice) return speakBuiltIn(text, idx);
    window.speechSynthesis?.cancel();
    unlockVoiceEl();
    const run = ++speakRun.current;
    setSpeakingIdx(idx);
    const parts = voiceParts(speakable(text));
    if (!parts.length) { setSpeakingIdx(null); return; }
    const clips = parts.map((t) => fetch("/api/ai/speak", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: t }) })
      .then(async (r) => {
        if (!r.ok) throw new Error(((await r.json().catch(() => null)) as { error?: string } | null)?.error || `Error ${r.status}`);
        return URL.createObjectURL(await r.blob());
      }));
    clips.forEach((c) => c.catch(() => {})); // failures are handled when each clip's turn comes
    void (async () => {
      for (let i = 0; i < clips.length; i++) {
        try {
          const url = await clips[i];
          if (run !== speakRun.current || !voiceEl) return;
          const el = voiceEl;
          await new Promise<void>((done, fail) => {
            el.onended = () => { URL.revokeObjectURL(url); done(); };
            el.onerror = () => fail(new Error("the clip wouldn't play"));
            el.src = url;
            el.play().catch(fail);
          });
          if (i === 0) setMicHint("");
        } catch (e) {
          if (run !== speakRun.current) return;
          // Say why, so a broken natural voice doesn't hide behind the phone's voice.
          const why = e instanceof Error ? e.message : String(e);
          setMicHint(`Natural voice didn't play (${/NotAllowed/i.test(why) ? "the phone blocked it, tap Listen again" : why}). Using the phone's voice.`);
          speakBuiltIn(parts.slice(i).join(" "), idx);
          return;
        }
      }
      if (run === speakRun.current) setSpeakingIdx((cur) => (cur === idx ? null : cur));
    })();
  }, [naturalVoice, speakBuiltIn]);
  /** iPhone and iPad only let a page talk after a tap, so "unlock" speech on the tap that sends the question. */
  const unlockSpeech = () => {
    try {
      const s = window.speechSynthesis;
      if (naturalVoice) { unlockVoiceEl(); return; }
      if (isApple()) playThroughSilentMode();
      if (!s || s.speaking || s.pending) return;
      const u = new SpeechSynthesisUtterance(" ");
      u.volume = 0;
      s.speak(u);
    } catch {}
  };

  const abortRef = useRef<AbortController | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [copied, setCopied] = useState<number | null>(null);
  const stopAnswer = () => abortRef.current?.abort();
  const copy = (text: string, i: number) => {
    void navigator.clipboard?.writeText(text).then(() => { setCopied(i); setTimeout(() => setCopied((c) => (c === i ? null : c)), 1500); }).catch(() => {});
  };
  const startEdit = (i: number) => { setEditing(i); setInput(msgs[i].text); setTimeout(() => box.current?.focus(), 0); };
  const submit = () => { if (editing !== null) void send(input, { history: msgs.slice(0, editing) }); else void send(input); };

  async function send(question: string, opts: { deep?: boolean; history?: Msg[] } = {}) {
    const q = question.trim();
    if (!q || busy) return;
    stopSpeaking();
    const spoken = viaVoice.current; viaVoice.current = false;
    if (spoken || readAloud) unlockSpeech();
    const base = (opts.history ?? msgs).filter((m) => !m.error);
    const next: Msg[] = [...base, { role: "user", text: q }, { role: "assistant", text: "", pending: true, status: "Thinking…" }];
    const idx = next.length - 1;
    setMsgs(next); setInput(""); setBusy(true); setEditing(null);
    followRef.current = true; setAtBottom(true);
    const ctrl = new AbortController(); abortRef.current = ctrl;
    const update = (f: (m: Msg) => Msg) => setMsgs((all) => all.map((m, i) => (i === idx ? f(m) : m)));
    let answer = "";
    try {
      const r = await fetch("/api/ai/ask", { method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store", signal: ctrl.signal,
        body: JSON.stringify({ deep: !!opts.deep, messages: next.slice(0, -1).map(({ role, text }) => ({ role, text })) }) });
      if (!r.ok || !r.body) {
        const err = await r.json().catch(() => ({}));
        update((m) => ({ ...m, pending: false, error: true, status: undefined, text: err.error ?? "Couldn't reach the assistant. Check your connection and try again." }));
        return;
      }
      const reader = r.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let nl: number;
        while ((nl = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, nl).trim(); buf = buf.slice(nl + 1);
          if (!line) continue;
          const e = JSON.parse(line);
          if (e.type === "text") { answer += e.text; update((m) => ({ ...m, text: answer, status: undefined })); }
          else if (e.type === "status") { if (answer && !answer.endsWith("\n\n")) answer += "\n\n"; update((m) => ({ ...m, status: e.text })); }
          else if (e.type === "error") { answer = e.text; update((m) => ({ ...m, text: e.text, error: true, status: undefined })); }
          else if (e.type === "done") update((m) => ({ ...m, model: e.model }));
        }
      }
      answer = answer.trim();
      update((m) => ({ ...m, pending: false, status: undefined, text: m.error ? m.text : answer || "I couldn't come up with an answer. Try asking another way." }));
      if (answer && (spoken || readAloud)) speak(answer, idx); else stopSilentClip();
    } catch {
      if (ctrl.signal.aborted) update((m) => ({ ...m, pending: false, stopped: true, status: undefined, text: answer.trim() }));
      else update((m) => ({ ...m, pending: false, error: true, status: undefined, text: answer || "Couldn't reach the assistant. Check your connection and try again." }));
    } finally {
      if (!answer) stopSilentClip();
      if (abortRef.current === ctrl) abortRef.current = null;
      setBusy(false);
    }
  }

  /** Why voice didn't work, in plain words with the exact setting to change on this device. */
  function micBlockedHint(error: string) {
    const app = Capacitor.isNativePlatform();
    const homeScreen = !app && (window.matchMedia?.("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true);
    if (app) return "Voice in the app arrives with the next RyzeOS update in the App Store. For now, tap the microphone on your keyboard to dictate.";
    if (isApple() && homeScreen) return "Voice doesn't work in the home screen shortcut. Use the RyzeOS app from the App Store (or ryzeos.net in Safari), or tap the microphone on your keyboard to dictate.";
    if (isApple() && error === "service-not-allowed") return "Dictation is off on this phone. Open Settings → General → Keyboard and turn on Enable Dictation, then try again.";
    if (isApple()) return "Safari blocked the microphone. Tap aA in the address bar → Website Settings → Microphone → Allow, then try again.";
    return "Microphone access is blocked. Allow the microphone for this site in your browser settings, then try again.";
  }

  const nativeSubs = useRef<Promise<PluginListenerHandle>[]>([]);
  const dropNativeSubs = () => { nativeSubs.current.forEach((p) => void p.then((h) => h.remove())); nativeSubs.current = []; };
  useEffect(() => () => { if (hasNativeDictation()) { void Dictation.stop().catch(() => {}); dropNativeSubs(); } }, []);

  /** In the App Store app: Apple's own speech recognizer, since iPhone blocks the website kind inside apps. */
  async function startNativeMic() {
    stopSpeaking();
    dropNativeSubs();
    setMicHint(""); setMicFix(false); setListening(true);
    nativeSubs.current.push(Dictation.addListener("result", (e) => setInput(e.text.trimStart())));
    nativeSubs.current.push(Dictation.addListener("end", (e) => {
      dropNativeSubs(); setListening(false);
      const said = e.text.trim();
      if (said) { viaVoice.current = true; void send(said); }
      else if (e.error) setMicHint(`Couldn't hear you (${e.error}). Tap the mic and try again.`);
      else setMicHint("I didn't hear anything. Tap the mic and try again.");
    }));
    try {
      await Dictation.start({ lang: "en-US" });
    } catch (err) {
      dropNativeSubs(); setListening(false);
      const denied = (err as { code?: string }).code === "denied";
      setMicHint(denied ? "RyzeOS isn't allowed to use the microphone. Tap Open Settings, turn on Microphone and Speech Recognition, then come back and try again."
        : `${(err as Error).message || "Couldn't start listening."} Tap the mic and try again.`);
      setMicFix(denied);
    }
  }

  function toggleMic() {
    if (hasNativeDictation()) {
      if (listening) { void Dictation.stop().catch(() => setListening(false)); return; }
      void startNativeMic(); return;
    }
    if (listening) { recog.current?.stop(); return; }
    const R = recognitionClass();
    if (!R) { setMicHint("Talking to the assistant isn't supported in this browser. Tap the microphone on your keyboard to dictate instead."); return; }
    stopSpeaking();
    unlockSpeech();
    const r = new R();
    r.lang = "en-US"; r.interimResults = true; r.continuous = false;
    let finalText = "";
    let failed = false;
    r.onresult = (e) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) finalText += res[0].transcript; else interim += res[0].transcript;
      }
      setInput((finalText + interim).trimStart());
    };
    r.onerror = (e) => {
      failed = e.error !== "no-speech" && e.error !== "aborted";
      setMicHint(e.error === "not-allowed" || e.error === "service-not-allowed" ? micBlockedHint(e.error)
        : e.error === "no-speech" ? "I didn't hear anything. Tap the mic and try again."
        : e.error === "audio-capture" ? "No microphone was found. Check that nothing else is using it, then try again."
        : e.error === "network" ? "Voice needs an internet connection. Check your signal, then try again." : "");
      // Some phones never send "end" after an error, which left the mic stuck on "Listening…".
      setListening(false);
      if (recog.current === r) recog.current = null;
      try { r.abort(); } catch {}
    };
    r.onend = () => {
      setListening(false); if (recog.current === r) recog.current = null;
      const said = finalText.trim();
      if (said && !failed) { viaVoice.current = true; void send(said); }
    };
    recog.current = r;
    setMicHint(""); setMicFix(false); setListening(true);
    try { r.start(); } catch { setListening(false); recog.current = null; }
  }

  const toggleReadAloud = () => {
    const v = !readAloud; setReadAloud(v);
    try { localStorage.setItem("ryze-ai:readAloud", v ? "1" : "0"); } catch {}
    if (!v) stopSpeaking(); else unlockSpeech();
  };
  const clear = () => { stopAnswer(); stopSpeaking(); setMsgs([]); setMicHint(""); setEditing(null); setInput(""); setChatId(newId()); setShowHistory(false); };
  const openChat = (c: Chat) => { stopAnswer(); stopSpeaking(); setChatId(c.id); setMsgs(c.msgs); setMicHint(""); setEditing(null); setShowHistory(false); setTimeout(() => bottom.current?.scrollIntoView({ block: "end" }), 0); };
  const deleteChat = (id: string) => { if (id === chatId) clear(); setChats((all) => { const kept = all.filter((c) => c.id !== id); try { localStorage.setItem(`${storeKey}:chats`, JSON.stringify(kept)); } catch {} return kept; }); };
  const lastQuestion = [...msgs].reverse().find((m) => m.role === "user")?.text;

  const iconBtn = "grid h-9 w-9 place-items-center rounded-lg text-slate-500 active:bg-slate-100 hover:bg-slate-100";
  const groups = chats.reduce<{ label: string; items: Chat[] }[]>((out, c) => {
    const label = whenLabel(c.updated);
    const g = out.find((x) => x.label === label);
    if (g) g.items.push(c); else out.push({ label, items: [c] });
    return out;
  }, []);
  const lastAnswerIdx = msgs.length - 1;

  return (
    <div className="mx-auto flex max-w-3xl flex-col">
      {/* Top: chat list, name, read aloud and new chat, like ChatGPT */}
      <div className="flex items-center gap-1 pb-1">
        <button type="button" onClick={() => setShowHistory(true)} aria-label="Your chats" className={iconBtn}><Icon d={I.menu} className="h-5 w-5" /></button>
        <h1 className="flex-1 text-center text-[17px] font-semibold text-slate-900">AXIS</h1>
        <button type="button" onClick={toggleReadAloud} aria-pressed={readAloud} aria-label={readAloud ? "Stop reading answers aloud" : "Read answers aloud"}
          title={readAloud ? "Reading answers aloud" : "Read answers aloud"}
          className={`${iconBtn} ${readAloud ? "bg-violet-100 text-violet-700" : ""}`}><Icon d={I.speaker} className="h-5 w-5" /></button>
        <button type="button" onClick={clear} aria-label="New chat" title="New chat" className={iconBtn}><Icon d={I.newChat} className="h-5 w-5" /></button>
      </div>

      {msgs.length === 0 && (
        <div className="flex flex-col items-center gap-5 px-1 pb-48 pt-[8vh] text-center">
          <div className="grid h-12 w-12 place-items-center rounded-full bg-violet-700 text-2xl text-white">✨</div>
          <h2 className="text-2xl font-semibold text-slate-900">What can I help with, {firstName}?</h2>
          <div className="grid w-full gap-2 sm:grid-cols-2">
            {suggestions.map((s) => (
              <button key={s} type="button" onClick={() => void send(s)}
                className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-left text-sm text-slate-700 active:bg-slate-100 hover:bg-slate-100">{s}</button>
            ))}
          </div>
        </div>
      )}

      <ol className="space-y-6 pb-48 pt-2">
        {msgs.map((m, i) => (
          <li key={i}>
            {m.role === "user" ? (
              <div className="group flex flex-col items-end">
                <div className={`max-w-[85%] whitespace-pre-wrap rounded-3xl bg-slate-100 px-4 py-2.5 text-[16px] leading-7 text-slate-900 ${editing === i ? "ring-2 ring-violet-400" : ""}`}>{m.text}</div>
                {!busy && (
                  <div className="mt-1 flex gap-0.5 text-slate-400">
                    <button type="button" onClick={() => copy(m.text, i)} aria-label="Copy" className="grid h-8 w-8 place-items-center rounded-lg active:bg-slate-100 hover:bg-slate-100"><Icon d={copied === i ? I.check : I.copy} className="h-4 w-4" /></button>
                    <button type="button" onClick={() => startEdit(i)} aria-label="Edit message" className="grid h-8 w-8 place-items-center rounded-lg active:bg-slate-100 hover:bg-slate-100"><Icon d={I.pencil} className="h-4 w-4" /></button>
                  </div>
                )}
              </div>
            ) : (
              <div className="text-[16px] leading-7 text-slate-900">
                {m.text ? <div className={m.error ? "rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-amber-900" : ""}><Answer text={m.text} /></div> : null}
                {m.pending && !m.text && !m.status && <span className="inline-block h-3.5 w-3.5 animate-pulse rounded-full bg-slate-900" aria-label="Thinking" />}
                {m.status && <p className="mt-1 flex items-center gap-2 text-sm text-slate-500"><span className="inline-block h-2.5 w-2.5 animate-pulse rounded-full bg-slate-900" />{m.status}</p>}
                {m.stopped && <p className="mt-1 text-sm text-slate-400">{m.text ? "Stopped" : "You stopped this answer."}</p>}
                {!m.pending && (
                  <div className="mt-1.5 flex items-center gap-0.5 text-slate-500">
                    {m.text && !m.error && <button type="button" onClick={() => copy(m.text, i)} aria-label="Copy" title="Copy" className={iconBtn}><Icon d={copied === i ? I.check : I.copy} /></button>}
                    {m.text && !m.error && <button type="button" onClick={() => (speakingIdx === i ? stopSpeaking() : speak(m.text, i))} aria-label={speakingIdx === i ? "Stop reading" : "Read aloud"} title={speakingIdx === i ? "Stop reading" : "Read aloud"}
                      className={`${iconBtn} ${speakingIdx === i ? "text-violet-700" : ""}`}><Icon d={speakingIdx === i ? I.stopSquare : I.speaker} /></button>}
                    {i === lastAnswerIdx && lastQuestion && (
                      <button type="button" disabled={busy} onClick={() => void send(lastQuestion, { history: msgs.slice(0, i - 1) })} aria-label="Try again" title="Try again" className={iconBtn}><Icon d={I.redo} /></button>
                    )}
                    {i === lastAnswerIdx && m.model === "quick" && lastQuestion && (
                      <button type="button" disabled={busy} onClick={() => void send(lastQuestion, { deep: true, history: msgs.slice(0, i - 1) })}
                        className="ml-1 flex h-8 items-center gap-1.5 rounded-full border border-slate-200 px-3 text-xs font-medium text-slate-600 active:bg-slate-100 hover:bg-slate-100"><Icon d={I.brain} className="h-4 w-4" />Think harder</button>
                    )}
                    {m.model === "deep" && <span className="ml-1 text-xs text-slate-400">Thought harder</span>}
                  </div>
                )}
              </div>
            )}
          </li>
        ))}
        {/* Scrolling here leaves room for the composer and the tab bar below it */}
        <div ref={bottom} className="scroll-mb-[calc(12rem+env(safe-area-inset-bottom))]" />
      </ol>

      {/* Composer: one rounded box above the bottom tab bar, like ChatGPT */}
      <div className="fixed inset-x-0 bottom-[calc(3.6rem+env(safe-area-inset-bottom))] z-30 bg-gradient-to-t from-slate-50 via-slate-50 to-transparent px-3 pb-2 pt-6 md:px-8">
        <div className="relative mx-auto max-w-3xl">
          {!atBottom && msgs.length > 0 && (
            <button type="button" onClick={toBottom} aria-label="Scroll to the newest message"
              className="absolute -top-12 left-1/2 grid h-9 w-9 -translate-x-1/2 place-items-center rounded-full border border-slate-200 bg-white text-slate-600 shadow-md"><Icon d={I.down} /></button>
          )}
          {micHint && <p className="mb-1.5 px-2 text-xs text-amber-800">{micHint}
            {micFix && <button type="button" onClick={() => void Dictation.openSettings().catch(() => {})} className="ml-2 rounded-full border border-amber-700 px-2.5 py-0.5 font-medium text-amber-900">Open Settings</button>}</p>}
          {soundHint && speakingIdx !== null && <p className="mb-1.5 px-2 text-xs text-slate-600">🔊 Reading aloud. No sound? Turn the volume up, and if it&apos;s still quiet, turn off Silent mode.</p>}
          {editing !== null && (
            <p className="mb-1.5 flex items-center gap-2 px-2 text-xs text-slate-600">Editing your message. Sending replaces everything after it.
              <button type="button" onClick={() => { setEditing(null); setInput(""); }} className="font-medium text-violet-700">Cancel</button></p>
          )}
          <form onSubmit={(e) => { e.preventDefault(); submit(); }}
            className={`flex items-end gap-1 rounded-[28px] border bg-white py-1.5 pl-4 pr-1.5 shadow-sm ${listening ? "border-red-300" : "border-slate-200 focus-within:border-slate-300"}`}>
            <textarea ref={box} value={input} onChange={(e) => setInput(e.target.value)} rows={1} enterKeyHint="send"
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !("ontouchstart" in window)) { e.preventDefault(); submit(); } }}
              placeholder={listening ? "Listening… tap the mic when you're done" : "Ask AXIS"} aria-label="Your question"
              className="max-h-[140px] min-h-10 flex-1 resize-none bg-transparent py-2 text-base leading-6 text-slate-900 outline-none placeholder:text-slate-400" />
            <button type="button" onClick={toggleMic} aria-label={listening ? "Stop listening" : "Ask by voice"} aria-pressed={listening}
              title={micSupported ? "Ask by voice" : "Use your keyboard's dictation"}
              className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${listening ? "animate-pulse bg-red-600 text-white" : "text-slate-600 active:bg-slate-100 hover:bg-slate-100"}`}>
              <Icon d={I.mic} className="h-5 w-5" /></button>
            {busy ? (
              <button type="button" onClick={stopAnswer} aria-label="Stop answering" title="Stop"
                className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-slate-900 text-white"><span className="h-3.5 w-3.5 rounded-[3px] bg-white" /></button>
            ) : (
              <button type="submit" disabled={!input.trim()} aria-label="Send"
                className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-slate-900 text-white disabled:bg-slate-200 disabled:text-slate-400"><Icon d={I.up} className="h-5 w-5" /></button>
            )}
          </form>
          <p className="mt-1.5 text-center text-[11px] text-slate-400">AXIS only sees what your login can see and can make mistakes. Check important info.</p>
        </div>
      </div>

      {/* Chat list: slides in from the left, like ChatGPT's sidebar */}
      {showHistory && (
        <div className="fixed inset-0 z-50 flex" role="dialog" aria-label="Your chats">
          <div className="flex h-full w-[85%] max-w-xs flex-col bg-white pt-[env(safe-area-inset-top)] shadow-xl">
            <div className="flex items-center gap-2 border-b border-slate-100 p-3">
              <button type="button" onClick={clear} className="flex flex-1 items-center gap-2 rounded-xl px-3 py-2.5 text-left font-medium text-slate-900 active:bg-slate-100 hover:bg-slate-100">
                <Icon d={I.newChat} /> New chat</button>
              <button type="button" onClick={() => setShowHistory(false)} aria-label="Close" className={iconBtn}><Icon d={I.close} /></button>
            </div>
            <div className="flex-1 overflow-y-auto px-2 pb-[calc(1rem+env(safe-area-inset-bottom))]">
              {!chats.length && <p className="p-4 text-sm text-slate-500">Your chats will show up here. They&apos;re saved on this device only.</p>}
              {groups.map((g) => (
                <div key={g.label} className="mt-3">
                  <p className="px-3 pb-1 text-xs font-medium text-slate-400">{g.label}</p>
                  {g.items.map((c) => (
                    <div key={c.id} className={`group flex items-center rounded-xl ${c.id === chatId ? "bg-slate-100" : ""}`}>
                      <button type="button" onClick={() => openChat(c)} className="min-w-0 flex-1 truncate px-3 py-2.5 text-left text-sm text-slate-800">{c.title}</button>
                      <button type="button" onClick={() => deleteChat(c.id)} aria-label={`Delete chat: ${c.title}`} className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-slate-400 hover:text-red-600"><Icon d={I.trash} className="h-4 w-4" /></button>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
          <button type="button" aria-label="Close chat list" onClick={() => setShowHistory(false)} className="flex-1 bg-black/30" />
        </div>
      )}
    </div>
  );
}
