/** Called every 15 minutes by netlify/functions/sync-quickbooks.mts: sends new and changed records to QuickBooks. */
import { NextResponse } from "next/server";
import { automationKeyOk } from "@/lib/automations";
import { qboReady, syncQuickBooks } from "@/lib/quickbooks";

export const maxDuration = 26;

export async function POST(req: Request) {
  if (!automationKeyOk(req.headers.get("x-ryze-key"))) return NextResponse.json({ error: "Wrong or missing key" }, { status: 401 });
  if (!(await qboReady())) return NextResponse.json({ ok: true, skipped: "QuickBooks not connected or switched off" });
  return NextResponse.json({ ok: true, ...(await syncQuickBooks(20_000)) });
}
