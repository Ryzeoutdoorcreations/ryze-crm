/**
 * The customer portal (/portal, David 2026-12-01): one place where a homeowner sees their project status, upcoming
 * visits, proposals, agreements, invoices, photos and warranty, asks for a service call and messages the team.
 *
 * Sign-in is a magic link, never a password:
 *  - On /portal they type the email or mobile number we have on file and get a link by email or text (good 24 hours).
 *  - Customer emails from RyzeOS carry a "My Ryze portal" link that signs them straight in (good 30 days).
 *  - The office can text, email or copy a link from the customer's Details tab, and "Sign out everywhere" there
 *    (Customer.portalVersion) kills every link and session already out.
 * A link or session is "<data>.<signature>", signed with AUTH_SECRET, so nothing has to be stored for it.
 */
import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { db } from "./db";
import { getSession } from "./auth";
import { audit } from "./audit";
import { companyLine, emailReady, renderEmail, sendEmail, siteUrl } from "./email";
import { textingReady } from "./texting";
import { sendCustomerText } from "./customer-texts";

const COOKIE = "ryze_portal";
const SESSION_DAYS = 180;
export const LOGIN_LINK_HOURS = 24;
export const MESSAGE_LINK_DAYS = 30;

type Purpose = "link" | "session";
const sign = (data: string, purpose: Purpose) =>
  createHmac("sha256", `${process.env.AUTH_SECRET ?? ""}:portal:${purpose}`).update(data).digest("base64url").slice(0, 22);

function makeToken(customerId: string, version: number, purpose: Purpose, ms: number) {
  const data = Buffer.from(`${customerId}.${Math.floor((Date.now() + ms) / 1000).toString(36)}.${version}`).toString("base64url");
  return `${data}.${sign(data, purpose)}`;
}

/** The customer a token is for, if the signature is good, it hasn't run out and nobody pressed "Sign out everywhere" since. */
async function readToken(token: string | undefined | null, purpose: Purpose) {
  if (!token || !process.env.AUTH_SECRET) return null;
  const [data, sig] = token.split(".");
  if (!data || !sig) return null;
  const want = Buffer.from(sign(data, purpose)), got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  const [customerId, exp, ver] = Buffer.from(data, "base64url").toString().split(".");
  if (!customerId || parseInt(exp, 36) * 1000 < Date.now()) return null;
  let c = await db.customer.findUnique({ where: { id: customerId }, select: { id: true, portalVersion: true, mergedIntoId: true, isTest: true } });
  if (!c || String(c.portalVersion) !== ver) return null;
  // Duplicates merged later: follow to the record that was kept.
  for (let i = 0; c?.mergedIntoId && i < 5; i++) c = await db.customer.findUnique({ where: { id: c.mergedIntoId }, select: { id: true, portalVersion: true, mergedIntoId: true, isTest: true } });
  return c ? c.id : null;
}

/** A link that signs the customer in. */
export async function portalLink(customerId: string, ms = MESSAGE_LINK_DAYS * 86_400_000) {
  const c = await db.customer.findUniqueOrThrow({ where: { id: customerId }, select: { portalVersion: true } });
  return `${siteUrl()}/portal/in/${makeToken(customerId, c.portalVersion, "link", ms)}`;
}

/** Turns a link into a session cookie. Returns the customer, or null when the link is bad or ran out. */
export async function redeemLoginLink(token: string) {
  const customerId = await readToken(token, "link");
  if (!customerId) return null;
  // A team member checking the link ("Open as customer") doesn't count as the customer opening it.
  const staff = !!(await getSession());
  const c = await db.customer.update({ where: { id: customerId }, data: staff ? {} : { portalSeenAt: new Date() }, select: { id: true, portalVersion: true } });
  (await cookies()).set(COOKIE, makeToken(c.id, c.portalVersion, "session", SESSION_DAYS * 86_400_000),
    { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: SESSION_DAYS * 86_400 });
  return c.id;
}

/** The signed-in customer's id, or null. */
export async function portalCustomerId() {
  return readToken((await cookies()).get(COOKIE)?.value, "session");
}

export async function portalSignOut() {
  (await cookies()).delete(COOKIE);
}

/** "Sign out everywhere": every link and session already out stops working. */
export async function revokePortal(customerId: string, userId: string) {
  await db.customer.update({ where: { id: customerId }, data: { portalVersion: { increment: 1 } } });
  await audit(userId, "customer", customerId, "portal_revoke");
}

const digits = (s: string | null | undefined) => (s ?? "").replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");

/** The customer with this email or mobile number on file (the most recently active one if there are several). */
export async function findPortalCustomer(contact: string) {
  const t = contact.trim();
  const base = { mergedIntoId: null, isTest: false } as const;
  if (t.includes("@")) {
    return db.customer.findFirst({ where: { ...base, email: { equals: t, mode: "insensitive" } }, orderBy: { updatedAt: "desc" }, select: { id: true, email: true, phone: true } });
  }
  const d = digits(t);
  if (d.length !== 10) return null;
  const rows = await db.customer.findMany({ where: { ...base, phone: { contains: d.slice(-4) } }, orderBy: { updatedAt: "desc" }, take: 50, select: { id: true, email: true, phone: true } });
  return rows.find((r) => digits(r.phone) === d) ?? null;
}

/** Sign-in requests in the last hour, so the form can't be used to flood someone's phone or inbox. */
async function recentRequests(where: { customerId?: string; ip?: string }) {
  const since = new Date(Date.now() - 3600_000);
  if (where.customerId) return db.auditLog.count({ where: { entity: "portal_login", entityId: where.customerId, createdAt: { gte: since } } });
  return db.auditLog.count({ where: { entity: "portal_login", action: "request", createdAt: { gte: since }, changes: { path: ["ip"], equals: where.ip ?? "" } } });
}

/**
 * The /portal sign-in form. Always answers the same way whether or not we know the person, so it can't be used to
 * find out who is a Ryze customer. Sends the link the way they typed: an email address gets an email, a number a text.
 */
export async function requestLoginLink(contact: string, ip: string) {
  if ((await recentRequests({ ip })) >= 10) return { ok: false as const, error: "Too many tries. Please wait a few minutes, or call us." };
  const c = await findPortalCustomer(contact);
  await db.auditLog.create({ data: { entity: "portal_login", entityId: c?.id ?? "unknown", action: "request", changes: { ip, found: !!c } } });
  if (!c || (await recentRequests({ customerId: c.id })) > 3) return { ok: true as const };
  const by = contact.includes("@") ? "email" : "text";
  await sendPortalLink(c.id, by, null, LOGIN_LINK_HOURS * 3600_000).catch((e) => console.error("portal link", e));
  return { ok: true as const };
}

/** Sends the customer a sign-in link by text and/or email. Returns how it went, for the office's screen. */
export async function sendPortalLink(customerId: string, by: "email" | "text" | "both", userId: string | null, ms = MESSAGE_LINK_DAYS * 86_400_000) {
  const c = await db.customer.findUniqueOrThrow({ where: { id: customerId }, select: { id: true, displayName: true, firstName: true, email: true, phone: true, textOptOut: true, isTest: true } });
  if (c.isTest) return { sent: [] as string[], missed: ["practice customer, so nothing was sent"] };
  const link = await portalLink(c.id, ms);
  const first = c.firstName?.trim() || c.displayName.split(/[\s/&]+/)[0];
  const done: string[] = [], missed: string[] = [];
  if (by !== "email") {
    if (!c.phone) missed.push("no mobile number");
    else if (c.textOptOut) missed.push("texted STOP");
    else if (!(await textingReady())) missed.push("texting isn't connected");
    else {
      try { await sendCustomerText(c.id, `Hi ${first}, here's your Ryze Outdoor Creations customer portal: ${link} It shows your project, documents, photos and payments.`, userId); done.push("text"); }
      catch (e) { missed.push(`text failed (${(e as Error).message})`); }
    }
  }
  if (by !== "text") {
    if (!c.email) missed.push("no email address");
    else if (!(await emailReady())) missed.push("email isn't connected");
    else {
      const { html, text } = renderEmail({ greeting: `Hi ${first},`, button: { label: "Open my Ryze portal", url: link }, footer: await companyLine(),
        paragraphs: ["Here's your link to your Ryze Outdoor Creations customer portal. It shows where your project stands, your upcoming visits, your proposal, agreement and invoices, your project photos and your warranty.",
          ms < 2 * 86_400_000 ? "For your security, this link works for 24 hours. You can always get a new one at " + `${siteUrl()}/portal.` : "No password needed: the button signs you in."] });
      try { await sendEmail({ to: c.email, subject: "Your Ryze customer portal", html, text }); done.push("email"); }
      catch (e) { missed.push(`email failed (${(e as Error).message.replace(/^Email: /, "")})`); }
    }
  }
  await db.auditLog.create({ data: { userId, entity: "portal_login", entityId: c.id, action: "send", changes: { by, sent: done, missed } } });
  return { sent: done, missed };
}

/** For the bottom of customer emails: a link that opens their portal already signed in. Null when it can't be made. */
export async function portalFooterLink(customerId: string) {
  if (!process.env.AUTH_SECRET) return null;
  return portalLink(customerId).catch(() => null);
}
