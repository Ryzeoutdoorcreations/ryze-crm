import "server-only";
import { createHash, randomBytes } from "crypto";
import { db } from "./db";

/**
 * Face ID / Touch ID sign-in for the iPhone/iPad app (ios/App/App/FaceId.swift, app 1.5+). After a password sign-in
 * the app asks for a sign-in key and keeps it in the Keychain behind Face ID. We store only its hash. Changing or
 * resetting a password, turning a login off or deleting the account makes every key stop working.
 */
const hash = (key: string) => createHash("sha256").update(key).digest("hex");
const MAX_PER_USER = 5;

export async function createFaceIdKey(userId: string, device: string | null) {
  const key = randomBytes(32).toString("base64url");
  const row = await db.faceIdKey.create({ data: { userId, keyHash: hash(key), device: device?.slice(0, 80) || null } });
  // Keep only the newest few phones/iPads per person.
  const old = await db.faceIdKey.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, skip: MAX_PER_USER, select: { id: true } });
  if (old.length) await db.faceIdKey.deleteMany({ where: { id: { in: old.map((o) => o.id) } } });
  return { key, id: row.id };
}

/** The active user this key belongs to, or null. Marks the key used. */
export async function userForFaceIdKey(key: string) {
  if (!key || key.length < 20 || key.length > 200) return null;
  const row = await db.faceIdKey.findUnique({ where: { keyHash: hash(key) }, include: { user: { select: { id: true, active: true, deletedAt: true } } } });
  if (!row || !row.user.active || row.user.deletedAt) return null;
  await db.faceIdKey.update({ where: { id: row.id }, data: { lastUsedAt: new Date() } });
  return row.user;
}

export const removeFaceIdKey = (userId: string, o: { key?: string; id?: string }) =>
  o.key ? db.faceIdKey.deleteMany({ where: { userId, keyHash: hash(o.key) } })
    : o.id ? db.faceIdKey.deleteMany({ where: { userId, id: o.id } }) : Promise.resolve({ count: 0 });
export const removeFaceIdKeys = (userId: string) => db.faceIdKey.deleteMany({ where: { userId } });
