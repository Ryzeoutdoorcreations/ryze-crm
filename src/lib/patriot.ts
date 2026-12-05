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
import { integrationOn, switchedOffMessage } from "./integration-switch";

const env = (k: string) => process.env[k]?.trim() ?? "";
const base = () => env("PATRIOT_BASE_URL").replace(/\/+$/, "")
  || (env("PATRIOT_SANDBOX") === "1" ? "https://api.sandbox.patriotssecure.com/api/v2" : "https://api.tricerasecure.com/api/v2");
const r2 = (v: number) => Math.round(v * 100) / 100;
const P = "patriot:";

export const patriotKeysSet = () => !!(env("PATRIOT_SOURCE_KEY") && env("PATRIOT_TOKENIZATION_KEY"));
/** Keys set and not switched off in Settings > Integrations. */
export const patriotReady = async () => patriotKeysSet() && await integrationOn("patriot");
/** The public key for the card box on our pay page (safe to show in the browser). */
export const patriotPublicKey = () => env("PATRIOT_TOKENIZATION_KEY");
export const patriotSandbox = () => env("PATRIOT_SANDBOX") === "1";
/** The gateway's Hosted Tokenization script for the card box (PATRIOT_TOKENIZATION_URL overrides it, e.g. for local tests). */
export const patriotScript = () => env("PATRIOT_TOKENIZATION_URL")
  || (env("PATRIOT_SANDBOX") === "1" ? "https://tokenization.sandbox.patriotssecure.com/tokenization/v0.3" : "https://tokenization.tricerasecure.com/tokenization/v0.3");

class PatriotError extends Error { constructor(message: string, public status: number) { super(message); } }

async function patriot<T = Record<string, unknown>>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  if (patriotKeysSet() && !(await integrationOn("patriot"))) throw new Error(switchedOffMessage("patriot"));
  if (!patriotKeysSet()) throw new Error("Online card payments aren't set up yet. Please contact our office to pay.");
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
  if (!patriotKeysSet()) return { keys, sandbox, ok: null as boolean | null, error: null as string | null };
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
  auth_amount?: number; transaction?: Txn; card_type?: string; last_4?: string; card_ref?: string };

/** A problem to show the customer as is (declined card, nothing owed). */
export class PayDeclined extends Error {}

type Owed = Awaited<ReturnType<typeof payableNow>>;

/**
 * Cash/card jobs (not financing): when the customer pays a deposit online and a balance will still be left, the pay page
 * asks to keep the card for the final payment (David, 2026-12-04). Returns the authorization text, or null when not offered.
 */
export function saveCardOffer(o: Owed) {
  const inv = o.inv;
  if (!inv || inv.financed || !(o.amount > 0)) return null;
  const left = r2(Math.max(Number(inv.balance) - o.amount, 0));
  if (left < 1) return null;
  return `I authorize Ryze Outdoor Creations to keep this card on file and charge it for the remaining balance on invoice #${inv.number} `
    + `(currently $${left.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}, plus any approved change orders and any card fee shown at checkout) `
    + `when my project is complete or nearly complete. I'll get a receipt by email. I can ask to remove the card at any time by calling (480) 431-6497.`;
}

/** The customer's card kept for their final payment, if any. */
export const savedCardFor = (customerId: string) =>
  db.savedCard.findFirst({ where: { customerId, removedAt: null }, orderBy: { createdAt: "desc" } });

/** One charge for what's owed now on the invoice, from `source`, recorded on the invoice. One at a time per invoice. */
async function charge(invoiceId: string, source: Record<string, unknown>, opts: { customer: boolean; saveCard?: boolean; who: string },
  after?: (inv: NonNullable<Owed["inv"]>, res: ChargeRes) => Promise<void>) {
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`select pg_advisory_xact_lock(hashtext(${"ryze-pay:" + invoiceId}))`;
    const { inv, amount, label } = await payableNow(invoiceId);
    if (!inv || !(amount > 0)) throw new PayDeclined("There's nothing left to pay online on this invoice. Thank you!");
    const c = inv.customer;
    const res = await patriot<ChargeRes>("POST", "/transactions/charge", {
      amount: r2(amount),
      ...source,
      transaction_details: { invoice_number: String(inv.number), description: `${label} · Invoice #${inv.number}${inv.subject ? `: ${inv.subject}` : ""}`.slice(0, 255) },
      customer: { email: c.email || undefined, send_receipt: false, identifier: c.displayName?.slice(0, 255) },
      // A card on file charged by the office is merchant-initiated; the customer agreed to it when they saved it.
      transaction_flags: { is_customer_initiated: opts.customer, cardholder_present: false, card_present: false },
      ...(opts.saveCard ? { save_card: true } : {}),
      ignore_duplicates: false,
    });
    const t = res.transaction;
    const id = t?.id ?? res.reference_number;
    const ok = /^approved$/i.test(res.status ?? "") || res.status_code === "A";
    if (!ok || !id) {
      await db.activity.create({ data: { type: "payment_problem", body: `Card declined on invoice #${inv.number} ($${amount.toFixed(2)}, ${opts.who}): ${res.error_message || res.status || "no answer"}`, customerId: inv.customerId, jobId: inv.jobId } });
      throw new PayDeclined(`The card wasn't charged: ${res.error_message || "the payment was declined"}.${opts.customer ? " Please check the details or try another card." : ""}`);
    }
    // The amount owed is what we asked for; a card surcharge the gateway adds on top isn't ours to count.
    const charged = t?.amount_details?.amount ?? res.auth_amount ?? amount;
    const paid = r2(Math.min(amount, charged - (t?.amount_details?.surcharge ?? 0) - (t?.amount_details?.tip ?? 0))) || r2(amount);
    await recordOnline({ invoiceId, amount: paid, method: "card", reference: `Patriot ${id}`, receivedAt: new Date(),
      claim: async () => {
        try { await db.onlinePayment.create({ data: { id: P + id, invoiceId, amount: paid } }); return true; }
        catch (e) { if ((e as { code?: string }).code === "P2002") return false; throw e; }
      } });
    if (after) await after(inv, res).catch((e) => console.error("After-charge step failed", e));
    return { amount: paid, label, number: inv.number };
  }, { timeout: 25_000, maxWait: 10_000 });
}

/**
 * Charges the card box's one-time nonce for what the customer owes right now on the invoice and records it. The amount
 * always comes from RyzeOS, never from the browser. With `save` (the customer ticked the authorization), the gateway also
 * keeps the card and we store its token for the final payment.
 */
export async function chargePatriot(invoiceId: string, p: { nonce: string; expiryMonth: number; expiryYear: number; zip?: string; name: string;
  save?: { consent: string; ip?: string } }) {
  // The card box's one-time nonce (good for 15 minutes); the gateway wants it as "nonce-…", 26 characters at most.
  if (!/^[A-Za-z0-9]{4,20}$/.test(p.nonce) || !(p.expiryMonth >= 1 && p.expiryMonth <= 12) || !(p.expiryYear >= 2020))
    throw new PayDeclined("The card details didn't come through. Please enter them again.");
  const [first, ...rest] = p.name.trim().split(/\s+/);
  return charge(invoiceId, {
    source: `nonce-${p.nonce}`,
    expiry_month: Math.trunc(p.expiryMonth),
    expiry_year: Math.trunc(p.expiryYear),
    avs_zip: p.zip?.slice(0, 50) || undefined,
    name: p.name.slice(0, 255) || undefined,
    billing_info: { first_name: first || undefined, last_name: rest.join(" ") || undefined, zip: p.zip || undefined },
  }, { customer: true, saveCard: !!p.save, who: "customer online" }, async (inv, res) => {
    if (!p.save) return;
    const ref = res.card_ref;
    if (!ref || !/^[A-Za-z0-9]{1,22}$/.test(ref)) {
      await db.activity.create({ data: { type: "payment_problem", body: `The customer agreed to keep their card for the final payment on invoice #${inv.number}, but the card gateway didn't send back a saved card. Collect the final payment another way.`, customerId: inv.customerId, jobId: inv.jobId } });
      return;
    }
    await db.savedCard.updateMany({ where: { customerId: inv.customerId, removedAt: null }, data: { removedAt: new Date() } }); // newest card wins
    await db.savedCard.create({ data: { customerId: inv.customerId, invoiceId: inv.id, cardRef: ref, brand: res.card_type || null, last4: res.last_4 || null,
      expMonth: Math.trunc(p.expiryMonth), expYear: Math.trunc(p.expiryYear), consent: p.save.consent, consentName: p.name.slice(0, 255), consentIp: p.save.ip?.slice(0, 100) || null } });
    await db.activity.create({ data: { type: "card_saved", body: `Customer saved ${res.card_type ?? "a card"} ending ${res.last_4 ?? "?"} for the final payment on invoice #${inv.number} and agreed: "${p.save.consent}"`, customerId: inv.customerId, jobId: inv.jobId } });
  });
}

/** The office charges the customer's saved card for what's owed now on the invoice (final payment). */
export async function chargeSavedCard(invoiceId: string, cardId: string, userName: string) {
  const card = await db.savedCard.findUnique({ where: { id: cardId } });
  const inv = await db.invoice.findUnique({ where: { id: invoiceId }, select: { customerId: true, number: true, jobId: true } });
  if (!card || card.removedAt || !inv || card.customerId !== inv.customerId) throw new PayDeclined("That saved card isn't on file for this customer anymore.");
  const r = await charge(invoiceId, { source: `tkn-${card.cardRef}`, expiry_month: card.expMonth, expiry_year: card.expYear, name: card.consentName },
    { customer: false, who: `card on file, by ${userName}` });
  await db.activity.create({ data: { type: "card_on_file_charged", body: `${userName} charged the card on file (${card.brand ?? "card"} ending ${card.last4 ?? "?"}) $${r.amount.toFixed(2)} for invoice #${inv.number}`, customerId: inv.customerId, jobId: inv.jobId } });
  return r;
}

/** Stops using a saved card (the customer asked, or it's expired). The gateway token is simply never used again. */
export async function removeSavedCard(cardId: string, userId: string, userName: string) {
  const card = await db.savedCard.update({ where: { id: cardId }, data: { removedAt: new Date(), removedById: userId } });
  await db.activity.create({ data: { type: "card_removed", body: `${userName} removed the saved card (${card.brand ?? "card"} ending ${card.last4 ?? "?"})`, customerId: card.customerId } });
}

type ReverseRes = { status?: string; status_code?: string; error_message?: string; error_details?: string; type?: string; reference_number?: number };

/** How much of a card payment taken through RyzeOS (reference "Patriot <id>") can still be refunded. */
export async function refundableLeft(paymentId: string) {
  const pay = await db.payment.findUnique({ where: { id: paymentId }, include: { invoice: { select: { id: true, number: true, customerId: true, jobId: true } } } });
  const m = pay?.reference?.match(/^Patriot (\d+)$/);
  if (!pay || !m || !(Number(pay.amount) > 0)) return null;
  const done = await db.payment.aggregate({ where: { invoiceId: pay.invoiceId, reference: `Patriot refund ${m[1]}` }, _sum: { amount: true } });
  return { pay, txnId: m[1], refunded: r2(Math.abs(Number(done._sum.amount ?? 0))), left: r2(Number(pay.amount) + Number(done._sum.amount ?? 0)) };
}

/**
 * Refund (or void, if it hasn't settled yet) a card payment from RyzeOS (David, 2026-12-04). The gateway's reversal
 * picks void, adjust or refund on its own. A full refund of an untouched payment also gives back any card fee the
 * customer paid. Recorded on the invoice right away; the 5-minute gateway check then knows it's already counted.
 */
export async function refundCardPayment(paymentId: string, amount: number | null, reason: string, userName: string) {
  if (!(await patriotReady())) throw new Error("The card gateway isn't set up or is switched off in Settings > Integrations.");
  if (!reason.trim()) throw new Error("Please type a reason for the refund.");
  const first = await refundableLeft(paymentId);
  if (!first) throw new Error("Only card payments taken through RyzeOS can be refunded here. Refund other payments where they were taken.");
  const { pay, txnId } = first;
  return db.$transaction(async (tx) => {
    // One refund at a time per payment, so two quick taps can't both go through.
    await tx.$executeRaw`select pg_advisory_xact_lock(hashtext(${"ryze-refund:" + txnId}))`;
    const { left, refunded } = (await refundableLeft(paymentId))!;
    const amt = amount == null ? left : r2(amount);
    if (!(left > 0)) throw new Error("This payment has already been refunded in full.");
    if (!(amt >= 0.01) || amt > left + 0.004) throw new Error(`Enter an amount between $0.01 and $${left.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}.`);
    const whole = refunded === 0 && amt >= left - 0.004;
    const res = await patriot<ReverseRes>("POST", "/transactions/reversal", {
      reference_number: Number(txnId),
      ...(whole ? {} : { amount: amt }), // no amount = the whole charge back, card fee included
      transaction_details: { description: `Refund · Invoice #${pay.invoice.number}: ${reason}`.slice(0, 255), clerk: userName.slice(0, 64) },
    });
    if (!(/^approved$/i.test(res.status ?? "") || res.status_code === "A"))
      throw new Error(`The card gateway didn't refund it: ${res.error_message || res.error_details || res.status || "no answer"}. Nothing was changed.`);
    // A refund is a new gateway transaction: claim it so the 5-minute check doesn't count it again.
    if (res.reference_number && String(res.reference_number) !== txnId)
      await db.onlinePayment.create({ data: { id: P + res.reference_number, invoiceId: pay.invoiceId, amount: -amt } }).catch(() => {});
    const kind = /void/i.test(res.type ?? "") ? "voided" : /adjust/i.test(res.type ?? "") ? "reduced (not settled yet)" : "refunded";
    await recordRefund(`Patriot ${txnId}`, r2(refunded + amt), `RyzeOS by ${userName} (${kind === "refunded" ? "" : kind + ", "}reason: ${reason.slice(0, 300)})`);
    return { amount: amt, kind, number: pay.invoice.number };
  }, { timeout: 25_000, maxWait: 10_000 });
}

/** Voids and refunds from the last 3 days of gateway transactions, for payments RyzeOS recorded. Run by the webhook and every 5 minutes. */
export async function syncPatriot() {
  if (!(await patriotReady())) return { skipped: "not set up or switched off" };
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
