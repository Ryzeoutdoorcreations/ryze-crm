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

let jwt: { token: string; at: number } | null = null;
async function authToken() {
  // Apple wants a fresh token at most every 20 minutes and at least every hour.
  if (jwt && Date.now() - jwt.at < 40 * 60_000) return jwt.token;
  const pem = process.env.APNS_KEY!.replace(/\\n/g, "\n").trim();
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
      const body = JSON.stringify({
        aps: { alert: { title: m.title, body: m.body }, sound: "default", ...(typeof m.badge === "number" ? { badge: m.badge } : {}), ...(m.tag ? { "thread-id": m.tag } : {}) },
        url: m.url ?? "/",
      });
      const req = client.request({
        ":method": "POST", ":path": `/3/device/${token}`, authorization: `bearer ${auth}`,
        "apns-topic": topic, "apns-push-type": "alert", "apns-priority": "10", "apns-expiration": String(Math.floor(Date.now() / 1000) + 86_400),
        ...(m.tag ? { "apns-collapse-id": m.tag.slice(0, 64) } : {}),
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
