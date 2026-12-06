/** A Library video onto a post (not copied). Library photos are re-made in the browser instead, so they can be cropped. */
import { getSession } from "@/lib/auth";
import { canEditSocial } from "@/lib/social-rules";
import { libraryVideoForPost } from "@/lib/social-library";

export async function POST(req: Request) {
  const s = await getSession();
  if (!s) return Response.json({ error: "Please sign in again." }, { status: 401 });
  if (!canEditSocial(s.perms)) return Response.json({ error: "You can't add Instagram posts." }, { status: 403 });
  const { id } = (await req.json().catch(() => ({}))) as { id?: string };
  try {
    return Response.json(await libraryVideoForPost(s.user.id, String(id ?? "")));
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 404 });
  }
}
