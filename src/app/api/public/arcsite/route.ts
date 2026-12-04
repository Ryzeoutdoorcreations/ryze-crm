/**
 * ArcSite webhook: POST /api/public/arcsite (add it in ArcSite → Admin → Developers → Webhooks).
 * Checks the ArcSite-Signature header with ARCSITE_WEBHOOK_SECRET, then builds or refreshes the CRM quote.
 */
import { NextResponse } from "next/server";
import { arcsiteSignatureOk, handleArcsiteEvent } from "@/lib/arcsite";
import { integrationOn } from "@/lib/integration-switch";

export const maxDuration = 26;

export async function POST(req: Request) {
  const raw = await req.text();
  if (!arcsiteSignatureOk(req.headers.get("arcsite-signature"), raw)) return NextResponse.json({ error: "Bad or missing ArcSite signature" }, { status: 401 });
  // Switched off in Settings > Integrations: say "got it" (so ArcSite doesn't retry or pause us) and do nothing.
  if (!(await integrationOn("arcsite"))) return NextResponse.json({ ok: true, skipped: "ArcSite is switched off in RyzeOS" });
  let body: { event?: string; data?: Record<string, unknown> };
  try { body = JSON.parse(raw); } catch { return NextResponse.json({ error: "Not JSON" }, { status: 400 }); }
  try {
    return NextResponse.json({ ok: true, result: await handleArcsiteEvent(String(body.event ?? ""), body.data ?? {}) });
  } catch (e) {
    console.error("ArcSite webhook failed", body.event, e);
    // A 500 makes ArcSite retry (up to 7 times over about an hour).
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
