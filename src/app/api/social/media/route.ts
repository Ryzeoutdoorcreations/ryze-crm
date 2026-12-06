/**
 * Social calendar uploads: a photo (already made Instagram-ready in the browser: JPEG, cropped for the feed), or the
 * start of a video, whose 4 MB pieces then go to /api/social/media/<id>/chunk and finish at /finish.
 */
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { canEditSocial, MAX_VIDEO_BYTES } from "@/lib/social-rules";
import { CHUNK, saveSocialPhoto, saveSocialThumb, socialBlobsReady } from "@/lib/social-media";
import { cleanFolder, cleanName } from "@/lib/social-library";

const MAX_PHOTO = 5_500_000;
const num = (v: FormDataEntryValue | null) => { const n = Number(v); return v !== null && v !== "" && Number.isFinite(n) ? n : null; };

export async function POST(req: Request) {
  const s = await getSession();
  if (!s) return Response.json({ error: "Please sign in again." }, { status: 401 });
  if (!canEditSocial(s.perms)) return Response.json({ error: "You can't add Instagram posts." }, { status: 403 });
  const f = await req.formData();
  const thumb = f.get("thumb");
  const thumbBuf = thumb instanceof File && thumb.size > 0 && thumb.size < 400_000 ? Buffer.from(await thumb.arrayBuffer()) : null;
  const width = num(f.get("width")), height = num(f.get("height"));
  // Saved to the Social Library (not a post yet): keeps its name and folder.
  const lib = f.get("library") === "1" ? { library: true, folder: cleanFolder(f.get("folder")), name: cleanName(f.get("name")) || null } : {};
  if (f.get("kind") === "video") {
    const size = num(f.get("size")) ?? 0, mime = String(f.get("mime") ?? "") || "video/mp4";
    if (!/^video\//.test(mime)) return Response.json({ error: "That isn't a video." }, { status: 400 });
    if (size <= 0 || size > MAX_VIDEO_BYTES) return Response.json({ error: "Instagram takes videos up to 300 MB. Trim it or export it smaller." }, { status: 400 });
    const blob = await socialBlobsReady();
    const m = await db.socialMedia.create({ data: { kind: "video", mime, sizeBytes: size, durationS: num(f.get("duration")), width, height, blob, uploadedById: s.user.id, ...lib }, select: { id: true, blob: true } });
    if (thumbBuf) await saveSocialThumb(m, thumbBuf);
    return Response.json({ id: m.id, chunk: CHUNK });
  }
  const photo = f.get("photo");
  if (!(photo instanceof File) || !photo.type.startsWith("image/")) return Response.json({ error: "That isn't a photo." }, { status: 400 });
  if (photo.type !== "image/jpeg") return Response.json({ error: "Instagram only takes JPEG photos." }, { status: 400 });
  if (photo.size > MAX_PHOTO) return Response.json({ error: "That photo is too big." }, { status: 400 });
  // A Library photo re-made for a post: remember which file, so it moves to Used once the post goes out.
  const ref = String(f.get("libraryRef") ?? "");
  const libraryRefId = ref && (await db.socialMedia.findFirst({ where: { id: ref, library: true }, select: { id: true } })) ? ref : undefined;
  const id = await saveSocialPhoto({ mime: "image/jpeg", width, height, uploadedById: s.user.id, ...lib, ...(libraryRefId ? { libraryRefId } : {}) }, Buffer.from(await photo.arrayBuffer()), thumbBuf);
  return Response.json({ id });
}
