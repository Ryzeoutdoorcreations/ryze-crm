/** Called nightly by netlify/functions/sync-google-ads.mts: reads the last 30 days of Google Ads spend and LSA leads. */
import { NextResponse } from "next/server";
import { automationKeyOk } from "@/lib/automations";
import { syncGoogleAds } from "@/lib/google-ads";

export const maxDuration = 26;

export async function POST(req: Request) {
  if (!automationKeyOk(req.headers.get("x-ryze-key"))) return NextResponse.json({ error: "Wrong or missing key" }, { status: 401 });
  return NextResponse.json(await syncGoogleAds());
}
