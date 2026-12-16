/**
 * Phone, iPad and computer notifications (Web Push). Nothing to sign up for: the keys are made the first time and
 * kept in the database, unless VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY are set in Netlify.
 * iPhone and iPad only allow this once RyzeOS is added to the Home Screen (iOS 16.4 or later).
 * The App Store app gets the same notifications through Apple's push service instead (apns.ts, DeviceToken).
 */
import "server-only";
import webpush from "web-push";
import { db } from "./db";
import { apnsReady, sendApns } from "./apns";

const KEY = "push.vapid";
let cached: { publicKey: string; privateKey: string } | null = null;

export async function vapidKeys() {
  if (cached) return cached;
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
    cached = { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY };
    return cached;
  }
  const row = await db.setting.findUnique({ where: { key: KEY } });
  if (row) return (cached = row.value as { publicKey: string; privateKey: string });
  const keys = webpush.generateVAPIDKeys();
  // Two servers starting at once: keep whichever was saved first.
  await db.setting.upsert({ where: { key: KEY }, update: {}, create: { key: KEY, value: { publicKey: keys.publicKey, privateKey: keys.privateKey } } });
  return (cached = (await db.setting.findUnique({ where: { key: KEY } }))!.value as { publicKey: string; privateKey: string });
}

export type PushPayload = { title: string; body: string; url: string; tag?: string; badge?: number };

/** What happened on one send, so "Send me a test" can say why nothing showed up. */
export type PushReport = {
  appKeys: boolean; appDevices: number; appSent: number; appFailed: string[];
  webDevices: number; webSent: number; webFailed: string[];
  /** Per person: what happened on each of their devices, e.g. "iPhone app ✓", "browser ✗ 410". */
  byUser: Map<string, string[]>;
};

const note = (r: PushReport, userId: string, line: string) => { const l = r.byUser.get(userId) ?? []; l.push(line); r.byUser.set(userId, l); };

/**
 * Alert log (David 2026-12-08, "still not getting message notifications"): one row per person per alert saying what
 * happened, so "why didn't my phone buzz?" has an answer. Shown on the Messages notifications card and Settings >
 * Integrations. Kept 7 days.
 */
export async function logPush(rows: { userId: string; kind: string; title: string; result: string; ok: boolean }[]) {
  if (!rows.length) return;
  await db.pushLog.createMany({ data: rows.map((r) => ({ ...r, title: r.title.slice(0, 120), result: r.result.slice(0, 300) })) }).catch((e) => console.error("push log failed", e));
  if (Math.random() < 0.05) await db.pushLog.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - 7 * 86_400_000) } } }).catch(() => {});
}

/** Writes the log rows for a send that went out (or found no devices). */
export async function logReport(userIds: string[], kind: string, title: string, r: PushReport) {
  await logPush(userIds.map((userId) => {
    const lines = r.byUser.get(userId) ?? [];
    return { userId, kind, title, ok: lines.some((l) => l.includes("✓")), result: lines.length ? lines.join(" · ") : "No device saved (notifications never turned on)" };
  }));
}

/** Apple's last answer for the iPhone app, shown on Settings > Integrations (Setting row, no table needed). */
export const LAST_APP_PUSH = "push.lastApp";
export type LastAppPush = { at: string; ok: boolean; reason?: string };
async function remember(ok: boolean, reason?: string) {
  const value = { at: new Date().toISOString(), ok, ...(reason ? { reason } : {}) };
  await db.setting.upsert({ where: { key: LAST_APP_PUSH }, update: { value }, create: { key: LAST_APP_PUSH, value } }).catch(() => {});
}

/** Sends to every device each person turned notifications on for. Dead devices are removed. */
export async function pushTo(userIds: string[], payload: (userId: string) => PushPayload): Promise<PushReport> {
  const report: PushReport = { appKeys: apnsReady(), appDevices: 0, appSent: 0, appFailed: [], webDevices: 0, webSent: 0, webFailed: [], byUser: new Map() };
  if (!userIds.length) return report;
  await Promise.allSettled([pushToWeb(userIds, payload, report), pushToApp(userIds, payload, report)]);
  return report;
}

/** The RyzeOS iPhone/iPad app (Apple's own push service, see apns.ts). */
async function pushToApp(userIds: string[], payload: (userId: string) => PushPayload, report: PushReport) {
  const devices = await db.deviceToken.findMany({ where: { userId: { in: userIds } } });
  report.appDevices = devices.length;
  if (!devices.length) return;
  if (!apnsReady()) {
    // The phones are saved, but RyzeOS has no Apple push key, so nothing can reach the app. Say so loudly.
    console.error("app push skipped: APNS_KEY_ID / APNS_TEAM_ID / APNS_KEY are not set in Netlify");
    report.appFailed.push("missing Apple push key");
    for (const d of devices) note(report, d.userId, "iPhone app ✗ no Apple push key");
    await remember(false, "MissingKeys");
    return;
  }
  const owner = new Map(devices.map((d) => [d.token, d.userId]));
  let results;
  try { results = await sendApns(devices.map((d) => d.token), (t) => payload(owner.get(t)!)); }
  catch (e) {
    // Usually a bad APNS_KEY (not the whole .p8 file).
    const reason = (e as Error).message || "error";
    console.error("app push failed", reason);
    report.appFailed.push(reason);
    for (const d of devices) note(report, d.userId, `iPhone app ✗ ${reason}`);
    await remember(false, `KeyError: ${reason}`.slice(0, 200));
    return;
  }
  for (const r of results) {
    note(report, owner.get(r.token)!, r.ok ? "iPhone app ✓ Apple accepted" : `iPhone app ✗ ${r.reason ?? "error"}${r.gone ? " (old phone address removed)" : ""}`);
    if (r.ok) {
      report.appSent++;
      // Remember the number now on the app icon, so syncAppBadge can take it down once the messages are read.
      const badge = payload(owner.get(r.token)!).badge;
      await db.deviceToken.update({ where: { token: r.token }, data: { lastUsedAt: new Date(), ...(typeof badge === "number" ? { badge } : {}) } }).catch(() => {});
      continue;
    }
    report.appFailed.push(r.reason ?? "error");
    if (r.gone) await db.deviceToken.delete({ where: { token: r.token } }).catch(() => {});
    else console.error("app push failed", r.reason);
  }
  const bad = results.find((r) => !r.ok && !r.gone);
  if (bad) await remember(false, bad.reason);
  else if (report.appSent) await remember(true);
}

async function pushToWeb(userIds: string[], payload: (userId: string) => PushPayload, report: PushReport) {
  const subs = await db.pushSubscription.findMany({ where: { userId: { in: userIds } } });
  report.webDevices = subs.length;
  if (!subs.length) return;
  const keys = await vapidKeys();
  const subject = process.env.URL?.startsWith("https://") ? process.env.URL : "https://ryzecrm.netlify.app";
  await Promise.allSettled(subs.map(async (s) => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload(s.userId)),
        { vapidDetails: { subject, publicKey: keys.publicKey, privateKey: keys.privateKey }, TTL: 60 * 60 * 24, urgency: "high", timeout: 5000 });
      report.webSent++;
      note(report, s.userId, "browser ✓");
      await db.pushSubscription.update({ where: { id: s.id }, data: { lastUsedAt: new Date() } }).catch(() => {});
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      report.webFailed.push(String(code ?? (e as Error).message));
      note(report, s.userId, `browser ✗ ${code ?? (e as Error).message}`);
      if (code === 404 || code === 410) await db.pushSubscription.delete({ where: { id: s.id } }).catch(() => {});
      else console.error("push failed", code, (e as Error).message);
    }
  }));
}

/**
 * Keeps the red number on the iPhone app icon honest (Matt 2026-12-14: it said 8 with nothing unread). The icon number
 * is only ever set by a message alert, and nothing took it down after the messages were read in the app. The top bar
 * asks for its counts every 30 seconds; when the icon shows a different number than what's really unread, this sends
 * Apple a silent badge-only update. badge null = phone signed up before this was tracked: fix it once.
 */
export async function syncAppBadge(userId: string, count: number) {
  if (!apnsReady()) return;
  const devices = await db.deviceToken.findMany({ where: { userId, OR: [{ badge: null }, { badge: { not: count } }] }, select: { token: true } });
  if (!devices.length) return;
  const results = await sendApns(devices.map((d) => d.token), () => ({ title: "", body: "", badge: count })).catch(() => []);
  for (const r of results) {
    if (r.ok) await db.deviceToken.update({ where: { token: r.token }, data: { badge: count } }).catch(() => {});
    else if (r.gone) await db.deviceToken.delete({ where: { token: r.token } }).catch(() => {});
  }
}
