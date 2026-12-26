/**
 * Realistic drawing pictures, called only by the background worker (netlify/functions/drawing-render-background.mts) with a
 * key derived from AUTH_SECRET. step=prepare hands over the pictures to paint; step=part stores a piece of a finished
 * picture (raw bytes); step=finish marks it done and records its cost; step=fail says why it didn't work.
 */
import { NextResponse } from "next/server";
import { failRender, finishRender, renderJob, rendersKeyOk, savePart } from "@/lib/drawing-renders";

export const dynamic = "force-dynamic";
export const maxDuration = 26;

export async function POST(req: Request) {
  if (!rendersKeyOk(req.headers.get("x-ryze-key"))) return NextResponse.json({ error: "Wrong or missing key" }, { status: 401 });
  const q = new URL(req.url).searchParams, step = q.get("step"), id = q.get("id") ?? "";
  if (!id) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (step === "prepare") return NextResponse.json((await renderJob(id)) ?? { skip: true });
  if (step === "part") { await savePart(id, Buffer.from(await req.arrayBuffer()), q.get("n") === "0"); return NextResponse.json({ ok: true }); }
  const body = (await req.json().catch(() => null)) as { mime?: string; inputTokens?: number; outputTokens?: number; costMicros?: number; error?: string } | null;
  const n = (v: unknown) => Math.max(0, Math.round(Number(v) || 0));
  if (step === "finish") { await finishRender(id, { mime: String(body?.mime ?? ""), inputTokens: n(body?.inputTokens), outputTokens: n(body?.outputTokens), costMicros: n(body?.costMicros) }); return NextResponse.json({ ok: true }); }
  if (step === "fail") { await failRender(id, String(body?.error ?? "worker failed")); return NextResponse.json({ ok: true }); }
  return NextResponse.json({ error: "Unknown step" }, { status: 400 });
}
