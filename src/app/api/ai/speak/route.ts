/** Reads an answer aloud in a natural voice (Google Cloud Text-to-Speech or ElevenLabs, per Settings > AI assistant) and returns an MP3 clip. */
import { getSession } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { db } from "@/lib/db";
import { getSetting } from "@/lib/settings";
import { monthSpend } from "@/lib/ai/assistant";
import { naturalVoiceReady, personaVoice, synthesizeWith, ttsCostMicros, type VoiceChoice } from "@/lib/ai/voice";

export const dynamic = "force-dynamic";
export const maxDuration = 26;

export async function POST(req: Request) {
  const s = await getSession();
  if (!s) return Response.json({ error: "Please sign in again." }, { status: 401 });
  const body = await req.json().catch(() => null);
  // Onyx Simulator voices: the homeowner and simulated MOD. Any Academy trainee may use them (the AI budget still applies).
  const persona = body?.persona === "homeowner" || body?.persona === "mod" ? (body.persona as "homeowner" | "mod") : null;
  if (!persona && !can(s.perms, "ai")) return Response.json({ error: "Not available for your role." }, { status: 403 });
  if (!naturalVoiceReady()) return Response.json({ error: "Natural voice isn't set up." }, { status: 501 });
  // Google takes up to 5,000 bytes per request; answers are much shorter than this.
  const text = typeof body?.text === "string" ? body.text.trim().slice(0, 3000) : "";
  if (!text) return Response.json({ error: "Nothing to read." }, { status: 400 });
  // All checks at once, so the clip starts sooner.
  const [enabled, budget, spent, recent, voice, style, provider, elevenVoice, elevenModel, speed] = await Promise.all([
    getSetting("ai.enabled"), getSetting("ai.monthlyBudget"), monthSpend(),
    db.aiUsage.count({ where: { userId: s.user.id, model: { startsWith: "tts:" }, createdAt: { gte: new Date(Date.now() - 3600_000) } } }),
    getSetting("ai.voice"), getSetting("ai.voiceStyle"),
    getSetting("ai.voiceProvider"), getSetting("ai.elevenVoice"), getSetting("ai.elevenModel"), getSetting("ai.voiceSpeed"),
  ]);
  if (!enabled) return Response.json({ error: "The assistant is turned off." }, { status: 403 });
  if (spent >= (Number(budget) || 0)) return Response.json({ error: "This month's AI spending limit is reached." }, { status: 402 });
  // Answers are read in a few clips each, so this allows about 100 answers an hour.
  if (recent >= 400) return Response.json({ error: "Too many read-alouds this hour." }, { status: 429 });

  const choice: VoiceChoice = { provider: String(provider), googleVoice: String(voice), style: String(style), elevenVoice: String(elevenVoice), elevenModel: String(elevenModel), speed: Number(speed) || 1 };
  const r = await synthesizeWith(text, persona ? await personaVoice(persona, choice) : choice);
  if ("error" in r) return Response.json({ error: r.error }, { status: r.status });
  await db.aiUsage.create({ data: { userId: s.user.id, model: r.model, inputTokens: text.length, costMicros: ttsCostMicros(text.length, r.model) } }).catch(() => {});
  return new Response(new Uint8Array(r.audio), { headers: { "Content-Type": "audio/mpeg", "Cache-Control": "no-store" } });
}
