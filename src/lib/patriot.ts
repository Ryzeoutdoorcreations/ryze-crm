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
import { payableChosen, payableNow } from "./stripe";
import { recordOnline, recordRefund } from "./online-record";
import { SAVE_CARD_NOTICE } from "./save-card-notice";
import { integrationOn, switchedOffMessage } from "./integration-switch";
import { explainDecline, rawDecline } from "./card-declines";
import { notify } from "./notifications";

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

class PatriotError extends Error { constructor(message: string, public status: number, public body: Record<string, unknown> = {}) { super(message); } }

async function patriot<T = Record<string, unknown>>(method: "GET" | "POST" | "DELETE", path: string, body?: unknown): Promise<T> {
  if (patriotKeysSet() && !(await integrationOn("patriot"))) throw new Error(switchedOffMessage("patriot"));
  if (!patriotKeysSet()) throw new Error("Online card payments aren't set up yet. Please contact our office to pay.");
  const auth = Buffer.from(`${env("PATRIOT_SOURCE_KEY")}:${env("PATRIOT_PIN")}`).toString("base64");
  const res = await fetch(`${base()}${path}`, { method, cache: "no-store",
    headers: { Authorization: `Basic ${auth}`, "User-Agent": "RyzeOS/1.0 (Ryze Outdoor Creations CRM)", Accept: "application/json",
      ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined });
  const json = (res.status === 204 ? {} : await res.json().catch(() => ({}))) as { messages?: unknown; error?: unknown; message?: string; error_message?: string };
  if (!res.ok) {
    const why = [json.messages, json.error, json.message, json.error_message].flat().filter(Boolean).map((m) => typeof m === "string" ? m : JSON.stringify(m)).join(" ") || res.statusText;
    const step = `${method} ${path.split("?")[0].replace(/\/\d+$/, "/…")}`;
    throw new PatriotError(res.status === 401 ? `Patriot gateway: the source key or PIN in Netlify was refused (${why}).`
      : res.status === 403 ? `Patriot gateway refused ${step}: the source key doesn't have permission for it (${why}).`
      : `Patriot gateway (${step}): ${why}`, res.status, json as Record<string, unknown>);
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

type ChargeRes = { status?: string; status_code?: string; error_message?: string; error_code?: string; error_details?: string; reference_number?: number;
  auth_amount?: number; transaction?: Txn; card_type?: string; last_4?: string; card_ref?: string;
  avs_result?: string; avs_result_code?: string; cvv2_result?: string; cvv2_result_code?: string };

/** A problem to show the customer as is (declined card, nothing owed). */
export class PayDeclined extends Error {}

type Owed = Awaited<ReturnType<typeof payableNow>>;

/** The customer's newest card on file, if any (RyzeOS record; the gateway wallet may hold more, see cardsOnFile). */
export const savedCardFor = (customerId: string) =>
  db.savedCard.findFirst({ where: { customerId, removedAt: null }, orderBy: { createdAt: "desc" } });

// ── Customers and wallets in the gateway (Tricera rep, 2026-12-07) ─────────────────────────────────────────────────────
// Every customer who pays by card gets a matching customer record in the gateway (customer_number = our customer id), their
// charges are linked to it, and saved cards go in that customer's wallet as payment methods ("pm-<id>"). The gateway then
// works as a backup source of truth: customers, their cards and each card's history, all in one place.

type GwCustomer = { id: number; customer_number?: string | null };
export type GwPaymentMethod = { id: number; customer_id?: number; created_at?: string; name?: string; avs_zip?: string; expiry_month?: number; expiry_year?: number;
  is_default?: boolean; payment_method_type?: string; card_type?: string; last4?: string };
const list = <T,>(r: T[] | { data?: T[] }) => (Array.isArray(r) ? r : r.data ?? []);
/** "(480) 431-6497" → "480-431-6497": the gateway refuses brackets with dashes. */
const gwPhone = (p?: string | null) => {
  const d = (p ?? "").replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  return d.length === 10 ? `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}` : d ? d.slice(0, 50) : undefined;
};

/**
 * The customer's id in the gateway, making the gateway customer the first time (or finding one made earlier with our id as
 * customer_number). Returns null if the gateway can't be reached: a payment never fails just because of this.
 */
export async function gatewayCustomerId(customerId: string): Promise<number | null> {
  const known = await db.customer.findUnique({ where: { id: customerId }, select: { gatewayCustomerId: true } });
  if (known?.gatewayCustomerId) return known.gatewayCustomerId;
  try {
    return await db.$transaction(async (tx) => {
      await tx.$executeRaw`select pg_advisory_xact_lock(hashtext(${"ryze-gwcust:" + customerId}))`; // two tabs paying at once make one customer
      const c = await tx.customer.findUnique({ where: { id: customerId } });
      if (!c) return null;
      if (c.gatewayCustomerId) return c.gatewayCustomerId;
      const found = list(await patriot<GwCustomer[]>("GET", `/customers?customer_number=${encodeURIComponent(c.id)}&limit=1`))
        .find((g) => g.customer_number === c.id);
      const addr = { first_name: c.firstName || undefined, last_name: c.lastName || undefined, street: c.billingStreet1 || undefined, street2: c.billingStreet2 || undefined,
        city: c.billingCity || undefined, state: c.billingState || undefined, zip: c.billingZip || undefined, country: c.billingStreet1 ? "US" : undefined, phone: gwPhone(c.phone) };
      const made = found ?? await patriot<GwCustomer>("POST", "/customers", {
        identifier: (c.companyName || c.displayName).slice(0, 255), customer_number: c.id,
        first_name: c.firstName || undefined, last_name: c.lastName || undefined, email: c.email || undefined, phone: gwPhone(c.phone),
        billing_info: addr, note: "RyzeOS customer (customer_number is the RyzeOS customer id)",
      });
      if (!made?.id) return null;
      await tx.customer.update({ where: { id: c.id }, data: { gatewayCustomerId: made.id } });
      return made.id;
    }, { timeout: 20_000, maxWait: 10_000 });
  } catch (e) {
    console.error("Gateway customer step failed", customerId, e);
    return null;
  }
}

/** The cards in the customer's gateway wallet (newest first). Null if the gateway couldn't be asked. */
export async function walletCards(gwId: number): Promise<GwPaymentMethod[] | null> {
  try {
    const all = list(await patriot<GwPaymentMethod[]>("GET", `/customers/${gwId}/payment-methods?type=card`));
    return all.sort((a, b) => String(b.created_at ?? "").localeCompare(String(a.created_at ?? "")));
  } catch (e) { console.error("Wallet list failed", gwId, e); return null; }
}

/**
 * Puts a card into the customer's gateway wallet: from the approved transaction ("ref-<id>") right after a payment, or from
 * an older saved-card token ("tkn-<ref>"). If the card is already in the wallet (409) we use that one. Returns its id.
 */
async function addToWallet(gwId: number, from: { txnId?: number | string; cardRef?: string }, card: { expMonth: number; expYear: number; name?: string; zip?: string; last4?: string | null }) {
  const body = (source: string) => ({ source, expiry_month: card.expMonth, expiry_year: card.expYear, name: card.name?.slice(0, 255) || undefined,
    avs_zip: card.zip?.slice(0, 50) || undefined, is_default: true });
  const sources = [from.txnId ? `ref-${from.txnId}` : "", from.cardRef ? `tkn-${from.cardRef}` : ""].filter(Boolean);
  let last: unknown = null;
  for (const source of sources) {
    try { return (await patriot<GwPaymentMethod>("POST", `/customers/${gwId}/payment-methods`, body(source))).id ?? null; }
    catch (e) {
      last = e;
      if (e instanceof PatriotError && e.status === 409) {
        const same = (await walletCards(gwId))?.find((m) => (!card.last4 || m.last4 === card.last4) && m.expiry_month === card.expMonth && m.expiry_year === card.expYear);
        if (same) return same.id;
      }
      if (!(e instanceof PatriotError) || e.status >= 500) break; // no answer: don't try the other way blind
    }
  }
  throw last ?? new Error("No card to add");
}

// ── Declines: keep the processor's own code and reason ──────────────────────────────────────────────────────────────────

const DECLINE_ALERT_ROLES = ["owner", "general_manager", "office"];

/** Saves what the gateway said about a failed charge, notes it on the customer and alerts the rep + office on serious ones. */
async function recordDecline(inv: { id: string; number: number; customerId: string; jobId: string | null }, amount: number, who: string, r: ChargeRes) {
  const raw = { status: r.status ?? null, statusCode: r.status_code ?? null, code: r.error_code ?? null, message: r.error_message ?? null, details: r.error_details ?? null,
    avs: r.avs_result_code || r.avs_result || null, cvv: r.cvv2_result_code || r.cvv2_result || null };
  const help = explainDecline(raw);
  const said = rawDecline(raw);
  const cut = (v: string | null, n = 300) => v?.slice(0, n) ?? null;
  await db.cardDecline.create({ data: { customerId: inv.customerId, invoiceId: inv.id, amount: r2(amount), status: cut(raw.status, 40), statusCode: cut(raw.statusCode, 10),
    code: cut(raw.code, 40), message: cut(raw.message), details: cut(raw.details, 500), avs: cut(raw.avs, 60), cvv: cut(raw.cvv, 60), kind: help.kind, serious: help.serious, who: who.slice(0, 120) } })
    .catch((e) => console.error("Decline save failed", e));
  await db.activity.create({ data: { type: "payment_problem", body: `${help.serious ? "⚠️ " : ""}Card declined on invoice #${inv.number} ($${amount.toFixed(2)}, ${who}). Processor said: ${said}. ${help.title}: ${help.todo}`, customerId: inv.customerId, jobId: inv.jobId } });
  if (help.serious) {
    const [cust, office] = await Promise.all([
      db.customer.findUnique({ where: { id: inv.customerId }, select: { displayName: true, assignedToId: true } }),
      db.user.findMany({ where: { active: true, deletedAt: null, role: { key: { in: DECLINE_ALERT_ROLES } } }, select: { id: true } }),
    ]);
    await notify([cust?.assignedToId ?? "", ...office.map((u) => u.id)], "payment", {
      title: `⚠️ ${help.title}: ${cust?.displayName ?? "customer"}`,
      body: `Invoice #${inv.number}, $${amount.toFixed(2)}. Processor said: ${said}. ${help.todo}`,
      url: `/invoices/${inv.id}`,
    }, { alert: "card_declined", own: [cust?.assignedToId] }).catch((e) => console.error("Decline alert failed", e));
  }
  return help;
}

/** A gateway error answer that is really a decline (it carries the processor's code/reason). */
const declineIn = (e: unknown): ChargeRes | null => {
  if (!(e instanceof PatriotError) || e.status >= 500 || e.status === 401 || e.status === 403) return null;
  const b = e.body as ChargeRes;
  return b.error_code || b.error_message || b.status_code ? b : null;
};

/** One charge for what's owed now on the invoice, from `source`, recorded on the invoice. One at a time per invoice. */
async function charge(invoiceId: string, source: Record<string, unknown>, opts: { customer: boolean; saveCard?: boolean; who: string; gwId?: number | null; want?: number | null },
  after?: (inv: NonNullable<Owed["inv"]>, res: ChargeRes) => Promise<void>) {
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`select pg_advisory_xact_lock(hashtext(${"ryze-pay:" + invoiceId}))`;
    // A rep/office can pick a different amount (David 2026-12-16); it's checked again here against what's left right now.
    const { inv, amount, label } = opts.want != null
      ? await payableChosen(invoiceId, opts.want).catch((e) => { throw new PayDeclined((e as Error).message); })
      : await payableNow(invoiceId);
    if (!inv || !(amount > 0)) throw new PayDeclined("There's nothing left to pay online on this invoice. Thank you!");
    const c = inv.customer;
    let res: ChargeRes;
    try {
      res = await patriot<ChargeRes>("POST", "/transactions/charge", {
        amount: r2(amount),
        ...source,
        transaction_details: { invoice_number: String(inv.number), description: `${label} · Invoice #${inv.number}${inv.subject ? `: ${inv.subject}` : ""}`.slice(0, 255) },
        // Linked to the customer's gateway record when we have one, so it shows in their history there too.
        customer: { email: c.email || undefined, send_receipt: false, identifier: c.displayName?.slice(0, 255), ...(opts.gwId ? { customer_id: opts.gwId } : {}) },
        // A card on file charged by the office is merchant-initiated; the customer was told it would be saved when they paid.
        transaction_flags: { is_customer_initiated: opts.customer, cardholder_present: false, card_present: false },
        ...(opts.saveCard ? { save_card: true } : {}),
        ignore_duplicates: false,
      });
    } catch (e) {
      const d = declineIn(e);
      if (!d) throw e;
      res = { ...d, status: d.status ?? "Error" };
    }
    const t = res.transaction;
    const id = t?.id ?? res.reference_number;
    const ok = /^approved$/i.test(res.status ?? "") || res.status_code === "A";
    if (!ok || !id) {
      const help = await recordDecline(inv, amount, opts.who, res);
      throw new PayDeclined(opts.customer ? `Your card wasn't charged. ${help.customer}`
        : `The card wasn't charged. Processor said: ${rawDecline({ code: res.error_code, message: res.error_message, details: res.error_details, status: res.status })}. ${help.title}: ${help.todo}`);
    }
    // The amount owed is what we asked for; a card surcharge the gateway adds on top isn't ours to count.
    const charged = t?.amount_details?.amount ?? res.auth_amount ?? amount;
    const paid = r2(Math.min(amount, charged - (t?.amount_details?.surcharge ?? 0) - (t?.amount_details?.tip ?? 0))) || r2(amount);
    await recordOnline({ invoiceId, amount: paid, method: "card", reference: `Patriot ${id}`, receivedAt: new Date(),
      claim: async () => {
        try { await db.onlinePayment.create({ data: { id: P + id, invoiceId, amount: paid } }); return true; }
        catch (e) { if ((e as { code?: string }).code === "P2002") return false; throw e; }
      } });
    if (after) await after(inv, { ...res, reference_number: Number(id) }).catch((e) => console.error("After-charge step failed", e));
    return { amount: paid, label, number: inv.number };
  }, { timeout: 25_000, maxWait: 10_000 });
}

/**
 * Charges the card box's one-time nonce for what the customer owes right now on the invoice and records it. The amount
 * always comes from RyzeOS, never from the browser. The gateway always keeps the card too: it goes in the customer's
 * gateway wallet and is stored as their card on file (they were shown SAVE_CARD_NOTICE by the Pay button).
 */
export async function chargePatriot(invoiceId: string, p: { nonce: string; expiryMonth: number; expiryYear: number; zip?: string; name: string;
  ip?: string; want?: number | null }) {
  // The card box's one-time nonce (good for 15 minutes); the gateway wants it as "nonce-…", 26 characters at most.
  if (!/^[A-Za-z0-9]{4,20}$/.test(p.nonce) || !(p.expiryMonth >= 1 && p.expiryMonth <= 12) || !(p.expiryYear >= 2020))
    throw new PayDeclined("The card details didn't come through. Please enter them again.");
  const [first, ...rest] = p.name.trim().split(/\s+/);
  const owner = await db.invoice.findUnique({ where: { id: invoiceId }, select: { customerId: true } });
  const gwId = owner ? await gatewayCustomerId(owner.customerId) : null;
  return charge(invoiceId, {
    source: `nonce-${p.nonce}`,
    expiry_month: Math.trunc(p.expiryMonth),
    expiry_year: Math.trunc(p.expiryYear),
    avs_zip: p.zip?.slice(0, 50) || undefined,
    name: p.name.slice(0, 255) || undefined,
    billing_info: { first_name: first || undefined, last_name: rest.join(" ") || undefined, zip: p.zip || undefined },
  }, { customer: true, saveCard: true, who: "customer online", gwId, want: p.want }, async (inv, res) => {
    const ref = res.card_ref && /^[A-Za-z0-9]{1,22}$/.test(res.card_ref) ? res.card_ref : null;
    const exp = { expMonth: Math.trunc(p.expiryMonth), expYear: Math.trunc(p.expiryYear) };
    let pmId: number | null = null, walletError: string | null = null;
    if (gwId) {
      try { pmId = await addToWallet(gwId, { txnId: res.reference_number, cardRef: ref ?? undefined }, { ...exp, name: p.name, zip: p.zip, last4: res.last_4 }); }
      catch (e) { walletError = (e as Error).message.slice(0, 300); }
    }
    if (!ref && !pmId) {
      await db.activity.create({ data: { type: "payment_problem", body: `The customer paid invoice #${inv.number} online, but the card gateway didn't send back a saved card, so there's no card on file from this payment.`, customerId: inv.customerId, jobId: inv.jobId } });
      return;
    }
    // The same card paid again: keep one record of it. A different card is added next to the others (a wallet can hold several).
    const same = await db.savedCard.findFirst({ where: { customerId: inv.customerId, removedAt: null, OR: [
      ...(pmId ? [{ paymentMethodId: pmId }] : []), { last4: res.last_4 || "????", ...exp } ] } });
    if (same) await db.savedCard.update({ where: { id: same.id }, data: { cardRef: ref ?? same.cardRef, paymentMethodId: pmId ?? same.paymentMethodId, invoiceId: inv.id,
      consent: SAVE_CARD_NOTICE, consentName: p.name.slice(0, 255), consentIp: p.ip?.slice(0, 100) || null, walletTriedAt: new Date(), walletError } });
    else await db.savedCard.create({ data: { customerId: inv.customerId, invoiceId: inv.id, cardRef: ref ?? `pm${pmId}`, paymentMethodId: pmId, brand: res.card_type || null, last4: res.last_4 || null,
      ...exp, consent: SAVE_CARD_NOTICE, consentName: p.name.slice(0, 255), consentIp: p.ip?.slice(0, 100) || null, walletTriedAt: new Date(), walletError } });
    if (!same) await db.activity.create({ data: { type: "card_saved", body: `Card on file saved: ${res.card_type ?? "card"} ending ${res.last_4 ?? "?"} from the online payment on invoice #${inv.number}${pmId ? " (in the customer's wallet in the card gateway)" : ""}. Customer was shown: "${SAVE_CARD_NOTICE}"`, customerId: inv.customerId, jobId: inv.jobId } });
  });
}

/** One card the office can charge: RyzeOS's saved card and/or the matching card in the gateway wallet. */
export type CardOnFile = { key: string; brand: string | null; last4: string | null; expMonth: number | null; expYear: number | null; name: string | null;
  savedAt: Date | null; savedBy: string | null; notice: string | null; inWallet: boolean; isDefault: boolean };

/**
 * Every card the office can charge for this customer: the cards in their gateway wallet (Tricera rep: "get all payment
 * methods available when we're ready to bill"), plus any RyzeOS saved card not linked to the wallet yet. Keys: "pm:<id>" or "card:<id>".
 */
export async function cardsOnFile(customerId: string): Promise<{ cards: CardOnFile[]; walletOk: boolean }> {
  const [saved, cust] = await Promise.all([
    db.savedCard.findMany({ where: { customerId, removedAt: null }, orderBy: { createdAt: "desc" } }),
    db.customer.findUnique({ where: { id: customerId }, select: { gatewayCustomerId: true } }),
  ]);
  const wallet = cust?.gatewayCustomerId ? await walletCards(cust.gatewayCustomerId) : [];
  const byPm = new Map(saved.filter((s) => s.paymentMethodId).map((s) => [s.paymentMethodId!, s]));
  const cards: CardOnFile[] = (wallet ?? []).map((m) => {
    const s = byPm.get(m.id);
    return { key: `pm:${m.id}`, brand: m.card_type ?? s?.brand ?? null, last4: m.last4 ?? s?.last4 ?? null, expMonth: m.expiry_month ?? s?.expMonth ?? null,
      expYear: m.expiry_year ?? s?.expYear ?? null, name: m.name || s?.consentName || null, savedAt: s?.createdAt ?? (m.created_at ? new Date(m.created_at) : null),
      savedBy: s?.consentName ?? null, notice: s?.consent ?? null, inWallet: true, isDefault: !!m.is_default };
  });
  // Not in the wallet yet (or the gateway couldn't be asked just now): show RyzeOS's own record. A wallet card removed in the
  // gateway dashboard stops showing here too.
  for (const s of saved) if (!s.paymentMethodId || wallet === null)
    cards.push({ key: `card:${s.id}`, brand: s.brand, last4: s.last4, expMonth: s.expMonth, expYear: s.expYear, name: s.consentName, savedAt: s.createdAt,
      savedBy: s.consentName, notice: s.consent, inWallet: false, isDefault: false });
  return { cards, walletOk: wallet !== null };
}

/** The office charges one of the customer's cards on file for what's owed now on the invoice. `key` from cardsOnFile. */
export async function chargeSavedCard(invoiceId: string, key: string, userName: string, want?: number | null) {
  const inv = await db.invoice.findUnique({ where: { id: invoiceId }, select: { customerId: true, number: true, jobId: true } });
  if (!inv) throw new PayDeclined("That invoice isn't there anymore.");
  const gwId = await gatewayCustomerId(inv.customerId);
  const [kind, id] = key.split(":");
  let source: Record<string, unknown>, label: string;
  if (kind === "pm") {
    // Only a card that's really in this customer's wallet right now.
    const m = gwId ? (await walletCards(gwId))?.find((w) => String(w.id) === id) : null;
    if (!m) throw new PayDeclined("That card isn't in this customer's wallet in the card gateway anymore. Refresh the page.");
    source = { source: `pm-${m.id}` };
    label = `${m.card_type ?? "card"} ending ${m.last4 ?? "?"}`;
  } else {
    const card = await db.savedCard.findUnique({ where: { id } });
    if (!card || card.removedAt || card.customerId !== inv.customerId) throw new PayDeclined("That saved card isn't on file for this customer anymore.");
    source = card.paymentMethodId ? { source: `pm-${card.paymentMethodId}` } : { source: `tkn-${card.cardRef}`, expiry_month: card.expMonth, expiry_year: card.expYear, name: card.consentName };
    label = `${card.brand ?? "card"} ending ${card.last4 ?? "?"}`;
  }
  const r = await charge(invoiceId, source, { customer: false, who: `card on file (${label}), by ${userName}`, gwId, want });
  await db.activity.create({ data: { type: "card_on_file_charged", body: `${userName} charged the card on file (${label}) $${r.amount.toFixed(2)} for invoice #${inv.number}`, customerId: inv.customerId, jobId: inv.jobId } });
  return r;
}

/**
 * Stops using a card on file (the customer asked, or it's expired): marked removed in RyzeOS and taken out of the
 * customer's gateway wallet. `key` from cardsOnFile.
 */
export async function removeSavedCard(customerId: string, key: string, userId: string, userName: string) {
  const [kind, id] = key.split(":");
  const card = kind === "card" ? await db.savedCard.findFirst({ where: { id, customerId } })
    : await db.savedCard.findFirst({ where: { customerId, paymentMethodId: Number(id) || -1, removedAt: null } });
  const pmId = kind === "pm" ? Number(id) : card?.paymentMethodId ?? null;
  let label = card ? `${card.brand ?? "card"} ending ${card.last4 ?? "?"}` : "card";
  if (pmId) {
    const gwId = (await db.customer.findUnique({ where: { id: customerId }, select: { gatewayCustomerId: true } }))?.gatewayCustomerId;
    const m = gwId ? (await walletCards(gwId))?.find((w) => w.id === pmId) : null;
    if (kind === "pm" && gwId && !m) throw new Error("That card isn't in this customer's wallet anymore. Refresh the page.");
    if (m) {
      label = `${m.card_type ?? "card"} ending ${m.last4 ?? "?"}`;
      try { await patriot("DELETE", `/payment-methods/${pmId}`); }
      catch (e) { if (!(e instanceof PatriotError && e.status === 404)) throw new Error(`The card gateway didn't remove it: ${(e as Error).message}`); }
    }
  }
  if (card && !card.removedAt) await db.savedCard.update({ where: { id: card.id }, data: { removedAt: new Date(), removedById: userId } });
  await db.activity.create({ data: { type: "card_removed", body: `${userName} removed the card on file (${label})${pmId ? " from RyzeOS and the customer's wallet in the card gateway" : ""}`, customerId } });
}

/**
 * Older saved cards (before wallets, 2026-12-04 to 12-07): make the gateway customer and put the card in their wallet.
 * A few per run from the 5-minute check; a card that fails is tried again a day later.
 */
export async function linkSavedCardsToWallets(max = 10) {
  const due = await db.savedCard.findMany({ where: { removedAt: null, paymentMethodId: null, OR: [{ walletTriedAt: null }, { walletTriedAt: { lt: new Date(Date.now() - 864e5) } }] },
    orderBy: { createdAt: "asc" }, take: max });
  let linked = 0;
  for (const s of due) {
    let pmId: number | null = null, err: string | null = null;
    try {
      const gwId = await gatewayCustomerId(s.customerId);
      if (!gwId) err = "Couldn't make the customer in the card gateway";
      else pmId = await addToWallet(gwId, { cardRef: s.cardRef.startsWith("pm") ? undefined : s.cardRef }, { expMonth: s.expMonth, expYear: s.expYear, name: s.consentName, last4: s.last4 });
    } catch (e) { err = (e as Error).message.slice(0, 300); }
    await db.savedCard.update({ where: { id: s.id }, data: { paymentMethodId: pmId, walletTriedAt: new Date(), walletError: err } });
    if (pmId) linked++;
  }
  return { tried: due.length, linked };
}

type ReverseRes = { status?: string; status_code?: string; error_code?: string; error_message?: string; error_details?: string; type?: string; reference_number?: number };

/** A reversal / void / refund call that hands back the gateway's error fields instead of throwing, so we can show them. */
async function reverseCall(path: string, body: Record<string, unknown>): Promise<ReverseRes> {
  return patriot<ReverseRes>("POST", path, body).catch((e) => {
    const d = e instanceof PatriotError ? e.body as ReverseRes : null;
    if (d && (d.error_code || d.error_message)) return { ...d, status: d.status ?? "Error" };
    if (e instanceof PatriotError && e.status === 403) return { status: "Error", error_code: "403", error_message: e.message };
    throw e;
  });
}

/** Gateway error 00080 "Transaction type not allowed from this source" (or a 403): the source key lacks a permission. */
export const notAllowed = (r: { status?: string; error_code?: string | number; error_message?: string }) =>
  !(/^approved$/i.test(r.status ?? "")) && (/^0*(80|403)$/.test(String(r.error_code ?? "")) || /not allowed from this source|doesn't have permission/i.test(r.error_message ?? ""));

/** What to tick in Tricera when the source key isn't allowed to give money back. */
export function permissionHelp(need: "Void" | "Refund" | "Adjust" | null) {
  const steps = "Owner fix (2 minutes): log in to tricerasecure.com > Control Panel > Source Management > open the source key RyzeOS uses (not the Tokenization one) > Edit > under Permissions tick Void, Refund and Adjust > Save. Then tap Refund again.";
  const what = need === "Void" ? "This charge hasn't settled yet (same day), so it has to be voided, and the card gateway key RyzeOS uses isn't allowed to void."
    : need === "Refund" ? "This charge has already settled, so it has to be refunded, and the card gateway key RyzeOS uses isn't allowed to refund."
    : need === "Adjust" ? `This charge hasn't settled yet (same day), so taking back only part of it means lowering the charge ("Adjust"), and the card gateway key RyzeOS uses isn't allowed to do that. Or wait until tomorrow, after the batch closes, and it will go through as a normal refund.`
    : "The card gateway key RyzeOS uses isn't allowed to void or refund.";
  return `The card gateway said no (00080 · Transaction type not allowed from this source). ${what} Nothing was changed. ${steps}`;
}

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
export async function refundCardPayment(paymentId: string, amount: number | null, reason: string, userName: string, item?: string | null) {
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
    const details = { description: `Refund · Invoice #${pay.invoice.number}${item ? ` · ${item}` : ""}: ${reason}`.slice(0, 255), clerk: userName.slice(0, 64) };
    // The reversal picks void / adjust / refund by itself, but needs the Charge, Void AND Refund permissions on the source key.
    let res = await reverseCall("/transactions/reversal", {
      reference_number: Number(txnId),
      ...(whole ? {} : { amount: amt }), // no amount = the whole charge back, card fee included
      // A partial refund for one line on the invoice says which line (Tricera rep: itemized refunds tied to the item).
      transaction_details: details,
    });
    // 00080 "Transaction type not allowed from this source" = the source key is missing one of those permissions (David's
    // first live refund, 2026-12-09). Ask the gateway whether the charge has settled and call the one step that's needed,
    // so a key that has Void but not Refund (or the other way round) still works.
    let need: "Void" | "Refund" | "Adjust" | null = null;
    if (notAllowed(res)) {
      const t = await patriot<Txn & { settled_date?: string | null }>("GET", `/transactions/${Number(txnId)}`).catch(() => null);
      const settled = !!t && (!!t.settled_date || /settled/i.test(t.status_details?.status ?? ""));
      if (t && settled) {
        need = "Refund";
        res = { ...(await reverseCall("/transactions/refund", { reference_number: Number(txnId), ...(whole ? {} : { amount: amt }), transaction_details: details })), type: "Refund" };
      } else if (t && whole) {
        need = "Void";
        res = { ...(await reverseCall("/transactions/void", { reference_number: Number(txnId), transaction_details: details })), type: "Void" };
      } else need = t ? "Adjust" : null;
    }
    if (notAllowed(res)) throw new Error(permissionHelp(need));
    if (!(/^approved$/i.test(res.status ?? "") || res.status_code === "A"))
      throw new Error(`The card gateway didn't refund it: ${rawDecline({ code: res.error_code, message: res.error_message, details: res.error_details, status: res.status })}. Nothing was changed.`);
    // A refund is a new gateway transaction: claim it so the 5-minute check doesn't count it again.
    if (res.reference_number && String(res.reference_number) !== txnId)
      await db.onlinePayment.create({ data: { id: P + res.reference_number, invoiceId: pay.invoiceId, amount: -amt } }).catch(() => {});
    const kind = /void/i.test(res.type ?? "") ? "voided" : /adjust/i.test(res.type ?? "") ? "reduced (not settled yet)" : "refunded";
    await recordRefund(`Patriot ${txnId}`, r2(refunded + amt), `RyzeOS by ${userName} (${kind === "refunded" ? "" : kind + ", "}${item ? `for ${item.slice(0, 120)}, ` : ""}reason: ${reason.slice(0, 300)})`);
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
      else if (!isCredit(t) && t.id === Number(origId) && t.amount_details?.amount != null) {
        // Lowered before it settled (an "adjust" in the gateway dashboard): the charge itself got smaller, no new transaction.
        // Only when RyzeOS hasn't refunded any of it itself, so our own partial reversals aren't counted twice.
        const now = r2(t.amount_details.amount - (t.amount_details.surcharge ?? 0) - (t.amount_details.tip ?? 0));
        if (now < Number(orig.amount) - 0.009 && (await sofar(origId)) === 0) want = r2(Number(orig.amount) - Math.max(now, 0));
      }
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
  const wallets = await linkSavedCardsToWallets().catch((e) => { console.error("Wallet linking failed", e); return null; });
  return { checked: recent.length, refunded: r2(refunded), wallets };
}

/** For the thank-you banner when the customer comes back from our pay page (?paid=1): their card payment from the last 15 minutes. */
export async function justPaidOnline(invoiceId: string) {
  const p = await db.onlinePayment.findFirst({ where: { invoiceId, id: { startsWith: P }, amount: { gt: 0 }, createdAt: { gte: new Date(Date.now() - 15 * 60e3) } }, orderBy: { createdAt: "desc" } });
  return p ? { paid: true, processing: false, amount: Number(p.amount) } : null;
}
