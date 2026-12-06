import "server-only";
/**
 * Natural voice for reading answers aloud (David picked Google Cloud Text-to-Speech, 2026-11-29). The phone plays the
 * result as a normal audio clip, so it also works when an iPhone is on Silent. Without GOOGLE_TTS_API_KEY the app falls
 * back to the phone's free built-in voice. Each clip's estimated cost counts toward the assistant's monthly limit.
 *
 * With style instructions set (Settings > AI assistant) it uses Google's Gemini voices, which follow them;
 * without, it uses the same-named Chirp 3 HD voice.
 */
export const GEMINI_TTS_MODEL = "gemini-2.5-flash-tts";

/** Google's voice names (the same set for Chirp 3 HD and Gemini voices). */
export const VOICES = [
  "Achernar", "Achird", "Algenib", "Algieba", "Alnilam", "Aoede", "Autonoe", "Callirrhoe", "Charon", "Despina",
  "Enceladus", "Erinome", "Fenrir", "Gacrux", "Iapetus", "Kore", "Laomedeia", "Leda", "Orus", "Puck",
  "Pulcherrima", "Rasalgethi", "Sadachbia", "Sadaltager", "Schedar", "Sulafat", "Umbriel", "Vindemiatrix", "Zephyr", "Zubenelgenubi",
] as const;
export const DEFAULT_STYLE = "Friendly, upbeat and natural, like a helpful coworker giving a quick update. Brisk pace, clear, American English. Not robotic or salesy.";

/** Estimated cost: about $30 per million characters (Chirp 3 HD list price; Gemini voices cost about the same or less). */
export const ttsCostMicros = (chars: number, model = "") => Math.ceil(chars * (model.includes("multilingual") || model.includes("eleven_v3") ? 80 : model.includes("eleven") ? 40 : 30));
/** Either voice service is set up (Google, or ElevenLabs since 2026-12-04). */
export const naturalVoiceReady = () => !!process.env.GOOGLE_TTS_API_KEY || !!process.env.ELEVENLABS_API_KEY;
export const elevenReady = () => !!process.env.ELEVENLABS_API_KEY;

/** ElevenLabs models offered in Settings: fastest/cheapest, or most natural. */
export const ELEVEN_MODELS = [
  { id: "eleven_flash_v2_5", label: "Fast (Flash v2.5, about $0.04 per 1,000 characters)" },
  { id: "eleven_multilingual_v2", label: "Most natural (Multilingual v2, about $0.08 per 1,000 characters)" },
] as const;
export const SPEEDS = [0.8, 0.9, 1, 1.1, 1.2] as const;
const clampSpeed = (n: number) => Math.min(1.2, Math.max(0.7, Number(n) || 1));

export type VoiceChoice = { provider: string; googleVoice: string; style: string; elevenVoice: string; elevenModel: string; speed: number };

/** The voices on the ElevenLabs account (premade ones plus any added from their Voice Library). */
export async function elevenVoices(): Promise<{ id: string; name: string; about: string }[] | { error: string }> {
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) return { error: "ElevenLabs isn't set up." };
  const base = process.env.ELEVENLABS_BASE_URL ?? "https://api.elevenlabs.io";
  const r = await fetch(`${base}/v1/voices`, { headers: { "xi-api-key": key }, cache: "no-store" }).catch(() => null);
  if (!r) return { error: "Couldn't reach ElevenLabs." };
  if (!r.ok) return { error: `ElevenLabs said: ${(await r.text().catch(() => "")).slice(0, 200) || `error ${r.status}`}` };
  const j = (await r.json().catch(() => null)) as { voices?: { voice_id: string; name: string; labels?: Record<string, string> }[] } | null;
  return (j?.voices ?? []).map((v) => ({ id: v.voice_id, name: v.name, about: Object.values(v.labels ?? {}).filter(Boolean).slice(0, 3).join(", ") }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Onyx Simulator voices (David 2026-12-06): the homeowner and the simulated MOD each get their own voice, different
 * from Onyx's, so the rep hears two different people. ElevenLabs: picked from the account's own voices (anything but
 * the Onyx voice), so it works with whatever voices the account has. Google backup: fixed voices.
 */
let personaCache: { at: number; ids: string[] } | null = null;
export async function personaVoice(persona: "homeowner" | "mod", c: VoiceChoice): Promise<VoiceChoice> {
  const google = persona === "mod" ? "Charon" : "Aoede";
  const style = persona === "mod"
    ? "A calm, confident sales manager on a phone call. Natural, warm, professional, American English."
    : "An ordinary homeowner talking in their own backyard. Relaxed, natural, conversational, American English. Not salesy.";
  let elevenVoice = c.elevenVoice;
  if (elevenReady()) {
    if (!personaCache || Date.now() - personaCache.at > 3600_000) {
      const list = await elevenVoices();
      if (!("error" in list)) personaCache = { at: Date.now(), ids: list.map((v) => v.id) };
    }
    const others = (personaCache?.ids ?? []).filter((id) => id !== c.elevenVoice);
    const pick = others[persona === "mod" ? 1 : 0] ?? others[0];
    if (pick) elevenVoice = pick;
  }
  return { ...c, googleVoice: google, style, elevenVoice };
}

async function synthesizeEleven(text: string, c: VoiceChoice): Promise<{ audio: Buffer; model: string } | { error: string; status: number }> {
  const key = process.env.ELEVENLABS_API_KEY!;
  const base = process.env.ELEVENLABS_BASE_URL ?? "https://api.elevenlabs.io";
  let voice = c.elevenVoice;
  if (!voice) { const list = await elevenVoices(); if ("error" in list || !list.length) return { error: "No ElevenLabs voice picked. Pick one in Settings > AI assistant.", status: 502 }; voice = list[0].id; }
  const model = (ELEVEN_MODELS as readonly { id: string }[]).some((m) => m.id === c.elevenModel) ? c.elevenModel : "eleven_flash_v2_5";
  const r = await fetch(`${base}/v1/text-to-speech/${encodeURIComponent(voice)}?output_format=mp3_44100_64`, {
    method: "POST", headers: { "Content-Type": "application/json", "xi-api-key": key, Accept: "audio/mpeg" },
    body: JSON.stringify({ text, model_id: model, voice_settings: { stability: 0.45, similarity_boost: 0.8, style: 0, use_speaker_boost: true, speed: clampSpeed(c.speed) } }),
  }).catch((e) => { console.error("ElevenLabs request failed", e); return null; });
  if (!r) return { error: "Couldn't reach ElevenLabs for the voice.", status: 502 };
  if (!r.ok) {
    const detail = await r.text().catch(() => "");
    console.error("ElevenLabs TTS failed", r.status, detail.slice(0, 500));
    let msg = detail.slice(0, 200);
    try { const d = JSON.parse(detail) as { detail?: { message?: string } | string }; msg = typeof d.detail === "string" ? d.detail : d.detail?.message ?? msg; } catch {}
    return { error: `ElevenLabs said: ${msg || `error ${r.status}`}`, status: 502 };
  }
  return { audio: Buffer.from(await r.arrayBuffer()), model: `tts:${model}` };
}

/** Reads text aloud with the voice picked in Settings > AI assistant. ElevenLabs falls back to Google if it fails and Google is set up. */
export async function synthesizeWith(text: string, c: VoiceChoice): Promise<{ audio: Buffer; model: string } | { error: string; status: number }> {
  // David 2026-12-05: ElevenLabs only (Google settings removed). Google stays only as a quiet backup if its key is still set.
  if (elevenReady()) {
    const r = await synthesizeEleven(text, c);
    if (!("error" in r) || !process.env.GOOGLE_TTS_API_KEY) return r;
  }
  return synthesize(text, c.googleVoice, c.style, c.speed);
}

/** Google's own error text (for example "Text-to-Speech API has not been used in project ..."), shortened. */
function googleMessage(detail: string) {
  try { return String((JSON.parse(detail) as { error?: { message?: string } }).error?.message ?? "").slice(0, 300); } catch { return detail.slice(0, 200); }
}

/** After Google refuses the Gemini voice, skip straight to Chirp 3 HD for a while instead of asking twice for every clip. */
let geminiOffUntil = 0;
let rateOffUntil = 0;

/** Turns text into an MP3 with Google. Returns the audio bytes, or an error message. */
export async function synthesize(text: string, voiceName: string, style: string, speed = 1): Promise<{ audio: Buffer; model: string } | { error: string; status: number }> {
  const key = process.env.GOOGLE_TTS_API_KEY;
  if (!key) return { error: "Natural voice isn't set up.", status: 501 };
  const name = (VOICES as readonly string[]).includes(voiceName) ? voiceName : "Algenib";
  const gemini = !!style.trim() && Date.now() > geminiOffUntil;
  const rate = clampSpeed(speed);
  const audioConfig = rate !== 1 && Date.now() > rateOffUntil ? { audioEncoding: "MP3", speakingRate: rate } : { audioEncoding: "MP3" };
  const body = gemini
    ? { input: { text, prompt: style.trim().slice(0, 500) }, voice: { languageCode: "en-US", name, modelName: GEMINI_TTS_MODEL }, audioConfig }
    : { input: { text }, voice: { languageCode: "en-US", name: `en-US-Chirp3-HD-${name}` }, audioConfig };
  const base = process.env.GOOGLE_TTS_BASE_URL ?? "https://texttospeech.googleapis.com";
  const r = await fetch(`${base}/v1/text:synthesize`, { method: "POST", headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key }, body: JSON.stringify(body) })
    .catch((e) => { console.error("Google TTS request failed", e); return null; });
  if (!r) return { error: "Couldn't reach Google for the voice.", status: 502 };
  // If the Gemini voice is refused (for example the Vertex AI API is not enabled on the Google project), use the same voice in Chirp 3 HD.
  if (!r.ok && gemini) { geminiOffUntil = Date.now() + 15 * 60_000; console.error("Gemini TTS failed, using Chirp 3 HD", r.status, (await r.text().catch(() => "")).slice(0, 300)); return synthesize(text, name, "", speed); }
  // A voice that doesn't take a speed: read it at normal speed rather than not at all.
  if (!r.ok && "speakingRate" in audioConfig) { rateOffUntil = Date.now() + 15 * 60_000; console.error("Google TTS refused the speed", r.status); return synthesize(text, name, style, speed); }
  if (!r.ok) {
    const detail = await r.text().catch(() => "");
    console.error("Google TTS failed", r.status, detail.slice(0, 500));
    return { error: `Google said: ${googleMessage(detail) || `error ${r.status}`}`, status: 502 };
  }
  const j = (await r.json().catch(() => null)) as { audioContent?: string } | null;
  if (!j?.audioContent) return { error: "Couldn't make the voice clip.", status: 502 };
  return { audio: Buffer.from(j.audioContent, "base64"), model: gemini ? `tts:${GEMINI_TTS_MODEL}` : "tts:chirp3-hd" };
}

export type ElevenUsage = {
  tier: string; status: string; used: number; limit: number; resetsAt: Date | null; currency: string;
  nextBill: { cents: number; at: Date | null } | null; overage: number; overageOn: boolean;
};

/** What the ElevenLabs account has used this billing period (David 2026-12-06: "how do I know how much I've spent"). */
export async function elevenUsage(): Promise<ElevenUsage | { error: string }> {
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) return { error: "ElevenLabs isn't set up." };
  const base = process.env.ELEVENLABS_BASE_URL ?? "https://api.elevenlabs.io";
  const r = await fetch(`${base}/v1/user/subscription`, { headers: { "xi-api-key": key }, cache: "no-store" }).catch(() => null);
  if (!r) return { error: "Couldn't reach ElevenLabs." };
  if (!r.ok) {
    const detail = await r.text().catch(() => "");
    let msg = detail.slice(0, 200);
    try { const d = JSON.parse(detail) as { detail?: { message?: string; status?: string } | string }; msg = typeof d.detail === "string" ? d.detail : d.detail?.message ?? msg; } catch {}
    // Keys made with limited access need "User: Read" turned on to see the plan and usage.
    if (r.status === 401 || /permission/i.test(msg)) return { error: "permission" };
    return { error: `ElevenLabs said: ${msg || `error ${r.status}`}` };
  }
  const j = (await r.json().catch(() => null)) as {
    tier?: string; status?: string; character_count?: number; character_limit?: number; next_character_count_reset_unix?: number | null;
    currency?: string | null; next_invoice?: { amount_due_cents?: number; next_payment_attempt_unix?: number | null } | null;
    current_overage?: { amount?: string | number } | null; max_credit_limit_extension?: number | string | null;
  } | null;
  if (!j) return { error: "ElevenLabs sent back something unexpected." };
  const at = (u?: number | null) => (u ? new Date(u * 1000) : null);
  return {
    tier: String(j.tier ?? "unknown"), status: String(j.status ?? ""),
    used: Number(j.character_count) || 0, limit: Number(j.character_limit) || 0,
    resetsAt: at(j.next_character_count_reset_unix), currency: String(j.currency ?? "usd").toUpperCase(),
    nextBill: j.next_invoice ? { cents: Number(j.next_invoice.amount_due_cents) || 0, at: at(j.next_invoice.next_payment_attempt_unix) } : null,
    overage: Number(j.current_overage?.amount) || 0,
    overageOn: j.max_credit_limit_extension === "unlimited" || Number(j.max_credit_limit_extension) > 0,
  };
}
