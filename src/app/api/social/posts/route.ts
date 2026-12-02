/** New Social calendar post. */
import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import { canEditSocial } from "@/lib/social-rules";
import { savePost, type SavePostInput } from "@/lib/social";

export async function POST(req: Request) {
  const s = await getSession();
  if (!s) return Response.json({ error: "Please sign in again." }, { status: 401 });
  if (!canEditSocial(s.perms)) return Response.json({ error: "You can't add Instagram posts." }, { status: 403 });
  try {
    const id = await savePost(s.user.id, (await req.json()) as SavePostInput);
    revalidatePath("/social");
    return Response.json({ id });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 400 });
  }
}
