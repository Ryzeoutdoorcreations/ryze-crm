/**
 * Pictures sent with customer texts (MMS, David 2026-12-07). Staff pick or take a photo in the conversation; it's resized
 * in the browser, saved here, and its signed public link goes to GoHighLevel as the text's attachment. GoHighLevel and
 * the carrier download it from that link, and the conversation shows it from the same link.
 *
 * Bytes go to Netlify Blobs (the "photos" store, key text/<id>); off Netlify they stay in the row.
 * Links don't expire (the customer's phone and GoHighLevel may load them again later), but they can't be guessed:
 * each is signed with AUTH_SECRET.
 */
import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { db } from "@/lib/db";
import { siteUrl } from "@/lib/email";
import { getSetting, setSetting } from "@/lib/settings";
import { storyText, storyVideoProblem } from "@/lib/story-video";

export const TEXT_MEDIA_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp"];
/** Most phones and carriers take up to about 5 MB in one picture message; pictures are shrunk well below this. */
export const TEXT_MEDIA_MAX = 2_000_000;
export const TEXT_MEDIA_PER_TEXT = 5;

async function store() {
  if (!process.env.NETLIFY && !process.env.NETLIFY_BLOBS_CONTEXT) return null;
  try {
    const { getStore } = await import("@netlify/blobs");
    return getStore({ name: "photos", consistency: "strong" });
  } catch (e) { console.error("text media: blobs unavailable", e); return null; }
}
const key = (id: string) => `text/${id}`;
const ab = (b: Buffer) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;

const sign = (id: string) => createHmac("sha256", process.env.AUTH_SECRET ?? "").update(`ryze-text-media:${id}`).digest("base64url").slice(0, 32);
const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/gif": "gif", "image/webp": "webp", "video/mp4": "mp4" };

/** The public link, ending in the file type so phones and GoHighLevel treat it as a picture. */
export const textMediaUrl = (m: { id: string; mime: string }) =>
  `${siteUrl().replace(/\/$/, "")}/api/public/text-media/${m.id}.${sign(m.id)}.${EXT[m.mime] ?? "jpg"}`;

/** The picture's id from a link (or the token at its end), only if the signature is right. */
export function readTextMediaToken(token: string) {
  const [id, sig] = token.split("/").pop()!.split(".");
  if (!id || !sig) return null;
  const a = Buffer.from(sig), b = Buffer.from(sign(id));
  return a.length === b.length && timingSafeEqual(a, b) ? id : null;
}

export async function saveTextMedia(bytes: Buffer, mime: string, customerId: string, uploadedById: string) {
  if (!TEXT_MEDIA_TYPES.includes(mime)) throw new Error("Only pictures (JPG, PNG, GIF or WebP) can be texted.");
  if (bytes.length > TEXT_MEDIA_MAX) throw new Error("That picture is too big to text. Try a smaller one.");
  return saveBytes(bytes, mime, customerId, uploadedById);
}

async function saveBytes(bytes: Buffer, mime: string, customerId: string | null, uploadedById: string) {
  const m = await db.textMedia.create({ data: { customerId, mime, sizeBytes: bytes.length, uploadedById }, select: { id: true, mime: true } });
  const s = await store();
  let inBlobs = false;
  if (s) {
    try { await s.set(key(m.id), ab(bytes)); inBlobs = true; }
    catch (e) { console.error("text media: blob save failed, keeping in database", e); }
  }
  await db.textMedia.update({ where: { id: m.id }, data: inBlobs ? { blob: true } : { data: bytes } });
  return { id: m.id, url: textMediaUrl(m) };
}

export async function textMediaBytes(id: string) {
  const m = await db.textMedia.findUnique({ where: { id }, select: { mime: true, blob: true, data: true } });
  if (!m) return null;
  if (m.blob) {
    const s = await store();
    const b = s ? await s.get(key(id), { type: "arrayBuffer" }).catch(() => null) : null;
    if (b) return { mime: m.mime, bytes: new Uint8Array(b) };
  }
  return m.data ? { mime: m.mime, bytes: new Uint8Array(m.data) } : null;
}

// ── Company story video (David 2026-12-31): the video itself goes in the text, not a link ──

/** The video staff can text to any customer, or null when none is loaded. Set in Settings > Customer messages. */
export async function storyVideo() {
  const id = await getSetting("texts.storyVideo");
  const m = id ? await db.textMedia.findFirst({ where: { id, mime: "video/mp4" }, select: { id: true, mime: true, sizeBytes: true } }) : null;
  return m && { id: m.id, sizeBytes: m.sizeBytes, url: textMediaUrl(m) };
}

/** Replaces the company video. The old one stays stored: conversations it was sent in still play it. */
export async function saveStoryVideo(bytes: Buffer, userId: string) {
  const problem = storyVideoProblem(bytes);
  if (problem) throw new Error(problem);
  const m = await saveBytes(bytes, "video/mp4", null, userId);
  await setSetting("texts.storyVideo", m.id, userId);
  return m;
}

/** What a customer's conversation needs for its Company story button: the video and the wording with their first name. */
export async function storyForCustomer(displayName: string) {
  const v = await storyVideo();
  return v && { url: v.url, text: storyText(await getSetting("texts.storyText"), displayName) };
}
