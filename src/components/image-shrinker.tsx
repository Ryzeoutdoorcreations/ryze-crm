"use client";
import { useEffect } from "react";

const MAX_SIDE = 1400, QUALITY = 0.82;

/** Resizes a phone photo for upload (also used by Messages). */
export async function shrinkImage(file: File): Promise<File> {
  if (!file.type.startsWith("image/") || file.type === "image/gif" || file.type === "image/svg+xml" || file.size < 350_000) return file;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close();
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", QUALITY));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.[a-z0-9]+$/i, "") + ".jpg", { type: "image/jpeg" });
  } catch { return file; } // e.g. a format this browser can't draw: send as is
}

/**
 * Phone photos are often 3–5 MB and an upload can carry 6 MB at most, so every image picked in the app is
 * resized in the browser (longest side 1400px, JPEG) before its form is sent. The submit buttons wait until it's done.
 */
export function ImageShrinker() {
  useEffect(() => {
    const onChange = async (e: Event) => {
      const input = e.target as HTMLInputElement;
      if (input?.type !== "file" || !input.accept?.includes("image") || !input.files?.length || input.dataset.shrunk === "1") return;
      const form = input.form;
      const buttons = form ? [...form.querySelectorAll<HTMLButtonElement>("button")] : [];
      buttons.forEach((b) => { b.disabled = true; });
      const note = document.createElement("span");
      note.textContent = " Preparing photos…"; note.className = "text-xs text-slate-500";
      input.after(note);
      try {
        const files = await Promise.all([...input.files].map(shrinkImage));
        const dt = new DataTransfer();
        files.forEach((f) => dt.items.add(f));
        input.dataset.shrunk = "1";
        input.files = dt.files;
        const total = files.reduce((a, f) => a + f.size, 0);
        note.textContent = total > 5_500_000 ? " Too many photos for one upload. Pick fewer at a time." : "";
        if (total > 5_500_000) return; // leave the buttons off until they pick fewer
      } finally {
        delete input.dataset.shrunk;
        if (!note.textContent) note.remove();
      }
      buttons.forEach((b) => { b.disabled = false; });
    };
    document.addEventListener("change", onChange, true);
    return () => document.removeEventListener("change", onChange, true);
  }, []);
  return null;
}
