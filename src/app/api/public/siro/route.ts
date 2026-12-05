/** Siro webhook: POST /api/public/siro (Siro → Admin → Webhooks). Svix-signed with SIRO_WEBHOOK_SECRET. */
import { NextResponse } from "next/server";
import { handleSiroEvent, siroSignatureOk } from "@/lib/siro";
import { integrationOn } from "@/lib/integration-switch";

export const maxDuration = 26;

export async function POST(req: Request) {
  const raw = await req.text();
  const h = { id: req.headers.get("svix-id") ?? req.headers.get("webhook-id"), timestamp: req.headers.get("svix-timestamp") ?? req.headers.get("webhook-timestamp"),
    signature: req.headers.get("svix-signature") ?? req.headers.get("webhook-signature") };
  if (!siroSignatureOk(h, raw)) return NextResponse.json({ error: "Bad or missing Siro signature" }, { status: 401 });
  if (!(await integrationOn("siro"))) return NextResponse.json({ ok: true, skipped: "Siro is switched off in RyzeOS" });
  let body: Record<string, unknown>;
  try { body = JSON.parse(raw); } catch { return NextResponse.json({ error: "Not JSON" }, { status: 400 }); }
  // Some senders wrap the event as { type, data }.
  const ev = (body.data && typeof body.data === "object" && !("recordingId" in body) ? { eventType: body.type, ...(body.data as object) } : body) as Parameters<typeof handleSiroEvent>[0];
  try {
    return NextResponse.json({ ok: true, result: await handleSiroEvent(ev) });
  } catch (e) {
    console.error("Siro webhook failed", e);
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
