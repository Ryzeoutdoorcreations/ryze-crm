"use client";
/** Browser side of Academy uploads: photos resized to JPEG; videos and files sent in 4 MB pieces. */

async function toJpeg(file: File, max = 1800): Promise<{ blob: Blob; width: number; height: number }> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.round(img.naturalWidth * scale), h = Math.round(img.naturalHeight * scale);
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    c.getContext("2d")!.drawImage(img, 0, 0, w, h);
    const blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("Couldn't read that picture."))), "image/jpeg", 0.85));
    return { blob, width: w, height: h };
  } finally { URL.revokeObjectURL(url); }
}

async function err(r: Response) { try { return ((await r.json()) as { error?: string }).error ?? "Upload failed."; } catch { return "Upload failed."; } }

export async function uploadPhoto(file: File): Promise<string> {
  const { blob, width, height } = await toJpeg(file);
  const f = new FormData();
  f.append("photo", new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" }));
  f.append("width", String(width)); f.append("height", String(height));
  const r = await fetch("/api/academy/media", { method: "POST", body: f });
  if (!r.ok) throw new Error(await err(r));
  return ((await r.json()) as { id: string }).id;
}

/** A video or a download file, with progress 0..1. */
export async function uploadChunked(file: File, kind: "video" | "file", onProgress: (p: number) => void): Promise<string> {
  const f = new FormData();
  f.append("kind", kind); f.append("size", String(file.size)); f.append("mime", file.type || (kind === "video" ? "video/mp4" : "application/octet-stream")); f.append("name", file.name);
  const r = await fetch("/api/academy/media", { method: "POST", body: f });
  if (!r.ok) throw new Error(await err(r));
  const { id, chunk } = (await r.json()) as { id: string; chunk: number };
  const pieces = Math.ceil(file.size / chunk);
  for (let i = 0; i < pieces; i++) {
    const body = file.slice(i * chunk, Math.min(file.size, (i + 1) * chunk));
    let ok = false;
    for (let tries = 0; tries < 3 && !ok; tries++) {
      const pr = await fetch(`/api/academy/media/${id}/chunk?i=${i}`, { method: "POST", body, headers: { "Content-Type": "application/octet-stream" } });
      ok = pr.ok;
      if (!ok && tries === 2) throw new Error(await err(pr));
    }
    onProgress((i + 1) / pieces);
  }
  const fin = await fetch(`/api/academy/media/${id}/finish`, { method: "POST" });
  if (!fin.ok) throw new Error(await err(fin));
  return id;
}
