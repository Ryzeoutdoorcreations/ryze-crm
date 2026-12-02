/**
 * Automatic messages to the customer about their sale (David 2026-12-01):
 *  - appointment_booked: a design appointment is booked
 *  - appointment_moved:  that appointment moves to a new time
 *  - quote_approved:     the customer approves (signs) their proposal
 *  - payment_received:   a payment is recorded on their invoice (the deposit too; GoodLeap's funding is skipped)
 * The install-scheduled / project-complete / service-visit messages live in customer-updates.ts (Settings > Project checklist).
 *
 * Each goes by text (HighLevel) and/or email (Resend), set per message in Settings > Customer messages, with the wording
 * editable there. One CustomerMessage row per thing it was about (kind + ref), claimed before sending, so the same message
 * never goes out twice even if two requests race. Texts honor STOP (Customer.textOptOut); the email still goes.
 */
import "server-only";
import { Prisma } from "@prisma/client";
import { db } from "./db";
import { audit } from "./audit";
import { companyLine, emailReady, renderEmail, sendEmail, siteUrl } from "./email";
import { textingReady } from "./texting";
import { sendCustomerText } from "./customer-texts";
import { getSetting } from "./settings";
import { invoiceToken } from "./invoice-view";
import { portalFooterLink, portalLink } from "./portal";

const TZ = "America/Phoenix";
const KEY = "customers.autoMessages";

export type MessageKind = "appointment_booked" | "appointment_moved" | "quote_approved" | "payment_received" | "portal_welcome";
export type Channel = "both" | "text" | "email" | "off";
export const CHANNELS: Record<Channel, string> = { both: "Text + email", text: "Text only", email: "Email only", off: "Off" };

export type MessageTemplate = { channel: Channel; text: string; subject: string; email: string };

export const MESSAGE_KINDS: Record<MessageKind, { label: string; when: string; vars: string[]; button?: string }> = {
  appointment_booked: { label: "Appointment booked", when: "Goes out when a setter or rep books a design appointment.", vars: ["first", "day", "time", "address", "rep", "phone", "portal"] },
  appointment_moved: { label: "Appointment moved", when: "Goes out when that appointment is moved to a new day or time.", vars: ["first", "day", "time", "address", "rep", "phone", "portal"] },
  quote_approved: { label: "Proposal approved", when: "Goes out when the customer approves and signs their proposal.", vars: ["first", "total", "link", "phone", "portal"], button: "View your agreement" },
  payment_received: { label: "Payment received", when: "Goes out when a payment (the deposit too) is recorded on their invoice. Payments from GoodLeap are skipped.", vars: ["first", "amount", "method", "invoice", "balance", "link", "phone", "portal"], button: "View your invoice" },
  portal_welcome: { label: "Customer portal welcome", when: "Goes out once per contract, the first time the install date is picked after signing. The link signs them into their portal.", vars: ["first", "day", "link", "phone"], button: "Open my Ryze portal" },
};

export const VAR_HELP: Record<string, string> = {
  first: "first name", day: "e.g. Tuesday, December 8", time: "e.g. 3:00 PM", address: "the appointment address", rep: "the rep's first name, or \"your design consultant\"",
  total: "the approved total", link: "their private link", amount: "the payment amount", method: "card, check, cash…", invoice: "invoice number",
  balance: "what's still owed", phone: "Ryze's phone number", portal: "a link that opens their customer portal (signed in)",
};

export const DEFAULT_MESSAGES: Record<MessageKind, MessageTemplate> = {
  appointment_booked: { channel: "both",
    text: "Hi {first}, this is Ryze Outdoor Creations. Your design appointment is booked for {day} at {time}. We'll meet you at {address}. Reply here if you need a different time!",
    subject: "Your Ryze design appointment is booked",
    email: "Thanks for choosing Ryze Outdoor Creations! Your design appointment is booked for {day} at {time} at {address}.\nWe'll walk your yard with you, talk through ideas and put together a design and price. Need a different time? Just reply to this email or call us at {phone}." },
  appointment_moved: { channel: "both",
    text: "Hi {first}, this is Ryze Outdoor Creations. Your design appointment has moved to {day} at {time}. Reply here if that time doesn't work for you.",
    subject: "Your Ryze appointment has a new time",
    email: "Your design appointment with Ryze Outdoor Creations has moved to {day} at {time} at {address}.\nIf that time doesn't work for you, just reply to this email or call us at {phone}." },
  quote_approved: { channel: "both",
    text: "Hi {first}, thank you for choosing Ryze Outdoor Creations! Your signed agreement for {total} is here: {link} Reply here with any questions.",
    subject: "Thank you! Your Ryze proposal is approved",
    email: "Thank you for choosing Ryze Outdoor Creations! You approved your proposal for {total}.\nYou can open your signed agreement anytime with the button below. Next, your rep picks your install date with you, and our project team will reach out to go over the details." },
  payment_received: { channel: "both",
    text: "Hi {first}, thank you! Ryze Outdoor Creations received your {method} payment of {amount}. Balance remaining: {balance}. Your invoice: {link}",
    subject: "Payment received, thank you!",
    email: "We received your {method} payment of {amount} on invoice #{invoice}. Thank you!\nBalance remaining: {balance}. You can view your invoice anytime with the button below." },
  portal_welcome: { channel: "both",
    text: "Hi {first}, welcome to the Ryze family! Your install is set for {day}. Your customer portal has your project status, schedule, documents, photos and payments in one place: {link}",
    subject: "Welcome to Ryze! Your customer portal is ready",
    email: "Welcome to the Ryze family! Your install is set for {day}.\nYour customer portal is ready. It shows where your project stands, your upcoming visits, your agreement and invoice, your project photos and your warranty, and you can message our team from it. No password needed: the button below signs you in.\nAnytime later, go to ryzeos.net/portal and type your email or mobile number to get a new sign-in link." },
};

export async function messageSettings(): Promise<Record<MessageKind, MessageTemplate>> {
  const v = ((await db.setting.findUnique({ where: { key: KEY } }))?.value ?? {}) as Partial<Record<MessageKind, Partial<MessageTemplate>>>;
  const out = {} as Record<MessageKind, MessageTemplate>;
  for (const k of Object.keys(DEFAULT_MESSAGES) as MessageKind[]) {
    const saved = v[k] ?? {};
    out[k] = { ...DEFAULT_MESSAGES[k], ...Object.fromEntries(Object.entries(saved).filter(([, x]) => typeof x === "string" && x.trim())) } as MessageTemplate;
    if (!(out[k].channel in CHANNELS)) out[k].channel = DEFAULT_MESSAGES[k].channel;
  }
  return out;
}

export async function saveMessageSettings(value: Record<MessageKind, MessageTemplate>, userId: string) {
  await db.setting.upsert({ where: { key: KEY }, update: { value, updatedById: userId }, create: { key: KEY, value, updatedById: userId } });
}

export const fillTemplate = (t: string, v: Record<string, string>) => t.replace(/\{(\w+)\}/g, (m, k) => v[k] ?? m);
const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const firstName = (c: { firstName: string | null; displayName: string }) => c.firstName?.trim() || c.displayName.split(/[\s/&]+/)[0];
const day = (d: Date) => d.toLocaleDateString("en-US", { timeZone: TZ, weekday: "long", month: "long", day: "numeric" });
const time = (d: Date) => d.toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" });

type Customer = { id: string; displayName: string; firstName: string | null; phone: string | null; email: string | null; textOptOut: boolean; isTest: boolean };
const CUSTOMER = { id: true, displayName: true, firstName: true, phone: true, email: true, textOptOut: true, isTest: true } as const;

/**
 * Sends one automatic message, once. Never throws: a failed customer message must not undo a booking or a payment.
 * Returns what happened (for tests and the activity log).
 */
async function deliver(p: { kind: MessageKind; ref: string; customer: Customer; vars: Record<string, string>; link?: string | null;
  userId: string | null; opportunityId?: string | null; jobId?: string | null }) {
  try {
    const all = await messageSettings();
    const t = all[p.kind];
    if (t.channel === "off" || p.customer.isTest) return { skipped: t.channel === "off" ? "off" : "test customer" };
    const vars = { phone: await getSetting("company.phone"), ...p.vars, first: firstName(p.customer), link: p.link ?? "" };
    if (`${t.text}${t.email}`.includes("{portal}")) Object.assign(vars, { portal: (await portalFooterLink(p.customer.id)) ?? "" });
    const text = fillTemplate(t.text, vars).replace(/\s+([.!?])/g, "$1").trim();
    // Claim it first: the unique (kind, ref) makes a second attempt (a double tap, a retry) a no-op.
    let row;
    try { row = await db.customerMessage.create({ data: { customerId: p.customer.id, kind: p.kind, ref: p.ref, body: text, channels: "pending", sentById: p.userId } }); }
    catch (e) { if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return { skipped: "already sent" }; throw e; }

    const done: string[] = [], missed: string[] = [];
    if (t.channel === "both" || t.channel === "text") {
      if (!p.customer.phone) missed.push("no phone number");
      else if (p.customer.textOptOut) missed.push("texted STOP");
      else if (!textingReady()) missed.push("texting isn't connected");
      else {
        try { await sendCustomerText(p.customer.id, text, p.userId); done.push("text"); }
        catch (e) { missed.push(`text failed (${(e as Error).message})`); }
      }
    }
    if (t.channel === "both" || t.channel === "email") {
      if (!p.customer.email) missed.push("no email address");
      else if (!emailReady()) missed.push("email isn't connected");
      else {
        const paragraphs = fillTemplate(t.email, vars).split(/\n+/).map((s) => s.trim()).filter(Boolean);
        const button = p.link && MESSAGE_KINDS[p.kind].button ? { label: MESSAGE_KINDS[p.kind].button!, url: p.link } : undefined;
        const { html, text: plain } = renderEmail({ greeting: `Hi ${vars.first},`, paragraphs, button, footer: await companyLine(), portal: p.kind === "portal_welcome" ? null : await portalFooterLink(p.customer.id) });
        try { await sendEmail({ to: p.customer.email, subject: fillTemplate(t.subject, vars), html, text: plain }); done.push("email"); }
        catch (e) { missed.push(`email failed (${(e as Error).message.replace(/^Email: /, "")})`); }
      }
    }
    const label = MESSAGE_KINDS[p.kind].label;
    await db.customerMessage.update({ where: { id: row.id }, data: { channels: done.length ? done.join(" + ") : `not sent (${missed.join(", ")})` } });
    await db.activity.create({ data: { type: done.includes("text") ? "text" : "email", customerId: p.customer.id, opportunityId: p.opportunityId ?? null, jobId: p.jobId ?? null, userId: p.userId,
      body: done.length ? `Automatic "${label}" message sent by ${done.join(" and ")}${missed.length ? ` (${missed.join(", ")})` : ""}: ${text}`
        : `Automatic "${label}" message not sent: ${missed.join(", ")}` } });
    await audit(p.userId, "customer", p.customer.id, "auto_message", { kind: p.kind, ref: p.ref, sent: done, missed });
    return { sent: done, missed };
  } catch (e) {
    console.error("customer message", p.kind, e);
    return { error: (e as Error).message };
  }
}

const addressOf = (a: { street1: string | null; city: string | null } | null | undefined) => (a?.street1 ? [a.street1, a.city].filter(Boolean).join(", ") : "");

/** After a design appointment is booked. */
export async function appointmentBookedMessage(appointmentId: string, userId: string | null) {
  return appointmentMessage(appointmentId, userId, "appointment_booked");
}

/** After an appointment moves to a new time (rep-only changes send nothing). */
export async function appointmentMovedMessage(appointmentId: string, userId: string | null) {
  return appointmentMessage(appointmentId, userId, "appointment_moved");
}

async function appointmentMessage(appointmentId: string, userId: string | null, kind: "appointment_booked" | "appointment_moved") {
  try {
    const a = await db.appointment.findUniqueOrThrow({ where: { id: appointmentId }, select: { id: true, type: true, status: true, startAt: true, opportunityId: true,
      assignedTo: { select: { name: true } }, customer: { select: { ...CUSTOMER, billingStreet1: true, billingCity: true, properties: { take: 1, select: { street1: true, city: true } } } } } });
    if (!a.customer || !["scheduled", "confirmed"].includes(a.status) || a.startAt <= new Date()) return { skipped: "not upcoming" };
    const c = a.customer;
    return deliver({ kind, ref: `appt:${a.id}:${a.startAt.toISOString()}`, customer: c, userId, opportunityId: a.opportunityId,
      vars: { day: day(a.startAt), time: time(a.startAt), address: addressOf(c.properties[0]) || addressOf({ street1: c.billingStreet1, city: c.billingCity }) || "your home",
        rep: a.assignedTo?.name.split(" ")[0] ?? "your design consultant" } });
  } catch (e) { console.error("appointment message", e); return { error: (e as Error).message }; }
}

/** After the customer approves their proposal. Links to the signed agreement when there is one, else the proposal. */
export async function quoteApprovedMessage(quoteId: string, userId: string | null) {
  try {
    const q = await db.quote.findUniqueOrThrow({ where: { id: quoteId }, select: { id: true, status: true, total: true, publicToken: true, opportunityId: true,
      contract: { select: { publicToken: true, status: true, total: true } }, customer: { select: CUSTOMER } } });
    if (q.status !== "approved" && q.status !== "converted") return { skipped: "not approved" };
    const token = q.contract?.publicToken && q.contract.status !== "void" ? `/c/${q.contract.publicToken}` : q.publicToken ? `/q/${q.publicToken}` : null;
    return deliver({ kind: "quote_approved", ref: `quote:${q.id}`, customer: q.customer, userId, opportunityId: q.opportunityId,
      link: token ? `${siteUrl()}${token}` : null, vars: { total: money(Number(q.total)) } });
  } catch (e) { console.error("quote message", e); return { error: (e as Error).message }; }
}

const METHOD_WORDS: Record<string, string> = { card: "card", ach: "bank (ACH)", check: "check", cash: "cash" };

/** After a payment is recorded on an invoice. Lender funding (GoodLeap / financing) isn't the customer paying, so it's skipped. */
export async function paymentReceivedMessage(paymentId: string, userId: string | null) {
  try {
    const p = await db.payment.findUniqueOrThrow({ where: { id: paymentId }, select: { id: true, amount: true, method: true,
      invoice: { select: { id: true, number: true, balance: true, jobId: true, customer: { select: CUSTOMER } } } } });
    if (p.method === "goodleap" || p.method === "financing") return { skipped: "lender funding" };
    const link = `${siteUrl()}/i/${await invoiceToken(p.invoice.id)}`;
    return deliver({ kind: "payment_received", ref: `payment:${p.id}`, customer: p.invoice.customer, userId, jobId: p.invoice.jobId, link,
      vars: { amount: money(Number(p.amount)), method: METHOD_WORDS[p.method] ?? p.method, invoice: String(p.invoice.number), balance: money(Number(p.invoice.balance)) } });
  } catch (e) { console.error("payment message", e); return { error: (e as Error).message }; }
}

/** Once per contract, when the install date is first picked after signing: a link that signs them into their portal. */
export async function portalWelcomeMessage(contractId: string, userId: string | null) {
  try {
    const c = await db.contract.findUniqueOrThrow({ where: { id: contractId }, select: { id: true, status: true, installAt: true, opportunityId: true, customer: { select: CUSTOMER } } });
    if (c.status !== "signed" || !c.installAt) return { skipped: "not scheduled" };
    const link = await portalLink(c.customer.id, 60 * 86_400_000);
    return deliver({ kind: "portal_welcome", ref: `portal:${c.id}`, customer: c.customer, userId, opportunityId: c.opportunityId, link, vars: { day: day(c.installAt) } });
  } catch (e) { console.error("portal welcome message", e); return { error: (e as Error).message }; }
}

/** The last automatic messages for a customer's page. */
export async function recentMessages(customerId: string, take = 20) {
  return db.customerMessage.findMany({ where: { customerId }, orderBy: { sentAt: "desc" }, take });
}
