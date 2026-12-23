/**
 * On/off switches for the outside services on Settings > Integrations (David, 2026-12-04).
 *
 * "Off" pauses an integration without touching its keys: RyzeOS stops using it (no buttons, no sends, no syncing,
 * its webhooks are ignored) until it's switched back on. Handy when a service misbehaves, e.g. turn the card
 * gateway off and the Pay online button falls back to Stripe (if Stripe's keys are set) or disappears.
 * "Removed" is off + hidden + the integration's saved settings cleared. The keys themselves live in Netlify's
 * environment variables, which RyzeOS can't delete, so the card tells the owner which ones to delete there.
 *
 * Stored as one Setting row ("integrations.state": JSON { id: "off" | "removed" }). A missing id means on.
 */
import "server-only";
import { db } from "./db";

export const INTEGRATIONS = {
  email: { name: "Email (Resend)", env: ["RESEND_API_KEY", "EMAIL_FROM", "EMAIL_REPLY_TO"], settings: [] },
  patriot: { name: "Card gateway (Tricera / Patriot)", env: ["PATRIOT_SOURCE_KEY", "PATRIOT_PIN", "PATRIOT_TOKENIZATION_KEY", "PATRIOT_SANDBOX"], settings: [] },
  stripe: { name: "Stripe", env: ["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET"], settings: [] },
  goodleap: { name: "GoodLeap", env: ["GOODLEAP_ORG_ID", "GOODLEAP_ORG_KEY", "GOODLEAP_BASE_URL"], settings: ["goodleap.categoryId", "goodleap.submitterEmail"] },
  arcsite: { name: "ArcSite", env: ["ARCSITE_API_TOKEN", "ARCSITE_WEBHOOK_SECRET"], settings: ["arcsite.projectOwner"] },
  siro: { name: "Siro", env: ["SIRO_CLIENT_ID", "SIRO_CLIENT_SECRET", "SIRO_WEBHOOK_SECRET"], settings: ["siro.integrationConnectionId"] },
  highlevel: { name: "HighLevel", env: ["GHL_TOKEN", "GHL_LOCATION_ID", "GHL_API_VERSION"], settings: [] },
  googlecalendar: { name: "Google Calendar", env: ["GOOGLE_CALENDAR_CLIENT_ID", "GOOGLE_CALENDAR_CLIENT_SECRET"], settings: [] },
  googleads: { name: "Google Ads + LSA", env: ["GOOGLE_ADS_CLIENT_ID", "GOOGLE_ADS_CLIENT_SECRET", "GOOGLE_ADS_DEVELOPER_TOKEN"], settings: ["googleads.tokens", "googleads.config", "googleads.lastRun"] },
  metaads: { name: "Meta ad spend", env: ["META_ADS_ACCESS_TOKEN", "META_ADS_SYNC_ENABLED", "META_GRAPH_API_VERSION"], settings: ["metaads.config", "metaads.lastRun"] },
  daily: { name: "Video meetings (Daily.co)", env: ["DAILY_API_KEY"], settings: [] },
  quickbooks: { name: "QuickBooks Online", env: ["QBO_CLIENT_ID", "QBO_CLIENT_SECRET", "QBO_SANDBOX"], settings: ["quickbooks.tokens", "quickbooks.config", "quickbooks.lastRun"] },
} as const satisfies Record<string, { name: string; env: readonly string[]; settings: readonly string[] }>;

export type IntegrationId = keyof typeof INTEGRATIONS;
export type IntegrationState = "off" | "removed";
export const isIntegrationId = (v: string): v is IntegrationId => Object.hasOwn(INTEGRATIONS, v);

const KEY = "integrations.state";
// Read on every send/page, so keep it for a few seconds per server instance (saves a DB trip per call).
let memo: { at: number; v: Partial<Record<IntegrationId, IntegrationState>> } | null = null;

export async function integrationStates(): Promise<Partial<Record<IntegrationId, IntegrationState>>> {
  if (memo && Date.now() - memo.at < 5000) return memo.v;
  let v: Partial<Record<IntegrationId, IntegrationState>> = {};
  try {
    const row = await db.setting.findUnique({ where: { key: KEY } });
    const raw = typeof row?.value === "string" ? JSON.parse(row.value || "{}") : row?.value ?? {};
    for (const [id, s] of Object.entries(raw as Record<string, unknown>)) if (isIntegrationId(id) && (s === "off" || s === "removed")) v[id] = s;
  } catch { v = memo?.v ?? {}; } // a hiccup reading the switch never turns an integration off
  memo = { at: Date.now(), v };
  return v;
}

/** True unless the owner switched it off or removed it. (Keys being set is checked separately by each integration.) */
export async function integrationOn(id: IntegrationId) {
  return !(await integrationStates())[id];
}

/** Message for something that can't happen because the integration is switched off. */
export const switchedOffMessage = (id: IntegrationId) => `${INTEGRATIONS[id].name} is switched off in Settings → Integrations.`;

export async function setIntegrationState(id: IntegrationId, state: IntegrationState | null, userId: string) {
  memo = null;
  const cur = { ...(await integrationStates()) };
  if (state) cur[id] = state; else delete cur[id];
  const value = JSON.stringify(cur);
  await db.setting.upsert({ where: { key: KEY }, update: { value, updatedById: userId }, create: { key: KEY, value, updatedById: userId } });
  if (state === "removed" && INTEGRATIONS[id].settings.length) await db.setting.deleteMany({ where: { key: { in: [...INTEGRATIONS[id].settings] } } });
  memo = null;
}
