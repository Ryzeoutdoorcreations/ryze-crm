/**
 * Customer email, sent through Resend (resend.com) from Ryze's own domain.
 * Netlify env: RESEND_API_KEY, EMAIL_FROM (e.g. "Ryze Outdoor Creations <office@ryzeoutdoorcreations.com>"),
 * optional EMAIL_REPLY_TO: unset = replies go to the From address; an address = replies go there; "rep" = replies go to
 * whoever pressed Send (their RyzeOS login email).
 */
import "server-only";
import { db } from "./db";
import { getSetting } from "./settings";
import { integrationOn, switchedOffMessage } from "./integration-switch";

const API = "https://api.resend.com";
/** The live site address (Netlify sets URL to the primary domain). */
export const siteUrl = () => process.env.URL ?? "https://ryzeos.net";
const BRAND = "#6d28d9";

export const emailKeysSet = () => !!(process.env.RESEND_API_KEY?.trim() && process.env.EMAIL_FROM?.trim());
/** Keys set and not switched off in Settings > Integrations. */
export const emailReady = async () => emailKeysSet() && await integrationOn("email");
export const emailFrom = () => process.env.EMAIL_FROM?.trim() || null;
export const validEmail = (s: string | null | undefined) => !!s && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(s.trim());

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

async function resend<T>(path: string, init: RequestInit = {}, extraHeaders: Record<string, string> = {}) {
  const res = await fetch(`${API}${path}`, { ...init, signal: AbortSignal.timeout(15_000),
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY!.trim()}`, "Content-Type": "application/json", ...extraHeaders } });
  const j = await res.json().catch(() => ({})) as { message?: string; name?: string };
  if (!res.ok) throw Object.assign(new Error(`Email: ${j.message ?? `HTTP ${res.status}`}`), { status: res.status, name: j.name });
  return j as T;
}

/** A plain, branded email: greeting, a few short paragraphs, one big button, then the link written out. */
export function renderEmail(p: { greeting: string; paragraphs: string[]; details?: [string, string][]; button?: { label: string; url: string };
  after?: string[]; signoff?: string; footer?: string;
  /** A person card (e.g. "Meet your rep"): round photo, name, title and a short bio, shown after the paragraphs. */
  person?: { name: string; title?: string | null; bio?: string | null; photo?: string | null; link?: string | null } | null;
  /** A link to the customer's portal (signs them in), shown as one line above the footer. */
  portal?: string | null }) {
  const para = (t: string) => `<p style="margin:0 0 14px;font-size:16px;line-height:1.5;color:#334155">${esc(t)}</p>`;
  // A gray box of "Label: value" rows (e.g. a login's email and temporary password), values big and easy to copy.
  const details = p.details?.length ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 14px;background:#f1f5f9;border-radius:10px">${
    p.details.map(([k, v]) => `<tr><td style="padding:10px 14px 0;font-size:13px;color:#64748b">${esc(k)}</td></tr><tr><td style="padding:2px 14px 10px;font-size:18px;font-weight:600;color:#0f172a;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;word-break:break-all">${esc(v)}</td></tr>`).join("")}</table>` : "";
  const who = p.person;
  const initials = who ? who.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase() : "";
  const person = who ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 18px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:14px">
    <tr><td align="center" style="padding:22px 18px 6px">${who.photo
      ? `<img src="${esc(who.photo)}" alt="${esc(who.name)}" width="120" height="120" style="display:block;width:120px;height:120px;border-radius:60px;object-fit:cover">`
      : `<div style="width:96px;height:96px;line-height:96px;border-radius:48px;background:${BRAND};color:#ffffff;font-size:34px;font-weight:700;text-align:center">${esc(initials)}</div>`}</td></tr>
    <tr><td align="center" style="padding:6px 18px 0;font-size:20px;font-weight:700;color:#0f172a">${esc(who.name)}</td></tr>
    ${who.title ? `<tr><td align="center" style="padding:2px 18px 0;font-size:14px;color:#6d28d9;font-weight:600">${esc(who.title)}</td></tr>` : ""}
    ${who.bio ? who.bio.split(/\n+/).filter((t) => t.trim()).map((t) => `<tr><td style="padding:12px 22px 0;font-size:15px;line-height:1.55;color:#334155">${esc(t.trim())}</td></tr>`).join("") : ""}
    ${who.link ? `<tr><td align="center" style="padding:14px 18px 0"><a href="${esc(who.link)}" style="font-size:14px;color:${BRAND};font-weight:600">See ${esc(who.name.split(" ")[0])}&#39;s page</a></td></tr>` : ""}
    <tr><td style="padding:0 0 20px"></td></tr></table>` : "";
  const paras = p.paragraphs.map(para).join("") + details + person;
  const after = (p.after ?? []).map(para).join("");
  const button = p.button ? `
    <p style="margin:22px 0"><a href="${esc(p.button.url)}" style="display:inline-block;background:${BRAND};color:#ffffff;text-decoration:none;font-weight:600;font-size:16px;padding:14px 26px;border-radius:10px">${esc(p.button.label)}</a></p>
    <p style="margin:0 0 14px;font-size:13px;color:#64748b">Or open this link: <a href="${esc(p.button.url)}" style="color:${BRAND};word-break:break-all">${esc(p.button.url)}</a></p>` : "";
  const html = `<!doctype html><html><body style="margin:0;background:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:24px 12px"><tr><td align="center">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:14px;overflow:hidden">
      <tr><td style="background:#0b0b10;padding:18px 24px"><img src="${siteUrl()}/ryze-logo.png" alt="Ryze Outdoor Creations" width="64" height="64" style="display:block;border-radius:10px"></td></tr>
      <tr><td style="padding:26px 24px 8px">
        <p style="margin:0 0 14px;font-size:16px;color:#0f172a">${esc(p.greeting)}</p>${paras}${button}${after}
        <p style="margin:18px 0 0;font-size:16px;line-height:1.5;color:#334155">${esc(p.signoff ?? "Thank you,")}<br>Ryze Outdoor Creations</p>
      </td></tr>
      ${p.portal ? `<tr><td style="padding:14px 24px 0"><p style="margin:0;padding:12px 14px;border-radius:10px;background:#f5f3ff;font-size:14px;line-height:1.5;color:#4c1d95">Your project, documents, photos and payments, all in one place: <a href="${esc(p.portal)}" style="color:${BRAND};font-weight:600">open your Ryze portal</a></p></td></tr>` : ""}
      <tr><td style="padding:18px 24px 22px;font-size:12px;line-height:1.5;color:#94a3b8">Questions? Just reply to this email.${p.footer ? `<br>${esc(p.footer)}` : ""}</td></tr>
    </table></td></tr></table></body></html>`;
  const text = [p.greeting, "", ...p.paragraphs.flatMap((t) => [t, ""]), ...(p.details?.length ? [...p.details.map(([k, v]) => `${k}: ${v}`), ""] : []),
    ...(who ? [[who.name, who.title].filter(Boolean).join(", "), ...(who.bio ? [who.bio] : []), ...(who.link ? [`Meet ${who.name.split(" ")[0]}: ${who.link}`] : []), ""] : []),
    ...(p.button ? [`${p.button.label}: ${p.button.url}`, ""] : []), ...(p.after ?? []).flatMap((t) => [t, ""]), p.signoff ?? "Thank you,", "Ryze Outdoor Creations", ...(p.portal ? ["", `Your Ryze portal (project, documents, photos, payments): ${p.portal}`] : []), ...(p.footer ? ["", p.footer] : [])].join("\n");
  return { html, text };
}

/** "Ryze Outdoor Creations · 190 E Corporate Pl… · 480-431-6497 · ROC #343847" (Settings > Contracts), for the bottom of customer emails. */
export async function companyLine() {
  const [address, phone, roc] = await Promise.all([getSetting("company.address"), getSetting("company.phone"), getSetting("company.roc")]);
  return ["Ryze Outdoor Creations", address, phone, roc ? `ROC #${roc}` : ""].filter(Boolean).join(" · ");
}

export async function sendEmail(m: { to: string; subject: string; html: string; text: string; replyTo?: string | null;
  /** Files sent with the email (e.g. a purchase order PDF). */
  attachments?: { filename: string; content: Uint8Array }[];
  /** Resend sends only one email per key (for 24 hours), so a double tap or a retry can't send it twice. */
  idempotencyKey?: string }) {
  if (emailKeysSet() && !(await integrationOn("email"))) throw new Error(switchedOffMessage("email"));
  if (!emailKeysSet()) throw new Error("Email isn't connected yet. Add RESEND_API_KEY and EMAIL_FROM in Netlify (see Settings → Integrations).");
  if (!validEmail(m.to)) throw new Error(`"${m.to}" doesn't look like an email address.`);
  const setting = process.env.EMAIL_REPLY_TO?.trim();
  const replyTo = setting?.toLowerCase() === "rep" ? m.replyTo : setting;
  return resend<{ id: string }>("/emails", { method: "POST", body: JSON.stringify({
    from: emailFrom(), to: [m.to.trim()], subject: m.subject, html: m.html, text: m.text,
    ...(validEmail(replyTo) ? { reply_to: replyTo } : {}),
    ...(m.attachments?.length ? { attachments: m.attachments.map((a) => ({ filename: a.filename, content: Buffer.from(a.content).toString("base64") })) } : {}) }) },
    m.idempotencyKey ? { "Idempotency-Key": m.idempotencyKey } : {});
}

export type EmailResult = { sent: true; to: string } | { sent: false; reason: string };

/**
 * Emails a customer one of their private links (quote, contract, invoice) and notes it on their history.
 * Never throws: the caller has already marked the thing as sent, so a failed email only becomes a message for the rep.
 */
export async function emailCustomer(p: {
  customerId: string; userId: string | null; subject: string; paragraphs: string[]; button: { label: string; url: string };
  log: string; opportunityId?: string | null; jobId?: string | null;
}): Promise<EmailResult> {
  if ((await db.customer.findUnique({ where: { id: p.customerId }, select: { isTest: true } }))?.isTest)
    return { sent: false, reason: "This is a practice customer, so nothing was emailed." };
  if (emailKeysSet() && !(await integrationOn("email"))) return { sent: false, reason: `${switchedOffMessage("email")} Nothing was emailed; share the link yourself for now.` };
  if (!emailKeysSet()) return { sent: false, reason: "Email isn't connected yet, so nothing was emailed. Share the link yourself for now." };
  const [c, u] = await Promise.all([
    db.customer.findUniqueOrThrow({ where: { id: p.customerId }, select: { email: true, firstName: true, displayName: true } }),
    p.userId ? db.user.findUnique({ where: { id: p.userId }, select: { email: true } }) : null]);
  if (!validEmail(c.email)) return { sent: false, reason: "This customer has no email address on file, so nothing was emailed. Add one on their page, or text them the link." };
  const first = c.firstName?.trim() || c.displayName.split(/\s+/)[0];
  const { html, text } = renderEmail({ greeting: `Hi ${first},`, paragraphs: p.paragraphs, button: p.button, footer: await companyLine() });
  try {
    await sendEmail({ to: c.email!, subject: p.subject, html, text, replyTo: u?.email });
  } catch (e) {
    return { sent: false, reason: `The email didn't go out: ${(e as Error).message.replace(/^Email: /, "")}` };
  }
  await db.activity.create({ data: { type: "email", body: `Emailed ${c.email}: ${p.log}`, customerId: p.customerId, opportunityId: p.opportunityId ?? null, jobId: p.jobId ?? null, userId: p.userId } });
  return { sent: true, to: c.email! };
}

/** For Settings → Integrations: are the keys set, and is the sending domain verified in Resend? */
export async function emailStatus() {
  const keys = { RESEND_API_KEY: !!process.env.RESEND_API_KEY?.trim(), EMAIL_FROM: !!process.env.EMAIL_FROM?.trim(), EMAIL_REPLY_TO: !!process.env.EMAIL_REPLY_TO?.trim() };
  const from = emailFrom();
  const domain = from?.match(/@([^\s>]+)/)?.[1]?.toLowerCase() ?? null;
  if (!emailKeysSet()) return { keys, from, domain, ok: null as boolean | null, domainStatus: null as string | null, error: null as string | null };
  try {
    const j = await resend<{ data?: { name: string; status: string }[] }>("/domains");
    const d = j.data?.find((x) => x.name.toLowerCase() === domain);
    if (!d) return { keys, from, domain, ok: false, domainStatus: null, error: `${domain ?? "The EMAIL_FROM domain"} isn't added in Resend yet (Resend → Domains → Add domain).` };
    return { keys, from, domain, ok: d.status === "verified", domainStatus: d.status,
      error: d.status === "verified" ? null : `Resend says ${domain} is "${d.status}". Check the DNS records in Resend → Domains (they can take up to an hour).` };
  } catch (e) {
    // A "sending access" key can send but can't list domains; that's fine, the test email will tell.
    if ((e as { name?: string }).name === "restricted_api_key") return { keys, from, domain, ok: true, domainStatus: "unknown", error: null };
    return { keys, from, domain, ok: false, domainStatus: null, error: (e as Error).message };
  }
}
