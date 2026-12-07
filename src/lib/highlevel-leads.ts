/**
 * Leads from GoHighLevel (Google LSA, Meta lead ads, website forms) → New leads in RyzeOS.
 * Two ways in:
 *   1. A HighLevel workflow (trigger "Contact Created") posts each new contact to /api/public/highlevel/lead.
 *   2. Settings > Integrations > "Check HighLevel for missed leads" lists recent HighLevel contacts that aren't in RyzeOS yet
 *      (e.g. while the workflow wasn't set up) so the Owner can add them.
 * Both use addGhlLead, so a contact gets the same source, dedupe and setter alert either way.
 */
import { db } from "./db";
import { createLead } from "./leads";
import { audit } from "./audit";
import { alertNewLead, claimTexts, linkContact } from "./customer-texts";
import { ghlSearchContacts } from "./highlevel";

export type GhlBody = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v).trim() : "");
const pick = (o: GhlBody | undefined, ...keys: string[]) => { for (const k of keys) { const v = str(o?.[k]); if (v) return v; } return ""; };
const obj = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? (v as GhlBody) : undefined);

export const LEAD_SOURCES = ["Google LSA", "Meta", "Website", "GoHighLevel"] as const;

/** Meta, Google LSA, Website or GoHighLevel, from whatever HighLevel says about where the contact came from. */
export function ghlLeadSource(b: GhlBody) {
  const custom = obj(b.customData);
  const given = pick(custom, "source", "lead_source");
  if (given) return given;
  const attr = obj(b.attributionSource) ?? obj(b.lastAttributionSource);
  const hay = [pick(b, "contact_source", "source"), pick(attr, "sessionSource", "medium", "utmSource", "utmMedium", "url"),
    Array.isArray(b.tags) ? b.tags.join(" ") : str(b.tags), pick(obj(b.workflow), "name")].join(" ").toLowerCase();
  if (/local service|\blsa\b|guaranteed|reserve with google/.test(hay)) return "Google LSA";
  if (/facebook|instagram|\bmeta\b|\bfb\b|\big\b/.test(hay)) return "Meta";
  if (/google/.test(hay)) return "Google LSA";
  if (/form|website|survey|funnel|chat widget/.test(hay)) return "Website";
  return "GoHighLevel";
}

/** The HighLevel contact id, whether the body is a workflow webhook or an API contact. */
export const ghlContactIdOf = (b: GhlBody) => pick(b, "contact_id", "contactId", "id") || pick(obj(b.contact), "id");
/** RyzeOS makes HighLevel contacts itself when it texts someone (source "RyzeOS"); those are never leads. */
export const madeByRyzeos = (b: GhlBody) => /^ryzeos$/i.test(pick(b, "contact_source", "source") || pick(obj(b.contact), "source"));

/** Adds one HighLevel contact as a New lead (or logs a repeat inquiry on the person's open deal). */
export async function addGhlLead(b: GhlBody, opts: { source?: string; via: "webhook" | "check"; userId?: string | null } ) {
  const contact = obj(b.contact);
  const contactId = ghlContactIdOf(b);
  const attr = obj(b.attributionSource) ?? obj(b.lastAttributionSource);
  const custom = obj(b.customData);
  const source = opts.source || ghlLeadSource(b);
  const res = await createLead({
    name: pick(b, "full_name", "name", "contactName") || pick(contact, "name", "contactName"),
    firstName: pick(b, "first_name", "firstName") || pick(contact, "firstName"), lastName: pick(b, "last_name", "lastName") || pick(contact, "lastName"),
    phone: pick(b, "phone") || pick(contact, "phone"), email: pick(b, "email") || pick(contact, "email"),
    street: pick(b, "address1", "address", "full_address"), city: pick(b, "city"), state: pick(b, "state"), zip: pick(b, "postal_code", "postalCode", "zip"),
    source, campaign: pick(custom, "campaign") || pick(attr, "campaign", "utmCampaign", "adName", "formName", "adSetName") || undefined,
    notes: pick(custom, "notes", "message") || undefined,
  }, null);
  await linkContact(res.customer.id, contactId);
  // HighLevel's tags (ad set, form, campaign…) show on the customer's profile too (David 2026-12-07).
  const ghlTags = (Array.isArray(b.tags) ? b.tags.map(str) : str(b.tags).split(",")).map((t) => t.trim()).filter(Boolean);
  const newTags = ghlTags.filter((t) => !res.customer.tags.some((x) => x.toLowerCase() === t.toLowerCase()));
  if (newTags.length) await db.customer.update({ where: { id: res.customer.id }, data: { tags: [...res.customer.tags, ...newTags].slice(0, 40) } });
  await claimTexts(res.customer.id, res.customer.phone);
  if (!res.duplicate) await alertNewLead(res.customer.id, source).catch((e) => console.error("lead alert failed", e));
  // "Last lead from HighLevel" on Settings > Integrations reads this.
  await audit(opts.userId ?? null, "integration", "highlevel", "lead_received", { via: opts.via, source, customerId: res.customer.id, existingCustomer: res.duplicate });
  return { ...res, source };
}

/** When HighLevel last sent RyzeOS a lead (workflow or check), for Settings > Integrations. */
export async function lastGhlLead() {
  return db.auditLog.findFirst({ where: { entity: "integration", entityId: "highlevel", action: "lead_received" }, orderBy: { createdAt: "desc" }, select: { createdAt: true, changes: true } });
}

export type MissedLead = { id: string; name: string; phone: string; email: string; addedAt: string | null; ghlSource: string; tags: string[]; source: string };

/** HighLevel contacts added in the last `days` days that aren't in RyzeOS (not linked, and no customer with the same phone or email). */
export async function missedGhlLeads(days = 30): Promise<MissedLead[]> {
  const since = new Date(Date.now() - days * 86_400_000);
  const contacts = (await ghlSearchContacts(since, 300)).filter((c) => !madeByRyzeos(c));
  const ids = contacts.map((c) => ghlContactIdOf(c)).filter(Boolean);
  const phones = contacts.map((c) => pick(c, "phone").replace(/\D/g, "").slice(-10)).filter((p) => p.length === 10);
  const emails = contacts.map((c) => pick(c, "email").toLowerCase()).filter(Boolean);
  const known = await db.customer.findMany({ where: { OR: [{ ghlContactId: { in: ids } }, ...(phones.length ? [{ phone: { in: phones } }] : []), ...(emails.length ? [{ email: { in: emails } }] : [])] },
    select: { ghlContactId: true, phone: true, email: true } });
  const knownIds = new Set(known.map((k) => k.ghlContactId).filter(Boolean));
  const knownPhones = new Set(known.map((k) => (k.phone ?? "").replace(/\D/g, "").slice(-10)).filter(Boolean));
  const knownEmails = new Set(known.map((k) => (k.email ?? "").toLowerCase()).filter(Boolean));
  return contacts.filter((c) => {
    const p = pick(c, "phone").replace(/\D/g, "").slice(-10), e = pick(c, "email").toLowerCase();
    return !knownIds.has(ghlContactIdOf(c)) && !(p && knownPhones.has(p)) && !(e && knownEmails.has(e)) && (p || e || pick(c, "contactName", "firstName"));
  }).map((c) => ({
    id: ghlContactIdOf(c),
    name: pick(c, "contactName") || [pick(c, "firstName"), pick(c, "lastName")].filter(Boolean).join(" ") || "(no name)",
    phone: pick(c, "phone"), email: pick(c, "email"), addedAt: pick(c, "dateAdded") || null,
    ghlSource: pick(c, "source"), tags: Array.isArray(c.tags) ? c.tags.map(String) : [], source: ghlLeadSource(c),
  }));
}
