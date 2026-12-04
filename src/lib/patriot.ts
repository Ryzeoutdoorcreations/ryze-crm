/**
 * Online card payments through the Patriot Payments gateway (David, 2026-12-04: Ryze's processor; Hyfin was only a
 * dashboard on top of it, and Stripe was too expensive). API v2 docs: the gateway's "API v2" page.
 *
 * "Pay online" makes a one-time pay link on the gateway's own Payment Page, pre-filled with the amount owed now, and
 * sends the customer there. Card numbers never touch RyzeOS. After paying, the gateway sends them back to our page with
 * ?key=<link key>; RyzeOS then asks the gateway (GET /transactions?key=…) what was actually paid before recording it.
 * The same check runs whenever the customer's page loads, when the gateway's webhook pings us, and every 5 minutes.
 * Voids and refunds done in the gateway come off the invoice the same way.
 *
 * Env: PATRIOT_SOURCE_KEY + PATRIOT_PIN (Control Panel > Source Management, Basic auth), PATRIOT_PAGE_SLUG (the payment
 * page), optional PATRIOT_SANDBOX=1 for the sandbox, PATRIOT_BASE_URL only for local tests.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { db } from "./db";
import { loadInvoice } from "./invoice-view";
import { recordOnline, recordRefund } from "./online-record";

const env = (k: string) => process.env[k]?.trim() ?? "";
const base = () => env("PATRIOT_BASE_URL").replace(/\/+$/, "")
  || (env("PATRIOT_SANDBOX") === "1" ? "https://api.sandbox.patriotssecure.com/api/v2" : "https://api.patriotssecure.com/api/v2");
const slug = () => env("PATRIOT_PAGE_SLUG").replace(/^.*\//, "");
const r2 = (v: number) => Math.round(v * 100) / 100;
const P = "patriot:";

export const patriotReady = () => !!(env("PATRIOT_SOURCE_KEY") && slug());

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
      : res.status === 404 && path.startsWith("/payment-pages") ? `Patriot gateway: no payment page "${slug()}". Check PATRIOT_PAGE_SLUG in Netlify (${why}).`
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
  const keys = { PATRIOT_SOURCE_KEY: !!env("PATRIOT_SOURCE_KEY"), PATRIOT_PIN: !!env("PATRIOT_PIN"), PATRIOT_PAGE_SLUG: !!slug() };
  const sandbox = env("PATRIOT_SANDBOX") === "1";
  if (!patriotReady()) return { keys, sandbox, ok: null as boolean | null, error: null as string | null };
  try { await patriot("GET", "/transactions?limit=1"); return { keys, sandbox, ok: true, error: null }; }
  catch (e) { return { keys, sandbox, ok: false, error: (e as Error).message }; }
}

/** A pre-filled payment page field. */
const field = (value: string | number) => ({ value });

/**
 * Makes (or reuses) a one-time pay link for what the customer owes right now and returns it. `back` is our page to
 * come back to; `site` our own address.
 */
export async function startPatriotPay(invoiceId: string, amount: number, label: string, site: string, back: string) {
  const inv = await loadInvoice({ id: invoiceId });
  if (!inv || !(amount > 0)) throw new Error("There's nothing to pay online on this invoice right now.");
  await syncPatriotInvoice(invoiceId); // anything paid since the page loaded, so nobody pays twice
  const open = await db.onlinePayLink.findMany({ where: { invoiceId, doneAt: null, id: { startsWith: P } }, orderBy: { createdAt: "desc" } });
  const same = open.find((l) => Number(l.amount) === r2(amount) && l.label === label && Date.now() - +l.createdAt < 24 * 3600e3);
  if (same) return same.url;
  // The amount owed changed: older one-time links stay usable at the gateway, so the next check still records them if paid.
  const c = inv.customer;
  const [first, ...rest] = (c.displayName ?? "").trim().split(/\s+/);
  const what = `${label} · Invoice #${inv.number}${inv.subject ? `: ${inv.subject}` : ""}`.slice(0, 250);
  const res = await patriot<{ payment_link?: string; key?: string; messages?: string[] }>("POST", `/payment-pages/generate-pay-link/${encodeURIComponent(slug())}`, {
    general_fields: { invoice: field(String(inv.number)), amount: field(r2(amount).toFixed(2)), description: field(what),
      ...(c.email ? { email: field(c.email) } : {}) },
    billing_fields: { first_name: field(first || c.displayName), ...(rest.length ? { last_name: field(rest.join(" ")) } : {}) },
    one_time_use: true,
    redirect_url: `${site}${back}`,
  });
  if (!res.payment_link || !res.key) throw new Error(`Patriot gateway didn't send back a pay link${res.messages?.length ? `: ${res.messages.join(" ")}` : ""}. Please contact our office to pay.`);
  await db.onlinePayLink.create({ data: { id: P + res.key, invoiceId, amount: r2(amount), label, url: res.payment_link } });
  await db.activity.create({ data: { type: "payment_link", body: `Customer started an online payment of $${amount.toFixed(2)} on invoice #${inv.number}`, customerId: inv.customerId, jobId: inv.jobId } });
  return res.payment_link;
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

/** Records what was paid through one pay link (found by its key). */
async function syncLink(linkId: string, invoiceId: string, linkAmount: number) {
  const key = linkId.slice(P.length);
  const found = txns(await patriot<Txn[]>("GET", `/transactions?key=${encodeURIComponent(key)}&limit=100`));
  let recorded = 0;
  for (const t of found) {
    if (isCredit(t) || !GOOD.has(t.status_details?.status ?? "")) continue;
    // What the customer owes is the link amount; a card surcharge the gateway adds on top isn't ours to count.
    const amount = r2(Math.min((t.amount_details?.amount ?? 0) - (t.amount_details?.surcharge ?? 0) - (t.amount_details?.tip ?? 0), linkAmount));
    if (!(amount > 0)) continue;
    const id = P + t.id;
    const r = await recordOnline({ invoiceId, amount, method: "card", reference: `Patriot ${t.id}`,
      receivedAt: t.created_at ? new Date(t.created_at) : new Date(),
      claim: async () => {
        try { await db.onlinePayment.create({ data: { id, invoiceId, amount } }); return true; }
        catch (e) { if ((e as { code?: string }).code === "P2002") return false; throw e; }
      } });
    recorded += (r as { recorded?: number }).recorded ?? 0;
  }
  if (found.some((t) => !isCredit(t) && GOOD.has(t.status_details?.status ?? "")))
    await db.onlinePayLink.update({ where: { id: linkId }, data: { doneAt: new Date() } });
  return recorded;
}

/**
 * Checks a RyzeOS invoice's open pay links (when its page loads, or the customer comes back with ?key=). Returns what was
 * newly recorded, for the thank-you banner. Never throws: the page must still load.
 */
export async function syncPatriotInvoice(invoiceId: string) {
  if (!patriotReady()) return null;
  try {
    const open = await db.onlinePayLink.findMany({ where: { invoiceId, doneAt: null, id: { startsWith: P }, createdAt: { gte: new Date(Date.now() - 30 * 864e5) } } });
    let amount = 0;
    for (const l of open) amount += await syncLink(l.id, invoiceId, Number(l.amount));
    return amount > 0 ? { paid: true, processing: false, amount: r2(amount) } : null;
  } catch (e) { console.error("Patriot check failed", e); return null; }
}

/**
 * Everything: open pay links from the last 30 days, then the last 3 days of gateway transactions for voids and refunds
 * of payments RyzeOS recorded. Run by the webhook and every 5 minutes.
 */
export async function syncPatriot() {
  if (!patriotReady()) return { skipped: "not set up" };
  const open = await db.onlinePayLink.findMany({ where: { doneAt: null, id: { startsWith: P }, createdAt: { gte: new Date(Date.now() - 30 * 864e5) } } });
  let recorded = 0, refunded = 0;
  for (const l of open) {
    try { recorded += await syncLink(l.id, l.invoiceId, Number(l.amount)); }
    catch (e) { console.error("Patriot link check failed", l.id, e); }
  }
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
  return { checked: open.length, recorded: r2(recorded), refunded: r2(refunded) };
}
