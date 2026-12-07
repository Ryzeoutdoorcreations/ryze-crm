/**
 * New leads from GoHighLevel (Meta lead ads, Google LSA, website forms). A GoHighLevel workflow's Webhook action posts here:
 *   POST /api/public/highlevel/lead?key=<shown on Settings > Integrations>
 * GoHighLevel sends its standard contact fields (contact_id, full_name, phone, email, address1, contact_source, attributionSource…).
 * Contacts RyzeOS made itself (source "RyzeOS", when texting someone) are ignored so they don't come back as leads.
 * The mapping lives in src/lib/highlevel-leads.ts (shared with "Check HighLevel for missed leads").
 */
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { highlevelKeyOk } from "@/lib/customer-texts";
import { addGhlLead, ghlContactIdOf, madeByRyzeos, type GhlBody } from "@/lib/highlevel-leads";

export async function POST(req: Request) {
  const url = new URL(req.url);
  if (!highlevelKeyOk(req.headers.get("x-ryze-key") ?? url.searchParams.get("key"))) return NextResponse.json({ error: "Wrong or missing key" }, { status: 401 });
  let b: GhlBody;
  try { b = (await req.json()) as GhlBody; } catch { return NextResponse.json({ error: "Send JSON" }, { status: 400 }); }
  if (madeByRyzeos(b)) return NextResponse.json({ ok: true, skipped: "Made by RyzeOS" });
  const contactId = ghlContactIdOf(b);
  if (contactId) {
    // GoHighLevel retries a webhook when it doesn't hear back fast enough: the same contact within 15 minutes is the same lead.
    const recent = await db.customer.findFirst({ where: { ghlContactId: contactId, createdAt: { gt: new Date(Date.now() - 15 * 60_000) } }, select: { id: true } });
    if (recent) return NextResponse.json({ ok: true, skipped: "Already added", customerId: recent.id });
  }
  try {
    const res = await addGhlLead(b, { via: "webhook" });
    return NextResponse.json({ ok: true, customerId: res.customer.id, existingCustomer: res.duplicate, source: res.source });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 422 });
  }
}
