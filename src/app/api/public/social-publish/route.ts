/** Called every 5 minutes by netlify/functions/publish-social.mts: posts whatever is due on the Social calendar. */
import { NextResponse } from "next/server";
import { automationKeyOk } from "@/lib/automations";
import { runSocialPublisher } from "@/lib/instagram";

export const maxDuration = 26;

export async function POST(req: Request) {
  if (!automationKeyOk(req.headers.get("x-ryze-key"))) return NextResponse.json({ error: "Wrong or missing key" }, { status: 401 });
  return NextResponse.json({ ok: true, results: await runSocialPublisher() });
}
