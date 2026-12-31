import { db } from "./db";
import { audit } from "./audit";
import { claimTexts } from "./customer-texts";
import { contactMatches, whyText } from "./customer-merge";
import { customerScope } from "./scope";
import { ADDED_DIRECTLY } from "./customer-status";

/**
 * "Add customer" on the Customers list (David, 2026-12-31): someone who goes straight in as a customer, not as a lead. No deal is
 * made, so they never show on the Lead or Sales pipeline, don't count in the lead reports, and nothing is sent to them.
 * A quote or appointment made for them later starts a deal as usual.
 */
type Who = { user: { id: string; role: { ownRecordsOnly: boolean } } };
export type NewCustomer = { firstName: string; lastName: string; phone: string; phone2: string; phone2Label: string; email: string;
  street: string; city: string; zip: string; sourceId: string; notes: string };
export type SamePerson = { id: string; name: string; why: string; detail: string };
export type AddResult = { id: string } | { error: string } | { same: SamePerson[] };

const clean = (s: string) => s.replace(/\s+/g, " ").trim() || null;
/** 10 digits, null when left blank, false when it isn't a whole phone number. */
const phoneOf = (s: string) => {
  const d = s.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  return !s.trim() ? null : d.length === 10 ? d : false;
};

/** Saves the customer. Someone with the same phone, email or name comes back as `same` first, unless `anyway`. */
export async function addCustomer(input: NewCustomer, session: Who, anyway: boolean): Promise<AddResult> {
  const firstName = clean(input.firstName), lastName = clean(input.lastName);
  const displayName = [firstName, lastName].filter(Boolean).join(" ");
  if (!displayName) return { error: "Type the customer's name." };
  const phone = phoneOf(input.phone), second = phoneOf(input.phone2);
  if (phone === false || second === false) return { error: "That phone number isn't complete. It needs 10 digits." };
  const email = clean(input.email)?.toLowerCase() ?? null;
  if (email && !/^\S+@\S+\.\S+$/.test(email)) return { error: "That email address doesn't look right." };
  const main = phone ?? second, phone2 = phone && second !== phone ? second : null;
  const me = session.user.id, own = session.user.role.ownRecordsOnly;

  if (!anyway || own) {
    const found = await contactMatches({ phones: [main, phone2], email, name: displayName });
    if (own && found.length) {
      // A rep limited to their own customers isn't shown anyone else's, and can't add a second copy of them.
      const mine = new Set((await db.customer.findMany({ where: { id: { in: found.map((f) => f.id) }, ...customerScope(session) }, select: { id: true } })).map((c) => c.id));
      if (found.some((f) => !mine.has(f.id) && (f.why.includes("phone") || f.why.includes("email"))))
        return { error: "This person is already in RyzeOS with another rep. Ask the office." };
      found.splice(0, found.length, ...found.filter((f) => mine.has(f.id)));
    }
    if (found.length && !anyway) return { same: found.slice(0, 5).map((f) => ({ id: f.id, name: f.displayName, why: whyText(f.why),
      detail: [f.city, f.archived ? "archived" : null].filter(Boolean).join(" · ") })) };
  }

  const source = input.sourceId ? await db.leadSource.findUnique({ where: { id: input.sourceId }, select: { id: true } }) : null;
  const street = clean(input.street), city = clean(input.city), zip = clean(input.zip), note = input.notes.trim();
  const customer = await db.customer.create({ data: {
    displayName, firstName, lastName, phone: main, phone2, phone2Label: phone2 ? clean(input.phone2Label)?.slice(0, 40) ?? null : null, email,
    leadSourceId: source?.id ?? null, assignedToId: own ? me : null,
    billingStreet1: street, billingCity: city, billingState: "AZ", billingZip: zip,
    ...(street ? { properties: { create: { street1: street, city, state: "AZ", zip, isBilling: true } } } : {}),
    activities: { create: [{ type: ADDED_DIRECTLY, body: "Added as a customer (not a lead)", userId: me }, ...(note ? [{ type: "note", body: note, userId: me }] : [])] },
  } });
  if (main) await claimTexts(customer.id, main);
  await audit(me, "customer", customer.id, "create", { name: displayName, by: "Add customer" });
  return { id: customer.id };
}
