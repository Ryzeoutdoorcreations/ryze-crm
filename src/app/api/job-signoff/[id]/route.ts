/** A customer's sign-off signature, for the office (production) and the job's own crew. */
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { crewOnJob } from "@/lib/projects";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await getSession();
  if (!s) return new Response("Please sign in", { status: 401 });
  const { id } = await params;
  const so = await db.jobSignOff.findUnique({ where: { id }, select: { jobId: true, signature: true } });
  if (!so || !(can(s.perms, "production") || (can(s.perms, "projects") && (await crewOnJob(s, so.jobId))))) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(so.signature), { headers: { "Content-Type": "image/png", "Cache-Control": "private, max-age=604800, immutable", "X-Content-Type-Options": "nosniff" } });
}
