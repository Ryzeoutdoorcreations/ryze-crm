/**
 * Stripe online payments (David, 2026-12-03): GoodLeap is for financing only; card (and bank) payments go through Stripe.
 * The customer presses "Pay now" on their invoice (/i/<token>) or contract (/c/<token>), pays on Stripe's own secure
 * checkout page, and the payment is recorded on the invoice by itself: from the webhook (/api/public/stripe) and also
 * when they land back on our page, whichever comes first. Each Stripe payment is recorded once (reference = Stripe's
 * payment id), so a repeat webhook never double counts.
 *
 * Env: STRIPE_SECRET_KEY: best a restricted key (rk_live_…) with Checkout Sessions: Write (Stripe's advice), or a secret key
 * (sk_live_…); STRIPE_WEBHOOK_SECRET (whsec_…). No SDK: plain HTTPS calls, pinned to one Stripe API version.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { db } from "./db";
import { recordPayment, statusFor } from "./invoices";
import { contractReadiness, recordDeposit } from "./contracts";
import { loadInvoice } from "./invoice-view";

// STRIPE_API_BASE only for local testing against a mock.
const API = process.env.STRIPE_API_BASE?.trim() || "https://api.stripe.com/v1";
const rawKey = () => process.env.STRIPE_SECRET_KEY ?? "";
/** The key itself, even if it was pasted with a bullet, quotes, a label or spaces around it. */
const key = () => rawKey().match(/(sk|rk)_(test|live)_[A-Za-z0-9]{10,}/)?.[0] ?? rawKey().trim();
const hookSecret = () => process.env.STRIPE_WEBHOOK_SECRET?.trim() || "";
const r2 = (v: number) => Math.round(v * 100) / 100;
/**
 * Our own address, from the request when there is one, so a payment started on a deploy preview (or any domain) comes back
 * to the same site. Netlify's CONTEXT/DEPLOY_PRIME_URL aren't there at run time, only while building.
 */
export function stripeSite(h?: { get(name: string): string | null }) {
  const host = h?.get("x-forwarded-host") ?? h?.get("host");
  if (host && /^[a-z0-9.-]+(:\d+)?$/i.test(host)) return `${h?.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https")}://${host}`;
  return (process.env.URL || "https://ryzeos.net").replace(/\/$/, "");
}
/** A key pasted while Stripe showed it hidden (•••) or with spaces can't work; say so plainly. */
/** What's wrong with the saved key, without showing the secret part. */
function badKeyMessage() {
  const v = rawKey().trim();
  const odd = [...v].map((ch, i) => ({ ch, i })).find(({ ch }) => !/[A-Za-z0-9_]/.test(ch));
  const what = odd ? ` It has "${odd.ch}" (character ${odd.i + 1} of ${v.length})${odd.ch === "•" ? ", which is how Stripe hides a key" : ""}.` : ` It is ${v.length} characters and doesn't start with sk_test_, sk_live_, rk_test_ or rk_live_.`;
  if (v.startsWith("whsec_")) return "STRIPE_SECRET_KEY in Netlify holds the webhook signing secret (whsec_…). That one belongs in STRIPE_WEBHOOK_SECRET. Put the Secret key (sk_test_… or sk_live_…) in STRIPE_SECRET_KEY, then retry the deploy.";
  if (v.startsWith("pk_")) return "STRIPE_SECRET_KEY in Netlify holds the publishable key (pk_…). Use the Secret key (sk_test_… or sk_live_…) instead, then retry the deploy.";
  return `The Stripe key saved in Netlify (STRIPE_SECRET_KEY) isn't a full key.${what} In Stripe, click Reveal next to the Secret key, copy it, paste it as the Deploy Previews value in Netlify, then retry the deploy.`;
}
const keyLooksWrong = () => !!key() && !/^(sk|rk)_(test|live)_[A-Za-z0-9]+$/.test(key());

export const stripeReady = () => !!key();
export const stripeTestMode = () => key().startsWith("sk_test_") || key().startsWith("rk_test_");

/** Flattens { a: { b: 1 } } into Stripe's form encoding a[b]=1. */
function form(obj: Record<string, unknown>, prefix = "", out = new URLSearchParams()) {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const name = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === "object") form(v as Record<string, unknown>, name, out);
    else out.append(name, String(v));
  }
  return out;
}

// Pinned so a Stripe account upgrade never changes what these calls return.
const STRIPE_VERSION = "2026-11-18.endive";

class StripeError extends Error { constructor(message: string, public status: number) { super(message); } }

async function stripe<T = Record<string, unknown>>(method: "GET" | "POST", path: string, body?: Record<string, unknown>, idempotencyKey?: string): Promise<T> {
  if (!key()) throw new Error("Online card payments aren't set up yet. Please contact our office to pay.");
  if (keyLooksWrong()) throw new Error(badKeyMessage());
  const res = await fetch(`${API}${path}`, { method, cache: "no-store",
    headers: { Authorization: `Bearer ${key()}`, "Stripe-Version": STRIPE_VERSION, ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
      ...(body ? { "Content-Type": "application/x-www-form-urlencoded" } : {}) },
    body: body ? form(body) : undefined });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new StripeError(`Stripe: ${(json as { error?: { message?: string } }).error?.message ?? res.statusText}`, res.status);
  return json as T;
}

/** For Settings > Integrations. */
export async function stripeStatus() {
  const keys = { STRIPE_SECRET_KEY: !!key(), STRIPE_WEBHOOK_SECRET: !!hookSecret() };
  if (!stripeReady()) return { keys, ok: null as boolean | null, error: null as string | null, account: null as string | null, test: false };
  if (keyLooksWrong()) return { keys, ok: false, error: badKeyMessage(), account: null, test: stripeTestMode() };
  try {
    const a = await stripe<{ settings?: { dashboard?: { display_name?: string } }; business_profile?: { name?: string }; email?: string }>("GET", "/account");
    return { keys, ok: true, error: null, account: a.settings?.dashboard?.display_name || a.business_profile?.name || a.email || "your Stripe account", test: stripeTestMode() };
  } catch (e) {
    // A restricted key (rk_…) without "Account: read" can't see the account name, but it still works for payments.
    if (e instanceof StripeError && e.status === 403 && key().startsWith("rk_")) return { keys, ok: true, error: null, account: null, test: stripeTestMode() };
    return { keys, ok: false, error: (e as Error).message, account: null, test: stripeTestMode() };
  }
}

/**
 * What the customer can pay online right now on an invoice. On the job invoice made at signing: the deposit still
 * owed, then (paying by card/check) the balance. A financed balance is GoodLeap's to pay, never the customer's.
 */
export async function payableNow(invoiceId: string) {
  const r = await owedNow(invoiceId);
  // Stripe won't charge under $0.50: no Pay button for less.
  return r.amount >= 0.5 ? r : { ...r, amount: 0 };
}

async function owedNow(invoiceId: string) {
  const inv = await loadInvoice({ id: invoiceId });
  if (!inv || inv.status === "void" || inv.status === "draft") return { inv, amount: 0, label: "" };
  const balance = Math.max(Number(inv.balance), 0);
  if (inv.kind === "project" && inv.rows.length) {
    const [dep, rest] = inv.rows;
    if (!dep.done) {
      const lender = inv.payments.filter((x) => x.method === "goodleap" || x.method === "financing").reduce((t, x) => t + Number(x.amount), 0);
      const owed = dep.amount - Math.max(Number(inv.paid) - lender, 0);
      return { inv, amount: r2(Math.max(Math.min(owed, balance), 0)), label: "Deposit" };
    }
    if (inv.financed) return { inv, amount: 0, label: "" };
    return { inv, amount: rest && !rest.done ? r2(balance) : 0, label: "Balance" };
  }
  return { inv, amount: r2(balance), label: "Balance" };
}

/** Starts a Stripe Checkout for what's owed now and returns Stripe's page address. `back` is where to return to. */
export async function startCheckout(invoiceId: string, back: string, site = stripeSite()) {
  const { inv, amount, label } = await payableNow(invoiceId);
  if (!inv || !(amount > 0)) throw new Error("There's nothing to pay online on this invoice right now.");
  const sep = back.includes("?") ? "&" : "?";
  const what = `${label} · Invoice #${inv.number}`;
  const session = await stripe<{ id: string; url: string }>("POST", "/checkout/sessions", {
    mode: "payment",
    // Payment methods come from the Stripe dashboard (Settings > Payment methods): card, Apple Pay, Google Pay, bank.
    line_items: { 0: { quantity: 1, price_data: { currency: "usd", unit_amount: Math.round(amount * 100),
      product_data: { name: `Ryze Outdoor Creations: ${what}`, description: inv.subject ?? undefined } } } },
    customer_email: inv.customer.email || undefined,
    client_reference_id: inv.id,
    metadata: { invoiceId: inv.id, invoiceNumber: String(inv.number), kind: label.toLowerCase() },
    payment_intent_data: { description: what, metadata: { invoiceId: inv.id, invoiceNumber: String(inv.number) } },
    success_url: `${site}${back}${sep}stripe_session={CHECKOUT_SESSION_ID}`,
    cancel_url: `${site}${back}${sep}stripe=cancelled`,
  }, `ryzeos-${inv.id}-${Math.round(amount * 100)}-${Math.floor(Date.now() / 10_000)}`); // a double tap makes one checkout, not two
  await db.activity.create({ data: { type: "payment_link", body: `Customer started an online payment of $${amount.toFixed(2)} on invoice #${inv.number}`, customerId: inv.customerId, jobId: inv.jobId } });
  return session.url;
}

type Session = { id: string; payment_status: string; amount_total: number | null; payment_intent: string | { id: string } | null;
  metadata?: Record<string, string>; client_reference_id?: string | null; created: number;
};

/**
 * Records a paid Checkout on its invoice, once. Deposits on a contract go through the deposit step (which moves the deal
 * along); anything else is a plain payment. Bank payments (ACH) only count once Stripe says the money arrived.
 */
export async function recordCheckout(s: Session, method: "card" | "ach" = "card") {
  if (s.payment_status !== "paid") return { skipped: s.payment_status };
  const invoiceId = s.metadata?.invoiceId || s.client_reference_id;
  if (!invoiceId) return { skipped: "not a RyzeOS payment" };
  const ref = `Stripe ${typeof s.payment_intent === "string" ? s.payment_intent : s.payment_intent?.id ?? s.id}`;
  const inv = await db.invoice.findUnique({ where: { id: invoiceId }, select: { id: true, contractId: true, status: true } });
  if (!inv) return { skipped: "invoice not found" };
  const amount = r2((s.amount_total ?? 0) / 100);
  // Claim this checkout first: if the webhook and the customer's return arrive together, only one gets to record it.
  try { await db.stripeCheckout.create({ data: { sessionId: s.id, invoiceId: inv.id, amount } }); }
  catch (e) {
    if ((e as { code?: string }).code === "P2002") return { skipped: "already recorded" };
    throw e; // anything else: fail, so Stripe tries again later
  }
  const p = { amount, method, reference: ref, receivedAt: new Date(s.created * 1000) };
  try {
    if (inv.contractId && !(await contractReadiness(inv.contractId)).depositOk) await recordDeposit(inv.contractId, p, null);
    else await recordPayment(inv.id, p, null);
  } catch (e) {
    // e.g. paid twice in two tabs: the money is in Stripe, so flag it for the office instead of failing over and over.
    const full = await db.invoice.findUnique({ where: { id: inv.id }, select: { number: true, customerId: true, jobId: true } });
    if (full) await db.activity.create({ data: { type: "payment_problem", body: `Online payment of $${amount.toFixed(2)} (${ref}) on invoice #${full.number} wasn't recorded: ${(e as Error).message} Check Stripe and refund or record it by hand.`, customerId: full.customerId, jobId: full.jobId } });
    return { problem: (e as Error).message }; // the claim stays, so the office isn't flagged again on Stripe's retries
  }
  return { recorded: amount };
}

/** On the customer's return from Stripe: look the session up and record it now, so the page shows it paid. */
export async function confirmReturn(sessionId: string) {
  if (!stripeReady() || !/^cs_[A-Za-z0-9_]+$/.test(sessionId)) return null;
  try {
    const s = await stripe<Session>("GET", `/checkout/sessions/${sessionId}`);
    const r = await recordCheckout(s);
    return { paid: s.payment_status === "paid", processing: s.payment_status === "unpaid", amount: r2((s.amount_total ?? 0) / 100), ...r };
  } catch (e) { console.error("Stripe return check failed", e); return null; }
}

/** Checks Stripe's webhook signature header (t=…,v1=…) against the raw body; rejects anything older than 5 minutes. */
export function stripeSignatureOk(header: string | null, raw: string) {
  const secret = hookSecret();
  if (!secret || !header) return false;
  const parts = Object.fromEntries(header.split(",").map((p) => p.split("=", 2)).filter((p) => p.length === 2).map(([k, v]) => [k.trim(), v]));
  const t = Number(parts.t);
  if (!t || Math.abs(Date.now() / 1000 - t) > 300) return false;
  const want = createHmac("sha256", secret).update(`${t}.${raw}`).digest();
  return header.split(",").filter((p) => p.trim().startsWith("v1=")).some((p) => {
    const got = Buffer.from(p.trim().slice(3), "hex");
    return got.length === want.length && timingSafeEqual(got, want);
  });
}

type Charge = { id: string; payment_intent: string | { id: string } | null; amount_refunded: number; created: number };

/**
 * A refund done in Stripe (David, 2026-12-03: refunds are issued in Stripe, by him or his manager). Stripe sends
 * charge.refunded with the total refunded so far on that payment; we add a negative "refund" payment for whatever part
 * isn't on the invoice yet, so the invoice's paid amount, balance and status (and reports) follow by themselves. Partial
 * refunds and repeat webhooks are fine: only the difference is ever added. A payment taken outside RyzeOS (e.g. the Stripe
 * app) isn't linked to an invoice, so it's skipped. If someone already deleted the original payment by hand, nothing is added.
 */
export async function recordRefund(c: Charge) {
  const pi = typeof c.payment_intent === "string" ? c.payment_intent : c.payment_intent?.id;
  if (!pi || !(c.amount_refunded > 0)) return { skipped: "no refund" };
  const original = await db.payment.findFirst({ where: { reference: `Stripe ${pi}`, amount: { gt: 0 } }, orderBy: { createdAt: "asc" } });
  if (!original) return { skipped: "not a RyzeOS payment" };
  const ref = `Stripe refund ${pi}`;
  const refunded = Math.min(r2(c.amount_refunded / 100), Number(original.amount));
  const added = await db.$transaction(async (tx) => {
    // One at a time per payment, so two quick partial refunds can't both add the same difference.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${ref}))`;
    const done = await tx.payment.aggregate({ where: { invoiceId: original.invoiceId, reference: ref }, _sum: { amount: true } });
    const amount = r2(refunded + Number(done._sum.amount ?? 0)); // done is negative
    if (!(amount > 0.004)) return null;
    const inv = await tx.invoice.findUniqueOrThrow({ where: { id: original.invoiceId } });
    const total = Number(inv.total), paid = r2(Number(inv.paid) - amount);
    await tx.payment.create({ data: { invoiceId: inv.id, amount: -amount, method: original.method, reference: ref, receivedAt: new Date(), note: "Refunded in Stripe" } });
    await tx.invoice.update({ where: { id: inv.id }, data: { paid, balance: inv.status === "void" ? 0 : r2(total - paid),
      status: statusFor({ status: inv.status, total, paid, dueAt: inv.dueAt }) } });
    return { amount, inv };
  });
  if (!added) return { skipped: "already recorded" };
  const { amount, inv } = added;
  const whole = refunded >= Number(original.amount);
  await db.activity.create({ data: { type: "payment_refunded", body: `Refund of $${amount.toFixed(2)} issued in Stripe on invoice #${inv.number} (${whole ? "the whole" : `$${refunded.toFixed(2)} of the`} $${Number(original.amount).toFixed(2)} payment refunded so far). The invoice balance was updated${inv.contractId ? ". If the job is cancelled, void the invoice (and contract) too" : ""}.`, customerId: inv.customerId, jobId: inv.jobId } });
  return { refunded: amount };
}

export async function handleStripeEvent(ev: { type: string; data: { object: Session | Charge } }) {
  if (ev.type === "charge.refunded") return recordRefund(ev.data.object as Charge);
  return handleCheckoutEvent(ev as { type: string; data: { object: Session } });
}

async function handleCheckoutEvent(ev: { type: string; data: { object: Session } }) {
  switch (ev.type) {
    case "checkout.session.completed":
      return recordCheckout(ev.data.object); // a bank payment arrives here as "unpaid" and is skipped until it succeeds
    case "checkout.session.async_payment_succeeded":
      return recordCheckout(ev.data.object, "ach");
    case "checkout.session.async_payment_failed": {
      const s = ev.data.object, invoiceId = s.metadata?.invoiceId;
      const inv = invoiceId ? await db.invoice.findUnique({ where: { id: invoiceId }, select: { number: true, customerId: true, jobId: true } }) : null;
      if (inv) await db.activity.create({ data: { type: "payment_failed", body: `Online bank payment of $${((s.amount_total ?? 0) / 100).toFixed(2)} on invoice #${inv.number} failed`, customerId: inv.customerId, jobId: inv.jobId } });
      return { failed: true };
    }
    default:
      return { ignored: ev.type };
  }
}
