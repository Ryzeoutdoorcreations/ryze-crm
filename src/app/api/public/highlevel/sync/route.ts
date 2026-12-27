/** Called every 2 minutes by netlify/functions/sync-texts.mts: new texts in GoHighLevel, "nobody answered" reminders, and Carter's answers. */
import { NextResponse } from "next/server";
import { automationKeyOk } from "@/lib/automations";
import { carterTick } from "@/lib/carter/live";
import { syncRecentTexts } from "@/lib/customer-texts";

export async function POST(req: Request) {
  if (!automationKeyOk(req.headers.get("x-ryze-key"))) return NextResponse.json({ error: "Wrong or missing key" }, { status: 401 });
  try {
    const synced = await syncRecentTexts("timer");
    // Carter answers customers who wrote back (does nothing while he's off).
    await carterTick(new Date(), true).catch((e) => console.error("carter replies", e));
    return NextResponse.json({ ok: true, ...synced });
  }
  catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 502 }); }
}
