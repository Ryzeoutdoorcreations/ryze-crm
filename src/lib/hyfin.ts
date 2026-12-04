/**
 * Online card payments through Hyfin (David, 2026-12-04: Ryze already processes cards with Hyfin; Stripe was too
 * expensive). The customer presses "Pay online" on their invoice (/i/<token>) or contract (/c/<token>); RyzeOS makes a
 * matching invoice in Hyfin for what's owed right now and sends them to Hyfin's own pay page (customerUrl).
 *
 * Hyfin's API docs don't say how webhooks are signed or what they contain, so RyzeOS never trusts a webhook body: a
 * webhook, the customer's page loading, and a check every 5 minutes all just ask Hyfin (with our token) what was paid.
 * Refunds and returned/voided payments done in Hyfin take the money back off the invoice the same way.
 *
 * API v4 (Hyfin developer docs, "4.0"): {HYFIN_BASE_URL}/api/v4/site/{HYFIN_SITE_ID}/…, header x-access-token.
 * Env: HYFIN_API_TOKEN, HYFIN_SITE_ID, HYFIN_BASE_URL (the host Hyfin issues; API access is turned on per site by Hyfin).
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { db } from "./db";
import { loadInvoice } from "./invoice-view";
import { recordOnline, recordRefund } from "./online-record";

const env = (k: string) => process.env[k]?.trim() ?? "";
const token = () => env("HYFIN_API_TOKEN");
const siteId = () => env("HYFIN_SITE_ID");
const base = () => { const b = env("HYFIN_BASE_URL").replace(/\/+$/, "").replace(/\/api\/v4$/, ""); return b && !/^https?:\/\//.test(b) ? `https://${b}` : b; };
const r2 = (v: number) => Math.round(v * 100) / 100;
const cents = (v: number) => Math.round(v * 100);

export const hyfinReady = () => !!(token() && siteId() && base());

class HyfinError extends Error { constructor(message: string, public status: number) { super(message); } }

async function hyfin<T = Record<string, unknown>>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  if (!hyfinReady()) throw new Error("Online card payments aren't set up yet. Please contact our office to pay.");
  const res = await fetch(`${base()}/api/v4/site/${encodeURIComponent(siteId())}${path}`, { method, cache: "no-store",
    headers: { "x-access-token": token(), Accept: "application/json", ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined });
  const json = await res.json().catch(() => ({})) as { success?: boolean; errors?: unknown; message?: string };
  if (!res.ok || json.success === false) {
    const why = typeof json.errors === "string" ? json.errors : json.errors ? JSON.stringify(json.errors) : json.message ?? res.statusText;
    const step = `${method} ${path.split("?")[0].replace(/\/[0-9a-f]{24}$/i, "/…")}`;
    throw new HyfinError(res.status === 403 ? `Hyfin refused ${step} (Forbidden): the API token isn't allowed to do this. Ask Hyfin to give the API user access to ${path.split("/")[1]}s (${why}).` : `Hyfin (${step}): ${why}`, res.status);
  }
  return json as T;
}

/** Webhook key (no setup needed: made from AUTH_SECRET), so only Hyfin, given our address, can poke the webhook. */
export const hyfinHookKey = () => createHmac("sha256", process.env.AUTH_SECRET ?? "").update("ryze-hyfin").digest("hex").slice(0, 32);
export function hyfinHookKeyOk(given: string | null) {
  if (!given || !process.env.AUTH_SECRET) return false;
  const a = Buffer.from(given), b = Buffer.from(hyfinHookKey());
  return a.length === b.length && timingSafeEqual(a, b);
}

/** For Settings > Integrations: are the keys there, and does Hyfin accept them? */
export async function hyfinStatus() {
  const keys = { HYFIN_API_TOKEN: !!token(), HYFIN_SITE_ID: !!siteId(), HYFIN_BASE_URL: !!base() };
  if (!hyfinReady()) return { keys, ok: null as boolean | null, error: null as string | null };
  try {
    await hyfin("GET", `/payments?updated_after=${encodeURIComponent(new Date(Date.now() - 60_000).toISOString())}`);
    return { keys, ok: true, error: null };
  } catch (e) { return { keys, ok: false, error: (e as Error).message }; }
}

/**
 * Makes (or reuses) a Hyfin invoice for what the customer owes right now and returns Hyfin's pay page for it.
 * `amount`/`label` come from payableNow. `site` is our own address, for the webhook.
 */
export async function startHyfinPay(invoiceId: string, amount: number, label: string, site: string) {
  const inv = await loadInvoice({ id: invoiceId });
  if (!inv || !(amount > 0)) throw new Error("There's nothing to pay online on this invoice right now.");
  // Pick up anything paid since the page loaded, so nobody is asked to pay twice.
  await syncHyfinInvoice(invoiceId);
  const open = await db.hyfinInvoice.findMany({ where: { invoiceId, doneAt: null }, orderBy: { createdAt: "desc" } });
  const same = open.find((h) => Number(h.amount) === r2(amount) && h.label === label);
  if (same) return same.url;
  // The amount owed changed (a partial payment, a change order): retire the old Hyfin invoices so they can't be paid too.
  for (const h of open) await retire(h.id, invoiceId).catch((e) => console.error("Hyfin: couldn't close old invoice", h.id, e));

  const c = inv.customer;
  const [first, ...rest] = (c.displayName ?? "").trim().split(/\s+/);
  // The customer record is nice to have in Hyfin, not needed: if the token may not make customers, the invoice goes without.
  const cust = await hyfin<{ _id: string }>("POST", "/customer/addUpdate", {
    externalId: c.id,
    primaryContact: { displayName: c.displayName, firstName: first || undefined, lastName: rest.join(" ") || undefined,
      email: c.email || undefined, mobilePhone: c.phone?.replace(/\D/g, "").slice(-10) || undefined },
  }).catch((e) => { if (e instanceof HyfinError && e.status === 403) { console.error(e.message); return null; } throw e; });
  const n = await db.hyfinInvoice.count({ where: { invoiceId } });
  const what = `${label} · Invoice #${inv.number}${inv.subject ? `: ${inv.subject}` : ""}`.slice(0, 250);
  const made = await hyfin<{ _id: string; link?: string }>("POST", "/invoice/addUpdate", {
    externalId: `ryzeos-${inv.id}-${n + 1}`,
    invoiceNumber: n ? `${inv.number}-${n + 1}` : String(inv.number),
    customer: cust?._id,
    billTo: cust ? undefined : { name: c.displayName, emails: c.email ? [c.email] : undefined },
    description: what,
    lines: [{ name: `Ryze Outdoor Creations: ${label}`, description: what, unitPrice: cents(amount), qty: 1, total: cents(amount) }],
    totals: { subtotal: cents(amount), total: cents(amount) },
    invoiceDate: new Date().toISOString().slice(0, 10), dueDate: new Date().toISOString().slice(0, 10),
    webhookUrl: `${site}/api/public/hyfin?key=${hyfinHookKey()}`,
  });
  const url = made.link || (await hyfin<{ customerUrl?: string }>("GET", `/invoice/${made._id}`)).customerUrl;
  if (!url) throw new Error("Hyfin didn't send back a pay page for this invoice. Please contact our office to pay.");
  await db.hyfinInvoice.create({ data: { id: made._id, invoiceId, amount: r2(amount), label, url } });
  await db.activity.create({ data: { type: "payment_link", body: `Customer started an online payment of $${amount.toFixed(2)} on invoice #${inv.number} (Hyfin)`, customerId: inv.customerId, jobId: inv.jobId } });
  return url;
}

/** Closes a Hyfin invoice we no longer want paid (only if nothing was paid on it). */
async function retire(hyfinId: string, invoiceId: string) {
  const h = await hyfin<HyInvoice>("GET", `/invoice/${hyfinId}`);
  if (!h.payments?.length && !h.deleted) {
    await hyfin("POST", "/invoice/addUpdate", { _id: hyfinId, externalId: h.externalId, invoiceNumber: h.invoiceNumber, totals: h.totals,
      description: h.description ?? "Replaced", deleted: true });
  }
  await db.hyfinInvoice.update({ where: { id: hyfinId }, data: { doneAt: new Date() } });
  if (h.payments?.length) await syncOne(hyfinId, invoiceId, h);
}

type HyInvoice = { _id: string; externalId?: string; invoiceNumber?: string; description?: string; totals?: { total?: number };
  payments?: string[]; deleted?: boolean; customerUrl?: string };
type HyPayment = { _id: string; amount?: number; status?: string; type?: string; paidOn?: string; isRefund?: boolean;
  origPayment?: string | { _id?: string }; totals?: { total?: number }; deleted?: boolean;
  allocations?: { refType?: string; ref?: string | { _id?: string }; amount?: number }[] };

const GOOD = new Set(["captured", "settled"]);
const UNDONE = new Set(["voided", "returned", "refunded", "refundSettled"]);
const idOf = (v: string | { _id?: string } | undefined) => (typeof v === "string" ? v : v?._id);
const methodOf = (t?: string) => (t === "ach" ? "ach" : t === "check" ? "check" : t === "cash" ? "cash" : "card");
const dollars = (c?: number) => r2((c ?? 0) / 100);

/** Records every new good payment on one Hyfin invoice. */
async function syncOne(hyfinId: string, invoiceId: string, h?: HyInvoice) {
  h ??= await hyfin<HyInvoice>("GET", `/invoice/${hyfinId}`);
  const out: { recorded?: number }[] = [];
  for (const pid of h.payments ?? []) {
    if (await db.hyfinPayment.findUnique({ where: { id: pid } })) continue;
    const p = await hyfin<HyPayment>("GET", `/payment/${pid}`);
    if (p.isRefund || p.deleted || !GOOD.has(p.status ?? "") && !(p.status === "authorized" && p.type === "payment_card")) continue;
    // What went to this invoice: a card fee Hyfin adds on top isn't ours to count.
    const alloc = p.allocations?.find((a) => idOf(a.ref) === hyfinId);
    const amount = Math.min(dollars(alloc?.amount ?? p.amount ?? p.totals?.total), dollars(h.totals?.total) || Infinity);
    if (!(amount > 0)) continue;
    const r = await recordOnline({ invoiceId, amount, method: methodOf(p.type), reference: `Hyfin ${pid}`,
      receivedAt: p.paidOn ? new Date(p.paidOn) : new Date(),
      claim: async () => {
        try { await db.hyfinPayment.create({ data: { id: pid, invoiceId, amount } }); return true; }
        catch (e) { if ((e as { code?: string }).code === "P2002") return false; throw e; }
      } });
    out.push(r);
  }
  const paid = await db.hyfinPayment.aggregate({ where: { invoiceId, id: { in: h.payments ?? [] }, amount: { gt: 0 } }, _sum: { amount: true } });
  if (Number(paid._sum.amount ?? 0) >= dollars(h.totals?.total) - 0.004 || h.deleted)
    await db.hyfinInvoice.update({ where: { id: hyfinId }, data: { doneAt: new Date() } });
  return out;
}

/**
 * Checks a RyzeOS invoice's open Hyfin invoices (when its page loads, so a customer coming back sees it paid).
 * Returns what was newly recorded, for the thank-you banner. Never throws: the page must still load.
 */
export async function syncHyfinInvoice(invoiceId: string) {
  if (!hyfinReady()) return null;
  try {
    const open = await db.hyfinInvoice.findMany({ where: { invoiceId, doneAt: null, createdAt: { gte: new Date(Date.now() - 60 * 864e5) } } });
    let amount = 0;
    for (const h of open) for (const r of await syncOne(h.id, invoiceId)) amount += r.recorded ?? 0;
    return amount > 0 ? { paid: true, processing: false, amount: r2(amount) } : null;
  } catch (e) { console.error("Hyfin check failed", e); return null; }
}

/**
 * Everything: open Hyfin invoices from the last 60 days, then payments Hyfin changed since the last run (refunds,
 * returned or voided payments). Run by the webhook and every 5 minutes.
 */
export async function syncHyfin() {
  if (!hyfinReady()) return { skipped: "not set up" };
  const open = await db.hyfinInvoice.findMany({ where: { doneAt: null, createdAt: { gte: new Date(Date.now() - 60 * 864e5) } } });
  let recorded = 0, refunded = 0;
  for (const h of open) {
    try { for (const r of await syncOne(h.id, h.invoiceId)) recorded += r.recorded ?? 0; }
    catch (e) { console.error("Hyfin invoice check failed", h.id, e); }
  }
  const mark = await db.setting.findUnique({ where: { key: "hyfin.lastSync" } });
  const since = new Date(typeof mark?.value === "string" ? Date.parse(mark.value) - 10 * 60_000 : Date.now() - 864e5);
  const started = new Date();
  const res = await hyfin<HyPayment[] | { payments?: HyPayment[]; data?: HyPayment[]; results?: HyPayment[] }>("GET", `/payments?updated_after=${encodeURIComponent(since.toISOString())}`);
  const changed = Array.isArray(res) ? res : res.payments ?? res.data ?? res.results ?? [];
  const ours = new Map((await db.hyfinPayment.findMany({ where: { id: { in: changed.flatMap((p) => [p._id, idOf(p.origPayment) ?? ""]) }, amount: { gt: 0 } } })).map((o) => [o.id, o]));
  const sofar = async (id: string) => Math.abs(Number((await db.payment.aggregate({ where: { reference: `Hyfin refund ${id}` }, _sum: { amount: true } }))._sum.amount ?? 0));
  for (const p of changed) {
    try {
      const orig = ours.get(p.isRefund ? idOf(p.origPayment) ?? "" : p._id);
      if (!orig) continue;
      let want: number | null = null;
      if (!p.isRefund && (UNDONE.has(p.status ?? "") || p.deleted)) want = Number(orig.amount); // the whole payment came back
      else if (p.isRefund && !["declined", "refundFailed", "voided"].includes(p.status ?? "")) {
        // A (partial) refund: counted once, by its own id.
        const amt = Math.abs(dollars(p.amount ?? p.totals?.total));
        const fresh = amt > 0 && await db.hyfinPayment.create({ data: { id: p._id, invoiceId: orig.invoiceId, amount: -amt } }).then(() => true, (e) => {
          if ((e as { code?: string }).code === "P2002") return false; throw e; });
        if (fresh) want = r2((await sofar(orig.id)) + amt);
      }
      if (want) { const r = await recordRefund(`Hyfin ${orig.id}`, want, "Hyfin"); refunded += (r as { refunded?: number }).refunded ?? 0; }
    } catch (e) { console.error("Hyfin refund check failed", p._id, e); }
  }
  await db.setting.upsert({ where: { key: "hyfin.lastSync" }, create: { key: "hyfin.lastSync", value: started.toISOString() }, update: { value: started.toISOString() } });
  return { checked: open.length, recorded: r2(recorded), refunded: r2(refunded) };
}
