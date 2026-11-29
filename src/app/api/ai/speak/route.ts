/** Reads an answer aloud in a natural voice (OpenAI text-to-speech) and returns an MP3 clip. */
import { getSession } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { db } from "@/lib/db";
import { getSetting } from "@/lib/settings";
import { monthSpend } from "@/lib/ai/assistant";
import { TTS_MODEL, ttsCostMicros, VOICES } from "@/lib/ai/voice";

export const dynamic = "force-dynamic";
export const maxDuration = 26;

export async function POST(req: Request) {
  const s = await getSession();
  if (!s) return Response.json({ error: "Please sign in again." }, { status: 401 });
  if (!can(s.perms, "ai")) return Response.json({ error: "Not available for your role." }, { status: 403 });
  const key = process.env.OPENAI_API_KEY;
  if (!key) return Response.json({ error: "Natural voice isn't set up." }, { status: 501 });
  const body = await req.json().catch(() => null);
  const text = typeof body?.text === "string" ? body.text.trim().slice(0, 3000) : "";
  if (!text) return Response.json({ error: "Nothing to read." }, { status: 400 });
  if (!(await getSetting("ai.enabled"))) return Response.json({ error: "The assistant is turned off." }, { status: 403 });
  if ((await monthSpend()) >= (Number(await getSetting("ai.monthlyBudget")) || 0)) return Response.json({ error: "This month's AI spending limit is reached." }, { status: 402 });
  const recent = await db.aiUsage.count({ where: { userId: s.user.id, model: { startsWith: "tts:" }, createdAt: { gte: new Date(Date.now() - 3600_000) } } });
  if (recent >= 120) return Response.json({ error: "Too many read-alouds this hour." }, { status: 429 });
  const setVoice = String(await getSetting("ai.voice"));
  const voice = (VOICES as readonly string[]).includes(setVoice) ? setVoice : "coral";

  const r = await fetch(`${process.env.OPENAI_BASE_URL ?? "https://api.openai.com/v1"}/audio/speech`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: TTS_MODEL, voice, input: text, response_format: "mp3",
      instructions: "Friendly, upbeat and natural, like a helpful coworker. Brisk pace. American English." }),
  }).catch((e) => { console.error("TTS request failed", e); return null; });
  if (!r?.ok || !r.body) {
    if (r) console.error("TTS failed", r.status, await r.text().catch(() => ""));
    return Response.json({ error: r?.status === 401 ? "The OpenAI key isn't working." : "Couldn't make the voice clip." }, { status: 502 });
  }
  await db.aiUsage.create({ data: { userId: s.user.id, model: `tts:${TTS_MODEL}`, inputTokens: text.length, costMicros: ttsCostMicros(text.length) } }).catch(() => {});
  return new Response(r.body, { headers: { "Content-Type": "audio/mpeg", "Cache-Control": "no-store" } });
}
