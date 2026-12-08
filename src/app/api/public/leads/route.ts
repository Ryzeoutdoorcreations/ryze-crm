/**
 * Lead webhook for the website form, Meta lead ads and Google LSA (usually through Zapier).
 *   POST /api/public/leads   header  x-ryze-key: <LEAD_WEBHOOK_SECRET>   (or ?key=… for tools that can't set headers)
 *   body: JSON or form fields, e.g. { "name": "Jane Doe", "phone": "602…", "email": "…", "source": "Meta", "campaign": "Spring turf" }
 * Common field names from Meta, Google and website builders are understood too (full_name, phone_number, zip_code…).
 */
import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { createLead, type LeadInput } from "@/lib/leads";
import { alertNewLead } from "@/lib/customer-texts";

const ALIASES: Record<Exclude<keyof LeadInput, "qualifying">, string[]> = {
  name: ["name", "full_name", "fullname", "customer_name", "contact_name"],
  firstName: ["firstname", "first_name", "first"],
  lastName: ["lastname", "last_name", "last"],
  phone: ["phone", "phone_number", "phonenumber", "mobile", "tel", "customer_phone"],
  phone2: ["phone2", "phone_2", "second_phone", "alt_phone", "spouse_phone"],
  phone2Label: ["phone2_label", "phone_2_label", "second_phone_label"],
  email: ["email", "email_address", "e-mail"],
  street: ["street", "address", "street_address", "address1", "address_line_1"],
  city: ["city"], state: ["state", "region"], zip: ["zip", "zip_code", "zipcode", "postal_code", "postcode"],
  source: ["source", "lead_source", "platform", "utm_source"],
  campaign: ["campaign", "campaign_name", "ad_name", "form_name", "utm_campaign", "event"],
  notes: ["notes", "message", "comments", "project", "job_type", "details", "description"],
};

function keyOk(given: string | null) {
  const want = process.env.LEAD_WEBHOOK_SECRET ?? "";
  if (!want || !given) return false;
  const a = Buffer.from(given), b = Buffer.from(want);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(req: Request) {
  const url = new URL(req.url);
  if (!keyOk(req.headers.get("x-ryze-key") ?? url.searchParams.get("key"))) return NextResponse.json({ error: "Wrong or missing key" }, { status: 401 });
  let raw: Record<string, unknown> = {};
  try {
    raw = (req.headers.get("content-type") ?? "").includes("json") ? await req.json() : Object.fromEntries(await req.formData());
  } catch { return NextResponse.json({ error: "Send the lead as JSON or form fields" }, { status: 400 }); }
  const fields = Object.fromEntries(Object.entries(raw ?? {}).map(([k, v]) => [k.toLowerCase().replace(/[\s-]+/g, "_"), typeof v === "string" || typeof v === "number" ? String(v) : ""]));
  const input: LeadInput = {};
  for (const [k, names] of Object.entries(ALIASES) as [keyof LeadInput, string[]][]) {
    const hit = names.map((n) => fields[n.replace(/-/g, "_")]).find((v) => v && v.trim());
    if (hit) input[k] = hit.slice(0, 2000);
  }
  input.source ??= url.searchParams.get("source") ?? "Website";
  try {
    const res = await createLead(input, null);
    // Setters get a ping that opens New leads.
    if (!res.duplicate) await alertNewLead(res.customer.id, input.source ?? "Website").catch((e) => console.error("lead alert failed", e));
    return NextResponse.json({ ok: true, customerId: res.customer.id, opportunityId: res.opportunity.id, existingCustomer: res.duplicate });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 422 });
  }
}
