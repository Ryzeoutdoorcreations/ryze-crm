/** Change or delete a Social calendar post. */
import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import { canEditSocial } from "@/lib/social-rules";
import { deletePost, savePost, type SavePostInput } from "@/lib/social";

async function editor() {
  const s = await getSession();
  if (!s) return { error: Response.json({ error: "Please sign in again." }, { status: 401 }) };
  if (!canEditSocial(s.perms)) return { error: Response.json({ error: "You can't change Instagram posts." }, { status: 403 }) };
  return { s };
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { s, error } = await editor();
  if (!s) return error;
  try {
    const id = await savePost(s.user.id, (await req.json()) as SavePostInput, (await params).id);
    revalidatePath("/social");
    return Response.json({ id });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 400 });
  }
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { s, error } = await editor();
  if (!s) return error;
  try {
    await deletePost(s.user.id, (await params).id);
    revalidatePath("/social");
    return Response.json({ ok: true });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 400 });
  }
}
