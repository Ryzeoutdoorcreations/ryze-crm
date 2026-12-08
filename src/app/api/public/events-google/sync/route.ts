/** Called every 10 minutes by netlify/functions/sync-events-calendar.mts: pulls the events team's Google calendar into Events. */
import { NextResponse } from "next/server";
import { automationKeyOk } from "@/lib/automations";
import { syncEventsCalendarIfConnected } from "@/lib/events-google";

export const maxDuration = 26;

export async function POST(req: Request) {
  if (!automationKeyOk(req.headers.get("x-ryze-key"))) return NextResponse.json({ error: "Wrong or missing key" }, { status: 401 });
  return NextResponse.json({ ok: true, ...(await syncEventsCalendarIfConnected()) });
}
