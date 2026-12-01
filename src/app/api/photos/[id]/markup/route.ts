/** Save a photo with markup drawn on it (arrows, circles, notes). The first time, the clean photo is kept as the original. */
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { getPart, photoAccess, putParts } from "@/lib/photos";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await getSession();
  if (!s) return Response.json({ error: "Please sign in again." }, { status: 401 });
  const { id } = await params;
  const p = await db.jobPhoto.findUnique({ where: { id }, select: { id: true, blob: true, kind: true, markedUp: true, customerId: true, jobId: true, takenById: true } });
  if (!p || p.kind !== "photo") return Response.json({ error: "Photo not found." }, { status: 404 });
  const who = await photoAccess(s, p);
  if (who !== "manage" && who !== "add") return Response.json({ error: "You can't mark up this photo." }, { status: 403 });
  const f = await req.formData();
  const image = f.get("image"), thumb = f.get("thumb");
  if (!(image instanceof File) || !image.type.startsWith("image/") || image.size > 4_000_000) return Response.json({ error: "Couldn't save the markup." }, { status: 400 });
  const data = Buffer.from(await image.arrayBuffer());
  const thumbBuf = thumb instanceof File && thumb.size < 400_000 ? Buffer.from(await thumb.arrayBuffer()) : null;
  const original = p.markedUp ? null : await getPart(p, "data");
  const parts = { data, thumb: thumbBuf, original: original ? Buffer.from(original) : null };
  const inBlobs = p.blob && (await putParts(id, parts));
  await db.jobPhoto.update({ where: { id }, data: { markedUp: true, mime: image.type, ...(inBlobs ? {} : { blob: false, data, thumb: thumbBuf, ...(parts.original ? { original: parts.original } : {}) }) } });
  await audit(s.user.id, "customer", p.customerId, "photo_markup", { id });
  revalidatePath(`/customers/${p.customerId}`);
  if (p.jobId) revalidatePath(`/jobs/${p.jobId}`);
  return Response.json({ ok: true });
}
