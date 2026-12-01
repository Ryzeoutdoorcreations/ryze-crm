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

/** Sends to every device each person turned notifications on for. Dead devices are removed. */
export async function pushTo(userIds: string[], payload: (userId: string) => PushPayload) {
  if (!userIds.length) return;
  await Promise.allSettled([pushToWeb(userIds, payload), pushToApp(userIds, payload)]);
}

/** The RyzeOS iPhone/iPad app (Apple's own push service, see apns.ts). */
async function pushToApp(userIds: string[], payload: (userId: string) => PushPayload) {
  if (!apnsReady()) return;
  const devices = await db.deviceToken.findMany({ where: { userId: { in: userIds } } });
  if (!devices.length) return;
  const owner = new Map(devices.map((d) => [d.token, d.userId]));
  const results = await sendApns(devices.map((d) => d.token), (t) => payload(owner.get(t)!));
  for (const r of results) {
    if (r.gone) await db.deviceToken.delete({ where: { token: r.token } }).catch(() => {});
    else if (r.ok) await db.deviceToken.update({ where: { token: r.token }, data: { lastUsedAt: new Date() } }).catch(() => {});
    else console.error("app push failed", r.reason);
  }
}

async function pushToWeb(userIds: string[], payload: (userId: string) => PushPayload) {
  const subs = await db.pushSubscription.findMany({ where: { userId: { in: userIds } } });
  if (!subs.length) return;
  const keys = await vapidKeys();
  const subject = process.env.URL?.startsWith("https://") ? process.env.URL : "https://ryzecrm.netlify.app";
  await Promise.allSettled(subs.map(async (s) => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload(s.userId)),
        { vapidDetails: { subject, publicKey: keys.publicKey, privateKey: keys.privateKey }, TTL: 60 * 60 * 24, urgency: "high", timeout: 5000 });
      await db.pushSubscription.update({ where: { id: s.id }, data: { lastUsedAt: new Date() } }).catch(() => {});
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) await db.pushSubscription.delete({ where: { id: s.id } }).catch(() => {});
      else console.error("push failed", code, (e as Error).message);
    }
  }));
}
