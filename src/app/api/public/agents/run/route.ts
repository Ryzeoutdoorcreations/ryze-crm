/**
 * AI agent runs, called only by the background worker (netlify/functions/agents-run-background.mts) with a key derived
 * from AUTH_SECRET. step=list: agents due for the 6 AM report. step=prepare: all the checks (Stop all, off, budget,
 * unchanged facts) and the request to send to Claude. step=finish: price, check and save what Claude wrote.
 */
import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { db } from "@/lib/db";
import { agentDefault, type AgentKey } from "@/lib/agents/core";
import { finishRun, prepareRun, type Reply } from "@/lib/agents/runner";
import { agentWorkerKey } from "@/lib/agents/worker";

export const dynamic = "force-dynamic";
export const maxDuration = 26;

function keyOk(given: string | null) {
  if (!process.env.AUTH_SECRET || !given) return false;
  const a = Buffer.from(given), b = Buffer.from(agentWorkerKey());
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(req: Request) {
  if (!keyOk(req.headers.get("x-ryze-key"))) return NextResponse.json({ error: "Wrong or missing key" }, { status: 401 });
  const step = new URL(req.url).searchParams.get("step");
  const body = (await req.json().catch(() => ({}))) as { key?: string; trigger?: string; userId?: string | null; runId?: string; text?: string; model?: string;
    usage?: { input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number; cache_creation_input_tokens?: number }; error?: string };

  if (step === "list") {
    const due = await db.agent.findMany({ where: { enabled: true, schedule: "daily_6am" }, select: { key: true } });
    return NextResponse.json({ keys: due.map((a) => a.key).filter((k) => agentDefault(k)) });
  }
  if (step === "prepare") {
    if (!body.key || !agentDefault(body.key)) return NextResponse.json({ error: "Unknown agent" }, { status: 404 });
    const trigger = body.trigger === "schedule" ? "schedule" : "manual";
    const p = await prepareRun(body.key as AgentKey, { trigger, userId: body.userId ?? null });
    if ("done" in p) return NextResponse.json({ done: p.done });
    return NextResponse.json({ runId: p.runId, request: p.request });
  }
  if (step === "finish") {
    if (!body.runId) return NextResponse.json({ error: "No run" }, { status: 400 });
    const u = body.usage ?? {};
    const reply: Reply = body.error ? { error: body.error } : { text: String(body.text ?? ""), model: String(body.model ?? ""),
      usage: { input: u.input_tokens ?? 0, output: u.output_tokens ?? 0, cacheRead: u.cache_read_input_tokens ?? 0, cacheWrite: u.cache_creation_input_tokens ?? 0 } };
    return NextResponse.json(await finishRun(body.runId, reply));
  }
  return NextResponse.json({ error: "Unknown step" }, { status: 400 });
}
