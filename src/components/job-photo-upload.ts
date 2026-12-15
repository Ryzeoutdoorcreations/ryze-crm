"use client";
import { shrinkImage } from "@/components/image-shrinker";
import { enqueue, looksOffline, outboxUser, packFiles } from "@/lib/offline/outbox";

/** Where a photo goes and what it is. */
export type PhotoTarget = {
  customerId?: string | null; jobId?: string | null; tag: string; requirementId?: string | null; caption?: string | null;
  checkInId?: string; punchItemId?: string;
  /** Added from the Gallery by a gallery manager (may not have customer access). */
  gallery?: boolean;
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
  if (t.gallery) fd.set("gallery", "1");
  if (spot) { fd.set("lat", String(spot.lat)); fd.set("lng", String(spot.lng)); fd.set("accuracy", String(Math.round(spot.accuracy))); }
  fd.set("takenAt", String(takenAt));
}

type Sent = { id?: string; chunk?: number; error?: string; offline?: boolean; status?: number };
const NO_SIGNAL = "Upload failed. Check your signal and try again.";

async function post(url: string, body: BodyInit): Promise<Sent> {
  if (looksOffline()) return { error: NO_SIGNAL, offline: true };
  for (let attempt = 0; ; attempt++) {
    try {
      const r = await fetch(url, { method: "POST", body });
      const j = await r.json().catch(() => ({}));
      if (r.ok) return j;
      // 502/503/504: the phone reached a network but not the server (weak signal, captive wifi): try again later
      if (r.status < 500 || attempt >= 2) return { error: j.error ?? "Upload failed.", status: r.status, offline: r.status >= 502 };
    } catch {
      if (attempt >= 2 || looksOffline()) return { error: NO_SIGNAL, offline: true };
    }
    await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
  }
}

/** `queue: false` is for the outbox itself: report a lost signal instead of queueing again. */
type SendOpts = { queue?: boolean };
export type SendResult = { error: string; offline?: boolean; status?: number; id?: string };

/**
 * No signal: the photo or video waits on the phone (Waiting to upload) and goes up on its own later.
 * Counts as done for the person, so the screen doesn't show an error.
 */
async function keepForLater(file: File, t: PhotoTarget, spot: Spot, takenAt: number, video: boolean) {
  if (!outboxUser()) return false;
  try {
    const where = t.punchItemId ? "punch list" : t.checkInId ? "check-in" : (t.tag || "photo").replace("_", " ");
    await enqueue({ kind: "media", label: `${video ? "Video" : "Photo"} (${where})`, payload: { target: t, spot, takenAt, video }, files: packFiles([file]) });
    return true;
  } catch { return false; } // storage full or blocked: show the normal error
}

async function sendPhoto(file: File, t: PhotoTarget, spot: Spot, takenAt: number): Promise<SendResult> {
  const photo = await shrinkImage(file);
  const fd = new FormData();
  fields(fd, t, spot, takenAt);
  fd.set("photo", photo);
  const th = await thumbOf(photo);
  if (th) fd.set("thumb", new File([th], "thumb.jpg", { type: "image/jpeg" }));
  const r = await post("/api/photos", fd);
  return { error: r.error ?? "", offline: r.offline, status: r.status, id: r.id };
}

/** One photo, sent now (never queued), with its id back so it can be linked to something (a sub's invoice extra). */
export async function uploadPhotoNow(file: File, t: PhotoTarget): Promise<{ id?: string; error: string }> {
  const r = await sendPhoto(file, t, null, file.lastModified || Date.now());
  return { id: r.id, error: r.error || (r.id ? "" : "Upload failed.") };
}

/** One photo. Returns an error message, or "". With no signal it waits on the phone and returns "". */
export async function uploadPhoto(file: File, t: PhotoTarget, spot: Spot = null, takenAt = file.lastModified || Date.now(), opts: SendOpts = {}) {
  return (await sendPhotoOrKeep(file, t, spot, takenAt, opts)).error;
}

export async function sendPhotoOrKeep(file: File, t: PhotoTarget, spot: Spot, takenAt: number, opts: SendOpts = {}): Promise<SendResult> {
  const r = await sendPhoto(file, t, spot, takenAt);
  if (r.offline && opts.queue !== false && (await keepForLater(file, t, spot, takenAt, false))) return { error: "" };
  return r;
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

/** A video, sent in 4 MB pieces. onProgress gets 0..1. With no signal it waits on the phone and returns "". */
export async function uploadVideo(file: File, t: PhotoTarget, spot: Spot = null, onProgress?: (f: number) => void, takenAt = file.lastModified || Date.now(), opts: SendOpts = {}) {
  return (await sendVideoOrKeep(file, t, spot, onProgress, takenAt, opts)).error;
}

export async function sendVideoOrKeep(file: File, t: PhotoTarget, spot: Spot, onProgress: ((f: number) => void) | undefined, takenAt: number, opts: SendOpts = {}): Promise<SendResult> {
  const r = await sendVideo(file, t, spot, onProgress, takenAt);
  if (r.offline && opts.queue !== false && (await keepForLater(file, t, spot, takenAt, true))) return { error: "" };
  return r;
}

async function sendVideo(file: File, t: PhotoTarget, spot: Spot, onProgress: ((f: number) => void) | undefined, takenAt: number): Promise<SendResult> {
  if (looksOffline()) return { error: NO_SIGNAL, offline: true };
  const { thumb, duration } = await videoInfo(file);
  const fd = new FormData();
  fields(fd, t, spot, takenAt);
  fd.set("kind", "video"); fd.set("mime", file.type || "video/mp4"); fd.set("size", String(file.size));
  if (duration) fd.set("duration", String(duration));
  if (thumb) fd.set("thumb", new File([thumb], "thumb.jpg", { type: "image/jpeg" }));
  const start = await post("/api/photos", fd);
  if (!start.id || !start.chunk) return { error: start.error ?? "Upload failed.", offline: start.offline, status: start.status };
  const pieces = Math.ceil(file.size / start.chunk);
  for (let i = 0; i < pieces; i++) {
    const r = await post(`/api/photos/${start.id}/chunk?i=${i}`, file.slice(i * start.chunk, (i + 1) * start.chunk));
    if (r.error) {
      // signal lost part way: the whole video waits on the phone; the half-sent copy never shows (it never finished)
      return { error: r.error, offline: r.offline, status: r.status };
    }
    onProgress?.((i + 1) / pieces);
  }
  const done = await post(`/api/photos/${start.id}/finish`, "");
  return { error: done.error ?? "", offline: done.offline, status: done.status };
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
