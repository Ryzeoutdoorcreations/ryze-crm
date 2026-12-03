/** Called every hour by netlify/functions/run-automations.mts, and every 15 minutes with ?only=confirmations by appointment-confirmations.mts. */
import { NextResponse } from "next/server";
import { automationKeyOk, runAutomations } from "@/lib/automations";
import { sweepConfirmations } from "@/lib/appointment-confirm";

export async function POST(req: Request) {
  if (!automationKeyOk(req.headers.get("x-ryze-key"))) return NextResponse.json({ error: "Wrong or missing key" }, { status: 401 });
  if (new URL(req.url).searchParams.get("only") === "confirmations") return NextResponse.json({ ok: true, sent: await sweepConfirmations() });
  return NextResponse.json({ ok: true, results: await runAutomations() });
}
