/**
 * The photos and videos on Social calendar posts: where their bytes live, and the private links Instagram
 * downloads them from when a post goes out.
 *
 * Bytes go to Netlify Blobs (the same "photos" store as customer photos, keys social/<id>…); off Netlify they stay in
 * the database. Videos come in 4 MB pieces (a request can carry 6 MB at most). A video picked from the Gallery isn't
 * copied: it points at its JobPhoto and is read from there.
 *
 * Instagram fetches each file from a signed link that only works for a few hours. Videos are sent by the edge function
 * netlify/edge-functions/ig-video.ts (no size limit there); photos, and videos when that isn't available, by
 * /api/public/social/<token>.
 */
import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { db } from "@/lib/db";
import { siteUrl } from "@/lib/email";
import { CHUNK as PHOTO_CHUNK, getChunk as getPhotoChunk, getPart as getPhotoPart } from "@/lib/photos";

export const CHUNK = 4 * 1024 * 1024;

async function store() {
  if (!process.env.NETLIFY && !process.env.NETLIFY_BLOBS_CONTEXT) return null;
  try {
    const { getStore } = await import("@netlify/blobs");
    return getStore({ name: "photos", consistency: "strong" });
  } catch (e) { console.error("social: blobs unavailable", e); return null; }
}
export const socialBlobsReady = async () => !!(await store());

const ab = (b: Buffer) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
const key = (id: string, part: "data" | "thumb") => (part === "data" ? `social/${id}` : `social/${id}/thumb`);
const chunkKey = (id: string, i: number) => `social/${id}/chunk/${i}`;

type M = { id: string; blob: boolean; kind: string; mime: string; chunks: number; sizeBytes: number | null; photoId: string | null; sourceId?: string | null };
/** Where the bytes are stored: a Library video on a post reads the Library item's. */
const bytesId = (m: { id: string; sourceId?: string | null }) => m.sourceId || m.id;

/** A new photo: bytes to Blobs if it can, otherwise into the row. */
export async function saveSocialPhoto(data: { mime: string; width: number | null; height: number | null; uploadedById: string; library?: boolean; folder?: string; name?: string | null; libraryRefId?: string }, bytes: Buffer, thumb: Buffer | null) {
  const m = await db.socialMedia.create({ data: { ...data, kind: "photo", sizeBytes: bytes.length }, select: { id: true } });
  const s = await store();
  let inBlobs = false;
  if (s) {
    try { await s.set(key(m.id, "data"), ab(bytes)); if (thumb) await s.set(key(m.id, "thumb"), ab(thumb)); inBlobs = true; }
    catch (e) { console.error("social: blob save failed, keeping in database", e); }
  }
  await db.socialMedia.update({ where: { id: m.id }, data: inBlobs ? { blob: true } : { data: bytes, thumb } });
  return m.id;
}

export async function saveSocialThumb(m: { id: string; blob: boolean }, thumb: Buffer) {
  const s = m.blob ? await store() : null;
  if (s) { await s.set(key(m.id, "thumb"), ab(thumb)); return; }
  await db.socialMedia.update({ where: { id: m.id }, data: { thumb } });
}

export async function putSocialChunk(m: { id: string; blob: boolean }, i: number, buf: Buffer) {
  const s = m.blob ? await store() : null;
  if (s) { await s.set(chunkKey(m.id, i), ab(buf)); return; }
  await db.socialChunk.upsert({ where: { mediaId_idx: { mediaId: m.id, idx: i } }, update: { data: buf }, create: { mediaId: m.id, idx: i, data: buf } });
}

/** Piece i of a video (and how big pieces are, since Gallery videos are cut the photos way). */
export async function getSocialChunk(m: M, i: number): Promise<Uint8Array | null> {
  if (m.photoId) return getPhotoChunk({ id: m.photoId, blob: m.blob }, i);
  const s = m.blob ? await store() : null;
  if (s) { const b = await s.get(chunkKey(bytesId(m), i), { type: "arrayBuffer" }).catch(() => null); if (b) return new Uint8Array(b); }
  const r = await db.socialChunk.findUnique({ where: { mediaId_idx: { mediaId: bytesId(m), idx: i } }, select: { data: true } });
  return r ? new Uint8Array(r.data) : null;
}
const chunkSize = (m: M) => (m.photoId ? PHOTO_CHUNK : CHUNK);

export async function getSocialPart(m: M, part: "data" | "thumb"): Promise<Uint8Array | null> {
  if (m.photoId) return getPhotoPart({ id: m.photoId, blob: m.blob }, part);
  const s = m.blob ? await store() : null;
  if (s) { const b = await s.get(key(bytesId(m), part), { type: "arrayBuffer" }).catch(() => null); if (b) return new Uint8Array(b); }
  const row = await db.socialMedia.findUnique({ where: { id: bytesId(m) }, select: { data: part === "data", thumb: part === "thumb" } });
  const v = part === "data" ? row?.data : row?.thumb;
  return v ? new Uint8Array(v) : null;
}

/** Removes the bytes of media no longer on any post (Gallery videos are left alone: they belong to the job). */
export async function deleteSocialMedia(ids: string[]) {
  if (!ids.length) return;
  const rows = await db.socialMedia.findMany({ where: { id: { in: ids } }, select: { id: true, chunks: true, photoId: true, blob: true, sourceId: true } });
  const s = await store();
  for (const r of rows) {
    if (r.photoId || r.sourceId || !s || !r.blob) continue;
    await s.delete(key(r.id, "data")).catch(() => {});
    await s.delete(key(r.id, "thumb")).catch(() => {});
    for (let i = 0; i < r.chunks; i++) await s.delete(chunkKey(r.id, i)).catch(() => {});
  }
  await db.socialChunk.deleteMany({ where: { mediaId: { in: ids } } });
  await db.socialMedia.deleteMany({ where: { id: { in: ids } } });
}

export const SOCIAL_MEDIA_SELECT = { id: true, blob: true, kind: true, mime: true, chunks: true, sizeBytes: true, photoId: true, sourceId: true } as const;

/** Sends a photo or video (Range requests get one stored piece at a time, so every answer stays small). */
export async function serveSocialMedia(req: Request, m: M, cache: "private" | "public") {
  const sp = new URL(req.url).searchParams;
  const headers: Record<string, string> = { "Cache-Control": `${cache}, max-age=86400`, "X-Content-Type-Options": "nosniff" };
  if (sp.has("thumb")) {
    const t = await getSocialPart(m, "thumb");
    if (t) return new Response(new Uint8Array(t), { headers: { ...headers, "Content-Type": "image/jpeg" } });
    if (m.kind === "video") return new Response("No preview", { status: 404 });
  }
  if (m.kind === "video") {
    const size = m.sizeBytes ?? 0, step = chunkSize(m);
    if (!m.chunks || !size) return new Response("Still uploading", { status: 404 });
    const type = /^video\/(mp4|quicktime|x-m4v)$/.test(m.mime) ? m.mime : "video/mp4";
    const r = /bytes=(\d*)-(\d*)/.exec(req.headers.get("range") ?? "");
    if (r) {
      let start = r[1] ? Number(r[1]) : Math.max(0, size - Number(r[2] || 0));
      if (start >= size) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
      const i = Math.floor(start / step);
      const piece = await getSocialChunk(m, i);
      if (!piece) return new Response("Missing piece", { status: 500 });
      const end = Math.min(r[1] && r[2] ? Number(r[2]) : size - 1, i * step + piece.length - 1, size - 1);
      start = Math.max(start, i * step);
      const body = piece.subarray(start - i * step, end - i * step + 1);
      return new Response(new Uint8Array(body), { status: 206, headers: { ...headers, "Content-Type": type, "Accept-Ranges": "bytes", "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": String(body.length) } });
    }
    let next = 0;
    const stream = new ReadableStream({
      async pull(ctl) {
        const i = next++;
        if (i >= m.chunks) return ctl.close();
        const piece = await getSocialChunk(m, i);
        if (!piece) return ctl.error(new Error("missing piece"));
        ctl.enqueue(piece);
      },
    });
    return new Response(stream, { headers: { ...headers, "Content-Type": type, "Accept-Ranges": "bytes", "Content-Length": String(size) } });
  }
  const bytes = await getSocialPart(m, "data");
  if (!bytes) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(bytes), { headers: { ...headers, "Content-Type": m.mime.startsWith("image/") ? m.mime : "image/jpeg", "Content-Length": String(bytes.length) } });
}

// ───────────── Signed links for Instagram ─────────────

const b64u = (s: string | Buffer) => Buffer.from(s).toString("base64url");
const sign = (payload: string) => createHmac("sha256", process.env.AUTH_SECRET ?? "").update(`ryze-social:${payload}`).digest("base64url");

/**
 * What the edge function needs to send a video without the database: the blob key, number of pieces, size and type,
 * and when the link stops working. Signed with AUTH_SECRET.
 */
type Ticket = { id: string; k?: string; n?: number; s?: number; m?: string; e: number };

export function socialToken(m: M, hours = 6) {
  const t: Ticket = { id: m.id, e: Math.floor(Date.now() / 1000) + hours * 3600 };
  if (m.kind === "video" && m.blob) Object.assign(t, { k: m.photoId ? `photo/${m.photoId}` : `social/${bytesId(m)}`, n: m.chunks, s: m.sizeBytes ?? 0, m: m.mime });
  const payload = b64u(JSON.stringify(t));
  return `${payload}.${sign(payload)}`;
}

export function readSocialToken(token: string): Ticket | null {
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const a = Buffer.from(sig), b = Buffer.from(sign(payload));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const t = JSON.parse(Buffer.from(payload, "base64url").toString()) as Ticket;
    return t.e * 1000 > Date.now() ? t : null;
  } catch { return null; }
}


/** The link Instagram downloads this file from. viaEdge = the edge function (videos in Blobs only). */
export function publicMediaUrl(m: M, viaEdge = true) {
  const token = socialToken(m);
  const edge = viaEdge && m.kind === "video" && m.blob;
  return `${siteUrl().replace(/\/$/, "")}/api/public/${edge ? "ig-video" : "social"}/${token}`;
}
