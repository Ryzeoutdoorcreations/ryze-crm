/**
 * Photos, videos and downloads on Ryze Academy lessons. Same storage as the Social calendar (src/lib/social-media.ts):
 * Netlify Blobs "photos" store under academy/<id>…, or the database off Netlify. Photos come in one request (resized in
 * the browser); videos and files come in 4 MB pieces (a request carries 6 MB at most).
 */
import "server-only";
import { db } from "@/lib/db";

export const CHUNK = 4 * 1024 * 1024;
export const MAX_VIDEO = 500 * 1024 * 1024;
export const MAX_FILE = 100 * 1024 * 1024;
export const MAX_PHOTO = 5_500_000;

async function store() {
  if (!process.env.NETLIFY && !process.env.NETLIFY_BLOBS_CONTEXT) return null;
  try {
    const { getStore } = await import("@netlify/blobs");
    return getStore({ name: "photos", consistency: "strong" });
  } catch (e) { console.error("academy: blobs unavailable", e); return null; }
}
export const blobsReady = async () => !!(await store());

const ab = (b: Buffer) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
const key = (id: string, part: "data" | "thumb") => (part === "data" ? `academy/${id}` : `academy/${id}/thumb`);
const chunkKey = (id: string, i: number) => `academy/${id}/chunk/${i}`;

export const MEDIA_SELECT = { id: true, blob: true, kind: true, mime: true, name: true, chunks: true, sizeBytes: true } as const;
type M = { id: string; blob: boolean; kind: string; mime: string; name: string | null; chunks: number; sizeBytes: number | null };

export async function savePhoto(data: { mime: string; width: number | null; height: number | null; uploadedById: string; name?: string | null }, bytes: Buffer, thumb: Buffer | null) {
  const m = await db.academyMedia.create({ data: { ...data, kind: "photo", sizeBytes: bytes.length }, select: { id: true } });
  const s = await store();
  let inBlobs = false;
  if (s) {
    try { await s.set(key(m.id, "data"), ab(bytes)); if (thumb) await s.set(key(m.id, "thumb"), ab(thumb)); inBlobs = true; }
    catch (e) { console.error("academy: blob save failed, keeping in database", e); }
  }
  await db.academyMedia.update({ where: { id: m.id }, data: inBlobs ? { blob: true } : { data: bytes, thumb } });
  return m.id;
}

export async function saveThumb(m: { id: string; blob: boolean }, thumb: Buffer) {
  const s = m.blob ? await store() : null;
  if (s) { await s.set(key(m.id, "thumb"), ab(thumb)); return; }
  await db.academyMedia.update({ where: { id: m.id }, data: { thumb } });
}

export async function putChunk(m: { id: string; blob: boolean }, i: number, buf: Buffer) {
  const s = m.blob ? await store() : null;
  if (s) { await s.set(chunkKey(m.id, i), ab(buf)); return; }
  await db.academyChunk.upsert({ where: { mediaId_idx: { mediaId: m.id, idx: i } }, update: { data: buf }, create: { mediaId: m.id, idx: i, data: buf } });
}

export async function getChunk(m: { id: string; blob: boolean }, i: number): Promise<Uint8Array | null> {
  const s = m.blob ? await store() : null;
  if (s) { const b = await s.get(chunkKey(m.id, i), { type: "arrayBuffer" }).catch(() => null); if (b) return new Uint8Array(b); }
  const r = await db.academyChunk.findUnique({ where: { mediaId_idx: { mediaId: m.id, idx: i } }, select: { data: true } });
  return r ? new Uint8Array(r.data) : null;
}

async function getPart(m: { id: string; blob: boolean }, part: "data" | "thumb"): Promise<Uint8Array | null> {
  const s = m.blob ? await store() : null;
  if (s) { const b = await s.get(key(m.id, part), { type: "arrayBuffer" }).catch(() => null); if (b) return new Uint8Array(b); }
  const row = await db.academyMedia.findUnique({ where: { id: m.id }, select: { data: part === "data", thumb: part === "thumb" } });
  const v = part === "data" ? row?.data : row?.thumb;
  return v ? new Uint8Array(v) : null;
}

const safeName = (n: string | null, fallback: string) => (n ?? fallback).replace(/[^\w .()-]+/g, "_").slice(0, 120) || fallback;

/** Sends a photo, video (Range requests one stored piece at a time) or file (as a download). */
export async function serveMedia(req: Request, m: M) {
  const sp = new URL(req.url).searchParams;
  const headers: Record<string, string> = { "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff" };
  if (sp.has("thumb")) {
    const t = await getPart(m, "thumb");
    if (t) return new Response(new Uint8Array(t), { headers: { ...headers, "Content-Type": "image/jpeg" } });
    if (m.kind !== "photo") return new Response("No preview", { status: 404 });
  }
  if (m.kind === "video" || m.kind === "file") {
    const size = m.sizeBytes ?? 0;
    if (!m.chunks || !size) return new Response("Still uploading", { status: 404 });
    const type = m.kind === "video" ? (/^video\/(mp4|quicktime|webm|x-m4v)$/.test(m.mime) ? m.mime : "video/mp4") : "application/octet-stream";
    if (m.kind === "file") headers["Content-Disposition"] = `attachment; filename="${safeName(m.name, `download-${m.id}`)}"`;
    const r = /bytes=(\d*)-(\d*)/.exec(req.headers.get("range") ?? "");
    if (r && m.kind === "video") {
      let start = r[1] ? Number(r[1]) : Math.max(0, size - Number(r[2] || 0));
      if (start >= size) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
      const i = Math.floor(start / CHUNK);
      const piece = await getChunk(m, i);
      if (!piece) return new Response("Missing piece", { status: 500 });
      const end = Math.min(r[1] && r[2] ? Number(r[2]) : size - 1, i * CHUNK + piece.length - 1, size - 1);
      start = Math.max(start, i * CHUNK);
      const body = piece.subarray(start - i * CHUNK, end - i * CHUNK + 1);
      return new Response(new Uint8Array(body), { status: 206, headers: { ...headers, "Content-Type": type, "Accept-Ranges": "bytes", "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": String(body.length) } });
    }
    let next = 0;
    const stream = new ReadableStream({
      async pull(ctl) {
        const i = next++;
        if (i >= m.chunks) return ctl.close();
        const piece = await getChunk(m, i);
        if (!piece) return ctl.error(new Error("missing piece"));
        ctl.enqueue(piece);
      },
    });
    return new Response(stream, { headers: { ...headers, "Content-Type": type, "Accept-Ranges": "bytes", "Content-Length": String(size) } });
  }
  const bytes = await getPart(m, "data");
  if (!bytes) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(bytes), { headers: { ...headers, "Content-Type": /^image\/(jpeg|png|webp|gif)$/.test(m.mime) ? m.mime : "image/jpeg", "Content-Length": String(bytes.length) } });
}
