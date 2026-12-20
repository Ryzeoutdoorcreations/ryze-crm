/**
 * Freezes the Apex weekly scorecard (Tuesday 5 PM Arizona). Called only by netlify/functions/apex-weekly.mts with a key
 * derived from AUTH_SECRET. Freezing the same week twice does nothing. Sends nothing to anyone.
 */
import { NextResponse } from "next/server";
import { createHmac, timingSafeEqual } from "node:crypto";
import { freezeWeek, lastSnapshotTime } from "@/lib/apex/snapshot";

export const dynamic = "force-dynamic";
export const maxDuration = 26;

const expected = () => createHmac("sha256", process.env.AUTH_SECRET ?? "").update("ryze-apex").digest("hex");
function keyOk(given: string | null) {
  if (!process.env.AUTH_SECRET || !given) return false;
  const a = Buffer.from(given), b = Buffer.from(expected());
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(req: Request) {
  if (!keyOk(req.headers.get("x-ryze-key"))) return NextResponse.json({ error: "Wrong or missing key" }, { status: 401 });
  const r = await freezeWeek(lastSnapshotTime(new Date()), null);
  return NextResponse.json(r);
}
