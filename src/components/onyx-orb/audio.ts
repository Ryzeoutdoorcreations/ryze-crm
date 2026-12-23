/** Sound meters for the orb. Each has read(): how loud it is right now, 0 to 1. */
import type { AmplitudeSource } from "./engine";

export type Meter = { read: AmplitudeSource; stop: () => void };

/** Loudness as people hear it: about -52 dB (quiet room) is 0, about -14 dB (talking up close) is 1. */
export function loudness(samples: Float32Array) {
  let sum = 0;
  for (const v of samples) sum += v * v;
  const db = 20 * Math.log10(Math.max(Math.sqrt(sum / samples.length), 1e-5));
  return Math.min(1, Math.max(0, (db + 52) / 38));
}
function analyse(ctx: AudioContext, node: AudioNode): AmplitudeSource {
  const an = ctx.createAnalyser(); an.fftSize = 1024;
  node.connect(an);
  const buf = new Float32Array(an.fftSize);
  return () => { an.getFloatTimeDomainData(buf); return loudness(buf); };
}

/** Call from a tap. Throws if the microphone isn't allowed. Nothing is recorded or sent anywhere. */
export async function micMeter(): Promise<Meter> {
  if (!navigator.mediaDevices?.getUserMedia) throw new DOMException("No microphone here", "NotFoundError");
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  const ctx = new AudioContext();
  await ctx.resume().catch(() => {});
  const read = analyse(ctx, ctx.createMediaStreamSource(stream));
  return { read, stop: () => { stream.getTracks().forEach((t) => t.stop()); void ctx.close().catch(() => {}); } };
}

/** The real loudness of a playing <audio> element: this is how Onyx's own voice clips will drive the orb. */
export function elementMeter(el: HTMLAudioElement): Meter {
  const ctx = new AudioContext();
  void ctx.resume().catch(() => {});
  const src = ctx.createMediaElementSource(el); // one per element, ever
  src.connect(ctx.destination);
  const read = analyse(ctx, src);
  return { read: () => (el.paused ? 0 : read()), stop: () => { el.pause(); void ctx.close().catch(() => {}); } };
}

/** A made-up voice with the rise and fall of real talking: syllables, words, breaths. For testing without sound. */
export function pretendVoice(): Meter {
  const t0 = performance.now();
  const hash = (n: number) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };
  return {
    stop: () => {},
    read: () => {
      const t = (performance.now() - t0) / 1000;
      const phrase = t % 3.4 < 2.8 ? 1 : 0; // a breath between phrases
      const n = Math.floor(t * 4.6), f = t * 4.6 - n; // about 4 to 5 syllables a second
      const hit = hash(n) < 0.14 ? 0.08 : 0.4 + 0.6 * hash(n + 9);
      return phrase * hit * Math.pow(Math.sin(Math.PI * Math.min(1, f * 1.15)), 0.8);
    },
  };
}

/**
 * How loud a voice clip is, moment by moment, read straight from the clip instead of from the speaker. The clip keeps
 * playing the normal way (on iPhones, sending it through a meter could silence it), and the orb follows along by time.
 */
export async function clipLevels(clip: Blob): Promise<Float32Array> {
  const Ctx = window.OfflineAudioContext ?? (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext }).webkitOfflineAudioContext;
  const audio = await new Ctx(1, 1, 44100).decodeAudioData(await clip.arrayBuffer());
  return levelsOf(audio.getChannelData(0), audio.sampleRate);
}
export const LEVEL_STEP = 0.02; // seconds
export function levelsOf(samples: Float32Array, rate: number) {
  const n = Math.max(1, Math.round(rate * LEVEL_STEP)), out = new Float32Array(Math.ceil(samples.length / n));
  for (let i = 0; i < out.length; i++) out[i] = loudness(samples.subarray(i * n, (i + 1) * n));
  return out;
}

/** A meter for when only the moment of each word is known: every word gives a kick that fades. */
export function wordMeter() {
  let last = 0;
  return { word: () => { last = performance.now(); }, heard: () => last > 0, read: () => (last ? 0.9 * Math.exp((last - performance.now()) / 240) : 0) };
}
