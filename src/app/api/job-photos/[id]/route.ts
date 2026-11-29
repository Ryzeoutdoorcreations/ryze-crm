/** A job photo, for the office (production) and the job's own crew. ?thumb=1 for the small copy. */
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { crewOnJob } from "@/lib/projects";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await getSession();
  if (!s) return new Response("Please sign in", { status: 401 });
  const { id } = await params;
  const p = await db.jobPhoto.findUnique({ where: { id }, select: { jobId: true, mime: true } });
  if (!p || !(can(s.perms, "production") || (can(s.perms, "projects") && (await crewOnJob(s, p.jobId))))) return new Response("Not found", { status: 404 });
  let bytes: Uint8Array | null = null, mime = /^image\/(jpeg|png|gif|webp|heic|heif)$/.test(p.mime) ? p.mime : "application/octet-stream";
  if (new URL(req.url).searchParams.has("thumb")) {
    bytes = (await db.jobPhoto.findUnique({ where: { id }, select: { thumb: true } }))?.thumb ?? null;
    if (bytes) mime = "image/jpeg";
  }
  bytes ??= (await db.jobPhoto.findUniqueOrThrow({ where: { id }, select: { data: true } })).data;
  return new Response(new Uint8Array(bytes), { headers: { "Content-Type": mime, "Cache-Control": "private, max-age=604800, immutable", "X-Content-Type-Options": "nosniff" } });
}
