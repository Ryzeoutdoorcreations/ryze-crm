/** Called every 2 minutes by netlify/functions/sync-texts.mts: new texts in GoHighLevel, and "nobody answered" reminders. */
import { NextResponse } from "next/server";
import { automationKeyOk } from "@/lib/automations";
import { syncRecentTexts } from "@/lib/customer-texts";

export async function POST(req: Request) {
  if (!automationKeyOk(req.headers.get("x-ryze-key"))) return NextResponse.json({ error: "Wrong or missing key" }, { status: 401 });
  try { return NextResponse.json({ ok: true, ...(await syncRecentTexts("timer")) }); }
  catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 502 }); }
}
