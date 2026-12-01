/** Sends a photo or video's bytes (see /api/job-photos/<id> and the customer photo page). */
import "server-only";
import { CHUNK, getChunk, getPart } from "@/lib/photos";

const IMG = /^image\/(jpeg|png|gif|webp|heic|heif)$/;
const VID = /^video\/(mp4|quicktime|webm|x-m4v)$/;

/** Shared with the customer photo page (/p/<token>). */
export async function servePhoto(req: Request, p: { id: string; mime: string; blob: boolean; kind: string; chunks: number; sizeBytes: number | null; markedUp: boolean }, cache: "private" | "public") {
  const sp = new URL(req.url).searchParams;
  const headers: Record<string, string> = { "Cache-Control": `${cache}, max-age=604800`, "X-Content-Type-Options": "nosniff" };
  if (sp.has("thumb")) {
    const t = await getPart(p, "thumb");
    if (t) return new Response(new Uint8Array(t), { headers: { ...headers, "Content-Type": "image/jpeg" } });
    if (p.kind === "video") return new Response("No preview", { status: 404 });
  }
  if (p.kind === "video") {
    const size = p.sizeBytes ?? 0;
    if (!p.chunks || !size) return new Response("Still uploading", { status: 404 });
    const type = VID.test(p.mime) ? p.mime : "video/mp4";
    if (sp.has("download")) headers["Content-Disposition"] = `attachment; filename="video-${p.id}.${type.includes("quicktime") ? "mov" : "mp4"}"`;
    const m = /bytes=(\d*)-(\d*)/.exec(req.headers.get("range") ?? "");
    if (m) {
      // One stored piece per answer keeps every response small; the player asks again for the rest.
      let start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2] || 0));
      if (start >= size) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
      const i = Math.floor(start / CHUNK);
      const piece = await getChunk(p, i);
      if (!piece) return new Response("Missing piece", { status: 500 });
      const end = Math.min(m[1] && m[2] ? Number(m[2]) : size - 1, i * CHUNK + piece.length - 1, size - 1);
      start = Math.max(start, i * CHUNK);
      const body = piece.subarray(start - i * CHUNK, end - i * CHUNK + 1);
      return new Response(new Uint8Array(body), { status: 206, headers: { ...headers, "Content-Type": type, "Accept-Ranges": "bytes", "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": String(body.length) } });
    }
    let next = 0;
    const stream = new ReadableStream({
      async pull(ctl) {
        const i = next++;
        if (i >= p.chunks) return ctl.close();
        const piece = await getChunk(p, i);
        if (!piece) return ctl.error(new Error("missing piece"));
        ctl.enqueue(piece);
      },
    });
    return new Response(stream, { headers: { ...headers, "Content-Type": type, "Accept-Ranges": "bytes", "Content-Length": String(size) } });
  }
  const bytes = await getPart(p, sp.has("original") && p.markedUp ? "original" : "data");
  if (!bytes) return new Response("Not found", { status: 404 });
  if (sp.has("download")) headers["Content-Disposition"] = `attachment; filename="photo-${p.id}.jpg"`;
  return new Response(new Uint8Array(bytes), { headers: { ...headers, "Content-Type": IMG.test(p.mime) ? p.mime : "application/octet-stream" } });
}
