/**
 * QuickBooks Online sync (2026-12-05, from the CFO review: invoices, payments, vendor bills and sub pay were typed in twice).
 *
 * One way, RyzeOS → QuickBooks. Nothing in QuickBooks is ever read back into RyzeOS.
 *  - Customers: matched to an existing QuickBooks customer with the same name (Jobber's own QuickBooks sync made many), else added.
 *  - Invoices (sent or later, not drafts) with their lines; a void in RyzeOS voids it in QuickBooks; a change sends an update.
 *  - Payments (card, check, cash, ACH, GoodLeap) applied to their invoice; a deleted payment is deleted in QuickBooks.
 *  - Approved vendor bills → Bills to the vendor (materials account), lines tagged with the job's customer for job costing.
 *  - Finalized sub pay and rep commissions → Bills to the sub / rep as a 1099 vendor (their own expense accounts).
 * Skipped: anything imported from Jobber (history, still closed out in Jobber), test customers, and anything dated before the
 * start date picked in Settings > Integrations (so records already typed into QuickBooks by hand aren't doubled).
 *
 * Which QuickBooks record each RyzeOS record became is kept in QboLink, so a record is never sent twice.
 * Runs every 15 minutes (netlify/functions/sync-quickbooks.mts) and from "Sync now".
 *
 * Keys (Intuit developer app, Netlify env): QBO_CLIENT_ID, QBO_CLIENT_SECRET; QBO_SANDBOX=1 for a sandbox company.
 * The sign-in (OAuth tokens) is saved in Setting "quickbooks.tokens" when the Owner presses Connect.
 */
import "server-only";
import { createHash } from "node:crypto";
import { db } from "./db";
import { integrationOn, switchedOffMessage } from "./integration-switch";

// ───────────── keys, settings ─────────────

const clientId = () => process.env.QBO_CLIENT_ID?.trim() ?? "";
const clientSecret = () => process.env.QBO_CLIENT_SECRET?.trim() ?? "";
export const qboSandbox = () => /^(1|true|yes|sandbox)$/i.test(process.env.QBO_SANDBOX?.trim() ?? "");
const apiBase = () => (qboSandbox() ? "https://sandbox-quickbooks.api.intuit.com" : "https://quickbooks.api.intuit.com");
export const qboKeysSet = () => !!clientId() && !!clientSecret();
/** Must be typed exactly like this under Redirect URIs in the Intuit developer app. */
export const qboRedirectUri = () => process.env.QBO_REDIRECT_URI?.trim() || `${(process.env.URL || "https://ryzeos.net").replace(/\/$/, "")}/api/quickbooks/callback`;
const MINOR = "75";

type Tokens = { realmId: string; accessToken: string; accessExpires: number; refreshToken: string; refreshExpires: number; companyName?: string; connectedAt: string; connectedById?: string; sandbox?: boolean };
export type QboConfig = {
  /** YYYY-MM-DD; nothing dated before it is sent. Empty = not picked yet (nothing syncs). */
  startDate: string;
  sales: boolean; bills: boolean; subPay: boolean; commissions: boolean;
  incomeItemId: string;
  /** Empty = Undeposited Funds (QuickBooks' default) */
  depositAccountId: string;
  materialsAccountId: string; subPayAccountId: string; commissionAccountId: string;
};
export type QboRun = { at: string; sent: number; updated: number; failed: number; more: boolean; error?: string | null };
const DEFAULT_CONFIG: QboConfig = { startDate: "", sales: true, bills: true, subPay: true, commissions: true, incomeItemId: "", depositAccountId: "", materialsAccountId: "", subPayAccountId: "", commissionAccountId: "" };

async function readJson<T>(key: string): Promise<T | null> {
  const row = await db.setting.findUnique({ where: { key } });
  if (!row) return null;
  try { return (typeof row.value === "string" ? JSON.parse(row.value) : row.value) as T; } catch { return null; }
}
async function writeJson(key: string, value: unknown, userId?: string | null) {
  const v = JSON.stringify(value);
  await db.setting.upsert({ where: { key }, update: { value: v, updatedById: userId ?? null }, create: { key, value: v, updatedById: userId ?? null } });
}
const getTokens = () => readJson<Tokens>("quickbooks.tokens");
export async function getQboConfig(): Promise<QboConfig> { return { ...DEFAULT_CONFIG, ...((await readJson<Partial<QboConfig>>("quickbooks.config")) ?? {}) }; }
export async function saveQboConfig(c: QboConfig, userId: string) { await writeJson("quickbooks.config", c, userId); }
export const getQboLastRun = () => readJson<QboRun>("quickbooks.lastRun");

export async function qboConnected() { return !!(await getTokens())?.refreshToken; }
export const qboReady = async () => qboKeysSet() && (await integrationOn("quickbooks")) && (await qboConnected());

// ───────────── sign in with Intuit (OAuth 2) ─────────────

export function qboAuthorizeUrl(state: string) {
  const q = new URLSearchParams({ client_id: clientId(), response_type: "code", scope: "com.intuit.quickbooks.accounting", redirect_uri: qboRedirectUri(), state });
  return `https://appcenter.intuit.com/connect/oauth2?${q}`;
}

async function tokenCall(body: Record<string, string>) {
  const res = await fetch("https://oauth.platform.intuit.com/oauth2/v1/tokens/bearer", {
    method: "POST",
    headers: { Authorization: `Basic ${Buffer.from(`${clientId()}:${clientSecret()}`).toString("base64")}`, Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body), cache: "no-store",
  });
  const j = await res.json().catch(() => ({})) as { access_token?: string; refresh_token?: string; expires_in?: number; x_refresh_token_expires_in?: number; error?: string; error_description?: string };
  if (!res.ok || !j.access_token) {
    const why = j.error === "invalid_grant" ? "QuickBooks sign-in expired or was disconnected. Press Connect to QuickBooks again."
      : j.error === "invalid_client" ? "Intuit didn't accept QBO_CLIENT_ID / QBO_CLIENT_SECRET. Check both in Netlify (use the Production keys for your real company)."
      : `Intuit said: ${j.error_description || j.error || res.status}`;
    throw Object.assign(new Error(why), { code: j.error });
  }
  return { accessToken: j.access_token, refreshToken: j.refresh_token!, accessExpires: Date.now() + (j.expires_in ?? 3600) * 1000, refreshExpires: Date.now() + (j.x_refresh_token_expires_in ?? 8640000) * 1000 };
}

/** The callback: trade Intuit's one-time code for tokens and remember the company. */
export async function qboFinishConnect(code: string, realmId: string, userId: string) {
  const t = await tokenCall({ grant_type: "authorization_code", code, redirect_uri: qboRedirectUri() });
  const tokens: Tokens = { realmId, ...t, connectedAt: new Date().toISOString(), connectedById: userId, sandbox: qboSandbox() };
  await writeJson("quickbooks.tokens", tokens, userId);
  try {
    const info = await api<{ CompanyInfo?: { CompanyName?: string } }>("GET", `companyinfo/${realmId}`);
    tokens.companyName = info.CompanyInfo?.CompanyName;
    await writeJson("quickbooks.tokens", tokens, userId);
  } catch { /* the name is only for show */ }
  return tokens;
}

/** Disconnect: tell Intuit to cancel the sign-in, then forget it. Links are kept, so reconnecting the same company sends nothing twice. */
export async function qboDisconnect() {
  const t = await getTokens();
  if (t?.refreshToken && qboKeysSet()) {
    await fetch("https://developer.api.intuit.com/v2/oauth2/tokens/revoke", {
      method: "POST", headers: { Authorization: `Basic ${Buffer.from(`${clientId()}:${clientSecret()}`).toString("base64")}`, Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({ token: t.refreshToken }),
    }).catch(() => null);
  }
  await db.setting.deleteMany({ where: { key: "quickbooks.tokens" } });
}

let refreshing: Promise<Tokens> | null = null;
async function freshTokens(force = false): Promise<Tokens> {
  const t = await getTokens();
  if (!t?.refreshToken) throw new Error("QuickBooks isn't connected. Press Connect to QuickBooks in Settings → Integrations.");
  if (!force && t.accessExpires - Date.now() > 5 * 60_000) return t;
  refreshing ??= (async () => {
    try {
      const n = await tokenCall({ grant_type: "refresh_token", refresh_token: t.refreshToken });
      // Intuit can hand back a new refresh token at any time; always keep the latest one.
      const next: Tokens = { ...t, ...n };
      await writeJson("quickbooks.tokens", next, t.connectedById);
      return next;
    } finally { refreshing = null; }
  })();
  return refreshing;
}

// ───────────── API ─────────────

type Fault = { Fault?: { Error?: { Message?: string; Detail?: string; code?: string }[] } };
export class QboError extends Error { constructor(msg: string, public code?: string) { super(msg); } }

async function api<T>(method: "GET" | "POST", path: string, body?: unknown, retried = false): Promise<T> {
  const t = await freshTokens();
  const url = `${apiBase()}/v3/company/${t.realmId}/${path}${path.includes("?") ? "&" : "?"}minorversion=${MINOR}`;
  const res = await fetch(url, {
    method, cache: "no-store",
    headers: { Authorization: `Bearer ${t.accessToken}`, Accept: "application/json", ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401 && !retried) { await freshTokens(true); return api<T>(method, path, body, true); }
  const j = await res.json().catch(() => ({})) as T & Fault;
  if (!res.ok || j.Fault) {
    const e = j.Fault?.Error?.[0];
    const msg = e ? [e.Message, e.Detail].filter((x, i, a) => x && a.indexOf(x) === i).join(": ") : `QuickBooks answered ${res.status}`;
    throw new QboError(msg.slice(0, 400), e?.code);
  }
  return j;
}

const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
async function query<T>(entity: string, where: string, max = 1000): Promise<T[]> {
  const j = await api<{ QueryResponse?: Record<string, T[]> }>("GET", `query?query=${encodeURIComponent(`select * from ${entity}${where ? ` where ${where}` : ""} maxresults ${max}`)}`);
  return j.QueryResponse?.[entity] ?? [];
}

// ───────────── links ─────────────

type Link = { id: string; kind: string; localId: string; qboId: string | null; syncToken: string | null; hash: string | null; error: string | null; syncedAt: Date };
const hashOf = (v: unknown) => createHash("sha1").update(JSON.stringify(v)).digest("hex").slice(0, 20);
async function saveLink(realmId: string, kind: string, localId: string, data: { qboId?: string | null; syncToken?: string | null; hash?: string | null; error?: string | null; label?: string | null }) {
  await db.qboLink.upsert({ where: { realmId_kind_localId: { realmId, kind, localId } }, update: { ...data, syncedAt: new Date() }, create: { realmId, kind, localId, ...data } });
}
async function linksFor(realmId: string, kind: string, localIds?: string[]) {
  const rows = await db.qboLink.findMany({ where: { realmId, kind, ...(localIds ? { localId: { in: localIds } } : {}) } });
  return new Map(rows.map((r) => [r.localId, r as Link]));
}
/** A failed record is tried again when what it would send changes, or an hour later. */
const shouldRetry = (l: Link | undefined, hash: string) => !l || l.hash !== hash || (!!l.error && Date.now() - l.syncedAt.getTime() > 60 * 60_000);

// ───────────── helpers ─────────────

const r2 = (n: number) => Math.round(n * 100) / 100;
const ymd = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Phoenix", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
/** QuickBooks names can't have colons, tabs or new lines, and must be unique across customers, vendors and employees. */
const qbName = (s: string) => s.replace(/[:\t\r\n]+/g, " - ").replace(/\s+/g, " ").trim().slice(0, 100) || "Unnamed";
const startOf = (startDate: string) => new Date(`${startDate}T00:00:00-07:00`); // Arizona has no daylight saving

type Ctx = { realmId: string; config: QboConfig; deadline: number; stats: { sent: number; updated: number; failed: number }; cust: Map<string, string>; vend: Map<string, string> };
const outOfTime = (c: Ctx) => Date.now() > c.deadline;

async function withDuplicateName<T>(name: string, make: (n: string) => Promise<T>, suffix: string): Promise<T> {
  try { return await make(name); }
  catch (e) {
    // 6240 = Duplicate Name Exists (e.g. a vendor already has this customer's name)
    if (e instanceof QboError && e.code === "6240") return make(qbName(`${name} (${suffix})`));
    throw e;
  }
}

// ───────────── customers & vendors ─────────────

type QCustomer = { Id: string; SyncToken: string; DisplayName: string; PrimaryEmailAddr?: { Address?: string } };
async function customerRef(c: Ctx, customerId: string): Promise<string> {
  const hit = c.cust.get(customerId);
  if (hit) return hit;
  const link = (await linksFor(c.realmId, "customer", [customerId])).get(customerId);
  if (link?.qboId) { c.cust.set(customerId, link.qboId); return link.qboId; }
  const cu = await db.customer.findUniqueOrThrow({ where: { id: customerId } });
  const name = qbName(cu.displayName);
  // Reuse a customer that's already in QuickBooks under the same name (typed by hand, or from Jobber's QuickBooks sync).
  let found = (await query<QCustomer>("Customer", `DisplayName = '${esc(name)}'`, 5))[0];
  if (!found) {
    const addr = cu.billingStreet1 || cu.billingCity ? { BillAddr: { Line1: cu.billingStreet1 ?? undefined, Line2: cu.billingStreet2 ?? undefined, City: cu.billingCity ?? undefined, CountrySubDivisionCode: cu.billingState ?? undefined, PostalCode: cu.billingZip ?? undefined } } : {};
    found = await withDuplicateName(name, async (n) => (await api<{ Customer: QCustomer }>("POST", "customer", {
      DisplayName: n, GivenName: cu.firstName?.slice(0, 100) || undefined, FamilyName: cu.lastName?.slice(0, 100) || undefined, CompanyName: cu.companyName?.slice(0, 100) || undefined,
      PrimaryEmailAddr: cu.email ? { Address: cu.email.slice(0, 100) } : undefined, PrimaryPhone: cu.phone ? { FreeFormNumber: cu.phone.slice(0, 30) } : undefined, ...addr,
    })).Customer, "customer");
    c.stats.sent++;
  }
  await saveLink(c.realmId, "customer", customerId, { qboId: found.Id, syncToken: found.SyncToken, error: null, label: cu.displayName });
  c.cust.set(customerId, found.Id);
  return found.Id;
}

type VendorSrc = { key: string; name: string; email?: string | null; phone?: string | null; is1099: boolean };
async function vendorRef(c: Ctx, v: VendorSrc): Promise<string> {
  const hit = c.vend.get(v.key);
  if (hit) return hit;
  const link = (await linksFor(c.realmId, "vendor", [v.key])).get(v.key);
  if (link?.qboId) { c.vend.set(v.key, link.qboId); return link.qboId; }
  const name = qbName(v.name);
  let found = (await query<{ Id: string; SyncToken: string }>("Vendor", `DisplayName = '${esc(name)}'`, 5))[0];
  if (!found) {
    found = await withDuplicateName(name, async (n) => (await api<{ Vendor: { Id: string; SyncToken: string } }>("POST", "vendor", {
      DisplayName: n, Vendor1099: v.is1099 || undefined,
      PrimaryEmailAddr: v.email ? { Address: v.email.slice(0, 100) } : undefined, PrimaryPhone: v.phone ? { FreeFormNumber: v.phone.slice(0, 30) } : undefined,
    })).Vendor, "vendor");
    c.stats.sent++;
  }
  await saveLink(c.realmId, "vendor", v.key, { qboId: found.Id, syncToken: found.SyncToken, error: null, label: v.name });
  c.vend.set(v.key, found.Id);
  return found.Id;
}

const METHODS: Record<string, [string, "CREDIT_CARD" | "NON_CREDIT_CARD"]> = {
  card: ["Credit Card", "CREDIT_CARD"], ach: ["ACH", "NON_CREDIT_CARD"], check: ["Check", "NON_CREDIT_CARD"], cash: ["Cash", "NON_CREDIT_CARD"],
  goodleap: ["GoodLeap", "NON_CREDIT_CARD"], financing: ["GoodLeap", "NON_CREDIT_CARD"],
};
async function paymentMethodRef(c: Ctx, method: string): Promise<string | undefined> {
  const m = METHODS[method];
  if (!m) return undefined;
  const link = (await linksFor(c.realmId, "paymethod", [m[0]])).get(m[0]);
  if (link?.qboId) return link.qboId;
  let found = (await query<{ Id: string }>("PaymentMethod", `Name = '${esc(m[0])}'`, 5))[0];
  if (!found) found = (await api<{ PaymentMethod: { Id: string } }>("POST", "paymentmethod", { Name: m[0], Type: m[1] })).PaymentMethod;
  await saveLink(c.realmId, "paymethod", m[0], { qboId: found.Id, error: null, label: m[0] });
  return found.Id;
}

/** Save the outcome of one record: created/updated in QuickBooks, or the error (shown on Settings > Integrations). */
async function attempt(c: Ctx, kind: string, localId: string, label: string, hash: string, link: Link | undefined, run: () => Promise<{ Id: string; SyncToken: string } | null>) {
  try {
    const r = await run();
    if (!r) return;
    await saveLink(c.realmId, kind, localId, { qboId: r.Id, syncToken: r.SyncToken, hash, error: null, label });
    if (link?.qboId) c.stats.updated++; else c.stats.sent++;
  } catch (e) {
    c.stats.failed++;
    await saveLink(c.realmId, kind, localId, { hash, error: (e as Error).message.slice(0, 400), label, ...(link?.qboId ? {} : { qboId: null }) });
  }
}

// ───────────── invoices ─────────────

type Line = Record<string, unknown>;
function salesLines(c: Ctx, items: { name: string; description: string | null; quantity: unknown; unitPrice: unknown; total: unknown }[], total: number, fallback: string): Line[] {
  const item = { ItemRef: { value: c.config.incomeItemId }, TaxCodeRef: { value: "NON" } };
  const lines: Line[] = [];
  let sum = 0;
  for (const li of items) {
    const amt = r2(Number(li.total)), qty = Number(li.quantity), price = Number(li.unitPrice);
    if (!amt) continue;
    sum = r2(sum + amt);
    const exact = qty > 0 && Math.abs(qty * price - amt) < 0.0005;
    lines.push({ DetailType: "SalesItemLineDetail", Amount: amt, Description: [li.name, li.description].filter(Boolean).join(" - ").slice(0, 4000),
      SalesItemLineDetail: { ...item, ...(exact ? { Qty: qty, UnitPrice: price } : { Qty: 1, UnitPrice: amt }) } });
  }
  const diff = r2(total - sum);
  if (!lines.length) lines.push({ DetailType: "SalesItemLineDetail", Amount: r2(total), Description: fallback, SalesItemLineDetail: { ...item, Qty: 1, UnitPrice: r2(total) } });
  else if (Math.abs(diff) >= 0.01) lines.push({ DetailType: "SalesItemLineDetail", Amount: diff, Description: "Adjustment (discount, tax or rounding) so the total matches RyzeOS", SalesItemLineDetail: { ...item, Qty: 1, UnitPrice: diff } });
  return lines;
}

async function syncInvoices(c: Ctx) {
  const start = startOf(c.config.startDate);
  const invs = await db.invoice.findMany({
    where: { jobberId: null, status: { not: "draft" }, customer: { isTest: false }, OR: [{ issuedAt: { gte: start } }, { issuedAt: null, createdAt: { gte: start } }] },
    include: { lineItems: { orderBy: { order: "asc" } }, job: { select: { number: true, title: true } } }, orderBy: { number: "asc" },
  });
  const links = await linksFor(c.realmId, "invoice", invs.map((i) => i.id));
  for (const inv of invs) {
    if (outOfTime(c)) return false;
    const link = links.get(inv.id), label = `Invoice #${inv.number}`;
    if (inv.status === "void") {
      if (!link?.qboId || link.hash === "void") continue;
      await attempt(c, "invoice", inv.id, label, "void", link, async () => (await api<{ Invoice: { Id: string; SyncToken: string } }>("POST", "invoice?operation=void", { Id: link.qboId, SyncToken: link.syncToken })).Invoice);
      continue;
    }
    const total = r2(Number(inv.total));
    const body = {
      DocNumber: String(inv.number), TxnDate: ymd(inv.issuedAt ?? inv.createdAt), DueDate: inv.dueAt ? ymd(inv.dueAt) : undefined,
      PrivateNote: `From RyzeOS invoice #${inv.number}${inv.job ? `, job #${inv.job.number}${inv.job.title ? ` (${inv.job.title})` : ""}` : ""}`.slice(0, 4000),
      Line: salesLines(c, inv.lineItems, total, inv.subject || `Invoice #${inv.number}`),
    };
    const hash = hashOf([inv.customerId, body]);
    // Un-voided in RyzeOS after QuickBooks voided it: QuickBooks can't un-void, so a fresh invoice is made.
    const live = link?.qboId && link.hash !== "void" ? link : undefined;
    if (!shouldRetry(link, hash) && link?.hash !== "void") continue;
    await attempt(c, "invoice", inv.id, label, hash, live, async () => {
      const CustomerRef = { value: await customerRef(c, inv.customerId) };
      const send = (doc: string) => api<{ Invoice: { Id: string; SyncToken: string } }>("POST", "invoice",
        live ? { ...body, DocNumber: doc, CustomerRef, Id: live.qboId, SyncToken: live.syncToken, sparse: true } : { ...body, DocNumber: doc, CustomerRef });
      try { return (await send(body.DocNumber)).Invoice; }
      catch (e) { if (e instanceof QboError && e.code === "6140") return (await send(`R${inv.number}`)).Invoice; throw e; } // 6140 = invoice number already used in QuickBooks
    });
  }
  return true;
}

// ───────────── payments ─────────────

async function syncPayments(c: Ctx) {
  const start = startOf(c.config.startDate);
  const pays = await db.payment.findMany({
    where: { jobberId: null, receivedAt: { gte: start }, invoice: { jobberId: null, customer: { isTest: false } } },
    include: { invoice: { select: { id: true, number: true, customerId: true } } }, orderBy: { receivedAt: "asc" },
  });
  const links = await linksFor(c.realmId, "payment", pays.map((p) => p.id));
  const invLinks = await linksFor(c.realmId, "invoice", [...new Set(pays.map((p) => p.invoiceId))]);
  for (const p of pays) {
    if (outOfTime(c)) return false;
    const inv = invLinks.get(p.invoiceId);
    if (!inv?.qboId || inv.hash === "void") continue; // its invoice isn't in QuickBooks (before the start date, or not sent yet)
    const link = links.get(p.id), amount = r2(Number(p.amount)), label = `${amount < 0 ? "-" : ""}$${Math.abs(amount).toFixed(2)} ${p.method} payment on invoice #${p.invoice.number}`;
    if (amount <= 0) {
      if (!link) { c.stats.failed++; await saveLink(c.realmId, "payment", p.id, { hash: "refund", error: "Refunds aren't sent automatically. Record this refund in QuickBooks (Refund receipt).", label }); }
      continue;
    }
    const body = {
      TotalAmt: amount, TxnDate: ymd(p.receivedAt), PaymentRefNum: p.reference?.slice(0, 21) || undefined,
      PrivateNote: `RyzeOS payment (${p.method}) on invoice #${p.invoice.number}${p.note ? `: ${p.note}` : ""}`.slice(0, 4000),
      DepositToAccountRef: c.config.depositAccountId ? { value: c.config.depositAccountId } : undefined,
      Line: [{ Amount: amount, LinkedTxn: [{ TxnId: inv.qboId, TxnType: "Invoice" }] }],
    };
    const hash = hashOf([p.method, body]);
    if (!shouldRetry(link, hash)) continue;
    await attempt(c, "payment", p.id, label, hash, link?.qboId ? link : undefined, async () => {
      const full = { ...body, CustomerRef: { value: await customerRef(c, p.invoice.customerId) }, PaymentMethodRef: await paymentMethodRef(c, p.method).then((v) => (v ? { value: v } : undefined)) };
      return (await api<{ Payment: { Id: string; SyncToken: string } }>("POST", "payment", link?.qboId ? { ...full, Id: link.qboId, SyncToken: link.syncToken, sparse: true } : full)).Payment;
    });
  }
  return true;
}

// ───────────── bills (vendor bills, sub pay, commissions) ─────────────

type BillBody = { VendorRef: { value: string }; TxnDate: string; DueDate?: string; DocNumber?: string; PrivateNote: string; Line: Line[] };
async function sendBill(c: Ctx, localId: string, label: string, link: Link | undefined, make: () => Promise<BillBody>, hashParts: unknown) {
  const hash = hashOf(hashParts);
  if (!shouldRetry(link, hash)) return;
  await attempt(c, "bill", localId, label, hash, link?.qboId ? link : undefined, async () => {
    const body = await make();
    return (await api<{ Bill: { Id: string; SyncToken: string } }>("POST", "bill", link?.qboId ? { ...body, Id: link.qboId, SyncToken: link.syncToken, sparse: true } : body)).Bill;
  });
}
const expenseLine = (amount: number, description: string, account: string, customerRef?: string): Line => ({
  DetailType: "AccountBasedExpenseLineDetail", Amount: amount, Description: description.slice(0, 4000),
  AccountBasedExpenseLineDetail: { AccountRef: { value: account }, ...(customerRef ? { CustomerRef: { value: customerRef }, BillableStatus: "NotBillable" } : {}) },
});

async function syncVendorBills(c: Ctx) {
  const start = startOf(c.config.startDate);
  const bills = await db.vendorBill.findMany({
    where: { status: "approved", total: { gt: 0 }, OR: [{ billDate: { gte: start } }, { billDate: null, createdAt: { gte: start } }] },
    include: { lines: { orderBy: { order: "asc" } }, vendor: true, job: { select: { number: true, customerId: true, jobberId: true, customer: { select: { isTest: true } } } } },
  });
  const links = await linksFor(c.realmId, "bill", bills.map((b) => `vbill:${b.id}`));
  for (const b of bills) {
    if (outOfTime(c)) return false;
    if (b.job?.customer.isTest) continue;
    const localId = `vbill:${b.id}`, total = r2(Number(b.total));
    const vendor: VendorSrc = b.vendor ? { key: `vendor:${b.vendor.id}`, name: b.vendor.name, email: b.vendor.email, phone: b.vendor.phone, is1099: false }
      : { key: `vname:${(b.vendorName || "Unknown vendor").trim().toLowerCase()}`, name: b.vendorName?.trim() || "Unknown vendor", is1099: false };
    const label = `${vendor.name} bill${b.billNumber ? ` ${b.billNumber}` : ""} ($${total.toFixed(2)})`;
    const parts = b.lines.map((l) => [l.description, r2(Number(l.amount))]);
    await sendBill(c, localId, label, links.get(localId), async () => {
      const cust = b.job ? await customerRef(c, b.job.customerId) : undefined;
      const lines = b.lines.filter((l) => Number(l.amount)).map((l) => expenseLine(r2(Number(l.amount)), `${l.description}${Number(l.quantity) !== 1 ? ` (${Number(l.quantity)}${l.unit ? ` ${l.unit}` : ""})` : ""}`, c.config.materialsAccountId, cust));
      const diff = r2(total - lines.reduce((s, l) => s + (l.Amount as number), 0));
      if (!lines.length) lines.push(expenseLine(total, `Materials${b.job ? ` for job #${b.job.number}` : ""}`, c.config.materialsAccountId, cust));
      else if (Math.abs(diff) >= 0.01) lines.push(expenseLine(diff, "Tax, delivery and fees", c.config.materialsAccountId, cust));
      return { VendorRef: { value: await vendorRef(c, vendor) }, TxnDate: ymd(b.billDate ?? b.createdAt), DocNumber: b.billNumber?.slice(0, 21) || undefined,
        PrivateNote: `RyzeOS vendor bill #${b.number}${b.job ? `, job #${b.job.number}` : ""}`, Line: lines };
    }, [vendor.key, b.billNumber, b.billDate, total, parts, b.jobId]);
  }
  return true;
}

async function syncPayouts(c: Ctx) {
  const kinds = [...(c.config.subPay ? ["sub"] : []), ...(c.config.commissions ? ["rep", "rep_trueup"] : [])];
  if (!kinds.length) return true;
  const payouts = await db.payout.findMany({
    where: { kind: { in: kinds }, amount: { gt: 0 }, createdAt: { gte: startOf(c.config.startDate) } },
    include: { job: { select: { number: true, title: true, customerId: true, customer: { select: { displayName: true, isTest: true } } } } },
  });
  const crewIds = payouts.map((p) => p.crewMemberId).filter(Boolean) as string[], repIds = payouts.map((p) => p.repId).filter(Boolean) as string[];
  const [crews, reps] = await Promise.all([db.crewMember.findMany({ where: { id: { in: crewIds } }, select: { id: true, name: true, phone: true } }),
    db.user.findMany({ where: { id: { in: repIds } }, select: { id: true, name: true, email: true, phone: true } })]);
  const links = await linksFor(c.realmId, "bill", payouts.map((p) => `payout:${p.id}`));
  for (const p of payouts) {
    if (outOfTime(c)) return false;
    if (p.job.customer.isTest) continue;
    const crew = crews.find((x) => x.id === p.crewMemberId), rep = reps.find((x) => x.id === p.repId);
    const vendor: VendorSrc | null = p.kind === "sub" ? (crew ? { key: `crew:${crew.id}`, name: crew.name, phone: crew.phone, is1099: true } : null)
      : rep ? { key: `rep:${rep.id}`, name: rep.name, email: rep.email, phone: rep.phone, is1099: true } : null;
    if (!vendor) continue;
    const localId = `payout:${p.id}`, amount = r2(Number(p.amount)), what = p.kind === "sub" ? "Sub pay" : p.kind === "rep_trueup" ? "Commission true-up" : "Commission";
    const account = p.kind === "sub" ? c.config.subPayAccountId : c.config.commissionAccountId;
    await sendBill(c, localId, `${what}: ${vendor.name}, job #${p.job.number} ($${amount.toFixed(2)})`, links.get(localId), async () => ({
      VendorRef: { value: await vendorRef(c, vendor) }, TxnDate: ymd(p.createdAt), DocNumber: `J${p.job.number}-${p.kind === "sub" ? "S" : p.kind === "rep_trueup" ? "T" : "C"}`,
      PrivateNote: `RyzeOS ${what.toLowerCase()} finalized for job #${p.job.number}${p.note ? `: ${p.note}` : ""}`.slice(0, 4000),
      Line: [expenseLine(amount, `${what}, job #${p.job.number} ${p.job.customer.displayName}${p.job.title ? ` (${p.job.title})` : ""}`, account, await customerRef(c, p.job.customerId))],
    }), [vendor.key, amount, p.createdAt, account]);
  }
  return true;
}

// ───────────── things removed in RyzeOS ─────────────

async function cleanUp(c: Ctx) {
  const all = await db.qboLink.findMany({ where: { realmId: c.realmId, kind: { in: ["payment", "invoice", "bill"] }, qboId: { not: null } } });
  const ids = (kind: string, prefix = "") => all.filter((l) => l.kind === kind && l.localId.startsWith(prefix)).map((l) => l.localId.slice(prefix.length));
  const [pays, invs, vbills, payouts] = await Promise.all([
    db.payment.findMany({ where: { id: { in: ids("payment") } }, select: { id: true } }),
    db.invoice.findMany({ where: { id: { in: ids("invoice") } }, select: { id: true } }),
    db.vendorBill.findMany({ where: { id: { in: ids("bill", "vbill:") }, status: "approved" }, select: { id: true } }),
    db.payout.findMany({ where: { id: { in: ids("bill", "payout:") } }, select: { id: true } }),
  ]);
  const alive = new Set([...pays.map((x) => `payment|${x.id}`), ...invs.map((x) => `invoice|${x.id}`), ...vbills.map((x) => `bill|vbill:${x.id}`), ...payouts.map((x) => `bill|payout:${x.id}`)]);
  // Payments first: an invoice is voided only after its payments are gone.
  const gone = all.filter((l) => !alive.has(`${l.kind}|${l.localId}`) && l.hash !== "void" && l.hash !== "deleted").sort((a, b) => (a.kind === "payment" ? -1 : b.kind === "payment" ? 1 : 0));
  for (const l of gone) {
    if (outOfTime(c)) return false;
    try {
      if (l.kind === "invoice") await api("POST", "invoice?operation=void", { Id: l.qboId, SyncToken: l.syncToken });
      else {
        // Look up the latest version stamp: someone may have edited it in QuickBooks.
        const ent = l.kind === "payment" ? "payment" : "bill";
        const cur = await api<Record<string, { SyncToken: string }>>("GET", `${ent}/${l.qboId}`).catch(() => null);
        const stamp = cur ? Object.values(cur).find((v) => v && typeof v === "object" && "SyncToken" in v)?.SyncToken : l.syncToken;
        await api("POST", `${ent}?operation=delete`, { Id: l.qboId, SyncToken: stamp ?? l.syncToken });
      }
      await db.qboLink.update({ where: { id: l.id }, data: { hash: l.kind === "invoice" ? "void" : "deleted", error: null } });
      c.stats.updated++;
    } catch (e) {
      c.stats.failed++;
      await db.qboLink.update({ where: { id: l.id }, data: { error: `Removed in RyzeOS but QuickBooks wouldn't ${l.kind === "invoice" ? "void" : "delete"} it: ${(e as Error).message}`.slice(0, 400) } });
    }
  }
  return true;
}

// ───────────── the sync ─────────────

/** What's missing before syncing can start (shown on the card). */
export function qboConfigProblems(cfg: QboConfig) {
  const p: string[] = [];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cfg.startDate)) p.push("Pick a start date");
  if (cfg.sales && !cfg.incomeItemId) p.push("Pick the product/service invoices use");
  if (cfg.bills && !cfg.materialsAccountId) p.push("Pick the expense account for vendor bills");
  if (cfg.subPay && !cfg.subPayAccountId) p.push("Pick the expense account for sub pay");
  if (cfg.commissions && !cfg.commissionAccountId) p.push("Pick the expense account for commissions");
  return p;
}

let running = false;
/** One pass. Stops early (more: true) when time runs short; the next run carries on. */
export async function syncQuickBooks(budgetMs = 20_000): Promise<QboRun> {
  if (!qboKeysSet()) return { at: new Date().toISOString(), sent: 0, updated: 0, failed: 0, more: false, error: "QBO_CLIENT_ID and QBO_CLIENT_SECRET aren't set in Netlify." };
  if (!(await integrationOn("quickbooks"))) return { at: new Date().toISOString(), sent: 0, updated: 0, failed: 0, more: false, error: switchedOffMessage("quickbooks") };
  if (running) return { at: new Date().toISOString(), sent: 0, updated: 0, failed: 0, more: true, error: "A sync is already running." };
  running = true;
  const stats = { sent: 0, updated: 0, failed: 0 };
  let done = true, error: string | null = null;
  try {
    const t = await getTokens();
    if (!t?.refreshToken) throw new Error("Not connected yet. Press Connect to QuickBooks.");
    const config = await getQboConfig();
    const missing = qboConfigProblems(config);
    if (missing.length) throw new Error(`Waiting on setup: ${missing.join(", ")}.`);
    const c: Ctx = { realmId: t.realmId, config, deadline: Date.now() + budgetMs, stats, cust: new Map(), vend: new Map() };
    if (config.sales) done = (await syncInvoices(c)) && (await syncPayments(c));
    if (done && config.bills) done = await syncVendorBills(c);
    if (done) done = await syncPayouts(c);
    if (done) done = await cleanUp(c);
  } catch (e) { error = (e as Error).message; }
  finally { running = false; }
  const run: QboRun = { at: new Date().toISOString(), ...stats, more: !done, error };
  await writeJson("quickbooks.lastRun", run).catch(() => null);
  return run;
}

// ───────────── Settings > Integrations ─────────────

export async function qboStatus() {
  const keys = { QBO_CLIENT_ID: !!clientId(), QBO_CLIENT_SECRET: !!clientSecret(), QBO_SANDBOX: !!process.env.QBO_SANDBOX?.trim() };
  const [t, config, lastRun] = await Promise.all([getTokens(), getQboConfig(), getQboLastRun()]);
  const base = { keys, sandbox: qboSandbox(), redirectUri: qboRedirectUri(), config, lastRun, company: t?.companyName ?? null, realmId: t?.realmId ?? null,
    items: [] as { id: string; name: string }[], expenseAccounts: [] as { id: string; name: string }[], depositAccounts: [] as { id: string; name: string }[],
    counts: {} as Record<string, number>, problems: [] as { label: string; error: string; kind: string }[], error: null as string | null };
  if (!qboKeysSet()) return { ...base, ok: null as boolean | null, connected: false };
  if (!t?.refreshToken) return { ...base, ok: null as boolean | null, connected: false };
  try {
    type Acct = { Id: string; Name: string; FullyQualifiedName?: string; AccountType: string; Classification?: string; Active?: boolean };
    const [items, accounts] = await Promise.all([
      query<{ Id: string; Name: string; FullyQualifiedName?: string; Type: string }>("Item", "Type IN ('Service', 'NonInventory') AND Active = true"),
      query<Acct>("Account", "Active = true"),
    ]);
    const nm = (a: { Name: string; FullyQualifiedName?: string }) => a.FullyQualifiedName || a.Name;
    const [grouped, problems] = await Promise.all([
      db.qboLink.groupBy({ by: ["kind"], where: { realmId: t.realmId, qboId: { not: null } }, _count: true }),
      db.qboLink.findMany({ where: { realmId: t.realmId, error: { not: null } }, orderBy: { syncedAt: "desc" }, take: 25, select: { label: true, error: true, kind: true } }),
    ]);
    return { ...base, ok: true as boolean | null, connected: true,
      items: items.map((i) => ({ id: i.Id, name: nm(i) })).sort((a, b) => a.name.localeCompare(b.name)),
      expenseAccounts: accounts.filter((a) => a.Classification === "Expense").map((a) => ({ id: a.Id, name: `${nm(a)} (${a.AccountType})` })).sort((a, b) => a.name.localeCompare(b.name)),
      depositAccounts: accounts.filter((a) => ["Bank", "Other Current Asset"].includes(a.AccountType) && !/undeposited/i.test(a.Name)).map((a) => ({ id: a.Id, name: nm(a) })).sort((a, b) => a.name.localeCompare(b.name)),
      counts: Object.fromEntries(grouped.map((g) => [g.kind, g._count])),
      problems: problems.map((p) => ({ label: p.label ?? p.kind, error: p.error!, kind: p.kind })) };
  } catch (e) {
    return { ...base, ok: false as boolean | null, connected: true, error: (e as Error).message };
  }
}
