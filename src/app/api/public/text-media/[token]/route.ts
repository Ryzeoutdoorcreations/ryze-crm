/** A picture sent in a customer text (MMS). GoHighLevel, the carrier and the conversation screen load it from here. */
import { readTextMediaToken, textMediaBytes } from "@/lib/text-media";

async function handle(params: Promise<{ token: string }>) {
  const id = readTextMediaToken((await params).token);
  const m = id ? await textMediaBytes(id) : null;
  if (!m) return new Response("Not found", { status: 404 });
  return new Response(m.bytes as BodyInit, { headers: { "Content-Type": m.mime, "Content-Length": String(m.bytes.length), "Cache-Control": "public, max-age=31536000, immutable" } });
}

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  return handle(params);
}

export async function HEAD(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const r = await handle(params);
  return new Response(null, { status: r.status, headers: r.headers });
}
