/**
 * Jobber's GraphQL API, read-only (Settings > Jobber migration).
 *
 * - OAuth 2.0 authorization code flow with PKCE. The app's Client ID and Secret live only in Netlify env vars
 *   (JOBBER_CLIENT_ID, JOBBER_CLIENT_SECRET). The access and refresh tokens Jobber hands back are stored
 *   encrypted (AES-256-GCM, key derived from AUTH_SECRET) in the Setting row "jobber.oauth", never sent to a browser.
 * - Every request is a query. This file has no way to send a mutation: `gql` refuses any document that isn't a query.
 * - Jobber's limits: 2,500 requests per 5 minutes, and a query-cost "bucket" of 10,000 points that refills at
 *   500 points a second. Responses report the bucket in extensions.cost; we wait for it to refill, retry on
 *   THROTTLED / 429 / 5xx / network errors, and stop cleanly (OutOfTime) when a step's time is up so the run resumes later.
 * - Field names change between API versions, so queries are built from the live schema (introspection):
 *   any field we ask for that this version doesn't have is left out instead of failing the whole query.
 */
import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { db } from "../db";

/** JOBBER_API_BASE exists only to point a local test copy at a mock server. */
const BASE = process.env.JOBBER_API_BASE || "https://api.getjobber.com";
export const JOBBER_API = `${BASE}/api/graphql`;
export const JOBBER_AUTHORIZE = `${BASE}/api/oauth/authorize`;
export const JOBBER_TOKEN = `${BASE}/api/oauth/token`;
/** Newest version we know of; JOBBER_API_VERSION overrides it. If Jobber says a version is retired we switch to the newest one it names. */
export const DEFAULT_VERSION = "2025-04-16";

const TOKEN_KEY = "jobber.oauth";
const SCHEMA_KEY = "jobber.schema";

export const jobberConfigured = () => !!(process.env.JOBBER_CLIENT_ID && process.env.JOBBER_CLIENT_SECRET);

// ───────────── Token storage (encrypted at rest) ─────────────

type Tokens = { accessToken: string; refreshToken: string; expiresAt: number; accountId?: string; accountName?: string; connectedAt: string; connectedBy?: string; version?: string };

const key = () => createHash("sha256").update(`${process.env.AUTH_SECRET ?? ""}:jobber-tokens`).digest();

function encrypt(obj: object): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([c.update(JSON.stringify(obj), "utf8"), c.final()]);
  return [iv, c.getAuthTag(), body].map((b) => b.toString("base64")).join(".");
}

function decrypt<T>(s: string): T | null {
  try {
    const [iv, tag, body] = s.split(".").map((p) => Buffer.from(p, "base64"));
    const d = createDecipheriv("aes-256-gcm", key(), iv);
    d.setAuthTag(tag);
    return JSON.parse(Buffer.concat([d.update(body), d.final()]).toString("utf8")) as T;
  } catch { return null; }
}

async function loadTokens(): Promise<Tokens | null> {
  const row = await db.setting.findUnique({ where: { key: TOKEN_KEY } });
  const v = row?.value as { enc?: string } | null;
  return v?.enc ? decrypt<Tokens>(v.enc) : null;
}

async function saveTokens(t: Tokens) {
  const value = { enc: encrypt(t) };
  await db.setting.upsert({ where: { key: TOKEN_KEY }, update: { value }, create: { key: TOKEN_KEY, value } });
}

/** What the settings page may show about the connection (never the tokens). */
export async function connectionInfo() {
  const t = await loadTokens();
  return t ? { connected: true as const, accountName: t.accountName ?? null, accountId: t.accountId ?? null, connectedAt: t.connectedAt, version: t.version ?? null } : { connected: false as const };
}

/** Forgets the tokens on our side. (Jobber's own disconnect is a mutation, which this read-only tool never sends;
 *  remove the app in Jobber under Settings > Apps if you want Jobber to forget it too.) */
export async function forgetTokens() {
  await db.setting.deleteMany({ where: { key: { in: [TOKEN_KEY, SCHEMA_KEY] } } });
}

// ───────────── OAuth ─────────────

export function pkcePair() {
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  return { verifier, challenge, state: randomBytes(16).toString("base64url") };
}

export function authorizeUrl(redirectUri: string, state: string, challenge: string) {
  const u = new URL(JOBBER_AUTHORIZE);
  u.searchParams.set("response_type", "code");
  u.searchParams.set("client_id", process.env.JOBBER_CLIENT_ID ?? "");
  u.searchParams.set("redirect_uri", redirectUri);
  u.searchParams.set("state", state);
  u.searchParams.set("code_challenge", challenge);
  u.searchParams.set("code_challenge_method", "S256");
  return u.toString();
}

async function tokenRequest(body: Record<string, string>) {
  const res = await fetch(JOBBER_TOKEN, {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams({ client_id: process.env.JOBBER_CLIENT_ID ?? "", client_secret: process.env.JOBBER_CLIENT_SECRET ?? "", ...body }),
    signal: AbortSignal.timeout(5000),
  });
  const text = await res.text();
  let json: Record<string, unknown> = {};
  try { json = JSON.parse(text); } catch { /* not JSON */ }
  if (!res.ok || !json.access_token) throw new Error(`Jobber sign-in failed (${res.status}): ${String(json.error_description ?? json.error ?? text).slice(0, 200)}`);
  return json as { access_token: string; refresh_token: string; expires_in?: number };
}

/** Finishes "Connect Jobber": trades the one-time code for tokens and checks which Jobber account it is. */
export async function exchangeCode(code: string, redirectUri: string, verifier: string, userId: string) {
  const t = await tokenRequest({ grant_type: "authorization_code", code, redirect_uri: redirectUri, code_verifier: verifier });
  const tokens: Tokens = { accessToken: t.access_token, refreshToken: t.refresh_token, expiresAt: Date.now() + (t.expires_in ?? 3600) * 1000, connectedAt: new Date().toISOString(), connectedBy: userId };
  await saveTokens(tokens);
  await db.setting.deleteMany({ where: { key: SCHEMA_KEY } });
  const r = await gql<{ account: { id: string; name: string } }>("query { account { id name } }").catch(() => null);
  if (r?.data.account) await saveTokens({ ...(await loadTokens())!, accountId: r.data.account.id, accountName: r.data.account.name });
}

/** Jobber rotates refresh tokens: each refresh returns a new one and the old one stops working, so save before anything else. */
async function refresh(current: Tokens): Promise<Tokens> {
  // Another step may have refreshed a moment ago; use its token instead of spending ours twice.
  const latest = await loadTokens();
  if (latest && latest.refreshToken !== current.refreshToken && latest.expiresAt - Date.now() > 120_000) return latest;
  const t = await tokenRequest({ grant_type: "refresh_token", refresh_token: (latest ?? current).refreshToken });
  const next: Tokens = { ...(latest ?? current), accessToken: t.access_token, refreshToken: t.refresh_token ?? (latest ?? current).refreshToken, expiresAt: Date.now() + (t.expires_in ?? 3600) * 1000 };
  await saveTokens(next);
  return next;
}

// ───────────── Requests ─────────────

/** Thrown when a step runs out of time (or Jobber asks us to slow down longer than the step has left). The run resumes from its cursor. */
export class OutOfTime extends Error { constructor(why = "Out of time for this step") { super(why); } }

export type Cost = { requestedQueryCost?: number; actualQueryCost?: number; throttleStatus?: { maximumAvailable: number; currentlyAvailable: number; restoreRate: number } };
type GqlError = { message: string; extensions?: { code?: string; cost?: Cost } };

/** Jobber's points bucket as last seen, and when: it refills at restoreRate points a second, so the guess grows with time. */
let lastThrottle: (NonNullable<Cost["throttleStatus"]> & { at: number }) | null = null;
/** After a 429, don't ask Jobber again before this time (kept between steps on the same server copy). */
let slowDownUntil = 0;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Points Jobber has now, counting what refilled since we last heard from it. */
function availableNow() {
  if (!lastThrottle) return Infinity;
  const refilled = ((Date.now() - lastThrottle.at) / 1000) * (lastThrottle.restoreRate || 500);
  return Math.min(lastThrottle.maximumAvailable || Infinity, lastThrottle.currentlyAvailable + refilled);
}

/** Waits (if the step has time) until the bucket holds `cost` points. */
async function waitForPoints(cost: number, deadline: number) {
  if (!lastThrottle) return;
  // A page that costs more than the whole bucket can never be sent: the caller asks for fewer records.
  if (lastThrottle.maximumAvailable && cost > lastThrottle.maximumAvailable) throw new QueryTooCostly(`Query costs ${cost} points; Jobber allows ${lastThrottle.maximumAvailable}`);
  const have = availableNow();
  if (have >= cost) return;
  const ms = Math.ceil(((cost - have) / (lastThrottle.restoreRate || 500)) * 1000) + 250;
  // Only short waits. A long one would leave the step too little time to read the page and save what it read, so the
  // same page would be fetched over and over without progress. Stop instead: the refill keeps counting, and a later
  // step (they come about every second) sends it at its start.
  if (ms > 1500 || Date.now() + ms > deadline - 5000) throw new OutOfTime("Waiting for Jobber's rate limit to refill");
  await sleep(ms);
}

export class QueryTooCostly extends Error {}
/** Jobber didn't answer within the step's time (a page that big is too slow); also an OutOfTime, so the run carries on. */
export class QueryTooSlow extends OutOfTime {}

/**
 * Sends one read-only query. `expectCost` (from the last page of the same kind) lets us wait for the bucket
 * before sending instead of being throttled.
 */
export async function gql<T>(query: string, variables: Record<string, unknown> = {}, opts: { deadline?: number; expectCost?: number } = {}): Promise<{ data: T; cost?: Cost }> {
  if (!/^\s*(query\b|\{)/.test(query)) throw new Error("Only read-only queries can be sent to Jobber.");
  const deadline = opts.deadline ?? Date.now() + 60_000;
  let tokens = await loadTokens();
  if (!tokens) throw new Error("Jobber isn't connected. Tap Connect Jobber first.");
  if (Date.now() < slowDownUntil) {
    if (slowDownUntil > deadline - 1500) throw new OutOfTime("Jobber asked us to slow down (too many requests)");
    await sleep(slowDownUntil - Date.now());
  }
  if (opts.expectCost) await waitForPoints(opts.expectCost, deadline);
  let attempt = 0, refreshed = false;
  for (;;) {
    if (Date.now() > deadline - 1500) throw new OutOfTime();
    if (tokens.expiresAt - Date.now() < 60_000) tokens = await refresh(tokens);
    const version = process.env.JOBBER_API_VERSION || tokens.version || DEFAULT_VERSION;
    let res: Response;
    try {
      res = await fetch(JOBBER_API, {
        method: "POST",
        headers: { Authorization: `Bearer ${tokens.accessToken}`, "X-JOBBER-GRAPHQL-VERSION": version, "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ query, variables }),
        signal: AbortSignal.timeout(Math.max(2000, Math.min(25_000, deadline - Date.now() - 500))),
      });
    } catch (e) {
      // Too slow for this step: don't send the same heavy query again; the caller asks for fewer records.
      if ((e as Error)?.name === "TimeoutError") throw new QueryTooSlow("Jobber was slow to answer");
      if (++attempt > 3) throw new Error(`Couldn't reach Jobber: ${(e as Error).message}`);
      if (Date.now() + 500 * 2 ** attempt > deadline - 1500) throw new OutOfTime("Jobber was slow to answer");
      await sleep(500 * 2 ** attempt);
      continue;
    }
    if (res.status === 401 && !refreshed) { tokens = await refresh(tokens); refreshed = true; continue; }
    if (res.status === 429) {
      // 2,500 requests per 5 minutes: back off; if this step can't wait, the next one picks it up.
      const wait = (Number(res.headers.get("retry-after")) || 15) * 1000;
      slowDownUntil = Date.now() + wait;
      if (slowDownUntil > deadline - 1500) throw new OutOfTime("Jobber asked us to slow down (too many requests)");
      await sleep(wait);
      continue;
    }
    if (res.status >= 500) {
      if (++attempt > 3) throw new Error(`Jobber had a problem (${res.status}). Try again in a few minutes.`);
      if (Date.now() + 1000 * 2 ** attempt > deadline - 1500) throw new Error(`Jobber had a problem (${res.status})`);
      await sleep(1000 * 2 ** attempt);
      continue;
    }
    const text = await res.text();
    let json: { data?: T; errors?: GqlError[]; extensions?: { cost?: Cost; versioning?: { version?: string } } };
    try { json = JSON.parse(text); } catch { throw new Error(`Jobber sent something unexpected (${res.status}): ${text.slice(0, 160)}`); }
    const cost = json.extensions?.cost ?? json.errors?.[0]?.extensions?.cost;
    if (cost?.throttleStatus) lastThrottle = { ...cost.throttleStatus, at: Date.now() };
    const errs = json.errors ?? [];
    if (errs.some((e) => e.extensions?.code === "THROTTLED" || /throttled/i.test(e.message))) {
      const need = cost?.requestedQueryCost ?? 1000;
      if (lastThrottle && need > lastThrottle.maximumAvailable) throw new QueryTooCostly(`Query costs ${need} points; Jobber allows ${lastThrottle.maximumAvailable}`);
      await waitForPoints(need, deadline);
      continue;
    }
    // A retired API version: Jobber's message lists dates; switch to the newest it names, once.
    const vErr = errs.find((e) => /version/i.test(e.message) && /\d{4}-\d{2}-\d{2}/.test(e.message));
    if (vErr && !process.env.JOBBER_API_VERSION) {
      const newest = (vErr.message.match(/\d{4}-\d{2}-\d{2}/g) ?? []).sort().pop();
      if (newest && newest !== version) { tokens = { ...tokens, version: newest }; await saveTokens(tokens); await db.setting.deleteMany({ where: { key: SCHEMA_KEY } }); throw new SchemaChanged(); }
    }
    if (!res.ok && !json.data) throw new Error(`Jobber said ${res.status}: ${errs[0]?.message ?? text.slice(0, 160)}`);
    if (errs.length && !json.data) throw new Error(`Jobber: ${errs.map((e) => e.message).join("; ").slice(0, 300)}`);
    if (json.extensions?.versioning?.version && json.extensions.versioning.version !== tokens.version) {
      tokens = { ...tokens, version: json.extensions.versioning.version };
      await saveTokens(tokens);
    }
    return { data: json.data as T, cost };
  }
}

/** The API version changed under us; the run reloads the schema and retries the step. */
export class SchemaChanged extends Error { constructor() { super("Jobber's API version changed; reloading its field list"); } }

// ───────────── Schema (introspection) and query building ─────────────

type TypeRef = { kind: string; name: string | null; ofType?: TypeRef | null };
type FieldInfo = { type: string; kind: string; args: Record<string, string> };
export type SchemaMap = { version: string; types: Record<string, { kind: string; fields: Record<string, FieldInfo>; possible: string[]; inputs: Record<string, string> }>; queryType: string };

const unwrap = (t: TypeRef): { name: string; kind: string } => (t.ofType ? unwrap(t.ofType) : { name: t.name ?? "", kind: t.kind });

const INTROSPECT = `query {
  __schema { queryType { name } types { name kind possibleTypes { name }
    fields { name args { name type { ...T } } type { ...T } }
    inputFields { name type { ...T } } } }
}
fragment T on __Type { kind name ofType { kind name ofType { kind name ofType { kind name } } } }`;

let schemaCache: SchemaMap | null = null;

/** The live schema, cached in the database (re-read when the version changes). Null if Jobber doesn't allow introspection. */
export async function loadSchema(deadline?: number): Promise<SchemaMap | null> {
  if (schemaCache) return schemaCache;
  const row = await db.setting.findUnique({ where: { key: SCHEMA_KEY } });
  if (row) { schemaCache = row.value as unknown as SchemaMap; return schemaCache; }
  type Raw = { __schema: { queryType: { name: string }; types: { name: string; kind: string; possibleTypes: { name: string }[] | null; fields: { name: string; args: { name: string; type: TypeRef }[]; type: TypeRef }[] | null; inputFields: { name: string; type: TypeRef }[] | null }[] } };
  const r = await gql<Raw>(INTROSPECT, {}, { deadline }).catch((e) => { if (e instanceof OutOfTime) throw e; console.error("Jobber introspection failed", e); return null; });
  if (!r) return null;
  const types: SchemaMap["types"] = {};
  for (const t of r.data.__schema.types) {
    if (t.name.startsWith("__")) continue;
    const fields: Record<string, FieldInfo> = {};
    for (const f of t.fields ?? []) { const u = unwrap(f.type); fields[f.name] = { type: u.name, kind: u.kind, args: Object.fromEntries(f.args.map((a) => [a.name, unwrap(a.type).name])) }; }
    types[t.name] = { kind: t.kind, fields, possible: (t.possibleTypes ?? []).map((p) => p.name), inputs: Object.fromEntries((t.inputFields ?? []).map((f) => [f.name, unwrap(f.type).name])) };
  }
  const tokens = await loadTokens();
  schemaCache = { version: tokens?.version ?? DEFAULT_VERSION, types, queryType: r.data.__schema.queryType.name };
  await db.setting.upsert({ where: { key: SCHEMA_KEY }, update: { value: schemaCache as object }, create: { key: SCHEMA_KEY, value: schemaCache as object } });
  return schemaCache;
}
export function clearSchemaCache() { schemaCache = null; }

/**
 * A field list: "name" for a plain field, [name, subfields] for an object, [name, subfields, args] for a connection.
 * Args are GraphQL literals, e.g. { first: 20 }. Fields this API version doesn't have are dropped.
 */
export type Spec = (string | [string, Spec] | [string, Spec, Record<string, unknown>])[];

function literal(v: unknown): string {
  if (v && typeof v === "object" && !Array.isArray(v)) return `{${Object.entries(v).map(([k, x]) => `${k}: ${literal(x)}`).join(", ")}}`;
  if (Array.isArray(v)) return `[${v.map(literal).join(", ")}]`;
  if (typeof v === "string" && v.startsWith("$")) return v; // a variable
  return JSON.stringify(v);
}

/** Builds the selection for `typeName`. With no schema, every field is used as written. */
export function select(schema: SchemaMap | null, typeName: string | null, spec: Spec, depth = 0): string {
  const t = schema && typeName ? schema.types[typeName] : null;
  if (t && (t.kind === "UNION" || t.kind === "INTERFACE") && t.possible.length) {
    const parts = t.possible.map((p) => { const s = select(schema, p, spec, depth); return s ? `... on ${p} { ${s} }` : ""; }).filter(Boolean);
    return ["__typename", ...parts].join(" ");
  }
  const out: string[] = [];
  for (const item of spec) {
    const [name, sub, args] = typeof item === "string" ? [item, null, null] : [item[0], item[1], item[2] ?? null];
    const f = t?.fields[name];
    if (t && !f) continue;
    const isObj = f ? ["OBJECT", "UNION", "INTERFACE"].includes(f.kind) : !!sub;
    if (isObj && !sub) continue;
    let a = "";
    if (args) {
      const kept = Object.entries(args).filter(([k, v]) => v !== undefined && (!f || k in f.args));
      if (kept.length) a = `(${kept.map(([k, v]) => `${k}: ${literal(v)}`).join(", ")})`;
    }
    if (isObj && sub) {
      // A connection (has nodes): the spec lists the node's fields; wrap them and ask where the page ends.
      const conn = f && schema ? schema.types[f.type] : null;
      const isConn = conn ? !!conn.fields.nodes : !!(args && "first" in args);
      if (isConn) {
        const inner = select(schema, conn?.fields.nodes?.type ?? null, sub, depth + 1);
        const page = !conn || conn.fields.pageInfo ? " pageInfo { hasNextPage endCursor }" : "";
        if (inner) out.push(`${name}${a} { nodes { ${inner} }${page} }`);
      } else {
        const inner = select(schema, f?.type ?? null, sub, depth + 1);
        if (inner) out.push(`${name}${a} { ${inner} }`);
      }
    } else if (!sub) out.push(`${name}${a}`);
  }
  return out.join(" ");
}

/** The first of `names` that this version's root Query has (e.g. productOrServices vs productsAndServices). */
export function rootField(schema: SchemaMap | null, names: string[]): string | null {
  if (!schema) return names[0];
  const q = schema.types[schema.queryType];
  return names.find((n) => q?.fields[n]) ?? null;
}

/** The node type of a root connection field, e.g. clients -> Client. */
export function nodeType(schema: SchemaMap | null, field: string): string | null {
  if (!schema) return null;
  const conn = schema.types[schema.types[schema.queryType]?.fields[field]?.type ?? ""];
  return conn?.fields.nodes?.type ?? null;
}

/** Whether a root field takes filter: { updatedAt: { after } } (so incremental runs only fetch what changed). */
export function updatedFilter(schema: SchemaMap | null, field: string, since: string) {
  if (!schema) return undefined;
  const f = schema.types[schema.queryType]?.fields[field];
  const filterType = f?.args.filter ? schema.types[f.args.filter] : null;
  const range = filterType?.inputs.updatedAt ? schema.types[filterType.inputs.updatedAt] : null;
  if (!range) return undefined;
  if ("after" in range.inputs) return { updatedAt: { after: since } };
  if ("gte" in range.inputs) return { updatedAt: { gte: since } };
  return undefined;
}

/** Field names this version offers for a type (shown on the dashboard as "what Jobber's API gives us"). */
export function typeFields(schema: SchemaMap | null, typeName: string) {
  return schema?.types[typeName] ? Object.keys(schema.types[typeName].fields).filter((f) => f !== "__typename").sort() : [];
}
