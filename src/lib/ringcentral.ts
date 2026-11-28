/**
 * Texting through RingCentral (JWT auth, private app). Keys live in Netlify env vars:
 * RINGCENTRAL_CLIENT_ID, RINGCENTRAL_CLIENT_SECRET, RINGCENTRAL_JWT, RINGCENTRAL_FROM_NUMBER.
 */
const SERVER = process.env.RINGCENTRAL_SERVER_URL || "https://platform.ringcentral.com";
let token: { value: string; until: number } | null = null;

export const textingReady = () => !!(process.env.RINGCENTRAL_CLIENT_ID && process.env.RINGCENTRAL_CLIENT_SECRET && process.env.RINGCENTRAL_JWT && process.env.RINGCENTRAL_FROM_NUMBER);

/** US numbers to +1XXXXXXXXXX; anything else must already start with +. */
export function e164(raw: string | null | undefined) {
  const d = (raw ?? "").replace(/\D/g, "");
  if (d.length === 10) return `+1${d}`;
  if (d.length === 11 && d.startsWith("1")) return `+${d}`;
  return raw?.trim().startsWith("+") && d.length > 10 ? `+${d}` : null;
}

async function accessToken() {
  if (token && token.until > Date.now() + 60_000) return token.value;
  const basic = Buffer.from(`${process.env.RINGCENTRAL_CLIENT_ID!.trim()}:${process.env.RINGCENTRAL_CLIENT_SECRET!.trim()}`).toString("base64");
  const res = await fetch(`${SERVER}/restapi/oauth/token`, { method: "POST", headers: { Authorization: `Basic ${basic}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: process.env.RINGCENTRAL_JWT!.trim() }), signal: AbortSignal.timeout(10_000) });
  const j = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error_description?: string; message?: string };
  if (!res.ok || !j.access_token) throw new Error(`RingCentral sign-in failed: ${j.error_description ?? j.message ?? res.status}`);
  token = { value: j.access_token, until: Date.now() + (j.expires_in ?? 3600) * 1000 };
  return token.value;
}

export async function sendText(to: string, text: string) {
  if (!textingReady()) throw new Error("Texting isn't connected yet (RingCentral keys aren't set in Netlify).");
  const num = e164(to);
  if (!num) throw new Error("That phone number doesn't look right.");
  const body = text.trim();
  if (!body) throw new Error("Type a message.");
  const res = await fetch(`${SERVER}/restapi/v1.0/account/~/extension/~/sms`, { method: "POST",
    headers: { Authorization: `Bearer ${await accessToken()}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: { phoneNumber: e164(process.env.RINGCENTRAL_FROM_NUMBER) }, to: [{ phoneNumber: num }], text: body.slice(0, 1000) }), signal: AbortSignal.timeout(15_000) });
  const j = (await res.json().catch(() => ({}))) as { id?: string | number; message?: string; errors?: { message?: string }[] };
  if (!res.ok) throw new Error(`RingCentral didn't send it: ${j.errors?.[0]?.message ?? j.message ?? res.status}`);
  return { id: String(j.id ?? "") };
}

/** For Settings → Integrations: which keys are set (never their values) and whether sign-in works. */
export async function textingStatus() {
  const keys = { RINGCENTRAL_CLIENT_ID: !!process.env.RINGCENTRAL_CLIENT_ID, RINGCENTRAL_CLIENT_SECRET: !!process.env.RINGCENTRAL_CLIENT_SECRET,
    RINGCENTRAL_JWT: !!process.env.RINGCENTRAL_JWT, RINGCENTRAL_FROM_NUMBER: !!process.env.RINGCENTRAL_FROM_NUMBER };
  // The Client ID isn't secret (RingCentral shows it in errors); showing its end helps match it to the right app.
  const app = process.env.RINGCENTRAL_CLIENT_ID ? `…${process.env.RINGCENTRAL_CLIENT_ID.trim().slice(-6)}` : null;
  if (!Object.values(keys).every(Boolean)) return { keys, app, signIn: null as string | null, from: null as string | null };
  try { await accessToken(); return { keys, app, signIn: "ok", from: e164(process.env.RINGCENTRAL_FROM_NUMBER) }; }
  catch (e) { return { keys, app, signIn: (e as Error).message, from: e164(process.env.RINGCENTRAL_FROM_NUMBER) }; }
}

/** Numbers on the signed-in RingCentral user, and whether each one can send texts (the "SmsSender" feature). */
export async function textingNumbers() {
  const res = await fetch(`${SERVER}/restapi/v1.0/account/~/extension/~/phone-number?perPage=100`, { headers: { Authorization: `Bearer ${await accessToken()}` }, signal: AbortSignal.timeout(10_000) });
  const j = (await res.json().catch(() => ({}))) as { records?: { phoneNumber: string; usageType?: string; features?: string[] }[]; message?: string };
  if (!res.ok) throw new Error(j.message ?? `RingCentral error ${res.status}`);
  const me = await fetch(`${SERVER}/restapi/v1.0/account/~/extension/~`, { headers: { Authorization: `Bearer ${await accessToken()}` }, signal: AbortSignal.timeout(10_000) })
    .then((r) => r.json() as Promise<{ name?: string; extensionNumber?: string }>).catch(() => ({} as { name?: string; extensionNumber?: string }));
  return { user: [me.name, me.extensionNumber && `ext. ${me.extensionNumber}`].filter(Boolean).join(" · "),
    numbers: (j.records ?? []).map((r) => ({ number: r.phoneNumber, usage: r.usageType ?? "", canText: (r.features ?? []).includes("SmsSender") })) };
}
