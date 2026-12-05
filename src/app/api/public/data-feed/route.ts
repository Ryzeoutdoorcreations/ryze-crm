/**
 * One table of the nightly Google Sheet feed (src/lib/data-feed.ts). Called by netlify/functions/data-feed-background.mts
 * with a key derived from AUTH_SECRET; ?fresh=1 on the first table starts a new run record.
 */
import { NextResponse } from "next/server";
import { createHmac, timingSafeEqual } from "node:crypto";
import { isTableName } from "@/lib/data-export";
import { feedState, sendToSheet } from "@/lib/data-feed";

export const dynamic = "force-dynamic";
export const maxDuration = 26;

function keyOk(given: string | null) {
  if (!process.env.AUTH_SECRET || !given) return false;
  const a = Buffer.from(given), b = Buffer.from(createHmac("sha256", process.env.AUTH_SECRET).update("ryze-data-feed").digest("hex"));
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(req: Request) {
  if (!keyOk(req.headers.get("x-ryze-key"))) return NextResponse.json({ error: "Wrong or missing key" }, { status: 401 });
  const url = new URL(req.url);
  const table = url.searchParams.get("table") ?? "";
  if (!isTableName(table)) return NextResponse.json({ error: "Unknown table" }, { status: 400 });
  if (!(await feedState()).enabled) return NextResponse.json({ ok: true, skipped: "Nightly feed is switched off" });
  const run = await sendToSheet([table], { fresh: url.searchParams.get("fresh") === "1" });
  return NextResponse.json({ ok: run.tables[table]?.ok ?? false, result: run.tables[table] });
}
