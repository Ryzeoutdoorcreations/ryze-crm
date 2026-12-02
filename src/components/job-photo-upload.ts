"use client";
import { shrinkImage } from "@/components/image-shrinker";

/** Where a photo goes and what it is. */
export type PhotoTarget = {
  customerId?: string | null; jobId?: string | null; tag: string; requirementId?: string | null; caption?: string | null;
  checkInId?: string; punchItemId?: string;
};
export type Spot = { lat: number; lng: number; accuracy: number } | null;

/** A small JPEG copy for photo grids (longest side 420px). Works on a photo, or a frame drawn from a video. */
export async function thumbOf(src: Blob | HTMLVideoElement | HTMLCanvasElement): Promise<Blob | null> {
  try {
    const bmp = src instanceof Blob ? await createImageBitmap(src) : src;
    const w = bmp instanceof HTMLVideoElement ? bmp.videoWidth : bmp.width, h = bmp instanceof HTMLVideoElement ? bmp.videoHeight : bmp.height;
    if (!w || !h) return null;
    const scale = Math.min(1, 420 / Math.max(w, h));
    const c = document.createElement("canvas");
    c.width = Math.round(w * scale); c.height = Math.round(h * scale);
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    if (bmp instanceof ImageBitmap) bmp.close();
    return await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.75));
  } catch { return null; }
}

function fields(fd: FormData, t: PhotoTarget, spot: Spot, takenAt: number) {
  if (t.customerId) fd.set("customerId", t.customerId);
  if (t.jobId) fd.set("jobId", t.jobId);
  fd.set("tag", t.tag);
  if (t.requirementId) fd.set("requirementId", t.requirementId);
  if (t.caption) fd.set("caption", t.caption);
  if (t.checkInId) fd.set("checkInId", t.checkInId);
  if (t.punchItemId) fd.set("punchItemId", t.punchItemId);
  if (spot) { fd.set("lat", String(spot.lat)); fd.set("lng", String(spot.lng)); fd.set("accuracy", String(Math.round(spot.accuracy))); }
  fd.set("takenAt", String(takenAt));
}

async function post(url: string, body: BodyInit): Promise<{ id?: string; chunk?: number; error?: string }> {
  for (let attempt = 0; ; attempt++) {
    try {
      const r = await fetch(url, { method: "POST", body });
      const j = await r.json().catch(() => ({}));
      if (r.ok) return j;
      if (r.status < 500 || attempt >= 2) return { error: j.error ?? "Upload failed." };
    } catch {
      if (attempt >= 2) return { error: "Upload failed. Check your signal and try again." };
    }
    await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
  }
}

/** One photo. Returns an error message, or "". */
export async function uploadPhoto(file: File, t: PhotoTarget, spot: Spot = null, takenAt = file.lastModified || Date.now()) {
  const photo = await shrinkImage(file);
  const fd = new FormData();
  fields(fd, t, spot, takenAt);
  fd.set("photo", photo);
  const th = await thumbOf(photo);
  if (th) fd.set("thumb", new File([th], "thumb.jpg", { type: "image/jpeg" }));
  return (await post("/api/photos", fd)).error ?? "";
}

/** A still frame and the length of a video file. */
export async function videoInfo(file: File): Promise<{ thumb: Blob | null; duration: number | null }> {
  const url = URL.createObjectURL(file);
  try {
    const v = document.createElement("video");
    v.muted = true; v.playsInline = true; v.preload = "auto"; v.src = url;
    await new Promise<void>((res, rej) => { v.onloadeddata = () => res(); v.onerror = () => rej(); setTimeout(res, 6000); });
    const duration = Number.isFinite(v.duration) ? v.duration : null;
    try { v.currentTime = Math.min(0.5, (duration ?? 1) / 2); await new Promise((r) => { v.onseeked = r; setTimeout(r, 2000); }); } catch {}
    return { thumb: await thumbOf(v), duration };
  } catch { return { thumb: null, duration: null }; } finally { URL.revokeObjectURL(url); }
}

/** A video, sent in 4 MB pieces. onProgress gets 0..1. */
export async function uploadVideo(file: File, t: PhotoTarget, spot: Spot = null, onProgress?: (f: number) => void, takenAt = file.lastModified || Date.now()) {
  const { thumb, duration } = await videoInfo(file);
  const fd = new FormData();
  fields(fd, t, spot, takenAt);
  fd.set("kind", "video"); fd.set("mime", file.type || "video/mp4"); fd.set("size", String(file.size));
  if (duration) fd.set("duration", String(duration));
  if (thumb) fd.set("thumb", new File([thumb], "thumb.jpg", { type: "image/jpeg" }));
  const start = await post("/api/photos", fd);
  if (!start.id || !start.chunk) return start.error ?? "Upload failed.";
  const pieces = Math.ceil(file.size / start.chunk);
  for (let i = 0; i < pieces; i++) {
    const r = await post(`/api/photos/${start.id}/chunk?i=${i}`, file.slice(i * start.chunk, (i + 1) * start.chunk));
    if (r.error) return r.error;
    onProgress?.((i + 1) / pieces);
  }
  return (await post(`/api/photos/${start.id}/finish`, "")).error ?? "";
}

/** Photos and videos one at a time. Returns an error message, if any. */
export async function uploadMedia(files: File[], t: PhotoTarget, opts: { spot?: Spot; onProgress?: (done: number, fraction?: number) => void } = {}) {
  let failed = 0, msg = "";
  for (const [i, f] of files.entries()) {
    const err = f.type.startsWith("video/")
      ? await uploadVideo(f, t, opts.spot ?? null, (x) => opts.onProgress?.(i, x))
      : f.type.startsWith("image/") || /\.(heic|heif|jpe?g|png)$/i.test(f.name) ? await uploadPhoto(f, t, opts.spot ?? null) : "That file isn't a photo or video.";
    if (err) { failed++; msg = err; }
    opts.onProgress?.(i + 1);
  }
  return failed ? `${failed} of ${files.length} didn't upload: ${msg}` : "";
}

/** Check-in and punch list photos (kept for those screens). */
export async function uploadJobPhotos(files: File[], p: { jobId: string; phase: string; checkInId?: string; punchItemId?: string; onProgress?: (done: number) => void }) {
  return uploadMedia(files, { jobId: p.jobId, tag: p.phase, checkInId: p.checkInId, punchItemId: p.punchItemId }, { onProgress: (n, f) => f === undefined && p.onProgress?.(n) });
}
