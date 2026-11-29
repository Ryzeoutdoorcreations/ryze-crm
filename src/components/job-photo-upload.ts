"use client";
import { shrinkImage } from "@/components/image-shrinker";
import { uploadJobPhotoAction } from "@/app/(app)/projects/actions";

/** A small JPEG copy for photo grids (longest side 420px). */
async function thumbOf(file: File): Promise<Blob | null> {
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 420 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close();
    return await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.75));
  } catch { return null; }
}

/** Uploads photos one at a time (each request stays well under the 6 MB limit). Returns an error message, if any. */
export async function uploadJobPhotos(files: File[], p: { jobId: string; phase: string; checkInId?: string; punchItemId?: string; onProgress?: (done: number) => void }) {
  let failed = 0, msg = "";
  for (const [i, raw] of files.entries()) {
    const photo = await shrinkImage(raw);
    const fd = new FormData();
    fd.set("jobId", p.jobId); fd.set("phase", p.phase);
    if (p.checkInId) fd.set("checkInId", p.checkInId);
    if (p.punchItemId) fd.set("punchItemId", p.punchItemId);
    fd.set("photo", photo);
    const t = await thumbOf(photo);
    if (t) fd.set("thumb", new File([t], "thumb.jpg", { type: "image/jpeg" }));
    try {
      const r = await uploadJobPhotoAction(fd);
      if (r.error) { failed++; msg = r.error; }
    } catch { failed++; msg = "Upload failed. Check your signal and try again."; }
    p.onProgress?.(i + 1);
  }
  return failed ? `${failed} of ${files.length} photo${files.length === 1 ? "" : "s"} didn't upload: ${msg}` : "";
}
