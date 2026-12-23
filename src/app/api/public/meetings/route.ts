/**
 * Called only by RyzeOS's own Netlify functions, with a key made from AUTH_SECRET.
 * step=sweep (every 2 minutes, meetings-sweep.mts): starting-soon alerts, ending empty meetings, collecting transcripts.
 * step=prepare / finish / fail (meetings-recap-background.mts): Onyx's breakdown.
 */
import { NextResponse } from "next/server";
import type Anthropic from "@anthropic-ai/sdk";
import { sweepEmptyRooms, sweepStartingSoon } from "@/lib/meetings";
import { failRecap, finishRecap, meetingsKeyOk, recapRequest, sweepRecaps } from "@/lib/meetings-recap";

export const dynamic = "force-dynamic";
export const maxDuration = 26;

export async function POST(req: Request) {
  if (!meetingsKeyOk(req.headers.get("x-ryze-key"))) return NextResponse.json({ error: "Wrong or missing key" }, { status: 401 });
  const step = new URL(req.url).searchParams.get("step");
  const b = (await req.json().catch(() => ({}))) as { id?: string; raw?: string; model?: string; usage?: Anthropic.Usage; error?: string };
  const id = String(b.id ?? "");
  if (step === "sweep") {
    const off = (what: string) => (e: unknown) => { console.error(what, e); return 0; };
    const soon = await sweepStartingSoon().catch(off("meeting reminders"));
    const ended = await sweepEmptyRooms().catch(off("empty meetings"));
    const collected = await sweepRecaps().catch(off("meeting recaps"));
    return NextResponse.json({ ok: true, soon, ended, collected });
  }
  if (step === "prepare") return NextResponse.json((await recapRequest(id)) ?? { skip: true });
  if (step === "finish") { await finishRecap(id, String(b.raw ?? ""), b.model, b.usage); return NextResponse.json({ ok: true }); }
  if (step === "fail") { await failRecap(id, String(b.error ?? "worker failed").slice(0, 300)); return NextResponse.json({ ok: true }); }
  return NextResponse.json({ error: "Unknown step" }, { status: 400 });
}
