/**
 * The pull feed for Zapier ("Webhooks by Zapier" > Retrieve Poll, every few minutes), which then enrolls each person in
 * NiceJob's Get Reviews campaign:  GET /api/public/nicejob?key=<shown on Settings > Google reviews>
 * Returns a JSON list, newest first; Zapier uses each item's "id" to send each one only once. See src/lib/reviews.ts.
 */
import { NextResponse } from "next/server";
import { feedKeyOk, pollFeed } from "@/lib/reviews";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!feedKeyOk(new URL(req.url).searchParams.get("key"))) return NextResponse.json({ error: "Wrong or missing key" }, { status: 401 });
  return NextResponse.json(await pollFeed(), { headers: { "cache-control": "no-store" } });
}
