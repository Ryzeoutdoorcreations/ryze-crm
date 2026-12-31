/** A picture or the company video sent in a customer text (MMS). GoHighLevel, the carrier and the conversation screen load it from here. */
import { readTextMediaToken, textMediaBytes } from "@/lib/text-media";
import { byteRange } from "@/lib/story-video";

async function handle(params: Promise<{ token: string }>, range: string | null = null) {
  const id = readTextMediaToken((await params).token);
  const m = id ? await textMediaBytes(id) : null;
  if (!m) return new Response("Not found", { status: 404 });
  const size = m.bytes.length;
  const headers = { "Content-Type": m.mime, "Accept-Ranges": "bytes", "Cache-Control": "public, max-age=31536000, immutable" };
  const r = m.mime.startsWith("video/") ? byteRange(range, size) : null;
  if (r === "bad") return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
  if (r) return new Response(m.bytes.slice(r.start, r.end + 1) as BodyInit, { status: 206, headers: { ...headers, "Content-Range": `bytes ${r.start}-${r.end}/${size}`, "Content-Length": String(r.end - r.start + 1),
    "Cache-Control": "no-store" } }); // a CDN must never answer one piece with another
  return new Response(m.bytes as BodyInit, { headers: { ...headers, "Content-Length": String(size) } });
}

export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  return handle(params, req.headers.get("range"));
}

export async function HEAD(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const r = await handle(params);
  return new Response(null, { status: r.status, headers: r.headers });
}
