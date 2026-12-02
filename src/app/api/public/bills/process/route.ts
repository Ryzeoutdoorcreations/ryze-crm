/** Reads the next emailed vendor bill. Called right after an email arrives and every 2 minutes (netlify/functions/process-bills.mts). */
import { NextResponse } from "next/server";
import { automationKeyOk } from "@/lib/automations";
import { kickProcessing, processNextEmailBill } from "@/lib/inbound-bills";

export const maxDuration = 26;

export async function POST(req: Request) {
  if (!automationKeyOk(req.headers.get("x-ryze-key"))) return NextResponse.json({ error: "Wrong or missing key" }, { status: 401 });
  const r = await processNextEmailBill();
  // More waiting (an email with several invoices): start the next one in its own request.
  if (r.read && r.left) await kickProcessing();
  return NextResponse.json({ ok: true, ...r });
}
