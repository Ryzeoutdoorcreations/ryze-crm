import "server-only";
/**
 * Natural voice for reading answers aloud (David, 2026-11-29): OpenAI text-to-speech. The phone plays the result as a
 * normal audio clip, so it also works when an iPhone is on Silent. Without OPENAI_API_KEY the app falls back to the
 * phone's free built-in voice. Each clip's estimated cost counts toward the assistant's monthly limit.
 */
export const TTS_MODEL = "gpt-4o-mini-tts";
export const VOICES = ["coral", "sage", "alloy", "ash", "ballad", "echo", "nova", "onyx", "shimmer", "verse"] as const;
export const VOICE_LABELS: Record<(typeof VOICES)[number], string> = {
  coral: "Coral (warm, friendly)", sage: "Sage (calm)", alloy: "Alloy (neutral)", ash: "Ash (clear, male)", ballad: "Ballad (soft)",
  echo: "Echo (male)", nova: "Nova (bright)", onyx: "Onyx (deep, male)", shimmer: "Shimmer (light)", verse: "Verse (expressive)",
};
/** About $0.015 per minute of speech, ~900 characters a minute: roughly 17 millionths of a dollar per character. */
export const ttsCostMicros = (chars: number) => Math.ceil(chars * 17);
export const naturalVoiceReady = () => !!process.env.OPENAI_API_KEY;
