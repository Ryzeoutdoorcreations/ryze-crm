/**
 * Each team member's customer-facing profile (David, 2026-12-02): a photo, a title and a short bio. It goes in the
 * "Meet your rep" text and email (customer-messages.ts) and on the public page /meet/<userId>.
 * The person edits their own in My account; Owner/Admin (Settings edit) edit anyone's in Settings > Users.
 */
import "server-only";
import { db } from "./db";
import { siteUrl } from "./email";
import { can, type PermissionMap } from "./permissions";

export const DEFAULT_TITLE = "Design Consultant";
export const BIO_MAX = 600;
export const TITLE_MAX = 60;

/** The photo's public address (for emails and texts). The ?v= changes when the photo does, so caches never show an old one. */
export const repPhotoUrl = (u: { id: string; photoAt: Date | null }, absolute = true) =>
  u.photoAt ? `${absolute ? siteUrl() : ""}/api/public/rep-photo/${u.id}?v=${u.photoAt.getTime()}` : null;

/**
 * Sales Reps must add a photo and bio before the app opens (David, 2026-12-05), so every "Meet your rep" intro has them.
 * Apple's App Review demo login is left alone so the review isn't blocked.
 */
export const needsRepProfile = (u: { email: string; photoAt: Date | null; bio: string | null; role: { key: string } }) =>
  u.role.key === "sales_rep" && u.email !== "appreview@ryzeos.net" && (!u.photoAt || !u.bio?.trim());

export const repPageUrl = (id: string) => `${siteUrl()}/meet/${id}`;

/** Yourself, or Owner/Admin (anyone who can edit Settings). */
export const canEditProfile = (s: { user: { id: string }; perms: PermissionMap }, userId: string) =>
  s.user.id === userId || can(s.perms, "settings", "edit");

/** A public profile: only for active, not-deleted team members. */
export async function publicProfile(id: string) {
  const u = await db.user.findFirst({ where: { id, active: true, deletedAt: null }, select: { id: true, name: true, jobTitle: true, bio: true, photoAt: true } });
  return u;
}

const JPEG = (b: Buffer) => b[0] === 0xff && b[1] === 0xd8;
const PNG = (b: Buffer) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
const WEBP = (b: Buffer) => b.subarray(0, 4).toString() === "RIFF" && b.subarray(8, 12).toString() === "WEBP";

/** Saves title + bio, and the photo when one was picked (the browser already cropped it square), or removes it. */
export async function saveProfile(userId: string, p: { title: string; bio: string; photo?: File | null; removePhoto?: boolean }) {
  const data: { jobTitle: string | null; bio: string | null; photoAt?: Date | null } = {
    jobTitle: p.title.trim().slice(0, TITLE_MAX) || null,
    bio: p.bio.replace(/\r/g, "").trim().slice(0, BIO_MAX) || null,
  };
  if (p.photo && p.photo.size > 0) {
    if (p.photo.size > 3_000_000) throw new Error("That photo is too big. Pick a smaller one.");
    const buf = Buffer.from(await p.photo.arrayBuffer());
    const mime = JPEG(buf) ? "image/jpeg" : PNG(buf) ? "image/png" : WEBP(buf) ? "image/webp" : null;
    if (!mime) throw new Error("That file isn't a photo we can use. Pick a JPG or PNG.");
    await db.userPhoto.upsert({ where: { userId }, update: { data: buf, mime }, create: { userId, data: buf, mime } });
    data.photoAt = new Date();
  } else if (p.removePhoto) {
    await db.userPhoto.deleteMany({ where: { userId } });
    data.photoAt = null;
  }
  await db.user.update({ where: { id: userId }, data });
}
