/**
 * GoodLeap (financing). Checked against GoodLeap's Developer API v2.0 spec (developer.goodleap.com):
 *   Basic auth (Org ID : Org Key), base https://api.goodleap.com/posfinancing/rest/v2
 *   (sandbox: https://sandbox01-api.goodleap.com/posfinancing/rest/v2, with separate sandbox keys)
 *   GET /categories, /promotions, /offers?categoryId&promotionIds[], /payments?amount&offerIds[n]&promotionIds[]
 *   GET /loans/:id, /loans/:id/status, /loans?referenceNumber=   POST /loans/:id/milestones { name: "INSTALL_COMPLETE" }
 * Values are still read defensively and the raw replies are kept.
 * Netlify env: GOODLEAP_ORG_ID, GOODLEAP_ORG_KEY, optional GOODLEAP_BASE_URL (defaults to production).
 */
import { Prisma } from "@prisma/client";
import { db } from "./db";
import { advanceIfReady, depositFor } from "./contracts";
import { audit } from "./audit";
import { integrationOn, switchedOffMessage } from "./integration-switch";
import { goodleapPlans, type Plan } from "./goodleap-plans";

export const GOODLEAP_PRODUCTION_URL = "https://api.goodleap.com/posfinancing/rest/v2";
const base = () => ((process.env.GOODLEAP_BASE_URL ?? "").trim() || GOODLEAP_PRODUCTION_URL).replace(/\/$/, "");
export const goodleapBaseUrl = base;
const orgId = () => (process.env.GOODLEAP_ORG_ID ?? "").trim();
const orgKey = () => (process.env.GOODLEAP_ORG_KEY ?? "").trim();
export const goodleapKeysSet = () => !!base() && !!orgId() && !!orgKey();
/** Keys set and not switched off in Settings > Integrations. */
export const goodleapReady = async () => goodleapKeysSet() && await integrationOn("goodleap");

async function gl<T = unknown>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  if (goodleapKeysSet() && !(await integrationOn("goodleap"))) throw new Error(switchedOffMessage("goodleap"));
  if (!goodleapKeysSet()) throw new Error("GOODLEAP_ORG_ID and GOODLEAP_ORG_KEY must both be set in Netlify.");
  const res = await fetch(`${base()}${path}`, { method, cache: "no-store", signal: AbortSignal.timeout(10_000),
    headers: { Authorization: `Basic ${Buffer.from(`${orgId()}:${orgKey()}`).toString("base64")}`, Accept: "application/json", ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let j: unknown = null;
  try { j = text ? JSON.parse(text) : null; } catch { j = text; }
  if (!res.ok) {
    const msg = typeof j === "object" && j ? (pickStr(j, ["message", "error", "detail", "title"]) ?? JSON.stringify(j).slice(0, 200)) : String(j).slice(0, 200);
    const why = res.status === 401 ? "the Org ID or Org Key was rejected" : res.status === 403 ? "not allowed for this organization" : res.status === 404 ? "not found" : `error ${res.status}`;
    throw new Error(`GoodLeap: ${why}${msg ? ` (${msg})` : ""}`);
  }
  return j as T;
}

// ── Reading unknown JSON ──
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
/** First string/number found under any of `keys`, searching nested objects breadth-first. */
function pick(v: unknown, keys: string[], depth = 3): unknown {
  let level: unknown[] = [v];
  for (let d = 0; d <= depth && level.length; d++) {
    for (const o of level) if (isObj(o)) for (const k of keys) {
      const x = o[k];
      if (typeof x === "string" || typeof x === "number" || typeof x === "boolean") return x;
      if (isObj(x) && ("value" in x) && (typeof x.value === "number" || typeof x.value === "string")) return x.value; // { type: "USD", value: 123 }
    }
    level = level.flatMap((o) => (isObj(o) ? Object.values(o).filter((x) => isObj(x) || Array.isArray(x)).flatMap((x) => (Array.isArray(x) ? x : [x])) : []));
  }
  return undefined;
}
const pickStr = (v: unknown, keys: string[]) => { const x = pick(v, keys); return x === undefined || x === null || x === "" ? null : String(x); };
const pickNum = (v: unknown, keys: string[]) => { const x = Number(pick(v, keys)); return Number.isFinite(x) ? x : null; };
const list = (v: unknown): Obj[] => (Array.isArray(v) ? v : isObj(v) && Array.isArray(v.data) ? v.data : isObj(v) && Array.isArray(v.items) ? v.items : []).filter(isObj);
const toJson = (v: unknown) => (v === undefined || v === null ? Prisma.DbNull : (v as Prisma.InputJsonValue));

/**
 * GoodLeap replies kept in memory and in the Setting table (key "cache.goodleap.<name>"), so a cold Netlify function
 * doesn't wait on GoodLeap either. `key` ties the entry to the keys/account it came from.
 */
const memo = new Map<string, { at: number; key: string; v: unknown }>();
async function cached<T>(name: string, key: string, ttlMs: number, fetcher: () => Promise<T>, keep: (v: T) => boolean = () => true): Promise<T> {
  const fresh = (e?: { at: number; key: string } | null) => !!e && e.key === key && Date.now() - e.at < ttlMs;
  const m = memo.get(name);
  if (m && fresh(m)) return m.v as T;
  const row = await db.setting.findUnique({ where: { key: `cache.goodleap.${name}` } }).catch(() => null);
  const saved = row && isObj(row.value) ? (row.value as { at: number; key: string; v: T }) : null;
  if (saved && fresh(saved)) { memo.set(name, saved); return saved.v; }
  const v = await fetcher();
  if (keep(v)) {
    const e = { at: Date.now(), key, v };
    memo.set(name, e);
    await db.setting.upsert({ where: { key: `cache.goodleap.${name}` }, update: { value: e as unknown as Prisma.InputJsonValue }, create: { key: `cache.goodleap.${name}`, value: e as unknown as Prisma.InputJsonValue } }).catch(() => null);
  }
  return v;
}
const acct = () => `${base()}|${orgId()}`;

export const pretty = (s?: string | null) => (s ? s.toLowerCase().replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase()) : "Unknown");

// ── Status / setup ──
export async function goodleapCategories() {
  return list(await gl("GET", "/categories")).map((c) => ({ id: String(c.id ?? ""), name: String(c.name ?? c.id ?? "") })).filter((c) => c.id);
}

export async function goodleapStatus() {
  const keys = { GOODLEAP_ORG_ID: !!orgId(), GOODLEAP_ORG_KEY: !!orgKey() };
  const where = { baseUrl: base(), sandbox: /sandbox/i.test(base()) };
  if (!goodleapKeysSet()) return { ...where, keys, ok: null as boolean | null, error: null as string | null, categories: [] as { id: string; name: string }[] };
  try { return { ...where, keys, ok: true, error: null, categories: await goodleapCategories() }; }
  catch (e) { return { ...where, keys, ok: false, error: (e as Error).message, categories: [] }; }
}

/**
 * The install category from Settings, checked against GoodLeap's current list. Sandbox and production use different
 * category IDs, so after switching keys the saved one can be stale: then fall back to Home Improvement.
 */
async function categoryId() {
  const row = await db.setting.findUnique({ where: { key: "goodleap.categoryId" } });
  const saved = row?.value ? String(row.value) : null;
  let cats: { id: string; name: string }[];
  try { cats = await cached("categories", acct(), 6 * 3_600_000, goodleapCategories, (l) => l.length > 0); } catch { return saved; }
  if (saved && cats.some((c) => c.id === saved)) return saved;
  return cats.find((c) => /home\s*improvement/i.test(c.name))?.id ?? (cats.length === 1 ? cats[0].id : null);
}

// ── Payment options for a quote ──
/** GoodLeap's production AutoPay promotion (Jordan at GoodLeap, 2026-12-10). Used when /promotions lists it or names none. */
const AUTOPAY_PROMO = "26d09475-32ec-448c-bb43-9f70aea55644";
async function autopayPromotionId() {
  return cached("autopayPromo2", acct(), 6 * 3_600_000, async () => {
    const promos = list(await gl("GET", "/promotions").catch(() => []));
    if (promos.some((p) => String(p.id) === AUTOPAY_PROMO)) return AUTOPAY_PROMO;
    const ach = promos.find((p) => /ach|autopay/i.test(String(p.name ?? "")));
    return ach ? String(ach.id) : /sandbox/i.test(base()) ? null : AUTOPAY_PROMO;
  });
}

const state = "AZ"; // Ryze installs in Arizona

/** The monthly payment GoodLeap quotes: the "INITIAL" calculation (what the customer pays at first), rounded. */
function monthlyFrom(p: Obj | undefined): number | null {
  if (!p) return null;
  const calcs = Array.isArray(p.calculations) ? p.calculations.filter(isObj) : [];
  const c = calcs.find((x) => x.type === "INITIAL") ?? calcs.find((x) => x.type === "ADJUSTED_WO_PAYDOWN") ?? calcs[0];
  if (c) for (const k of ["roundedAmount", "amount"]) { const v = c[k]; const n = Number(isObj(v) ? v.value : v); if (Number.isFinite(n) && n > 0) return n; }
  return pickNum(p, ["monthlyPayment", "paymentAmount", "payment"]);
}

/**
 * GET /payments for several offers. GoodLeap's spec examples send offerIds comma-separated, while its older Postman
 * collection used offerIds[0]=…; try the documented form first and fall back to the other.
 */
async function offerPayments(offerIds: string[], amount: number, promo: string | null): Promise<Obj[]> {
  const forms: ((q: URLSearchParams) => void)[] = [
    (q) => { q.set("offerIds", offerIds.join(",")); if (promo) q.set("promotionIds", promo); },
    (q) => { offerIds.forEach((id, i) => q.append(`offerIds[${i}]`, id)); if (promo) q.append("promotionIds[]", promo); },
  ];
  let lastErr: unknown = null;
  for (const add of forms) {
    const q = new URLSearchParams({ amount: Math.min(250_000, amount).toFixed(2) });
    add(q);
    try { const rows = list(await gl("GET", `/payments?${q}`)); if (rows.length) return rows; } catch (e) { lastErr = e; }
  }
  if (lastErr) console.error("GoodLeap payments", lastErr);
  return [];
}

/** GoodLeap's offer "term" is in years (2, 3, 5, …); show months. */
const termMonths = (t: number | null) => (t == null ? null : t <= 30 ? t * 12 : t);

export type PaymentOption = { offerId: string; name: string; monthly: number | null; termMonths: number | null; apr: number | null;
  /** Dealer fee % from Ryze's plan list (reps only, never show customers). */ fee?: number | null; goodleapName?: string };

/** "10 yr 8.99%", "No interest, no payment 12 mo", "Any term 13.49%" → what to match on. */
export function planKey(name: string) {
  const n = name.toLowerCase();
  const yr = n.match(/(\d+)\s*-?\s*(?:yr|year)/), mo = n.match(/(\d+)\s*-?\s*(?:mo|month)/);
  const rate = n.match(/(\d+(?:\.\d+)?)\s*%/);
  const noInterest = /no\s*interest|same\s*as\s*cash|deferred/.test(n);
  return { months: yr ? Number(yr[1]) * 12 : mo ? Number(mo[1]) : null, rate: rate ? Number(rate[1]) : noInterest ? 0 : null,
    noInterest, noPayment: /no\s*payment|deferred/.test(n), anyTerm: /any\s*(term|year)/.test(n) };
}

/** The plan from Ryze's list (Payouts → GoodLeap dealer fees) that a GoodLeap program is, or null. */
function matchPlan(plans: Plan[], o: { name: string; termMonths: number | null; apr: number | null }) {
  const g = planKey(o.name);
  const months = o.termMonths ?? g.months;
  const apr = o.apr ?? g.rate;
  const near = (a: number | null, b: number | null) => a != null && b != null && Math.abs(a - b) < 0.02;
  for (const p of plans) {
    const k = planKey(p.name);
    if (k.noInterest) {
      // Promo plans: match on the "no interest" / "no payment" wording and the promo length.
      if (!g.noInterest || k.noPayment !== g.noPayment) continue;
      if (k.months && g.months && k.months !== g.months) continue;
      return p;
    }
    if (g.noInterest || k.rate == null || !(near(apr, k.rate) || near(g.rate, k.rate))) continue;
    if (k.anyTerm || near(months, k.months)) return p;
  }
  return null;
}

/**
 * Which of Ryze's plans a GoodLeap loan is on, from the loan data GoodLeap sends back (David 2026-12-09: the PM
 * shouldn't have to pick it at commission time). Field names vary, so it looks for the program name, term and APR.
 */
export function planFromLoan(plans: Plan[], raw: unknown): Plan | null {
  if (!plans.length || !isObj(raw)) return null;
  const name = pickStr(raw, ["offerName", "productName", "productDescription", "programName", "planName", "offerDescription"]) ?? "";
  const apr = pickNum(raw, ["apr", "interestRate", "aprPercent", "rate"]);
  if (!name && apr == null) return null;
  return matchPlan(plans, { name, termMonths: termMonths(pickNum(raw, ["term", "termMonths", "termInMonths", "loanTerm"])), apr });
}

/** Saves the plan on the quote (it's what the commission uses) unless someone already picked one or typed the fee in. */
async function rememberPlan(quoteId: string | null, plan: Plan | null, overwrite = false) {
  if (!quoteId || !plan) return;
  await db.quote.updateMany({ where: { id: quoteId, ...(overwrite ? {} : { goodleapPlan: null, dealerFeePercent: null }) }, data: { goodleapPlan: plan.name, dealerFeePercent: plan.fee } }).catch(() => {});
}

/** The plan a GoodLeap offer id is, from the cached offer list. */
async function planForOffer(offerId: string): Promise<Plan | null> {
  const cat = await categoryId();
  if (!cat) return null;
  const offers = await categoryOffers(cat);
  const o = offers.find((x) => String(x.id) === offerId);
  if (!o) return null;
  return matchPlan(await goodleapPlans(), { name: pickStr(o, ["name", "productName", "productDescription"]) ?? "",
    termMonths: termMonths(pickNum(o, ["term", "termMonths", "termInMonths", "loanTerm"])), apr: pickNum(o, ["apr", "rate", "interestRate", "aprPercent"]) });
}

/** Every program for the category (all pages), kept 6 hours so the proposal and quote pages don't wait on GoodLeap each time. */
async function categoryOffers(cat: string): Promise<Obj[]> {
  return cached("offers2", `${acct()}|${cat}`, 6 * 3_600_000, () => fetchOffers(cat), (l) => l.length > 0);
}
/**
 * GoodLeap only returns the AutoPay APR (0.5% lower) when the AutoPay promotion is in the /offers request (Jordan at
 * GoodLeap, 2026-12-10); without it every rate is 0.5% higher and Ryze's plans don't match. Ask with the promotion,
 * then without it for programs that don't take AutoPay; the AutoPay version wins.
 */
async function fetchOffers(cat: string): Promise<Obj[]> {
  const promo = await autopayPromotionId();
  const [withPromo, plain] = await Promise.all([promo ? offerPages(cat, promo).catch(() => [] as Obj[]) : Promise.resolve([] as Obj[]), offerPages(cat, null)]);
  const ids = new Set(withPromo.map((o) => String(o.id)));
  let offers: Obj[] = [...withPromo.map((o): Obj => ({ ...o, autopay: true })), ...plain.filter((o) => !ids.has(String(o.id)))];
  // Offers list the states they're good in; keep the ones for Ryze's state, in case GoodLeap ignored the filter.
  offers = offers.filter((o) => !Array.isArray(o.states) || !o.states.length || o.states.includes(state));
  return offers.sort((x, y) => (Number(x.term) || 0) - (Number(y.term) || 0) || (Number(x.rate) || 0) - (Number(y.rate) || 0));
}
async function offerPages(cat: string, promo: string | null): Promise<Obj[]> {
  const offers: Obj[] = [];
  let after: string | null = null;
  for (let page = 0; page < 6; page++) {
    const qs = new URLSearchParams({ categoryId: cat, pageSize: "100" });
    if (promo) qs.append("promotionIds[]", promo);
    if (after) qs.set("pageAfter", after);
    const res = await gl<Obj>("GET", `/offers?${qs}`);
    const rows = list(res);
    offers.push(...rows);
    const last = rows.at(-1);
    const cursor = last && isObj(last.meta) ? String(last.meta.cursor ?? "") : "";
    const next = isObj(res) && isObj(res.links) ? String(res.links.next ?? "") : "";
    if (!rows.length || !cursor || !next) break;
    after = cursor;
  }
  return [...new Map(offers.map((o) => [String(o.id), o])).values()];
}

/** GoodLeap's offers for Ryze's install category with the estimated monthly payment for `amount` (autopay rate). */
export async function paymentOptions(amount: number): Promise<{ options: PaymentOption[]; error?: string; missing?: string[]; unfiltered?: boolean } | null> {
  if (amount <= 0 || !(await goodleapReady())) return null;
  const cat = await categoryId();
  if (!cat) return { options: [], error: "Pick your install category in Settings → Integrations → GoodLeap." };
  try {
    const promo = await autopayPromotionId();
    let offers = await categoryOffers(cat);
    if (!offers.length) return { options: [], error: "GoodLeap has no loan programs for this install category. Check the category in Settings → Integrations → GoodLeap, or ask GoodLeap which programs are turned on for your account." };
    const info = (o: Obj, i: number) => ({ offerId: String(o.id), name: pickStr(o, ["name", "productName", "productDescription"]) ?? `Offer ${i + 1}`,
      termMonths: termMonths(pickNum(o, ["term", "termMonths", "termInMonths", "loanTerm"])), apr: pickNum(o, ["apr", "rate", "interestRate", "aprPercent"]) });
    // Only the plans Ryze carries (Payouts → GoodLeap dealer fees), named as Ryze names them, with the dealer fee.
    // Matched before asking for payments so GoodLeap only prices those.
    const plans = await goodleapPlans().catch(() => [] as Plan[]);
    // AutoPay versions first, so a plan matches its AutoPay program before a plain one with the same rate.
    const all = offers.map((o, i) => ({ o, i: info(o, i) })).sort((a, b) => Number(b.o.autopay === true) - Number(a.o.autopay === true));
    const seen = new Set<string>();
    const matched = plans.length ? all.map((x) => ({ ...x, p: matchPlan(plans, x.i) })).filter((x) => x.p && !seen.has(x.p.name) && !!seen.add(x.p.name))
      .sort((a, b) => plans.indexOf(a.p!) - plans.indexOf(b.p!)) : [];
    const unfiltered = !matched.length;
    const chosen = unfiltered ? all.slice(0, 40).map((x) => ({ ...x, p: null as Plan | null })) : matched;
    offers = chosen.map((x) => x.o);
    // Autopay rate where the program has the autopay promotion; the plain rate for the rest. Asked in parallel, 20 at a time.
    const withPromo = promo ? offers.filter((o) => o.autopay === true || (Array.isArray(o.promotionIds) && o.promotionIds.map(String).includes(promo))) : [];
    const plain = offers.filter((o) => !withPromo.includes(o));
    const chunks = (a: Obj[]) => Array.from({ length: Math.ceil(a.length / 20) }, (_, k) => a.slice(k * 20, k * 20 + 20).map((o) => String(o.id)));
    const pays = (await Promise.all([...chunks(withPromo).map((ids) => offerPayments(ids, amount, promo)), ...chunks(plain).map((ids) => offerPayments(ids, amount, null))])).flat();
    const options: PaymentOption[] = chosen.map(({ i, p: plan }) => {
      const p = pays.find((x) => String(x.offerId ?? "") === i.offerId);
      return { ...i, monthly: monthlyFrom(p),
        termMonths: i.termMonths ?? termMonths(pickNum(p, ["term", "termMonths", "termInMonths"])), apr: i.apr ?? pickNum(p, ["apr", "rate", "interestRate"]),
        ...(plan ? { name: plan.name, goodleapName: i.name, fee: plan.fee } : {}) };
    });
    if (!plans.length) return { options };
    return { options, unfiltered, missing: plans.filter((p) => !seen.has(p.name)).map((p) => p.name) };
  } catch (e) { return { options: [], error: (e as Error).message }; }
}

/**
 * "As low as $X/mo" on the proposal: the lowest monthly per financed dollar, saved in the Setting table.
 * The proposal reads the saved number and refreshes it after the page is sent, so it never waits on GoodLeap.
 */
export async function savedMonthlyFactor(): Promise<{ factor: number | null; stale: boolean }> {
  const row = await db.setting.findUnique({ where: { key: "cache.goodleap.monthlyFactor2" } }).catch(() => null);
  const v = row && isObj(row.value) ? (row.value as { at?: number; key?: string; factor?: number }) : null;
  if (!v || v.key !== acct() || !v.factor) return { factor: null, stale: true };
  return { factor: v.factor, stale: Date.now() - (v.at ?? 0) > 6 * 3_600_000 };
}
export async function refreshMonthlyFactor(amount: number) {
  const po = await paymentOptions(amount).catch(() => null);
  const best = po?.options.map((o) => o.monthly).filter((m): m is number => !!m).sort((a, b) => a - b)[0];
  if (!best) return;
  const value = { at: Date.now(), key: acct(), factor: best / amount } as unknown as Prisma.InputJsonValue;
  await db.setting.upsert({ where: { key: "cache.goodleap.monthlyFactor2" }, update: { value }, create: { key: "cache.goodleap.monthlyFactor2", value } }).catch(() => null);
}

// ── Loans ──
async function fetchLoan(loanId: string) {
  const [loan, status] = await Promise.all([gl("GET", `/loans/${encodeURIComponent(loanId)}`), gl("GET", `/loans/${encodeURIComponent(loanId)}/status`).catch(() => null)]);
  const st = pickStr(status, ["status", "loanStatus", "state", "stage", "currentStatus", "name"]) ?? pickStr(loan, ["status", "loanStatus", "state", "stage"]);
  const first = pickStr(loan, ["firstName"]), last = pickStr(loan, ["lastName"]);
  return { raw: loan, rawStatus: status, status: st, amount: pickNum(loan, ["amount", "loanAmount", "financedAmount"]),
    applicantName: [first, last].filter(Boolean).join(" ") || pickStr(loan, ["applicantName", "name"]), referenceNumber: pickStr(loan, ["referenceNumber"]) };
}

/** Links a GoodLeap loan (by its ID) to a customer, their open deal and latest job. */
export async function linkLoan(p: { loanId: string; customerId: string; jobId?: string | null }, userId: string) {
  const loanId = p.loanId.trim().replace(/^.*\/loans?\//i, "").replace(/[/?#].*$/, "");
  if (!loanId) throw new Error("Paste the GoodLeap loan ID.");
  const taken = await db.financingLoan.findUnique({ where: { goodleapLoanId: loanId } });
  if (taken && taken.customerId !== p.customerId) throw new Error("That loan is already linked to another customer.");
  const info = await fetchLoan(loanId);
  const opp = await db.opportunity.findFirst({ where: { customerId: p.customerId }, orderBy: [{ updatedAt: "desc" }], select: { id: true } });
  const job = p.jobId ? { id: p.jobId } : await db.job.findFirst({ where: { customerId: p.customerId }, orderBy: { createdAt: "desc" }, select: { id: true } });
  const data = { status: info.status, amount: info.amount, applicantName: info.applicantName, referenceNumber: info.referenceNumber, raw: toJson(info.raw), rawStatus: toJson(info.rawStatus), lastCheckedAt: new Date(), lastError: null };
  const loan = await db.financingLoan.upsert({ where: { goodleapLoanId: loanId }, update: { ...data, jobId: job?.id ?? taken?.jobId ?? null },
    create: { goodleapLoanId: loanId, customerId: p.customerId, opportunityId: opp?.id ?? null, jobId: job?.id ?? null, createdById: userId, ...data } });
  if (!taken) await db.activity.create({ data: { type: "financing", body: `GoodLeap loan linked${info.amount ? ` ($${info.amount.toLocaleString("en-US")})` : ""}: ${pretty(info.status)}`, customerId: p.customerId, opportunityId: opp?.id ?? null, userId } });
  await audit(userId, "financing_loan", loan.id, taken ? "refresh" : "link", { goodleapLoanId: loanId });
  return loan;
}

/** Re-reads one loan; logs a note on the customer when its status changes. */
export async function refreshLoan(id: string) {
  const l = await db.financingLoan.findUniqueOrThrow({ where: { id } });
  try {
    let loanId = l.goodleapLoanId;
    if (!loanId) {
      // A ShareApp application: the loan exists once the customer submits it.
      if (!l.referenceNumber) return;
      const found = list(await gl("GET", `/loans?${new URLSearchParams({ referenceNumber: l.referenceNumber })}`)).at(-1);
      if (!found?.id) { await db.financingLoan.update({ where: { id }, data: { lastCheckedAt: new Date(), lastError: null } }); return; }
      loanId = String(found.id);
      if (await db.financingLoan.findFirst({ where: { goodleapLoanId: loanId, NOT: { id } } })) return;
      await db.financingLoan.update({ where: { id }, data: { goodleapLoanId: loanId } });
      await db.activity.create({ data: { type: "financing", body: "Customer submitted the GoodLeap application", customerId: l.customerId, opportunityId: l.opportunityId } });
    }
    const info = await fetchLoan(loanId);
    // Fill in the quote's plan from the loan if nobody picked one yet.
    if (l.quoteId) await rememberPlan(l.quoteId, planFromLoan(await goodleapPlans().catch(() => []), info.raw));
    await db.financingLoan.update({ where: { id }, data: { status: info.status, amount: info.amount ?? l.amount, applicantName: info.applicantName ?? l.applicantName,
      raw: toJson(info.raw), rawStatus: toJson(info.rawStatus), lastCheckedAt: new Date(), lastError: null } });
    if (info.status && info.status !== l.status)
      await db.activity.create({ data: { type: "financing", body: `GoodLeap loan is now ${pretty(info.status)}${l.status ? ` (was ${pretty(l.status)})` : ""}`, customerId: l.customerId, opportunityId: l.opportunityId, jobId: l.jobId } });
    // Approved by GoodLeap: the signed contract can move on to Schedule Install once the deposit is in.
    if (l.quoteId && info.status !== l.status) {
      const c = await db.contract.findUnique({ where: { quoteId: l.quoteId }, select: { id: true, status: true } });
      if (c?.status === "signed") await advanceIfReady(c.id, null);
    }
  } catch (e) {
    await db.financingLoan.update({ where: { id }, data: { lastCheckedAt: new Date(), lastError: (e as Error).message.slice(0, 300) } });
  }
}

const DONE = /fund|sold|paid|complete|closed|cancel|declin|denied|withdraw|expire/i;
/** Hourly: refresh every loan that isn't finished. */
export async function refreshOpenLoans() {
  if (!(await goodleapReady())) return 0;
  const open = await db.financingLoan.findMany({ where: { OR: [{ status: null }, { NOT: { status: { contains: "FUND", mode: "insensitive" } } }],
    createdAt: { gte: new Date(Date.now() - 180 * 86_400_000) } }, select: { id: true, status: true }, take: 200 });
  let n = 0;
  for (const l of open) { if (l.status && DONE.test(l.status)) continue; await refreshLoan(l.id); n++; }
  return n;
}

/**
 * ShareApp: GoodLeap emails the customer a link to apply on GoodLeap's own site (their SSN and income never touch the CRM).
 * The quote's reference number ties the loan back here; the hourly check picks it up once they submit.
 */
export async function sendApplication(p: { quoteId: string; offerId: string; email: string; here?: boolean; returnUrl?: string }, userId: string | null) {
  const q = await db.quote.findUniqueOrThrow({ where: { id: p.quoteId }, include: { customer: true, property: true } });
  if (q.customer.isTest) throw new Error("This is a practice customer, so nothing goes to GoodLeap.");
  const email = p.email.trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error("Enter the customer's email address.");
  if (!p.offerId) throw new Error("Pick a loan program.");
  // GoodLeap finances what's left after the deposit (10% down by default).
  const amount = Math.round((Number(q.total) - (await depositFor(q.id))) * 100) / 100;
  if (amount <= 0) throw new Error("The quote total is $0.");
  const parts = q.customer.displayName.trim().split(/\s+/);
  const firstName = q.customer.firstName || parts[0] || q.customer.displayName;
  const lastName = q.customer.lastName || parts.slice(1).join(" ") || "-";
  const ref = `RYZE-Q${q.number}`;
  const body = { offerId: p.offerId, state: (q.property?.state || q.customer.billingState || "AZ").slice(0, 2).toUpperCase(),
    amount: { type: "USD", value: Math.round(amount * 100) / 100 }, applicant: { firstName, lastName, email }, referenceNumber: ref,
    // "Apply now on this iPad": no email; the rep opens GoodLeap's application right away. (GoodLeap rejects
    // decisionPageOptions.redirectUrl for Ryze's org: "Redirect url property is not allowed", so there's no auto-return.)
    sendEmail: !p.here,
    // Payment options on the quote are the autopay (ACH) rate, so the application asks for autopay too.
    enrollments: ["AUTOPAY"] };
  // GoodLeap only lets a sales rep who has a GoodLeap user share an application. Try the rep sending it,
  // then the fallback user from Settings → Integrations.
  const submitters = await submittersFor(userId);
  let res: Obj | null = null;
  for (const [i, submittingUser] of submitters.entries()) {
    try { res = await gl<Obj>("POST", "/loans-share", { ...body, submittingUser }); break; }
    catch (e) {
      if (!/LOAN_SHARE_REQUIRES_VALID_SALES_REP/.test((e as Error).message)) throw e;
      if (i === submitters.length - 1) throw new Error(`GoodLeap doesn't have a user for ${submitters.map((s) => s.email).join(" or ")}, so it won't send the application. `
        + "Add that person as a user in GoodLeap's Origin portal (same email as their RyzeOS login), or set the GoodLeap fallback user in Settings → Integrations.");
    }
  }
  if (!res) throw new Error("GoodLeap didn't send the application.");
  const link = pickStr(res, ["link", "url", "applicationUrl"]);
  const loan = await db.financingLoan.upsert({ where: { referenceNumber: ref },
    update: { shareLink: link, shareEmail: email, amount, quoteId: q.id },
    create: { referenceNumber: ref, customerId: q.customerId, opportunityId: q.opportunityId, quoteId: q.id, shareLink: link, shareEmail: email, amount, status: "APPLICATION_SENT", createdById: userId } });
  if (!q.customer.email) await db.customer.update({ where: { id: q.customerId }, data: { email } });
  await db.activity.create({ data: { type: "financing", body: `GoodLeap application ${p.here ? "started on the rep's iPad" : `sent to ${email}`} for $${amount.toLocaleString("en-US", { minimumFractionDigits: 2 })} (quote #${q.number})`,
    customerId: q.customerId, opportunityId: q.opportunityId, userId } });
  await audit(userId, "financing_loan", loan.id, p.here ? "apply_here" : "share_app", { quoteId: q.id, offerId: p.offerId, amount });
  // The program the application went out on is the customer's plan: save it on the quote for the commission.
  await rememberPlan(q.id, await planForOffer(p.offerId).catch(() => null), true);
  if (p.here && !link) throw new Error("GoodLeap didn't return an application link. Try Email application instead.");
  return { link };
}

/** Who GoodLeap should see as the sales rep: the RyzeOS user sending it, then the fallback user from Settings. */
async function submittersFor(userId: string | null) {
  const row = await db.setting.findUnique({ where: { key: "goodleap.submitterEmail" } });
  const fallback = row?.value ? String(row.value).trim().toLowerCase() : "";
  const people: { firstName: string; lastName: string; email: string; phone?: string }[] = [];
  const add = (u: { name: string; email: string; phone: string | null }) => {
    const email = u.email.trim().toLowerCase();
    if (!email || people.some((x) => x.email === email)) return;
    const [first, ...rest] = (u.name || email.split("@")[0]).trim().split(/\s+/);
    const phone = (u.phone ?? "").replace(/\D/g, "").slice(-10);
    people.push({ firstName: first || "Ryze", lastName: rest.join(" ") || "Team", email, ...(phone.length === 10 ? { phone } : {}) });
  };
  if (userId) { const u = await db.user.findUnique({ where: { id: userId }, select: { name: true, email: true, phone: true } }); if (u) add(u); }
  if (fallback) add((await db.user.findUnique({ where: { email: fallback }, select: { name: true, email: true, phone: true } })) ?? { name: "", email: fallback, phone: null });
  if (!people.length) throw new Error("Set the GoodLeap fallback user in Settings → Integrations so GoodLeap knows which sales rep is sending this.");
  return people;
}

/** Tells GoodLeap the install is done (this is what releases the install funding). */
export async function markInstallComplete(id: string, userId: string) {
  const l = await db.financingLoan.findUniqueOrThrow({ where: { id } });
  if (l.installCompleteAt) throw new Error("Install complete was already sent to GoodLeap for this loan.");
  if (!l.goodleapLoanId) throw new Error("The customer hasn't submitted this GoodLeap application yet.");
  await gl("POST", `/loans/${encodeURIComponent(l.goodleapLoanId)}/milestones`, { name: "INSTALL_COMPLETE", completedAt: new Date().toISOString() });
  await db.financingLoan.update({ where: { id }, data: { installCompleteAt: new Date() } });
  await db.activity.create({ data: { type: "financing", body: "Install complete sent to GoodLeap", customerId: l.customerId, opportunityId: l.opportunityId, jobId: l.jobId, userId } });
  await audit(userId, "financing_loan", id, "install_complete", { goodleapLoanId: l.goodleapLoanId });
  await refreshLoan(id);
}
