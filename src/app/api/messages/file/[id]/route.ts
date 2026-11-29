/** A photo from a message, for people in that conversation. */
import { db } from "@/lib/db";
import { openChannel } from "@/lib/chat";
import { chatSession } from "../../_session";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await chatSession();
  if ("error" in r) return new Response("Please sign in", { status: 401 });
  const { id } = await params;
  const f = await db.chatAttachment.findUnique({ where: { id }, select: { mime: true, name: true, data: true, message: { select: { channelId: true } } } });
  if (!f || !(await openChannel(r.s, r.a, f.message.channelId))) return new Response("Not found", { status: 404 });
  const download = new URL(req.url).searchParams.has("download");
  const safeMime = /^image\/(jpeg|png|gif|webp|heic|heif)$/.test(f.mime) ? f.mime : "application/octet-stream";
  return new Response(new Uint8Array(f.data), { headers: { "Content-Type": safeMime, "Cache-Control": "private, max-age=604800, immutable", "X-Content-Type-Options": "nosniff",
    "Content-Disposition": `${download || safeMime === "application/octet-stream" ? "attachment" : "inline"}; filename="${f.name.replace(/[^\w.\- ]/g, "_")}"` } });
}
