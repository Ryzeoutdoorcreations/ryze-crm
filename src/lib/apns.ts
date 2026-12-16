/**
 * Notifications for the RyzeOS iPhone/iPad app, sent straight to Apple (APNs). Website and Home Screen notifications
 * keep using Web Push (push.ts); the App Store app can't, so it gets these instead.
 *
 * Netlify settings, from the key made in Apple Developer > Certificates, IDs & Profiles > Keys (Apple Push Notifications service):
 *   APNS_KEY_ID   the 10-character Key ID
 *   APNS_TEAM_ID  the 10-character Team ID (top right of the Apple Developer site)
 *   APNS_KEY      everything in the downloaded AuthKey_XXXXXXXXXX.p8 file, including the BEGIN/END lines
 * Optional: APNS_BUNDLE_ID (default net.ryzeos.app), APNS_SANDBOX=1 for an app run straight from Xcode.
 */
import "server-only";
import http2 from "node:http2";
import { SignJWT, importPKCS8 } from "jose";

export const apnsReady = () => !!(process.env.APNS_KEY_ID && process.env.APNS_TEAM_ID && process.env.APNS_KEY);

/**
 * The .p8 key however it was pasted into Netlify: with or without the BEGIN/END lines, with real line breaks, "\n",
 * or spaces where the line breaks were. Rebuilt into the exact shape the signer needs.
 */
export function cleanKey(raw: string) {
  const body = raw.replace(/\\n/g, "\n").replace(/-----(BEGIN|END)[^-]*-----/g, "").replace(/[^A-Za-z0-9+/=]/g, "");
  return `-----BEGIN PRIVATE KEY-----\n${body.match(/.{1,64}/g)?.join("\n") ?? ""}\n-----END PRIVATE KEY-----`;
}

/** Apple's answers, in plain words (https://developer.apple.com/documentation/usernotifications/handling-notification-responses-from-apns). */
export function apnsReasonText(reason?: string) {
  const r = reason ?? "";
  if (r === "MissingKeys") return "RyzeOS doesn't have an Apple push key yet (APNS_KEY_ID, APNS_TEAM_ID and APNS_KEY in Netlify).";
  if (r.startsWith("KeyError")) return "The Apple push key in Netlify (APNS_KEY) couldn't be read. Paste the whole AuthKey .p8 file again.";
  if (r === "InvalidProviderToken" || r === "ExpiredProviderToken") return "Apple didn't accept the push key: check APNS_KEY_ID and APNS_TEAM_ID match the key in Apple Developer.";
  if (r === "TopicDisallowed" || r === "DeviceTokenNotForTopic" || r === "BadTopic") return "The push key isn't allowed for the RyzeOS app (net.ryzeos.app). Make the key in the same Apple account as the app, with Apple Push Notifications service ticked.";
  if (r === "BadDeviceToken" || r === "Unregistered") return "This phone's notification address is old (the app was reinstalled). Open the app again and it saves a new one.";
  if (r === "Forbidden") return "Apple refused the push key. Make a new key with Apple Push Notifications service ticked.";
  if (r === "TooManyProviderTokenUpdates" || r === "TooManyRequests") return "Apple is busy. Try again in a few minutes.";
  return r ? `Apple said: ${r}` : "Apple didn't answer.";
}

let jwt: { token: string; at: number } | null = null;
async function authToken() {
  // Apple wants a fresh token at most every 20 minutes and at least every hour.
  if (jwt && Date.now() - jwt.at < 40 * 60_000) return jwt.token;
  const pem = cleanKey(process.env.APNS_KEY!);
  const key = await importPKCS8(pem, "ES256");
  const token = await new SignJWT({}).setProtectedHeader({ alg: "ES256", kid: process.env.APNS_KEY_ID! })
    .setIssuer(process.env.APNS_TEAM_ID!).setIssuedAt().sign(key);
  jwt = { token, at: Date.now() };
  return token;
}

export type ApnsMessage = { title: string; body: string; url?: string; tag?: string; badge?: number };
export type ApnsResult = { token: string; ok: boolean; gone: boolean; reason?: string };

/** Sends one notification to each device. `gone` = Apple says the app was deleted or the token is bad: forget it. */
export async function sendApns(tokens: string[], msg: (token: string) => ApnsMessage): Promise<ApnsResult[]> {
  if (!tokens.length || !apnsReady()) return [];
  const host = process.env.APNS_SANDBOX === "1" ? "https://api.sandbox.push.apple.com" : "https://api.push.apple.com";
  const topic = process.env.APNS_BUNDLE_ID || "net.ryzeos.app";
  const auth = await authToken();
  const client = http2.connect(host);
  client.on("error", () => {});
  try {
    return await Promise.all(tokens.map((token) => new Promise<ApnsResult>((resolve) => {
      const m = msg(token);
      // No title = a badge-only update: just sets the red number on the app icon, silently (no banner, no sound).
      const quiet = !m.title && typeof m.badge === "number";
      const body = JSON.stringify(quiet ? { aps: { badge: m.badge } } : {
        aps: { alert: { title: m.title, body: m.body }, sound: "default", ...(typeof m.badge === "number" ? { badge: m.badge } : {}), ...(m.tag ? { "thread-id": m.tag } : {}) },
        url: m.url ?? "/",
      });
      // No apns-collapse-id: with it, a second message in the same conversation silently replaced the first one still
      // on the lock screen instead of buzzing again (DM alerts "not coming", 2026-12-08). thread-id still groups them.
      const req = client.request({
        ":method": "POST", ":path": `/3/device/${token}`, authorization: `bearer ${auth}`,
        "apns-topic": topic, "apns-push-type": "alert", "apns-priority": quiet ? "5" : "10", "apns-expiration": String(Math.floor(Date.now() / 1000) + 86_400),
      });
      let status = 0, data = "";
      const timer = setTimeout(() => { req.close(); resolve({ token, ok: false, gone: false, reason: "timeout" }); }, 8000);
      req.on("response", (h) => { status = Number(h[":status"]); });
      req.on("data", (c) => { data += c; });
      req.on("end", () => {
        clearTimeout(timer);
        let reason: string | undefined;
        try { reason = data ? JSON.parse(data).reason : undefined; } catch { /* empty body on success */ }
        resolve({ token, ok: status === 200, gone: status === 410 || reason === "BadDeviceToken" || reason === "Unregistered", reason });
      });
      req.on("error", (e) => { clearTimeout(timer); resolve({ token, ok: false, gone: false, reason: e.message }); });
      req.end(body);
    })));
  } finally {
    client.close();
  }
}
