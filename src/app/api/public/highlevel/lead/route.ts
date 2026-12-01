/**
 * New leads from GoHighLevel (Meta lead ads, Google LSA, website forms). A GoHighLevel workflow's Webhook action posts here:
 *   POST /api/public/highlevel/lead?key=<shown on Settings > Integrations>
 * GoHighLevel sends its standard contact fields (contact_id, full_name, phone, email, address1, contact_source, attributionSource…).
 * Contacts RyzeOS made itself (source "RyzeOS", when texting someone) are ignored so they don't come back as leads.
 */
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { createLead } from "@/lib/leads";
import { alertNewLead, claimTexts, highlevelKeyOk, linkContact } from "@/lib/customer-texts";

type Body = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v).trim() : "");
const pick = (o: Body | undefined, ...keys: string[]) => { for (const k of keys) { const v = str(o?.[k]); if (v) return v; } return ""; };
const obj = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? (v as Body) : undefined);

/** Meta, Google LSA, Website or GoHighLevel, from whatever GoHighLevel says about where the contact came from. */
function sourceOf(b: Body) {
  const custom = obj(b.customData);
  const given = pick(custom, "source", "lead_source");
  if (given) return given;
  const attr = obj(b.attributionSource) ?? obj(b.lastAttributionSource);
  const hay = [pick(b, "contact_source", "source"), pick(attr, "sessionSource", "medium", "utmSource", "utmMedium", "url"),
    Array.isArray(b.tags) ? b.tags.join(" ") : str(b.tags), pick(obj(b.workflow), "name")].join(" ").toLowerCase();
  if (/local service|\blsa\b|guaranteed/.test(hay)) return "Google LSA";
  if (/facebook|instagram|\bmeta\b|\bfb\b|\big\b/.test(hay)) return "Meta";
  if (/google/.test(hay)) return "Google LSA";
  if (/form|website|survey|funnel/.test(hay)) return "Website";
  return "GoHighLevel";
}

export async function POST(req: Request) {
  const url = new URL(req.url);
  if (!highlevelKeyOk(req.headers.get("x-ryze-key") ?? url.searchParams.get("key"))) return NextResponse.json({ error: "Wrong or missing key" }, { status: 401 });
  let b: Body;
  try { b = (await req.json()) as Body; } catch { return NextResponse.json({ error: "Send JSON" }, { status: 400 }); }
  const contact = obj(b.contact);
  const contactId = pick(b, "contact_id", "contactId", "id") || pick(contact, "id");
  if (/^ryzeos$/i.test(pick(b, "contact_source", "source") || pick(contact, "source"))) return NextResponse.json({ ok: true, skipped: "Made by RyzeOS" });
  if (contactId) {
    // GoHighLevel retries a webhook when it doesn't hear back fast enough: the same contact within 15 minutes is the same lead.
    const recent = await db.customer.findFirst({ where: { ghlContactId: contactId, createdAt: { gt: new Date(Date.now() - 15 * 60_000) } }, select: { id: true } });
    if (recent) return NextResponse.json({ ok: true, skipped: "Already added", customerId: recent.id });
  }
  const attr = obj(b.attributionSource) ?? obj(b.lastAttributionSource);
  const custom = obj(b.customData);
  const source = sourceOf(b);
  try {
    const res = await createLead({
      name: pick(b, "full_name", "name") || pick(contact, "name", "contactName"),
      firstName: pick(b, "first_name", "firstName") || pick(contact, "firstName"), lastName: pick(b, "last_name", "lastName") || pick(contact, "lastName"),
      phone: pick(b, "phone") || pick(contact, "phone"), email: pick(b, "email") || pick(contact, "email"),
      street: pick(b, "address1", "address", "full_address"), city: pick(b, "city"), state: pick(b, "state"), zip: pick(b, "postal_code", "postalCode", "zip"),
      source, campaign: pick(custom, "campaign") || pick(attr, "campaign", "utmCampaign", "adName", "formName", "adSetName") || undefined,
      notes: pick(custom, "notes", "message") || undefined,
    }, null);
    await linkContact(res.customer.id, contactId);
    await claimTexts(res.customer.id, res.customer.phone);
    if (!res.duplicate) await alertNewLead(res.customer.id, source).catch((e) => console.error("lead alert failed", e));
    return NextResponse.json({ ok: true, customerId: res.customer.id, existingCustomer: res.duplicate, source });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 422 });
  }
}
