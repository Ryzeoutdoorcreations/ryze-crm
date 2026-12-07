/**
 * Onyx Simulator scoring, called only by the background worker (netlify/functions/sim-evaluate-background.mts) with a
 * key derived from AUTH_SECRET. step=prepare returns the evaluation request; step=finish scores and saves the AI's
 * answer (and records its AI usage); step=fail puts the attempt back so the trainee can tap End again.
 */
import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import type Anthropic from "@anthropic-ai/sdk";
import { db } from "@/lib/db";
import { applySimEval, failSimEval, simEvalRequest, simWorkerKey } from "@/lib/academy-simulator";
import { record } from "@/lib/academy-roleplay";
import { maybeCertifyProgram } from "@/lib/academy-program";

export const dynamic = "force-dynamic";
export const maxDuration = 26;

function keyOk(given: string | null) {
  if (!process.env.AUTH_SECRET || !given) return false;
  const a = Buffer.from(given), b = Buffer.from(simWorkerKey());
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(req: Request) {
  if (!keyOk(req.headers.get("x-ryze-key"))) return NextResponse.json({ error: "Wrong or missing key" }, { status: 401 });
  const step = new URL(req.url).searchParams.get("step");
  const body = (await req.json().catch(() => null)) as { id?: string; raw?: string; model?: string; usage?: Anthropic.Usage; error?: string } | null;
  const id = String(body?.id ?? "");
  const r = id ? await db.academyRoleplay.findFirst({ where: { id, kind: "sim" }, select: { id: true, userId: true, status: true, endedAt: true } }) : null;
  if (!r) return NextResponse.json({ error: "Not found" }, { status: 404 });

  if (step === "prepare") {
    if (r.endedAt || r.status !== "scoring") return NextResponse.json({ skip: true });
    const q = await simEvalRequest(id);
    return q ? NextResponse.json(q) : NextResponse.json({ skip: true });
  }
  if (step === "finish") {
    if (body?.usage && body.model) await record(r.userId, { model: body.model, usage: body.usage } as unknown as Anthropic.Message);
    try {
      const res = await applySimEval(id, String(body?.raw ?? ""));
      if ("error" in res) { await failSimEval(id, res.error ?? "apply failed"); return NextResponse.json(res, { status: 400 }); }
      // Elite Closer: certify as soon as the last requirement is met.
      const sc = res.scenarioId ? await db.academyScenario.findUnique({ where: { id: res.scenarioId }, select: { courseId: true } }) : null;
      const c = sc?.courseId ? await db.academyCourse.findUnique({ where: { id: sc.courseId }, select: { categoryId: true } }) : null;
      const p = c ? await db.academyProgram.findUnique({ where: { categoryId: c.categoryId } }) : null;
      if (p) await maybeCertifyProgram(r.userId, p.id);
      return NextResponse.json({ ok: true });
    } catch (e) {
      await failSimEval(id, `apply: ${String(e)}`);
      return NextResponse.json({ error: "Couldn't read the evaluation" }, { status: 500 });
    }
  }
  if (step === "fail") { await failSimEval(id, String(body?.error ?? "worker failed")); return NextResponse.json({ ok: true }); }
  return NextResponse.json({ error: "Unknown step" }, { status: 400 });
}
