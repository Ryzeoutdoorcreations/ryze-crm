/** Ask the AI assistant. Streams one JSON event per line (status, text, done or error) so answers appear as they're written. */
import { getSession } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { db } from "@/lib/db";
import { ask, cleanHistory, type AskEvent } from "@/lib/ai/assistant";

export const dynamic = "force-dynamic";
export const maxDuration = 26;

/** A runaway loop or a stuck button shouldn't be able to spend the month's budget in an afternoon. */
const PER_HOUR = 60;

export async function POST(req: Request) {
  const s = await getSession();
  if (!s) return Response.json({ error: "Please sign in again." }, { status: 401 });
  if (!can(s.perms, "ai")) return Response.json({ error: "The AI assistant isn't turned on for your role. Ask an owner (Settings > Roles & permissions)." }, { status: 403 });
  const body = await req.json().catch(() => null);
  const history = cleanHistory(body?.messages);
  if (!history) return Response.json({ error: "Type a question first." }, { status: 400 });
  const recent = await db.aiUsage.count({ where: { userId: s.user.id, NOT: { model: { startsWith: "tts:" } }, createdAt: { gte: new Date(Date.now() - 3600_000) } } });
  if (recent >= PER_HOUR) return Response.json({ error: `That's ${PER_HOUR} questions in the last hour, the most one person can ask. Try again a bit later.` }, { status: 429 });

  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const emit = (e: AskEvent) => { try { controller.enqueue(enc.encode(`${JSON.stringify(e)}\n`)); } catch {} };
      try { await ask(s, history, body?.deep === true, emit, { voice: body?.voice === true }); }
      finally { controller.close(); }
    },
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" } });
}
