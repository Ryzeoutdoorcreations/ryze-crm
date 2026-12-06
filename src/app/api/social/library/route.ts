/** The Social Library's files and folders (for the Library page and the "From Library" picker on a post). */
import { getSession } from "@/lib/auth";
import { canEditSocial, canSeeSocial } from "@/lib/social-rules";
import { deleteLibraryItems, libraryFolders, libraryItems } from "@/lib/social-library";

export async function GET() {
  const s = await getSession();
  if (!s || !canSeeSocial(s.perms)) return Response.json({ items: [], folders: [] }, { status: 403 });
  const [items, folders] = await Promise.all([libraryItems(), libraryFolders()]);
  return Response.json({ items, folders });
}

/** Delete several at once: { ids: string[] } */
export async function DELETE(req: Request) {
  const s = await getSession();
  if (!s || !canEditSocial(s.perms)) return Response.json({ error: "You can't change the Library." }, { status: 403 });
  const { ids } = (await req.json().catch(() => ({}))) as { ids?: unknown };
  const list = Array.isArray(ids) ? ids.filter((x): x is string => typeof x === "string").slice(0, 200) : [];
  return Response.json(await deleteLibraryItems(s.user.id, list));
}
