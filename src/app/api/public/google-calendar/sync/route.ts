/** Called every 5 minutes by netlify/functions/sync-google-calendars.mts: syncs everyone's Google Calendar both ways. */
import { NextResponse } from "next/server";
import { automationKeyOk } from "@/lib/automations";
import { syncAllGoogleCalendars } from "@/lib/google-calendar";

export const maxDuration = 26;

export async function POST(req: Request) {
  if (!automationKeyOk(req.headers.get("x-ryze-key"))) return NextResponse.json({ error: "Wrong or missing key" }, { status: 401 });
  return NextResponse.json({ ok: true, ...(await syncAllGoogleCalendars(22_000)) });
}
