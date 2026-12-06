/** Rename a Library file or move it to another folder: { name?, folder? }. Several at once: PATCH /api/social/library/bulk with { ids, folder }. */
import { getSession } from "@/lib/auth";
import { canEditSocial } from "@/lib/social-rules";
import { updateLibraryItem } from "@/lib/social-library";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await getSession();
  if (!s || !canEditSocial(s.perms)) return Response.json({ error: "You can't change the Library." }, { status: 403 });
  const { id } = await params;
  const body = (await req.json().catch(() => ({}))) as { name?: unknown; folder?: unknown; ids?: unknown };
  try {
    if (id === "bulk") {
      const ids = Array.isArray(body.ids) ? body.ids.filter((x): x is string => typeof x === "string").slice(0, 200) : [];
      for (const x of ids) await updateLibraryItem(s.user.id, x, { folder: body.folder, used: (body as { used?: unknown }).used });
    } else {
      await updateLibraryItem(s.user.id, id, { name: body.name, folder: body.folder, used: (body as { used?: unknown }).used });
    }
    return Response.json({ ok: true });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 400 });
  }
}
