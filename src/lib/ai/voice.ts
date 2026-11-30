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
export const ttsCostMicros = (chars: number) => Math.ceil(chars * 30);
export const naturalVoiceReady = () => !!process.env.GOOGLE_TTS_API_KEY;

/** Google's own error text (for example "Text-to-Speech API has not been used in project ..."), shortened. */
function googleMessage(detail: string) {
  try { return String((JSON.parse(detail) as { error?: { message?: string } }).error?.message ?? "").slice(0, 300); } catch { return detail.slice(0, 200); }
}

/** After Google refuses the Gemini voice, skip straight to Chirp 3 HD for a while instead of asking twice for every clip. */
let geminiOffUntil = 0;

/** Turns text into an MP3 with Google. Returns the audio bytes, or an error message. */
export async function synthesize(text: string, voiceName: string, style: string): Promise<{ audio: Buffer; model: string } | { error: string; status: number }> {
  const key = process.env.GOOGLE_TTS_API_KEY;
  if (!key) return { error: "Natural voice isn't set up.", status: 501 };
  const name = (VOICES as readonly string[]).includes(voiceName) ? voiceName : "Algenib";
  const gemini = !!style.trim() && Date.now() > geminiOffUntil;
  const body = gemini
    ? { input: { text, prompt: style.trim().slice(0, 500) }, voice: { languageCode: "en-US", name, modelName: GEMINI_TTS_MODEL }, audioConfig: { audioEncoding: "MP3" } }
    : { input: { text }, voice: { languageCode: "en-US", name: `en-US-Chirp3-HD-${name}` }, audioConfig: { audioEncoding: "MP3" } };
  const base = process.env.GOOGLE_TTS_BASE_URL ?? "https://texttospeech.googleapis.com";
  const r = await fetch(`${base}/v1/text:synthesize`, { method: "POST", headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key }, body: JSON.stringify(body) })
    .catch((e) => { console.error("Google TTS request failed", e); return null; });
  if (!r) return { error: "Couldn't reach Google for the voice.", status: 502 };
  // If the Gemini voice is refused (for example the Vertex AI API is not enabled on the Google project), use the same voice in Chirp 3 HD.
  if (!r.ok && gemini) { geminiOffUntil = Date.now() + 15 * 60_000; console.error("Gemini TTS failed, using Chirp 3 HD", r.status, (await r.text().catch(() => "")).slice(0, 300)); return synthesize(text, name, ""); }
  if (!r.ok) {
    const detail = await r.text().catch(() => "");
    console.error("Google TTS failed", r.status, detail.slice(0, 500));
    return { error: `Google said: ${googleMessage(detail) || `error ${r.status}`}`, status: 502 };
  }
  const j = (await r.json().catch(() => null)) as { audioContent?: string } | null;
  if (!j?.audioContent) return { error: "Couldn't make the voice clip.", status: 502 };
  return { audio: Buffer.from(j.audioContent, "base64"), model: gemini ? `tts:${GEMINI_TTS_MODEL}` : "tts:chirp3-hd" };
}
