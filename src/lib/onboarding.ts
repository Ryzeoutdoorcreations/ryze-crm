/**
 * Onboarding paperwork (Settings > Onboarding paperwork). When a login is made for someone whose role has an
 * active packet, they get a "pending" submission; until it's done (or an owner skips it) every RyzeOS screen sends
 * them to /onboarding to fill out and e-sign it. The signed PDF is kept encrypted on the submission because it
 * holds their SSN and bank details; only Owners and Admins can download it.
 */
import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { db } from "./db";
import { cleanLayout, type Layout } from "./onboarding-layout";

/** Who can see everyone's paperwork status, resend, skip and download signed copies. */
export const PAPERWORK_ROLES = ["owner", "general_manager"];
export const canManagePaperwork = (roleKey: string) => PAPERWORK_ROLES.includes(roleKey);

export const sha256 = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");

// ───────────── Encryption of signed copies ─────────────

function key() {
  const secret = process.env.ONBOARDING_KEY || process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET isn't set, so signed paperwork can't be stored safely.");
  return createHash("sha256").update(`ryze-onboarding:${secret}`).digest();
}

/** AES-256-GCM: 12-byte IV, 16-byte tag, then the data. */
export function seal(plain: Uint8Array): Buffer {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([c.update(plain), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]);
}

export function unseal(sealed: Uint8Array): Buffer {
  const b = Buffer.from(sealed);
  const d = createDecipheriv("aes-256-gcm", key(), b.subarray(0, 12));
  d.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([d.update(b.subarray(28)), d.final()]);
}

// ───────────── Who has to do paperwork ─────────────

/** Their unfinished paperwork, if any. Used by the app layout on every screen, so it's one small query. */
export async function pendingPaperwork(userId: string) {
  return db.onboardingSubmission.findFirst({ where: { userId, status: "pending" }, select: { id: true, packetId: true }, orderBy: { createdAt: "asc" } });
}

/** The active packet for a role (newest wins when two cover the same role). */
export async function packetForRole(roleKey: string) {
  return db.onboardingPacket.findFirst({ where: { active: true, roleKeys: { has: roleKey } }, orderBy: { updatedAt: "desc" }, select: { id: true, name: true } });
}

/**
 * Call right after making a login: if their role has paperwork, they must finish it before RyzeOS opens.
 * Returns the packet name, or null when their role has none.
 */
export async function startPaperwork(userId: string, byUserId: string | null, packetId?: string) {
  const u = await db.user.findUnique({ where: { id: userId }, select: { role: { select: { key: true } } } });
  if (!u) return null;
  const packet = packetId ? await db.onboardingPacket.findUnique({ where: { id: packetId }, select: { id: true, name: true } }) : await packetForRole(u.role.key);
  if (!packet) return null;
  const open = await db.onboardingSubmission.findFirst({ where: { userId, packetId: packet.id, status: "pending" }, select: { id: true } });
  if (!open) await db.onboardingSubmission.create({ data: { userId, packetId: packet.id, createdById: byUserId } });
  return packet.name;
}

export async function loadPacket(id: string) {
  const p = await db.onboardingPacket.findUnique({ where: { id }, select: { id: true, name: true, roleKeys: true, active: true, pageCount: true, pageSizes: true, layout: true, updatedAt: true } });
  if (!p) return null;
  return { ...p, layout: cleanLayout(p.layout, p.pageCount) as Layout, pageSizes: p.pageSizes as [number, number][] };
}

export async function companyInfo() {
  const row = await db.setting.findUnique({ where: { key: "company.address" } });
  const address = typeof row?.value === "string" && row.value ? row.value : "190 E Corporate Pl, Suite 4, Chandler, AZ 85225";
  return { name: "Ryze Outdoor Creations", address };
}
