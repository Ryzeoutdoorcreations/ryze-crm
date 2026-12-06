/**
 * Ryze Academy uploads (Owner/Admin): a photo (already resized to JPEG in the browser), or the start of a video or
 * download file, whose 4 MB pieces then go to /api/academy/media/<id>/chunk and finish at /finish.
 */
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { canManageAcademy } from "@/lib/academy-server";
import { blobsReady, CHUNK, MAX_FILE, MAX_PHOTO, MAX_VIDEO, savePhoto, saveThumb } from "@/lib/academy-media";

const num = (v: FormDataEntryValue | null) => { const n = Number(v); return v !== null && v !== "" && Number.isFinite(n) ? n : null; };

export async function POST(req: Request) {
  const s = await getSession();
  if (!s) return Response.json({ error: "Please sign in again." }, { status: 401 });
  if (!canManageAcademy(s.user.role.key)) return Response.json({ error: "Only Owners and Admins can add training files." }, { status: 403 });
  const f = await req.formData();
  const thumb = f.get("thumb");
  const thumbBuf = thumb instanceof File && thumb.size > 0 && thumb.size < 400_000 ? Buffer.from(await thumb.arrayBuffer()) : null;
  const width = num(f.get("width")), height = num(f.get("height"));
  const kind = String(f.get("kind") ?? "photo");
  if (kind === "video" || kind === "file") {
    const size = num(f.get("size")) ?? 0, mime = String(f.get("mime") ?? "") || (kind === "video" ? "video/mp4" : "application/octet-stream");
    const name = String(f.get("name") ?? "").slice(0, 160) || null;
    if (kind === "video" && !/^video\//.test(mime)) return Response.json({ error: "That isn't a video." }, { status: 400 });
    const max = kind === "video" ? MAX_VIDEO : MAX_FILE;
    if (size <= 0 || size > max) return Response.json({ error: kind === "video" ? "Videos can be up to 500 MB. Trim it, or upload it to YouTube and add the link instead." : "Files can be up to 100 MB." }, { status: 400 });
    const blob = await blobsReady();
    const m = await db.academyMedia.create({ data: { kind, mime, name, sizeBytes: size, width, height, blob, uploadedById: s.user.id }, select: { id: true, blob: true } });
    if (thumbBuf) await saveThumb(m, thumbBuf);
    return Response.json({ id: m.id, chunk: CHUNK });
  }
  const photo = f.get("photo");
  if (!(photo instanceof File) || !/^image\/(jpeg|png|webp)$/.test(photo.type)) return Response.json({ error: "That isn't a photo." }, { status: 400 });
  if (photo.size > MAX_PHOTO) return Response.json({ error: "That photo is too big." }, { status: 400 });
  const id = await savePhoto({ mime: photo.type, width, height, uploadedById: s.user.id, name: photo.name || null }, Buffer.from(await photo.arrayBuffer()), thumbBuf);
  return Response.json({ id });
}
