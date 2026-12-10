/**
 * Automatic messages to the customer about their sale (David 2026-12-01):
 *  - appointment_booked: a design appointment is booked
 *  - appointment_moved:  that appointment moves to a new time
 *  - quote_approved:     the customer approves (signs) their proposal
 *  - payment_received:   a payment is recorded on their invoice (the deposit too; GoodLeap's funding is skipped)
 *  - refund_issued:      money goes back to their card, from RyzeOS or from the card gateway (David 2026-12-09)
 *  - on_my_way:          the rep taps "On my way" on the appointment and picks an ETA (David 2026-12-02)
 *  - rep_intro:          "Meet your rep" (David 2026-12-02): a rep is assigned to their design appointment, with the rep's photo and bio
 *  - appt_confirm / appt_confirm_again: the day before (9 AM, again 12:30 PM if no answer), "Confirm or reschedule" (David 2026-12-03;
 *    timing and on/off in Settings > Automations, run by src/lib/appointment-confirm.ts)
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
import { DEFAULT_TITLE, repPageUrl, repPhotoUrl } from "./rep-profile";
import { PROPERTY_ORDER, fullAddress } from "@/lib/properties";

const TZ = "America/Phoenix";
const KEY = "customers.autoMessages";

export type MessageKind = "appointment_booked" | "appointment_moved" | "rep_intro" | "appt_confirm" | "appt_confirm_again" | "quote_approved" | "payment_received" | "refund_issued" | "portal_welcome" | "on_my_way";
export type Channel = "both" | "text" | "email" | "off";
export const CHANNELS: Record<Channel, string> = { both: "Text + email", text: "Text only", email: "Email only", off: "Off" };

export type MessageTemplate = { channel: Channel; text: string; subject: string; email: string };

export const MESSAGE_KINDS: Record<MessageKind, { label: string; when: string; vars: string[]; button?: string }> = {
  appointment_booked: { label: "Appointment booked (welcome)", when: "Goes out when a setter or rep books a design appointment.", vars: ["first", "date", "day", "time", "window", "windowlen", "address", "rep", "phone", "portal"] },
  appointment_moved: { label: "Appointment moved", when: "Goes out when that appointment is moved to a new day or time.", vars: ["first", "date", "day", "time", "window", "windowlen", "address", "rep", "phone", "portal"] },
  rep_intro: { label: "Meet your rep", when: "Goes out when a sales rep is assigned to a design appointment (usually the night before), with the rep's photo, title and bio. Once per appointment; if the rep changes, the new rep's intro goes out.",
    vars: ["first", "rep", "repfull", "title", "day", "time", "page", "phone", "portal"] },
  appt_confirm: { label: "Please confirm (day before)", when: "Goes out the day before the appointment (9 AM unless changed in Settings › Automations) with a link where the customer taps Confirm or Reschedule.",
    vars: ["first", "date", "day", "time", "window", "windowlen", "address", "link", "phone"], button: "Confirm or reschedule" },
  appt_confirm_again: { label: "Please confirm (second try)", when: "Goes out at 12:30 PM the same day (unless changed in Settings › Automations) if the customer hasn't answered the first one by noon. Same link.",
    vars: ["first", "date", "day", "time", "window", "windowlen", "address", "link", "phone"], button: "Confirm or reschedule" },
  quote_approved: { label: "Proposal approved", when: "Goes out when the customer approves and signs their proposal.", vars: ["first", "total", "link", "phone", "portal"], button: "View your agreement" },
  payment_received: { label: "Payment received", when: "Goes out when a payment (the deposit too) is recorded on their invoice. Payments from GoodLeap are skipped.", vars: ["first", "amount", "method", "invoice", "balance", "link", "phone", "portal"], button: "View your invoice" },
  refund_issued: { label: "Refund receipt", when: "Goes out when money is refunded or voided back to their card, from RyzeOS or from the card gateway. A partial refund sends one for each refund.", vars: ["first", "amount", "method", "invoice", "balance", "link", "phone", "portal"], button: "View your invoice" },
  portal_welcome: { label: "Customer portal welcome", when: "Goes out once per contract, right after the customer signs it. The link signs them into their portal.", vars: ["first", "link", "phone"], button: "Open my Ryze portal" },
  on_my_way: { label: "On my way", when: "Goes out when the rep taps \"On my way\" on the appointment and picks how far away they are (15 min, 30 min, 45 min or 1 hour).", vars: ["first", "rep", "eta", "arrival", "phone"] },
};

export const VAR_HELP: Record<string, string> = {
  first: "first name", day: "e.g. Tuesday, December 8", time: "e.g. 3:00 PM", address: "the appointment address", rep: "the rep's first name, or \"your design consultant\"",
  total: "the approved total", link: "their private link", amount: "the payment amount", method: "card, check, cash…", invoice: "invoice number",
  balance: "what's still owed", phone: "Ryze's phone number", eta: "e.g. 30 minutes", arrival: "e.g. 3:45 PM", portal: "a link that opens their customer portal (signed in)",
  date: "e.g. Dec 09, 2026", window: "the arrival window, e.g. 4pm-5pm", windowlen: "how long the arrival window is, e.g. 1 hour",
  repfull: "the rep's full name", title: "the rep's title (e.g. Design Consultant)", page: "a page with the rep's photo and bio",
};

/** Made-up values so each message shows how it will read. */
export const MESSAGE_SAMPLE: Record<string, string> = { first: "Maria", day: "Wednesday, December 9", date: "Dec 09, 2026", time: "4:00 PM", window: "4pm-5pm", windowlen: "1 hour",
  address: "3535 N Corona Dr, Eloy, AZ 85131", rep: "Jake", portal: "https://ryzeos.net/portal/in/…",
  total: "$18,450.00", link: "https://ryzeos.net/c/…", amount: "$9,225.00", method: "card", invoice: "1042", balance: "$9,225.00", eta: "30 minutes", arrival: "3:45 PM",
  repfull: "Jake Morales", title: "Design Consultant", page: "https://ryzeos.net/meet/…" };

export const DEFAULT_MESSAGES: Record<MessageKind, MessageTemplate> = {
  // Same look as the Jobber welcome text Ryze used before (David 2026-12-08).
  appointment_booked: { channel: "both",
    text: "Welcome to Ryze Outdoor Creations. We look forward to exceeding your expectations! Please allow a {windowlen} arrival window for your appointment.\n\nDate: {date}\nWhere: {address}\nTime: {time}\n\nView details here: {portal}",
    subject: "Welcome to Ryze! Your design appointment is booked",
    email: "Welcome to Ryze Outdoor Creations. We look forward to exceeding your expectations! Please allow a {windowlen} arrival window for your appointment.\nDate: {date}\nWhere: {address}\nTime: {time} (arriving between {window})\nWe'll walk your yard with you, talk through ideas and put together a design and price. Need a different time? Just reply to this email or call us at {phone}." },
  appointment_moved: { channel: "both",
    text: "Hi {first}, this is Ryze Outdoor Creations. Your appointment has moved.\n\nDate: {date}\nWhere: {address}\nTime: {time}\n\nPlease allow a {windowlen} arrival window. Reply here if that time doesn't work for you.",
    subject: "Your Ryze appointment has a new time",
    email: "Your design appointment with Ryze Outdoor Creations has moved.\nDate: {date}\nWhere: {address}\nTime: {time} (arriving between {window})\nIf that time doesn't work for you, just reply to this email or call us at {phone}." },
  rep_intro: { channel: "both",
    text: "Hi {first}, this is Ryze Outdoor Creations! {repfull} will be your design consultant for your appointment on {day} at {time}. Get to know {rep} here: {page}",
    subject: "Meet {rep}, your Ryze design consultant",
    email: "We're looking forward to your design appointment on {day} at {time}! {repfull} will be coming out to walk your yard with you and design your new outdoor space.\nHere's a little about {rep}:" },
  // Same wording as the Jobber confirmation text Ryze used before, with the arrival window (David 2026-12-08).
  appt_confirm: { channel: "both",
    text: "Hi {first}, this is Ryze Outdoor Creations. We will be arriving to: {address} between {window} for your free yard project estimate tomorrow. Is this still a good time for you? Tap to confirm or reschedule: {link}",
    subject: "Please confirm your Ryze appointment tomorrow ({window})",
    email: "We will be arriving to {address} between {window} tomorrow, {day}, for your free yard project estimate. Is this still a good time for you?\nPlease tap the button below to confirm, or to pick a new time if tomorrow doesn't work anymore. Questions? Reply to this email or call us at {phone}." },
  appt_confirm_again: { channel: "both",
    text: "Hi {first}, Ryze Outdoor Creations here again. We haven't heard back about your free yard project estimate tomorrow between {window} at {address}. Is this still a good time for you? Tap to confirm or reschedule: {link}",
    subject: "Reminder: please confirm your Ryze appointment tomorrow",
    email: "We haven't heard back yet about your free yard project estimate tomorrow, {day}, between {window} at {address}.\nPlease tap the button below to confirm it, or pick a new time that works better. Questions? Reply to this email or call us at {phone}." },
  quote_approved: { channel: "both",
    text: "Hi {first}, thank you for choosing Ryze Outdoor Creations! Your signed agreement for {total} is here: {link} Reply here with any questions.",
    subject: "Thank you! Your Ryze proposal is approved",
    email: "Thank you for choosing Ryze Outdoor Creations! You approved your proposal for {total}.\nYou can open your signed agreement anytime with the button below. Next, your rep picks your install date with you, and our project team will reach out to go over the details." },
  payment_received: { channel: "both",
    text: "Hi {first}, thank you! Ryze Outdoor Creations received your {method} payment of {amount}. Balance remaining: {balance}. Your invoice: {link}",
    subject: "Payment received, thank you!",
    email: "We received your {method} payment of {amount} on invoice #{invoice}. Thank you!\nBalance remaining: {balance}. You can view your invoice anytime with the button below." },
  refund_issued: { channel: "both",
    text: "Hi {first}, Ryze Outdoor Creations refunded {amount} to your {method} on invoice #{invoice}. Depending on your bank it can take 5 to 10 business days to show. Balance on your invoice: {balance}. Your invoice: {link}",
    subject: "Your refund receipt",
    email: "This is your receipt: we refunded {amount} to your {method} on invoice #{invoice}.\nDepending on your bank, it can take 5 to 10 business days to show on your statement.\nBalance on your invoice now: {balance}. You can view your invoice anytime with the button below. Questions? Reply to this email or call us at {phone}." },
  portal_welcome: { channel: "both",
    text: "Hi {first}, welcome to the Ryze family! Your customer portal has your project status, schedule, documents, photos and payments in one place: {link}",
    subject: "Welcome to Ryze! Your customer portal is ready",
    email: "Welcome to the Ryze family, and thank you for signing with Ryze Outdoor Creations!\nYour customer portal is ready. It shows where your project stands, your upcoming visits, your agreement and invoice, your project photos and your warranty, and you can message our team from it. No password needed: the button below signs you in.\nAnytime later, go to ryzeos.net/portal and type your email or mobile number to get a new sign-in link." },
  on_my_way: { channel: "both",
    text: "Hi {first}, this is {rep} from Ryze Outdoor Creations. I'm on my way and should arrive in about {eta} (around {arrival}). See you soon!",
    subject: "{rep} from Ryze is on the way",
    email: "{rep} from Ryze Outdoor Creations is on the way and should arrive in about {eta}, around {arrival}.\nNeed to reach us before then? Just reply to this email or call us at {phone}." },
};

/**
 * Wording that used to be the default. Saving the Customer messages page stores every box, so a saved copy of an old
 * default is treated as "not changed" and the current default is used instead (that's how the Jobber-style wording
 * of 2026-12-08 reaches a setup that was saved before it).
 */
const OLD_DEFAULTS: Partial<Record<MessageKind, Partial<Record<keyof MessageTemplate, string[]>>>> = {
  appointment_booked: { text: ["Hi {first}, this is Ryze Outdoor Creations. Your design appointment is booked for {day} at {time}. We'll meet you at {address}. Reply here if you need a different time!"],
    subject: ["Your Ryze design appointment is booked"],
    email: ["Thanks for choosing Ryze Outdoor Creations! Your design appointment is booked for {day} at {time} at {address}.\nWe'll walk your yard with you, talk through ideas and put together a design and price. Need a different time? Just reply to this email or call us at {phone}."] },
  appointment_moved: { text: ["Hi {first}, this is Ryze Outdoor Creations. Your design appointment has moved to {day} at {time}. Reply here if that time doesn't work for you."],
    email: ["Your design appointment with Ryze Outdoor Creations has moved to {day} at {time} at {address}.\nIf that time doesn't work for you, just reply to this email or call us at {phone}."] },
  appt_confirm: { text: ["Hi {first}, this is Ryze Outdoor Creations. Just a reminder that your design appointment is tomorrow, {day} at {time}. Please tap to confirm or reschedule: {link}"],
    subject: ["Please confirm your Ryze appointment tomorrow at {time}"],
    email: ["Just a reminder that your design appointment with Ryze Outdoor Creations is tomorrow, {day} at {time}, at {address}.\nPlease tap the button below to confirm, or to pick a new time if tomorrow doesn't work anymore. Questions? Reply to this email or call us at {phone}."] },
  appt_confirm_again: { text: ["Hi {first}, Ryze Outdoor Creations here again. We haven't heard back about your appointment tomorrow at {time}. Please tap to confirm or reschedule: {link}"],
    email: ["We haven't heard back yet about your design appointment tomorrow, {day} at {time}, at {address}.\nPlease tap the button below to confirm it, or pick a new time that works better. Questions? Reply to this email or call us at {phone}."] },
};
const norm = (x: string) => x.replace(/\r\n/g, "\n").trim();
const isOldDefault = (k: MessageKind, f: string, v: string) => (OLD_DEFAULTS[k]?.[f as keyof MessageTemplate] ?? []).some((o) => norm(o) === norm(v));

export async function messageSettings(): Promise<Record<MessageKind, MessageTemplate>> {
  const v = ((await db.setting.findUnique({ where: { key: KEY } }))?.value ?? {}) as Partial<Record<MessageKind, Partial<MessageTemplate>>>;
  const out = {} as Record<MessageKind, MessageTemplate>;
  for (const k of Object.keys(DEFAULT_MESSAGES) as MessageKind[]) {
    const saved = v[k] ?? {};
    out[k] = { ...DEFAULT_MESSAGES[k], ...Object.fromEntries(Object.entries(saved).filter(([f, x]) => typeof x === "string" && x.trim() && !isOldDefault(k, f, x))) } as MessageTemplate;
    if (!(out[k].channel in CHANNELS)) out[k].channel = DEFAULT_MESSAGES[k].channel;
  }
  return out;
}

/** Keeps only what differs from the default, so a later change to the default wording still reaches boxes nobody edited. */
export async function saveMessageSettings(all: Record<MessageKind, MessageTemplate>, userId: string) {
  const value = {} as Record<string, Partial<MessageTemplate>>;
  for (const k of Object.keys(all) as MessageKind[]) {
    const d = DEFAULT_MESSAGES[k], t = all[k], keep: Partial<MessageTemplate> = { channel: t.channel };
    for (const f of ["text", "subject", "email"] as const) if (t[f] && norm(t[f]) !== norm(d[f])) keep[f] = t[f];
    value[k] = keep;
  }
  await db.setting.upsert({ where: { key: KEY }, update: { value, updatedById: userId }, create: { key: KEY, value, updatedById: userId } });
}

/** Changes only the text wording of some messages (Settings › Automations edits the appointment texts next to their times). */
export async function saveMessageTexts(texts: Partial<Record<MessageKind, string>>, userId: string) {
  const all = await messageSettings();
  for (const [k, v] of Object.entries(texts) as [MessageKind, string][]) if (k in all) all[k] = { ...all[k], text: v.trim() || DEFAULT_MESSAGES[k].text };
  await saveMessageSettings(all, userId);
}

export const fillTemplate = (t: string, v: Record<string, string>) => t.replace(/\{(\w+)\}/g, (m, k) => v[k] ?? m);
const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const firstName = (c: { firstName: string | null; displayName: string }) => c.firstName?.trim() || c.displayName.split(/[\s/&]+/)[0];
const day = (d: Date) => d.toLocaleDateString("en-US", { timeZone: TZ, weekday: "long", month: "long", day: "numeric" });
const time = (d: Date) => d.toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" });

/** "4pm" / "4:30pm", like the Jobber texts. */
const short = (d: Date) => d.toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" }).replace(":00", "").replace(/\s?([AP])M/, (_, x: string) => `${x.toLowerCase()}m`);
const windowLen = (m: number) => (m < 60 ? `${m} minute` : `${m / 60} hour`);

/** Arrival window length in minutes (Settings › Automations, saved with the confirmation times). Default 1 hour. */
export async function arrivalWindowMinutes() {
  const v = (await db.setting.findUnique({ where: { key: "appointments.confirm" } }))?.value as { arrivalWindow?: unknown } | null;
  const n = Number(v?.arrivalWindow);
  return Number.isFinite(n) && n >= 0 && n <= 240 ? Math.round(n) : 60;
}

/** {date} {day} {time} {window} {windowlen} for an appointment start. A 0-minute window reads as just the time. */
export function apptTimeVars(start: Date, minutes: number) {
  const end = new Date(start.getTime() + minutes * 60_000);
  return { day: day(start), time: time(start), date: start.toLocaleDateString("en-US", { timeZone: TZ, month: "short", day: "2-digit", year: "numeric" }),
    window: minutes ? `${short(start)}-${short(end)}` : short(start), windowlen: minutes ? windowLen(minutes) : "short" };
}

type Customer = { id: string; displayName: string; firstName: string | null; phone: string | null; email: string | null; textOptOut: boolean; isTest: boolean };
const CUSTOMER = { id: true, displayName: true, firstName: true, phone: true, email: true, textOptOut: true, isTest: true } as const;

/**
 * Sends one automatic message, once. Never throws: a failed customer message must not undo a booking or a payment.
 * Returns what happened (for tests and the activity log).
 */
async function deliver(p: { kind: MessageKind; ref: string; customer: Customer; vars: Record<string, string>; link?: string | null;
  userId: string | null; opportunityId?: string | null; jobId?: string | null; manual?: boolean;
  /** A person card in the email (Meet your rep) */
  person?: Parameters<typeof renderEmail>[0]["person"];
  /** Picture(s) sent with the text (MMS) */
  media?: string[] }) {
  try {
    const all = await messageSettings();
    const t = all[p.kind];
    if (t.channel === "off" || p.customer.isTest) return { skipped: t.channel === "off" ? "off" : "test customer" };
    const vars = { phone: await getSetting("company.phone"), ...p.vars, first: firstName(p.customer), link: p.link ?? "" };
    if (`${t.text}${t.email}`.includes("{portal}")) Object.assign(vars, { portal: (await portalFooterLink(p.customer.id)) ?? "" });
    // A line whose {thing} is empty (e.g. "View details here: {portal}" with no portal link) is left out.
    const text = t.text.split("\n").filter((l) => !/\{(\w+)\}/.test(l) || [...l.matchAll(/\{(\w+)\}/g)].every(([, k]) => (vars as Record<string, string>)[k] !== ""))
      .map((l) => fillTemplate(l, vars).replace(/[ \t]+([.!?])/g, "$1")).join("\n").replace(/\n{3,}/g, "\n\n").trim();
    // Claim it first: the unique (kind, ref) makes a second attempt (a double tap, a retry) a no-op.
    let row;
    try { row = await db.customerMessage.create({ data: { customerId: p.customer.id, kind: p.kind, ref: p.ref, body: text, channels: "pending", sentById: p.userId } }); }
    catch (e) { if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return { skipped: "already sent" }; throw e; }

    const done: string[] = [], missed: string[] = [];
    if (t.channel === "both" || t.channel === "text") {
      if (!p.customer.phone) missed.push("no phone number");
      else if (p.customer.textOptOut) missed.push("texted STOP");
      else if (!(await textingReady())) missed.push("texting isn't connected");
      else {
        try { await sendCustomerText(p.customer.id, text, p.userId, p.media); done.push("text"); }
        catch (e) { missed.push(`text failed (${(e as Error).message})`); }
      }
    }
    if (t.channel === "both" || t.channel === "email") {
      if (!p.customer.email) missed.push("no email address");
      else if (!(await emailReady())) missed.push("email isn't connected");
      else {
        const paragraphs = fillTemplate(t.email, vars).split(/\n+/).map((s) => s.trim()).filter(Boolean);
        const button = p.link && MESSAGE_KINDS[p.kind].button ? { label: MESSAGE_KINDS[p.kind].button!, url: p.link } : undefined;
        const { html, text: plain } = renderEmail({ greeting: `Hi ${vars.first},`, paragraphs, button, person: p.person, footer: await companyLine(), portal: p.kind === "portal_welcome" ? null : await portalFooterLink(p.customer.id) });
        try { await sendEmail({ to: p.customer.email, subject: fillTemplate(t.subject, vars), html, text: plain }); done.push("email"); }
        catch (e) { missed.push(`email failed (${(e as Error).message.replace(/^Email: /, "")})`); }
      }
    }
    const label = `${p.manual ? "" : "Automatic "}"${MESSAGE_KINDS[p.kind].label}"`;
    await db.customerMessage.update({ where: { id: row.id }, data: { channels: done.length ? done.join(" + ") : `not sent (${missed.join(", ")})` } });
    await db.activity.create({ data: { type: done.includes("text") ? "text" : "email", customerId: p.customer.id, opportunityId: p.opportunityId ?? null, jobId: p.jobId ?? null, userId: p.userId,
      body: done.length ? `${label} message sent by ${done.join(" and ")}${missed.length ? ` (${missed.join(", ")})` : ""}: ${text}`
        : `${label} message not sent: ${missed.join(", ")}` } });
    await audit(p.userId, "customer", p.customer.id, "auto_message", { kind: p.kind, ref: p.ref, sent: done, missed });
    return { sent: done, missed };
  } catch (e) {
    console.error("customer message", p.kind, e);
    return { error: (e as Error).message };
  }
}

const addressOf = (a: Parameters<typeof fullAddress>[0]) => (a?.street1 ? fullAddress(a) : "");
const ADDR = { street1: true, street2: true, city: true, state: true, zip: true } as const;
const ADDRESS = { billingStreet1: true, billingStreet2: true, billingCity: true, billingState: true, billingZip: true, properties: { take: 1, orderBy: PROPERTY_ORDER, select: ADDR } } as const;
/** Full address like Jobber's ("3535 North Corona Drive, Eloy, AZ 85131"): the main property, else the billing address. */
const apptAddress = (c: { billingStreet1: string | null; billingStreet2: string | null; billingCity: string | null; billingState: string | null; billingZip: string | null; properties: { street1: string | null; street2: string | null; city: string | null; state: string | null; zip: string | null }[] }) =>
  addressOf(c.properties[0]) || addressOf({ street1: c.billingStreet1, street2: c.billingStreet2, city: c.billingCity, state: c.billingState, zip: c.billingZip }) || "your home";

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
      assignedTo: { select: { name: true } }, customer: { select: { ...CUSTOMER, ...ADDRESS } } } });
    if (!a.customer || !["scheduled", "confirmed"].includes(a.status) || a.startAt <= new Date()) return { skipped: "not upcoming" };
    const c = a.customer;
    return deliver({ kind, ref: `appt:${a.id}:${a.startAt.toISOString()}`, customer: c, userId, opportunityId: a.opportunityId,
      vars: { ...apptTimeVars(a.startAt, await arrivalWindowMinutes()), address: apptAddress(c),
        rep: a.assignedTo?.name.split(" ")[0] ?? "your design consultant" } });
  } catch (e) { console.error("appointment message", e); return { error: (e as Error).message }; }
}

const INTRO_SKIP: Record<string, string> = {
  "test customer": "this is a test customer (its name has \"test\" in it, or it was made in practice mode), and automatic messages never go to test customers",
  off: "it's turned off in Settings › Customer messages",
  "already sent": "this customer already got this rep's intro for this appointment",
};

/**
 * "Meet your rep": after a rep is assigned to an upcoming design appointment. Once per appointment and rep (a rep change
 * sends the new rep's intro; switching back to the first rep doesn't send it again).
 */
export async function repIntroMessage(appointmentId: string, userId: string | null) {
  try {
    const a = await db.appointment.findUniqueOrThrow({ where: { id: appointmentId }, select: { id: true, type: true, status: true, startAt: true, opportunityId: true,
      assignedTo: { select: { id: true, name: true, jobTitle: true, bio: true, photoAt: true, active: true } }, customer: { select: CUSTOMER } } });
    const r = a.assignedTo;
    if (!r || !r.active) return { skipped: "no rep" };
    if (a.type !== "sales" || !["scheduled", "confirmed"].includes(a.status) || a.startAt <= new Date()) {
      const why = a.startAt <= new Date() ? "the appointment time has already passed" : a.type !== "sales" ? "it only goes for design (sales) appointments" : "the appointment isn't scheduled or confirmed";
      await db.activity.create({ data: { type: "email", customerId: a.customer.id, opportunityId: a.opportunityId, userId, body: `"Meet your rep" message for ${r.name} not sent: ${why}` } });
      return { skipped: "not an upcoming design appointment" };
    }
    const photo = repPhotoUrl(r), page = repPageUrl(r.id), title = r.jobTitle?.trim() || DEFAULT_TITLE;
    const res = await deliver({ kind: "rep_intro", ref: `rep:${a.id}:${r.id}`, customer: a.customer, userId, opportunityId: a.opportunityId,
      vars: { day: day(a.startAt), time: time(a.startAt), rep: r.name.split(" ")[0], repfull: r.name, title, page },
      person: { name: r.name, title, bio: r.bio, photo, link: page }, media: photo ? [photo] : undefined });
    // A skipped intro used to leave no trace, so a test looked like "nothing happened". Say why on the timeline.
    const why = "skipped" in res ? INTRO_SKIP[res.skipped as string] : "error" in res ? `something went wrong (${res.error})` : null;
    if (why) await db.activity.create({ data: { type: "email", customerId: a.customer.id, opportunityId: a.opportunityId, userId,
      body: `"Meet your rep" message for ${r.name} not sent: ${why}` } });
    return res;
  } catch (e) { console.error("rep intro message", e); return { error: (e as Error).message }; }
}

/**
 * The day-before "Please confirm" message (round 1 at 9 AM, round 2 at 12:30 PM). Once per appointment time and round.
 * Called by src/lib/appointment-confirm.ts, which decides when.
 */
export async function confirmRequestMessage(appointmentId: string, round: 1 | 2, link: string) {
  try {
    const a = await db.appointment.findUniqueOrThrow({ where: { id: appointmentId }, select: { id: true, startAt: true, opportunityId: true,
      customer: { select: { ...CUSTOMER, ...ADDRESS } } } });
    const c = a.customer;
    return deliver({ kind: round === 1 ? "appt_confirm" : "appt_confirm_again", ref: `confirm:${a.id}:${a.startAt.toISOString()}`, customer: c, userId: null, opportunityId: a.opportunityId, link,
      vars: { ...apptTimeVars(a.startAt, await arrivalWindowMinutes()), address: apptAddress(c) } });
  } catch (e) { console.error("confirm request message", e); return { error: (e as Error).message }; }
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

/** After a refund (a negative payment) is recorded on an invoice: the customer's refund receipt (David 2026-12-09). */
export async function refundIssuedMessage(refundPaymentId: string, userId: string | null) {
  try {
    const p = await db.payment.findUniqueOrThrow({ where: { id: refundPaymentId }, select: { id: true, amount: true, method: true,
      invoice: { select: { id: true, number: true, balance: true, jobId: true, customer: { select: CUSTOMER } } } } });
    if (!(Number(p.amount) < 0) || p.method === "goodleap" || p.method === "financing") return { skipped: "not a card refund" };
    const link = `${siteUrl()}/i/${await invoiceToken(p.invoice.id)}`;
    return deliver({ kind: "refund_issued", ref: `refund:${p.id}`, customer: p.invoice.customer, userId, jobId: p.invoice.jobId, link,
      vars: { amount: money(Math.abs(Number(p.amount))), method: METHOD_WORDS[p.method] ?? p.method, invoice: String(p.invoice.number), balance: money(Number(p.invoice.balance)) } });
  } catch (e) { console.error("refund message", e); return { error: (e as Error).message }; }
}

/** Once per contract, right after the customer signs it (David, 2026-12-01): a link that signs them into their portal. */
export async function portalWelcomeMessage(contractId: string, userId: string | null) {
  try {
    const c = await db.contract.findUniqueOrThrow({ where: { id: contractId }, select: { id: true, status: true, opportunityId: true, customer: { select: CUSTOMER } } });
    if (c.status !== "signed") return { skipped: "not signed" };
    const link = await portalLink(c.customer.id, 60 * 86_400_000);
    return deliver({ kind: "portal_welcome", ref: `portal:${c.id}`, customer: c.customer, userId, opportunityId: c.opportunityId, link, vars: {} });
  } catch (e) { console.error("portal welcome message", e); return { error: (e as Error).message }; }
}

/** The last automatic messages for a customer's page. */
export async function recentMessages(customerId: string, take = 20) {
  return db.customerMessage.findMany({ where: { customerId }, orderBy: { sentAt: "desc" }, take });
}

// ───────────── On my way (David 2026-12-02) ─────────────

export const ETA_MINUTES = [15, 30, 45, 60] as const;
export const etaWords = (m: number) => (m === 60 ? "1 hour" : `${m} minutes`);
const azDay = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: TZ });
const omwRef = (appointmentId: string) => `omw:${appointmentId}:`;

/** The rep can tap it on the day of the appointment, until an hour after it was due to end, while it's still on. */
export function onMyWayOpen(a: { status: string; startAt: Date; endAt: Date }, now = new Date()) {
  return ["scheduled", "confirmed"].includes(a.status) && azDay(a.startAt) === azDay(now) && now.getTime() < a.endAt.getTime() + 3_600_000;
}

/** "On my way" messages already sent for these appointments, newest first, keyed by appointment id. */
export async function onMyWaySent(appointmentIds: string[]) {
  if (!appointmentIds.length) return {} as Record<string, { sentAt: Date; channels: string; body: string }[]>;
  const rows = await db.customerMessage.findMany({ where: { kind: "on_my_way", OR: appointmentIds.map((id) => ({ ref: { startsWith: omwRef(id) } })) },
    orderBy: { sentAt: "desc" }, select: { ref: true, sentAt: true, channels: true, body: true } });
  const out: Record<string, { sentAt: Date; channels: string; body: string }[]> = {};
  for (const r of rows) (out[r.ref.split(":")[1]] ??= []).push(r);
  return out;
}

export type OnMyWayResult = { ok?: string; warn?: string; error?: string; needsConfirm?: string };

/**
 * The rep tapped "On my way" and picked an ETA. Sends the "On my way" message (Settings > Customer messages) by text and/or email.
 * Guards against double sends: a second send for the same appointment needs `again` (the rep confirms "Send an update"),
 * never within 2 minutes of the last one, and two taps at once collide on the unique (kind, ref).
 */
export async function onMyWayMessage(appointmentId: string, minutes: number, userId: string, again = false): Promise<OnMyWayResult> {
  if (!(ETA_MINUTES as readonly number[]).includes(minutes)) return { error: "Pick 15 min, 30 min, 45 min or 1 hour." };
  const a = await db.appointment.findUnique({ where: { id: appointmentId }, select: { id: true, status: true, startAt: true, endAt: true, opportunityId: true,
    assignedTo: { select: { name: true } }, customer: { select: CUSTOMER } } });
  if (!a) return { error: "That appointment is gone." };
  if (!onMyWayOpen(a)) return { error: "\"On my way\" only works on the day of the appointment, while it's still scheduled." };
  const t = (await messageSettings()).on_my_way;
  if (t.channel === "off") return { error: "The \"On my way\" message is turned off in Settings > Customer messages." };

  const prior = (await onMyWaySent([a.id]))[a.id] ?? [];
  const sent = prior.filter((p) => !p.channels.startsWith("not sent")); // "pending" counts: one may be going out right now
  if (sent.length && Date.now() - sent[0].sentAt.getTime() < 120_000) return { error: `The customer was told at ${time(sent[0].sentAt)}. Wait a couple of minutes before sending another.` };
  if (sent.length && !again) return { needsConfirm: `Already sent at ${time(sent[0].sentAt)}. Send an update?` };

  const arrival = new Date(Date.now() + minutes * 60_000);
  const r = await deliver({ kind: "on_my_way", ref: `${omwRef(a.id)}${prior.length + 1}`, customer: a.customer, userId, opportunityId: a.opportunityId, manual: true,
    vars: { rep: a.assignedTo?.name.split(" ")[0] ?? "your design consultant", eta: etaWords(minutes), arrival: time(arrival) } });
  if ("error" in r) return { error: `Couldn't send it: ${r.error}` };
  if ("skipped" in r) return { error: r.skipped === "already sent" ? "It was just sent (another tap got there first)." : r.skipped === "test customer" ? "Test customers don't get messages." : `Not sent (${r.skipped}).` };
  const missed = r.missed.length ? r.missed.join(", ") : "";
  if (!r.sent.length) return { error: `Not sent: ${missed}.` };
  return { ok: `${a.customer.firstName?.trim() || a.customer.displayName} was told you'll be there in about ${etaWords(minutes)} (sent by ${r.sent.join(" and ")}).`, warn: missed ? `Not sent by ${missed.includes("text") || missed.includes("phone") || missed.includes("STOP") ? "text" : "email"}: ${missed}.` : undefined };
}
