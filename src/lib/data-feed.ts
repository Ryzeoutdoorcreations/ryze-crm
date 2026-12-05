import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { importPKCS8, SignJWT } from "jose";
import { db } from "./db";
import { exportTable, TABLE_NAMES, type Cell, type TableName } from "./data-export";

/**
 * Nightly feed of the six data-export tables into the CFO's Google Sheet (DearCFO reads it every hour).
 *
 * - The Owner pastes a Google service account key (the JSON file) on Settings > Data export, once. It is stored
 *   encrypted (AES-256-GCM, key from AUTH_SECRET) in Setting "datafeed.google" and never shown again or sent to a browser.
 *   Kept in the database rather than Netlify because function environment variables share a small size limit.
 * - The Sheet must be shared with the service account's email as an Editor.
 * - Each table goes to the tab of the same name (leads, quotes, …; "leads.csv" also matches), made if missing.
 *   Line 1 is the column names, then one row per record. Rows left over from a longer earlier run are cleared.
 *   Other tabs (such as the CFO's guide) are never touched.
 * - netlify/functions/data-feed-nightly.mts asks for one table at a time so no single request runs long.
 */

const KEY_SETTING = "datafeed.google";
const STATE_SETTING = "datafeed.state";
/** The Sheet DearCFO prepared ("RyzeOS data feed for DearCFO"). Can be changed on the settings page. */
export const DEFAULT_SHEET_ID = "1_8Ap47mV1W1nmSgQuUdXefAObPHZas5XfI9yFDC3gOU";

type ServiceKey = { client_email: string; private_key: string };
export type FeedState = {
  sheetId: string;
  enabled: boolean;
  lastRun?: { at: string; ok: boolean; tables: Partial<Record<TableName, { ok: boolean; rows?: number; error?: string }>> };
};

// ───────────── Key storage (encrypted at rest) ─────────────

const cipherKey = () => createHash("sha256").update(`${process.env.AUTH_SECRET ?? ""}:datafeed-google`).digest();

function encrypt(obj: object): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", cipherKey(), iv);
  const body = Buffer.concat([c.update(JSON.stringify(obj), "utf8"), c.final()]);
  return [iv, c.getAuthTag(), body].map((b) => b.toString("base64")).join(".");
}

function decrypt<T>(s: string): T | null {
  try {
    const [iv, tag, body] = s.split(".").map((p) => Buffer.from(p, "base64"));
    const d = createDecipheriv("aes-256-gcm", cipherKey(), iv);
    d.setAuthTag(tag);
    return JSON.parse(Buffer.concat([d.update(body), d.final()]).toString("utf8")) as T;
  } catch { return null; }
}

async function loadKey(): Promise<ServiceKey | null> {
  const row = await db.setting.findUnique({ where: { key: KEY_SETTING } });
  const v = row?.value as { enc?: string } | null;
  return v?.enc ? decrypt<ServiceKey>(v.enc) : null;
}

/** Checks and saves a pasted service account key file. Returns the account's email (the address to share the Sheet with). */
export async function saveServiceKey(raw: string, userId: string) {
  let parsed: Partial<ServiceKey> & { type?: string };
  try { parsed = JSON.parse(raw.trim()); } catch { throw new Error("That isn't the key file. Open the downloaded .json file and paste everything in it."); }
  if (!parsed.client_email || !parsed.private_key?.includes("PRIVATE KEY")) throw new Error("That file has no service account key in it. Make a key of type JSON for the service account and paste that.");
  const value = { enc: encrypt({ client_email: parsed.client_email, private_key: parsed.private_key }), email: parsed.client_email };
  await db.setting.upsert({ where: { key: KEY_SETTING }, update: { value, updatedById: userId }, create: { key: KEY_SETTING, value, updatedById: userId } });
  return parsed.client_email;
}

export async function removeServiceKey() {
  await db.setting.deleteMany({ where: { key: KEY_SETTING } });
}

/** The service account's email, for the settings page (never the key). */
export async function serviceEmail() {
  const row = await db.setting.findUnique({ where: { key: KEY_SETTING } });
  return ((row?.value as { email?: string } | null)?.email) ?? null;
}

export async function feedState(): Promise<FeedState> {
  const row = await db.setting.findUnique({ where: { key: STATE_SETTING } });
  return { sheetId: DEFAULT_SHEET_ID, enabled: true, ...((row?.value as Partial<FeedState> | null) ?? {}) };
}

export async function saveFeedState(patch: Partial<FeedState>, userId: string | null) {
  const value = { ...(await feedState()), ...patch };
  await db.setting.upsert({ where: { key: STATE_SETTING }, update: { value, updatedById: userId }, create: { key: STATE_SETTING, value, updatedById: userId } });
  return value;
}

/** Pulls the Sheet id out of a pasted link, or takes a bare id. */
export function sheetIdFrom(input: string) {
  const s = input.trim();
  const m = s.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]{20,})/);
  if (m) return m[1];
  return /^[a-zA-Z0-9_-]{20,}$/.test(s) ? s : null;
}

// ───────────── Google Sheets ─────────────

async function accessToken(k: ServiceKey) {
  const now = Math.floor(Date.now() / 1000);
  const jwt = await new SignJWT({ scope: "https://www.googleapis.com/auth/spreadsheets" })
    .setProtectedHeader({ alg: "RS256", typ: "JWT" }).setIssuer(k.client_email).setAudience("https://oauth2.googleapis.com/token")
    .setIssuedAt(now).setExpirationTime(now + 3600).sign(await importPKCS8(k.private_key, "RS256"));
  const res = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: jwt }) });
  const json = (await res.json().catch(() => ({}))) as { access_token?: string; error_description?: string; error?: string };
  if (!res.ok || !json.access_token) throw new Error(`Google sign-in failed: ${json.error_description ?? json.error ?? res.status}. Paste the key file again.`);
  return json.access_token;
}

async function sheets<T>(token: string, path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${path}`, {
    method: init.method ?? "GET", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  const json = (await res.json().catch(() => ({}))) as T & { error?: { message?: string; status?: string } };
  if (!res.ok) {
    if (res.status === 403 || res.status === 404) throw new Error("RyzeOS can't open the Sheet. Share it with the service account email as an Editor, and check the Sheet link.");
    throw new Error(`Google Sheets: ${json.error?.message ?? res.status}`);
  }
  return json;
}

type SheetProps = { sheetId: number; title: string; gridProperties?: { rowCount?: number; columnCount?: number } };
const quoteTab = (t: string) => `'${t.replace(/'/g, "''")}'`;
const colLetter = (n: number) => { let s = ""; for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };

/** Spreadsheet cells: numbers stay numbers; true/false and dates stay text, exactly as in the CSV files. */
const sheetCell = (v: Cell) => (v === null || v === undefined ? "" : typeof v === "boolean" ? (v ? "true" : "false") : v);

/** Writes one table into its tab. */
async function writeTable(token: string, spreadsheetId: string, name: TableName) {
  const table = await exportTable(name);
  const meta = await sheets<{ sheets?: { properties: SheetProps }[] }>(token, `${spreadsheetId}?fields=sheets.properties(sheetId,title,gridProperties)`);
  const tabs = (meta.sheets ?? []).map((s) => s.properties);
  let tab = tabs.find((t) => [name, `${name}.csv`].includes(t.title.trim().toLowerCase()));
  const rowsNeeded = table.rows.length + 1, colsNeeded = table.columns.length;
  if (!tab) {
    const made = await sheets<{ replies: { addSheet: { properties: SheetProps } }[] }>(token, `${spreadsheetId}:batchUpdate`, { method: "POST",
      body: { requests: [{ addSheet: { properties: { title: name, gridProperties: { rowCount: Math.max(rowsNeeded, 100), columnCount: colsNeeded, frozenRowCount: 1 } } } }] } });
    tab = made.replies[0].addSheet.properties;
  } else {
    const rowCount = tab.gridProperties?.rowCount ?? 0, columnCount = tab.gridProperties?.columnCount ?? 0;
    if (rowCount < rowsNeeded || columnCount < colsNeeded) {
      await sheets(token, `${spreadsheetId}:batchUpdate`, { method: "POST", body: { requests: [{ updateSheetProperties: {
        properties: { sheetId: tab.sheetId, gridProperties: { rowCount: Math.max(rowCount, rowsNeeded), columnCount: Math.max(columnCount, colsNeeded) } },
        fields: "gridProperties.rowCount,gridProperties.columnCount" } }] } });
    }
  }
  const t = quoteTab(tab.title);
  // Write first, then clear what's below, so the CFO's hourly read never finds the tab empty.
  await sheets(token, `${spreadsheetId}/values/${encodeURIComponent(`${t}!A1`)}?valueInputOption=RAW`, { method: "PUT",
    body: { range: `${t}!A1`, majorDimension: "ROWS", values: [[...table.columns], ...table.rows.map((r) => r.map(sheetCell))] } });
  const lastCol = colLetter(Math.max(colsNeeded, tab.gridProperties?.columnCount ?? 0));
  if ((tab.gridProperties?.rowCount ?? 0) > rowsNeeded)
    await sheets(token, `${spreadsheetId}/values/${encodeURIComponent(`${t}!A${rowsNeeded + 1}:${lastCol}`)}:clear`, { method: "POST", body: {} });
  if ((tab.gridProperties?.columnCount ?? 0) > colsNeeded)
    await sheets(token, `${spreadsheetId}/values/${encodeURIComponent(`${t}!${colLetter(colsNeeded + 1)}1:${lastCol}`)}:clear`, { method: "POST", body: {} });
  return table.rows.length;
}

/**
 * Sends some or all tables to the Sheet and records the result on the settings page.
 * `fresh` starts a new run record (the nightly job's first table, or "Send now").
 */
export async function sendToSheet(names: TableName[] = TABLE_NAMES, opts: { fresh?: boolean } = {}) {
  const state = await feedState();
  const key = await loadKey();
  const results: NonNullable<FeedState["lastRun"]>["tables"] = opts.fresh || !state.lastRun ? {} : { ...state.lastRun.tables };
  if (!key) {
    for (const n of names) results[n] = { ok: false, error: "No Google key saved yet (Settings > Data export)." };
  } else {
    let token: string | null = null;
    try { token = await accessToken(key); } catch (e) { for (const n of names) results[n] = { ok: false, error: (e as Error).message }; }
    if (token) for (const n of names) {
      try { results[n] = { ok: true, rows: await writeTable(token, state.sheetId, n) }; }
      catch (e) { results[n] = { ok: false, error: (e as Error).message }; console.error("data feed", n, e); }
    }
  }
  const lastRun = { at: opts.fresh || !state.lastRun ? new Date().toISOString() : state.lastRun.at, ok: Object.values(results).every((r) => r?.ok), tables: results };
  await saveFeedState({ lastRun }, null);
  return lastRun;
}
