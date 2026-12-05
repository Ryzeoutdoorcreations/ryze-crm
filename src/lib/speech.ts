"use client";
/** Reading AXIS answers aloud: shared by the chat screen (assistant-chat.tsx) and voice mode (voice-mode.tsx). */

/** What gets read aloud: the answer without links, bullets or markdown symbols. */
export const speakable = (t: string) => t.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/#(\d)/g, "number $1").replace(/[*_`#>]/g, "").replace(/\s*[·|]\s*|\s+[—–]\s+/g, ", ").replace(/^\s*([-•]|\d+[.)])\s+/gm, "")
  .split(/\n+/).map((l) => l.trim()).filter(Boolean).map((l) => (/[.!?:;,]$/.test(l) ? l : `${l}.`)).join(" ").replace(/\s+/g, " ").trim();

/** iPhone or iPad (iPadOS reports itself as a Mac with a touch screen). */
export const isApple = () => typeof navigator !== "undefined" && (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));

/**
 * iPhones mute web audio in Silent mode unless the page asks for "playback" audio (like a music app). Two ways, both free:
 * Safari 16.4+'s audioSession setting, and quietly playing a silent clip, which switches older iPhones over too.
 * Both have to start from a tap.
 */
let silentClip: HTMLAudioElement | null = null;
export function silentWavUrl() {
  const rate = 8000, n = rate / 2; // half a second of silence
  const buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
  const str = (o: number, t: string) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
  str(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); str(8, "WAVE"); str(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, "data"); v.setUint32(40, n * 2, true);
  return URL.createObjectURL(new Blob([buf], { type: "audio/wav" }));
}
export function playThroughSilentMode() {
  try { const nav = navigator as Navigator & { audioSession?: { type: string } }; if (nav.audioSession) nav.audioSession.type = "playback"; } catch {}
  try {
    if (!silentClip) { silentClip = new Audio(silentWavUrl()); silentClip.loop = true; silentClip.setAttribute("playsinline", ""); }
    void silentClip.play().catch(() => {});
  } catch {}
}
export function stopSilentClip() { try { silentClip?.pause(); } catch {} }

/** One audio player for the natural voice. iPhones only let it play later if it was started by a tap, so taps "unlock" it. */
export let voiceEl: HTMLAudioElement | null = null;
export function unlockVoiceEl() {
  try {
    if (!voiceEl) { voiceEl = new Audio(); voiceEl.setAttribute("playsinline", ""); }
    if (!voiceEl.paused) return;
    voiceEl.src = silentWavUrl();
    void voiceEl.play().then(() => voiceEl?.pause()).catch(() => {});
  } catch {}
}

export function pickVoice(): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis?.getVoices() ?? [];
  // Only voices already on the device: "Enhanced" voices that aren't downloaded, and some online voices, play nothing.
  const en = voices.filter((v) => v.lang?.toLowerCase().replace("_", "-").startsWith("en-us") && v.localService !== false);
  return en.find((v) => v.default) ?? en.find((v) => /samantha|google us english|aria|jenny/i.test(v.name) && !/enhanced|premium/i.test(v.name)) ?? en.find((v) => !/enhanced|premium/i.test(v.name)) ?? null;
}

/** Splits at the end of a sentence only, never inside "$1,234.50" or "3.5". */
export const sentencesOf = (text: string) => text.split(/(?<=[.!?])\s+(?=[A-Z"(])/).map((x) => x.trim()).filter(Boolean);

/** Short pieces: Chrome stops reading after about 15 seconds of one long utterance. */
export function chunks(text: string) {
  const out: string[] = [];
  for (const sentence of sentencesOf(text)) {
    const last = out[out.length - 1];
    if (last && last.length + sentence.length < 180) out[out.length - 1] = `${last} ${sentence}`; else out.push(sentence);
  }
  return out.map((c) => c.trim()).filter(Boolean);
}

/** Clips for the natural voice: a short first one so reading starts quickly, then bigger ones (at most 6). */
export function voiceParts(text: string) {
  const sentences = sentencesOf(text);
  if (!sentences.length) return [];
  const out = [sentences[0]];
  for (const sentence of sentences.slice(1)) {
    const last = out[out.length - 1];
    if (out.length > 1 && (last.length + sentence.length < 450 || out.length >= 6)) out[out.length - 1] = `${last} ${sentence}`; else out.push(sentence);
  }
  return out;
}

