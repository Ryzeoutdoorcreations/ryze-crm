import "server-only";
/**
 * Emailed vendor bills (David, 2026-12-01): vendors email their invoices to bills@ryzeos.net and RyzeOS does the rest.
 *
 *  1. Resend receives the email for ryzeos.net (an MX record in Netlify DNS) and calls /api/public/bills/inbound
 *     (event email.received, signed with RESEND_WEBHOOK_SECRET).
 *  2. Each PDF or photo attached becomes a vendor bill with no job yet. An email with no attachment is kept as its text.
 *  3. /api/public/bills/process reads them one at a time (kicked right away, and every 2 minutes by
 *     netlify/functions/process-bills.mts), finds the job (PO number, address, customer name) and the PO.
 *  4. Bills that matched by PO number and add up count in the job's profit straight away; the rest wait on the
 *     Vendor bills page (/bills) for the PM, with "Pick the job" for any it couldn't place.
 *
 * Netlify env: RESEND_API_KEY (already set for sending), RESEND_WEBHOOK_SECRET (from the Resend webhook), optional
 * BILLS_EMAIL (default bills@ryzeos.net). Only mail to that address is read; anything else sent to ryzeos.net is ignored.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { db } from "./db";
import { automationKey } from "./automations";
import { BILL_MIMES, EMAIL_TEXT_MIME, readBill, saveBillFile } from "./vendor-bills";

export const billsEmail = () => (process.env.BILLS_EMAIL?.trim() || "bills@ryzeos.net").toLowerCase();
export const inboundReady = () => !!(process.env.RESEND_API_KEY?.trim() && process.env.RESEND_WEBHOOK_SECRET?.trim());

/** Largest attachment saved (Claude reads PDFs up to 32 MB per request). */
const MAX_FILE = 20_000_000;
/** Logos and signatures pasted into an email aren't bills. */
const MIN_INLINE_IMAGE = 60_000;
const MAX_PARTS = 10;

// ───────────── Webhook signature (Svix, used by Resend) ─────────────

/** Checks the svix-signature header: base64 HMAC-SHA256 of "id.timestamp.body" with the secret after "whsec_". */
export function verifyResendSignature(body: string, h: Headers, secret = process.env.RESEND_WEBHOOK_SECRET?.trim() ?? "") {
  const id = h.get("svix-id"), ts = h.get("svix-timestamp"), sig = h.get("svix-signature");
  if (!secret || !id || !ts || !sig) return false;
  if (!/^\d+$/.test(ts) || Math.abs(Date.now() / 1000 - Number(ts)) > 5 * 60) return false;
  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  const expected = createHmac("sha256", key).update(`${id}.${ts}.${body}`).digest();
  return sig.split(" ").some((part) => {
    const [ver, val] = part.split(",");
    if (ver !== "v1" || !val) return false;
    const got = Buffer.from(val, "base64");
    return got.length === expected.length && timingSafeEqual(got, expected);
  });
}

// ───────────── Saving the email ─────────────

type Received = { email_id: string; from?: string; to?: string[]; cc?: string[]; received_for?: string[]; subject?: string };
type Attachment = { id: string; filename: string; size: number; content_type: string; content_disposition?: string | null; download_url: string };

async function resendGet<T>(path: string): Promise<T> {
  const res = await fetch(`https://api.resend.com${path}`, { headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY!.trim()}` }, cache: "no-store" });
  if (!res.ok) throw new Error(`Resend ${path}: ${res.status} ${(await res.text()).slice(0, 200)}`);
  return res.json() as Promise<T>;
}

const addr = (s: string) => (s.match(/<([^>]+)>/)?.[1] ?? s).trim().toLowerCase();
const htmlToText = (h: string) => h.replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ").replace(/<br\s*\/?>|<\/(p|div|tr|li|h\d)>/gi, "\n").replace(/<[^>]+>/g, " ")
  .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"')
  .replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();

/** Saves the bills in one received email (one per PDF/photo, or the email text). Returns how many were added. Safe to run twice. */
export async function saveReceivedEmail(e: Received): Promise<{ added: number; skipped?: string }> {
  const to = [...(e.to ?? []), ...(e.cc ?? []), ...(e.received_for ?? [])].map(addr);
  if (!to.includes(billsEmail())) return { added: 0, skipped: `not sent to ${billsEmail()}` };
  if (await db.vendorBill.count({ where: { emailId: e.email_id } })) return { added: 0, skipped: "already saved" };

  const [mail, atts] = await Promise.all([
    resendGet<{ from?: string; subject?: string; text?: string | null; html?: string | null; headers?: Record<string, string> }>(`/emails/receiving/${e.email_id}`),
    resendGet<{ data: Attachment[] }>(`/emails/receiving/${e.email_id}/attachments`),
  ]);
  const from = (mail.headers?.from || mail.from || e.from || "").slice(0, 300) || null;
  const subject = (mail.subject ?? e.subject ?? "").slice(0, 300) || null;
  const base = { source: "email", status: "reading", emailId: e.email_id, emailFrom: from, emailSubject: subject };

  const files = (atts.data ?? []).filter((a) => (BILL_MIMES as readonly string[]).includes(a.content_type) && a.size <= MAX_FILE
    && !(a.content_type.startsWith("image/") && a.size < MIN_INLINE_IMAGE)).slice(0, MAX_PARTS);
  let added = 0;
  for (const a of files) {
    if (await db.vendorBill.findUnique({ where: { emailPartId: a.id }, select: { id: true } })) continue;
    const res = await fetch(a.download_url, { cache: "no-store" });
    if (!res.ok) { console.error("bills: attachment download failed", res.status); continue; }
    const buf = Buffer.from(await res.arrayBuffer());
    const bill = await db.vendorBill.create({ data: { ...base, emailPartId: a.id, fileName: (a.filename || "bill").slice(0, 200), mime: a.content_type, sizeBytes: buf.length }, select: { id: true } });
    await db.vendorBill.update({ where: { id: bill.id }, data: await saveBillFile(bill.id, buf) });
    added++;
  }
  if (!files.length) {
    // Some vendors put the invoice in the email itself (or link to it). Keep the text; the reader decides if it's a bill.
    const body = (mail.text?.trim() || htmlToText(mail.html ?? "")).slice(0, 60_000);
    if (body.length >= 40) {
      const text = `From: ${from ?? ""}\nSubject: ${subject ?? ""}\n\n${body}`;
      const buf = Buffer.from(text, "utf8");
      const bill = await db.vendorBill.create({ data: { ...base, emailPartId: `${e.email_id}:body`, fileName: `${(subject || "email").replace(/[^\w\- ]+/g, "").slice(0, 80) || "email"}.txt`, mime: EMAIL_TEXT_MIME, sizeBytes: buf.length }, select: { id: true } });
      await db.vendorBill.update({ where: { id: bill.id }, data: await saveBillFile(bill.id, buf) });
      added++;
    }
  }
  return { added };
}

// ───────────── Reading them ─────────────

/** Reads the oldest emailed bill that's waiting. Returns how many are still waiting after it. */
export async function processNextEmailBill(): Promise<{ read: string | null; left: number }> {
  const next = await db.vendorBill.findFirst({ where: { source: "email", status: "reading", OR: [{ readAt: null }, { readAt: { lt: new Date(Date.now() - 90_000) } }] },
    orderBy: { createdAt: "asc" }, select: { id: true, readAt: true } });
  let read: string | null = null;
  if (next) {
    // Claim it so two runs don't read the same bill (readAt is set again when reading finishes).
    const claimed = await db.vendorBill.updateMany({ where: { id: next.id, status: "reading", readAt: next.readAt }, data: { readAt: new Date() } });
    if (claimed.count) { await readBill(next.id, null); read = next.id; }
  }
  const left = await db.vendorBill.count({ where: { source: "email", status: "reading" } });
  return { read, left };
}

/** Starts the reader in its own request (it takes up to ~25 seconds), without waiting for it. */
export async function kickProcessing() {
  const base = process.env.URL ?? "https://ryzeos.net";
  await fetch(`${base}/api/public/bills/process`, { method: "POST", headers: { "x-ryze-key": automationKey() }, signal: AbortSignal.timeout(1500) }).catch(() => {});
}
