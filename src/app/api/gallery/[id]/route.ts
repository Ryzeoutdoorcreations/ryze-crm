/**
 * A Gallery photo or video. Anyone who can open the Gallery sees every job in it (a rep shows past work that isn't theirs),
 * so this checks the photo is in the Gallery instead of the customer rules /api/job-photos uses.
 */
import { getSession } from "@/lib/auth";
import { canManageGallery, canSeeGallery, photoInGallery } from "@/lib/gallery";
import { servePhoto } from "@/lib/photo-serve";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await getSession();
  if (!s) return new Response("Please sign in", { status: 401 });
  if (!canSeeGallery(s.perms)) return new Response("Not found", { status: 404 });
  const { id } = await params;
  const p = await photoInGallery(id, canManageGallery(s.perms));
  if (!p) return new Response("Not found", { status: 404 });
  return servePhoto(req, p, "private");
}
