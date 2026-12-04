/**
 * Online card payments through Ryze's card gateway (David, 2026-12-04). The gateway is the Patriot Payments / Tricera
 * "API v2" (Tricera is the dashboard Ryze logs into; Hyfin was only a dashboard on top of it; Stripe was too expensive).
 *
 * The gateway's hosted Payment Pages cost $5 a link (Ryze's rep, 2026-12-04), so RyzeOS has its own pay page (/pay/<invoice
 * token>) with the gateway's Hosted Tokenization card box: the card number goes straight from the customer's browser to
 * the gateway, which hands back a one-time token. Our server then charges that token for what's owed right now
 * (POST /transactions/charge) and records the payment. Card numbers never touch RyzeOS.
 * Voids and refunds done in the gateway come off the invoice: checked when the gateway's webhook pings us and every 5 minutes.
 *
 * Env: PATRIOT_SOURCE_KEY + PATRIOT_PIN (Control Panel > Source Management; Basic auth), PATRIOT_TOKENIZATION_KEY (a
 * second key of type "Tokenization", pk_…, used by the card box in the browser), PATRIOT_TOKENIZATION_URL to override the card box script, optional PATRIOT_SANDBOX=1, PATRIOT_BASE_URL only to point somewhere else (local tests).
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { db } from "./db";
import { payableNow } from "./stripe";
import { recordOnline, recordRefund } from "./online-record";

const env = (k: string) => process.env[k]?.trim() ?? "";
const base = () => env("PATRIOT_BASE_URL").replace(/\/+$/, "")
  || (env("PATRIOT_SANDBOX") === "1" ? "https://api.sandbox.patriotssecure.com/api/v2" : "https://api.tricerasecure.com/api/v2");
const r2 = (v: number) => Math.round(v * 100) / 100;
const P = "patriot:";

export const patriotReady = () => !!(env("PATRIOT_SOURCE_KEY") && env("PATRIOT_TOKENIZATION_KEY"));
/** The public key for the card box on our pay page (safe to show in the browser). */
export const patriotPublicKey = () => env("PATRIOT_TOKENIZATION_KEY");
export const patriotSandbox = () => env("PATRIOT_SANDBOX") === "1";
/** The gateway's Hosted Tokenization script for the card box (PATRIOT_TOKENIZATION_URL overrides it, e.g. for local tests). */
export const patriotScript = () => env("PATRIOT_TOKENIZATION_URL")
  || (env("PATRIOT_SANDBOX") === "1" ? "https://tokenization.sandbox.patriotssecure.com/tokenization/v0.3" : "https://tokenization.tricerasecure.com/tokenization/v0.3");

class PatriotError extends Error { constructor(message: string, public status: number) { super(message); } }

async function patriot<T = Record<string, unknown>>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  if (!patriotReady()) throw new Error("Online card payments aren't set up yet. Please contact our office to pay.");
  const auth = Buffer.from(`${env("PATRIOT_SOURCE_KEY")}:${env("PATRIOT_PIN")}`).toString("base64");
  const res = await fetch(`${base()}${path}`, { method, cache: "no-store",
    headers: { Authorization: `Basic ${auth}`, "User-Agent": "RyzeOS/1.0 (Ryze Outdoor Creations CRM)", Accept: "application/json",
      ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined });
  const json = await res.json().catch(() => ({})) as { messages?: unknown; error?: unknown; message?: string };
  if (!res.ok) {
    const why = [json.messages, json.error, json.message].flat().filter(Boolean).map((m) => typeof m === "string" ? m : JSON.stringify(m)).join(" ") || res.statusText;
    const step = `${method} ${path.split("?")[0].replace(/\/\d+$/, "/…")}`;
    throw new PatriotError(res.status === 401 ? `Patriot gateway: the source key or PIN in Netlify was refused (${why}).`
      : res.status === 403 ? `Patriot gateway refused ${step}: the source key doesn't have permission for it (${why}).`
      : `Patriot gateway (${step}): ${why}`, res.status);
  }
  return json as T;
}

/** Webhook key (no setup needed: made from AUTH_SECRET), so only the gateway, given our address, can poke the webhook. */
export const patriotHookKey = () => createHmac("sha256", process.env.AUTH_SECRET ?? "").update("ryze-patriot").digest("hex").slice(0, 32);
export function patriotHookKeyOk(given: string | null) {
  if (!given || !process.env.AUTH_SECRET) return false;
  const a = Buffer.from(given), b = Buffer.from(patriotHookKey());
  return a.length === b.length && timingSafeEqual(a, b);
}

/** For Settings > Integrations. */
export async function patriotStatus() {
  const keys = { PATRIOT_SOURCE_KEY: !!env("PATRIOT_SOURCE_KEY"), PATRIOT_PIN: !!env("PATRIOT_PIN"), PATRIOT_TOKENIZATION_KEY: !!env("PATRIOT_TOKENIZATION_KEY") };
  const sandbox = env("PATRIOT_SANDBOX") === "1";
  if (!patriotReady()) return { keys, sandbox, ok: null as boolean | null, error: null as string | null };
  try { await patriot("GET", "/transactions?limit=1"); return { keys, sandbox, ok: true, error: null }; }
  catch (e) { return { keys, sandbox, ok: false, error: (e as Error).message }; }
}

type Txn = { id: number; created_at?: string;
  amount_details?: { amount?: number; surcharge?: number; tip?: number };
  transaction_details?: { key?: string; type?: string; reference_number?: number; invoice_number?: string; source?: string };
  status_details?: { status?: string; error_message?: string };
  card_details?: { card_type?: string; last4?: string } };

const GOOD = new Set(["captured", "settled", "approved"]); // a bank (ACH) payment counts once it settles
const UNDONE = new Set(["voided", "returned", "cancelled", "reversed"]);
const isCredit = (t: Txn) => /refund|credit/i.test(t.transaction_details?.type ?? "");
const txns = (r: Txn[] | { data?: Txn[]; transactions?: Txn[] }) => (Array.isArray(r) ? r : r.data ?? r.transactions ?? []);

type ChargeRes = { status?: string; status_code?: string; error_message?: string; error_details?: string; reference_number?: number;
  auth_amount?: number; transaction?: Txn; card_type?: string; last_4?: string };

/** A problem to show the customer as is (declined card, nothing owed). */
export class PayDeclined extends Error {}

/**
 * Charges the card-box token for what the customer owes right now on the invoice and records it. The amount always
 * comes from RyzeOS, never from the browser. One charge at a time per invoice, so a double tap can't pay twice.
 */
export async function chargePatriot(invoiceId: string, p: { nonce: string; expiryMonth: number; expiryYear: number; zip?: string; name: string }) {
  // The card box's one-time nonce (good for 15 minutes); the gateway wants it as "nonce-…", 26 characters at most.
  if (!/^[A-Za-z0-9]{4,20}$/.test(p.nonce) || !(p.expiryMonth >= 1 && p.expiryMonth <= 12) || !(p.expiryYear >= 2020))
    throw new PayDeclined("The card details didn't come through. Please enter them again.");
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`select pg_advisory_xact_lock(hashtext(${"ryze-pay:" + invoiceId}))`;
    const { inv, amount, label } = await payableNow(invoiceId);
    if (!inv || !(amount > 0)) throw new PayDeclined("There's nothing left to pay online on this invoice. Thank you!");
    const c = inv.customer;
    const [first, ...rest] = (p.name || c.displayName || "").trim().split(/\s+/);
    const res = await patriot<ChargeRes>("POST", "/transactions/charge", {
      amount: r2(amount),
      source: `nonce-${p.nonce}`,
      expiry_month: Math.trunc(p.expiryMonth),
      expiry_year: Math.trunc(p.expiryYear),
      avs_zip: p.zip?.slice(0, 50) || undefined,
      name: p.name.slice(0, 255) || undefined,
      transaction_details: { invoice_number: String(inv.number), description: `${label} · Invoice #${inv.number}${inv.subject ? `: ${inv.subject}` : ""}`.slice(0, 255) },
      billing_info: { first_name: first || undefined, last_name: rest.join(" ") || undefined, zip: p.zip || undefined },
      customer: { email: c.email || undefined, send_receipt: false, identifier: c.displayName?.slice(0, 255) },
      transaction_flags: { is_customer_initiated: true, cardholder_present: false, card_present: false },
      ignore_duplicates: false,
    });
    const t = res.transaction;
    const id = t?.id ?? res.reference_number;
    const ok = /^approved$/i.test(res.status ?? "") || res.status_code === "A";
    if (!ok || !id) {
      await db.activity.create({ data: { type: "payment_problem", body: `Card declined on invoice #${inv.number} ($${amount.toFixed(2)}): ${res.error_message || res.status || "no answer"}`, customerId: inv.customerId, jobId: inv.jobId } });
      throw new PayDeclined(`Your card wasn't charged: ${res.error_message || "the payment was declined"}. Please check the details or try another card.`);
    }
    // The amount owed is what we asked for; a card surcharge the gateway adds on top isn't ours to count.
    const charged = t?.amount_details?.amount ?? res.auth_amount ?? amount;
    const paid = r2(Math.min(amount, charged - (t?.amount_details?.surcharge ?? 0) - (t?.amount_details?.tip ?? 0))) || r2(amount);
    await recordOnline({ invoiceId, amount: paid, method: "card", reference: `Patriot ${id}`, receivedAt: new Date(),
      claim: async () => {
        try { await db.onlinePayment.create({ data: { id: P + id, invoiceId, amount: paid } }); return true; }
        catch (e) { if ((e as { code?: string }).code === "P2002") return false; throw e; }
      } });
    return { amount: paid, label, number: inv.number };
  }, { timeout: 25_000, maxWait: 10_000 });
}

/** Voids and refunds from the last 3 days of gateway transactions, for payments RyzeOS recorded. Run by the webhook and every 5 minutes. */
export async function syncPatriot() {
  if (!patriotReady()) return { skipped: "not set up" };
  let refunded = 0;
  const from = new Date(Date.now() - 3 * 864e5).toISOString().slice(0, 10);
  const recent: Txn[] = [];
  for (let offset = 0; offset < 1000; offset += 100) {
    const page = txns(await patriot<Txn[]>("GET", `/transactions?date_from=${from}&limit=100&offset=${offset}`));
    recent.push(...page);
    if (page.length < 100) break;
  }
  const ids = [...new Set(recent.flatMap((t) => [P + t.id, t.transaction_details?.reference_number ? P + t.transaction_details.reference_number : ""]).filter(Boolean))];
  const ours = new Map((await db.onlinePayment.findMany({ where: { id: { in: ids }, amount: { gt: 0 } } })).map((o) => [o.id, o]));
  const sofar = async (txnId: string) => Math.abs(Number((await db.payment.aggregate({ where: { reference: `Patriot refund ${txnId}` }, _sum: { amount: true } }))._sum.amount ?? 0));
  for (const t of recent) {
    try {
      let orig = ours.get(isCredit(t) ? P + (t.transaction_details?.reference_number ?? "") : P + t.id);
      if (!orig && isCredit(t) && t.transaction_details?.invoice_number) {
        // A refund made in the gateway may not point at the original: match it by invoice number to our latest card payment.
        const n = Number(t.transaction_details.invoice_number);
        const pay = Number.isInteger(n) ? await db.payment.findFirst({ where: { reference: { startsWith: "Patriot " }, amount: { gt: 0 }, invoice: { number: n } }, orderBy: { receivedAt: "desc" } }) : null;
        const o = pay ? await db.onlinePayment.findUnique({ where: { id: P + pay.reference!.slice("Patriot ".length) } }) : null;
        if (o) orig = o;
      }
      if (!orig) continue;
      const origId = orig.id.slice(P.length);
      let want: number | null = null;
      if (!isCredit(t) && UNDONE.has(t.status_details?.status ?? "")) want = Number(orig.amount); // voided / returned: all of it came back
      else if (isCredit(t) && GOOD.has(t.status_details?.status ?? "")) {
        const amt = Math.abs(t.amount_details?.amount ?? 0);
        // Each refund counted once, by its own transaction id.
        const fresh = amt > 0 && await db.onlinePayment.create({ data: { id: P + t.id, invoiceId: orig.invoiceId, amount: -amt } }).then(() => true, (e) => {
          if ((e as { code?: string }).code === "P2002") return false; throw e; });
        if (fresh) want = r2((await sofar(origId)) + amt);
      }
      if (want) { const r = await recordRefund(`Patriot ${origId}`, want, "the Patriot gateway"); refunded += (r as { refunded?: number }).refunded ?? 0; }
    } catch (e) { console.error("Patriot refund check failed", t.id, e); }
  }
  return { checked: recent.length, refunded: r2(refunded) };
}

/** For the thank-you banner when the customer comes back from our pay page (?paid=1): their card payment from the last 15 minutes. */
export async function justPaidOnline(invoiceId: string) {
  const p = await db.onlinePayment.findFirst({ where: { invoiceId, id: { startsWith: P }, amount: { gt: 0 }, createdAt: { gte: new Date(Date.now() - 15 * 60e3) } }, orderBy: { createdAt: "desc" } });
  return p ? { paid: true, processing: false, amount: Number(p.amount) } : null;
}
