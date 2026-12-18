/**
 * Lead webhook for the website form (WordPress), Meta lead ads and Google LSA (usually through Zapier).
 *   POST /api/public/leads?key=<Website lead link key, shown on Settings > Integrations>   (or header x-ryze-key)
 *   The key is made from AUTH_SECRET (websiteLeadKey), so nothing has to be set up. LEAD_WEBHOOK_SECRET still works if set.
 *   body: JSON or form fields, e.g. { "name": "Jane Doe", "phone": "602…", "email": "…", "source": "Meta", "campaign": "Spring turf" }
 * Common field names from Meta, Google and website builders are understood too (full_name, phone_number, zip_code…).
 */
import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { createLead, type LeadInput } from "@/lib/leads";
import { alertNewLead } from "@/lib/customer-texts";
import { db } from "@/lib/db";
import { WEBSITE_LEAD_LAST, websiteLeadKeyOk } from "@/lib/website-leads";

const ALIASES: Record<Exclude<keyof LeadInput, "qualifying">, string[]> = {
  // your_* are Contact Form 7's default field names; WPForms/Gravity/Elementor send whatever labels the form uses.
  name: ["name", "full_name", "fullname", "your_name", "customer_name", "contact_name"],
  firstName: ["firstname", "first_name", "first", "your_first_name", "name_first"],
  lastName: ["lastname", "last_name", "last", "your_last_name", "name_last"],
  phone: ["phone", "phone_number", "phonenumber", "your_phone", "mobile", "cell", "tel", "your_tel", "customer_phone"],
  phone2: ["phone2", "phone_2", "second_phone", "alt_phone", "spouse_phone"],
  phone2Label: ["phone2_label", "phone_2_label", "second_phone_label"],
  email: ["email", "email_address", "e-mail", "your_email"],
  street: ["street", "address", "street_address", "address1", "address_line_1", "your_address"],
  city: ["city", "your_city"], state: ["state", "region"], zip: ["zip", "zip_code", "zipcode", "postal_code", "postcode", "your_zip"],
  source: ["source", "lead_source", "platform", "utm_source"],
  campaign: ["campaign", "campaign_name", "ad_name", "form_name", "utm_campaign", "event"],
  notes: ["notes", "message", "your_message", "comments", "project", "job_type", "service", "services", "details", "description"],
};

function keyOk(given: string | null) {
  if (websiteLeadKeyOk(given)) return true;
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
  // Some form plugins nest the answers one level down ({ fields: { name: … } } or { name: { value: … } }): lift them up.
  const flat: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw ?? {})) {
    if (v && typeof v === "object" && !Array.isArray(v)) {
      const o = v as Record<string, unknown>;
      if (typeof o.value === "string" || typeof o.value === "number") flat[k] = o.value;
      else for (const [k2, v2] of Object.entries(o)) {
        const inner = v2 && typeof v2 === "object" ? (v2 as Record<string, unknown>).value : v2;
        if (!(k2 in flat)) flat[k2] = inner;
      }
    } else if (Array.isArray(v)) flat[k] = v.filter((x) => typeof x === "string").join(", ");
    else flat[k] = v;
  }
  const fields = Object.fromEntries(Object.entries(flat).map(([k, v]) => [k.toLowerCase().replace(/[\s-]+/g, "_"), typeof v === "string" || typeof v === "number" ? String(v) : ""]));
  const input: LeadInput = {};
  for (const [k, names] of Object.entries(ALIASES) as [keyof LeadInput, string[]][]) {
    const hit = names.map((n) => fields[n.replace(/-/g, "_")]).find((v) => v && v.trim());
    if (hit) input[k] = hit.slice(0, 2000);
  }
  input.source ??= url.searchParams.get("source") ?? "Website";
  try {
    const res = await createLead(input, null);
    // Setters get a ping that opens New leads.
    const last = { at: Date.now(), name: res.customer.displayName, source: input.source ?? "Website" };
    await db.setting.upsert({ where: { key: WEBSITE_LEAD_LAST }, update: { value: last }, create: { key: WEBSITE_LEAD_LAST, value: last } }).catch(() => {});
    if (!res.duplicate) await alertNewLead(res.customer.id, input.source ?? "Website").catch((e) => console.error("lead alert failed", e));
    return NextResponse.json({ ok: true, customerId: res.customer.id, opportunityId: res.opportunity.id, existingCustomer: res.duplicate });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 422 });
  }
}
