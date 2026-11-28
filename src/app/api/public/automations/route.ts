/** Called every hour by netlify/functions/run-automations.mts. */
import { NextResponse } from "next/server";
import { automationKeyOk, runAutomations } from "@/lib/automations";

export async function POST(req: Request) {
  if (!automationKeyOk(req.headers.get("x-ryze-key"))) return NextResponse.json({ error: "Wrong or missing key" }, { status: 401 });
  return NextResponse.json({ ok: true, results: await runAutomations() });
}
