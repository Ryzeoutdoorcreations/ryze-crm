/**
 * Sending a quote to the customer, in one place: the quote page's Email and Text buttons, and the debrief after a sales
 * appointment, which sends the rep's draft when they save a no sale (David 2026-12-27: reps ran the appointment, built the
 * quote and never sent it, so deals sat in Appointment Ran).
 */
import { randomBytes } from "node:crypto";
import { db } from "./db";
import { audit } from "./audit";
import { bbqSendBlock } from "./bbq";
import { sendCustomerText } from "./customer-texts";
import { emailCustomer, emailReady, siteUrl, validEmail } from "./email";
import { ghlReady } from "./highlevel";
import { pergolaSendBlock } from "./pergola";
import { advanceDeal } from "./sales-flow";
import { getSetting } from "./settings";

/** Why this quote can't go to the customer yet, or null when it's ready. */
export async function quoteSendBlock(quoteId: string): Promise<string | null> {
  const q = await db.quote.findUniqueOrThrow({ where: { id: quoteId }, select: { discountStatus: true, options: { select: { _count: { select: { lineItems: true } } } } } });
  if (q.discountStatus === "pending") return "The discount is waiting for manager approval, so the quote can't go out yet.";
  if (!q.options.some((o) => o._count.lineItems)) return "Add at least one line item before sending.";
  return (await pergolaSendBlock(quoteId)) ?? (await bbqSendBlock(quoteId));
}

/** The customer's link to the proposal, made on first use. */
export async function quoteLink(quoteId: string) {
  const q = await db.quote.findUniqueOrThrow({ where: { id: quoteId }, select: { publicToken: true } });
  const token = q.publicToken ?? randomBytes(18).toString("base64url");
  if (!q.publicToken) await db.quote.update({ where: { id: quoteId }, data: { publicToken: token } });
  return `${siteUrl()}/q/${token}`;
}

/** Marks a quote sent however it went out: the expiry starts on the first send, the deal moves to Quote Presented, and it's logged. */
export async function recordQuoteSent(quoteId: string, how: string, userId: string) {
  const q = await db.quote.findUniqueOrThrow({ where: { id: quoteId } });
  await db.quote.update({ where: { id: quoteId }, data: { status: q.status === "draft" ? "sent" : q.status, sentAt: q.sentAt ?? new Date(),
    ...(q.sentAt ? {} : { expiresAt: new Date(Date.now() + (await getSetting("quotes.expiryDays")) * 86_400_000) }) } });
  await advanceDeal(q.opportunityId, "quote_presented", `quote #${q.number} sent`, userId);
  await db.activity.create({ data: { type: "quote_sent", body: `Quote #${q.number} sent${how ? ` ${how}` : ""}`, customerId: q.customerId, opportunityId: q.opportunityId, userId } });
  await audit(userId, "quote", quoteId, "send", how ? { how } : undefined);
  return q;
}

export const quoteEmail = (q: { title: string | null; number: number }, url: string) => ({
  subject: `Your Ryze Outdoor Creations proposal${q.title ? `: ${q.title}` : ""}`,
  paragraphs: ["Thank you for meeting with us. Your proposal is ready to view.", "You can look over your options, pick colors and materials, and approve it right from the link below."],
  button: { label: "View my proposal", url }, log: `quote #${q.number}` });

/** The message on the quote page's Text button; the proposal link goes on its own line after it. */
export const quoteTextMessage = (c: { firstName: string | null; displayName: string }, repName: string | null | undefined) =>
  `Hi ${c.firstName?.trim() || c.displayName.split(/\s+/)[0]}, this is ${repName?.split(/\s+/)[0] ?? "your rep"} with Ryze Outdoor Creations. Your proposal is ready. You can look over your options, pick colors and approve it here:`;

export type DebriefQuote = { id: string; number: number; title: string | null; total: number; /** Where it goes: "text and email" */ by: string; /** Why it can't go out yet */ block: string | null };

/**
 * The draft quotes a no-sale debrief asks about, newest first. None when a quote on the deal already reached the customer
 * (what's left are old drafts), or for practice customers.
 */
export async function debriefQuotes(appointmentId: string): Promise<DebriefQuote[]> {
  const a = await db.appointment.findUniqueOrThrow({ where: { id: appointmentId }, select: { customerId: true, opportunityId: true,
    customer: { select: { isTest: true, phone: true, email: true, textOptOut: true } } } });
  if (a.customer.isTest) return [];
  const mine = { customerId: a.customerId, ...(a.opportunityId ? { OR: [{ opportunityId: a.opportunityId }, { opportunityId: null }] } : {}) };
  const drafts = await db.quote.findMany({ where: { ...mine, status: "draft" }, orderBy: { updatedAt: "desc" }, take: 5, select: { id: true, number: true, title: true, total: true } });
  if (!drafts.length) return [];
  if (await db.quote.count({ where: { customerId: a.customerId, ...(a.opportunityId ? { opportunityId: a.opportunityId } : {}), status: { in: ["sent", "viewed", "changes_requested", "approved", "converted"] } } })) return [];
  const [texts, emails] = await Promise.all([ghlReady(), emailReady()]);
  const by = [texts && a.customer.phone && !a.customer.textOptOut ? "text" : null, emails && validEmail(a.customer.email) ? "email" : null].filter(Boolean).join(" and ");
  return Promise.all(drafts.map(async (q) => ({ id: q.id, number: q.number, title: q.title, total: Number(q.total), by,
    block: Number(q.total) <= 0 ? "It has no price yet." : (await quoteSendBlock(q.id))
      ?? (by ? null : "There's no phone number or email on file that we can send it to.") })));
}

export type DebriefQuoteAnswer = { quoteId: string; send: boolean; /** Why it's not going out (required when held) */ reason?: string | null };

/** Checks the rep's answer before the debrief is saved. Returns the problem, or null. */
export async function checkDebriefQuote(appointmentId: string, answer: DebriefQuoteAnswer | null | undefined): Promise<string | null> {
  const quotes = await debriefQuotes(appointmentId);
  if (!quotes.length) return null;
  const q = answer && quotes.find((x) => x.id === answer.quoteId);
  if (!answer || !q) return "There's a draft quote for this customer. Send it, or say why it's not going out yet.";
  if (!answer.send) return answer.reason?.trim() ? null : "Say why the quote isn't going out yet.";
  return q.block;
}

/** After the debrief is saved: texts and emails the quote, or logs why it was held. Returns what to tell the rep. */
export async function finishDebriefQuote(appointmentId: string, answer: DebriefQuoteAnswer, user: { id: string; name?: string | null }): Promise<{ ok: boolean; message: string }> {
  const a = await db.appointment.findUniqueOrThrow({ where: { id: appointmentId }, select: { opportunityId: true } });
  const q = await db.quote.findUniqueOrThrow({ where: { id: answer.quoteId }, include: { customer: true } });
  if (!answer.send) {
    await db.activity.create({ data: { type: "note", body: `Quote #${q.number} not sent after the appointment: ${answer.reason!.trim().slice(0, 300)}`, customerId: q.customerId, opportunityId: a.opportunityId, userId: user.id } });
    await audit(user.id, "quote", q.id, "debrief_held", { reason: answer.reason!.trim().slice(0, 300) });
    return { ok: true, message: `Quote #${q.number} is still a draft.` };
  }
  // A quote made without picking the deal joins the appointment's deal, so the deal moves when it's sent.
  const opportunityId = q.opportunityId ?? a.opportunityId;
  if (opportunityId && !q.opportunityId) {
    await db.quote.update({ where: { id: q.id }, data: { opportunityId } });
    await db.opportunity.update({ where: { id: opportunityId }, data: { value: q.total } });
  }
  const url = await quoteLink(q.id);
  const texts = !!q.customer.phone && !q.customer.textOptOut && (await ghlReady());
  const [text, email] = await Promise.all([
    texts ? sendCustomerText(q.customerId, `${quoteTextMessage(q.customer, user.name)}\n${url}`, user.id).then(() => true).catch((e) => { console.error("debrief quote text", e); return false; }) : false,
    validEmail(q.customer.email) ? emailCustomer({ customerId: q.customerId, userId: user.id, opportunityId, ...quoteEmail(q, url) }).then((r) => r.sent).catch((e) => { console.error("debrief quote email", e); return false; }) : false,
  ]);
  const by = [text && "text", email && "email"].filter(Boolean).join(" and ");
  if (!by) {
    await db.activity.create({ data: { type: "note", body: `Quote #${q.number} didn't go out after the appointment: the text and email both failed`, customerId: q.customerId, opportunityId, userId: user.id } });
    return { ok: false, message: `Quote #${q.number} did not go out. Open the quote and send it from there.` };
  }
  await recordQuoteSent(q.id, `by ${by} from the debrief`, user.id);
  return { ok: true, message: `Quote #${q.number} went to ${q.customer.displayName} by ${by}.` };
}
