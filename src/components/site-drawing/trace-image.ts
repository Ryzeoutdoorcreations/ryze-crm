"use client";
/**
 * Add image on site drawings (David 2026-12-09): turns the picked file (a Moasure layout PNG/PDF, a screenshot, a photo
 * of a plot plan) into one picture small enough to store with the drawing. PDFs use their first page. Longest side 2400px;
 * PNG keeps thin Moasure lines sharp, JPEG when the PNG would be too big.
 */
const MAX_SIDE = 2400, MAX_BYTES = 3_800_000;

export type TraceImage = { dataUrl: string; w: number; h: number };

async function pdfFirstPage(file: File): Promise<HTMLCanvasElement> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const page = await doc.getPage(1);
  const base = page.getViewport({ scale: 1 });
  const vp = page.getViewport({ scale: Math.min(4, MAX_SIDE / Math.max(base.width, base.height)) });
  const c = document.createElement("canvas");
  c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
  await page.render({ canvas: c, canvasContext: ctx, viewport: vp }).promise;
  void doc.destroy();
  return c;
}

/** Decodes any picture the browser can show (createImageBitmap, else an <img>, which also covers HEIC on iPhone Safari). */
async function decode(file: File): Promise<{ src: CanvasImageSource; w: number; h: number; done: () => void }> {
  try {
    const b = await createImageBitmap(file);
    return { src: b, w: b.width, h: b.height, done: () => b.close() };
  } catch {
    const url = URL.createObjectURL(file);
    const img = await new Promise<HTMLImageElement>((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => bad(new Error("Couldn't read that picture. Try a PNG or JPG screenshot.")); i.src = url; });
    return { src: img, w: img.naturalWidth, h: img.naturalHeight, done: () => URL.revokeObjectURL(url) };
  }
}

const blobUrl = (b: Blob) => new Promise<string>((ok, bad) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => bad(r.error); r.readAsDataURL(b); });
const toBlob = (c: HTMLCanvasElement, type: string, q?: number) => new Promise<Blob | null>((ok) => c.toBlob(ok, type, q));

export async function readTraceFile(file: File): Promise<TraceImage> {
  const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
  if (!isPdf && file.type && !file.type.startsWith("image/")) throw new Error("Pick a picture (PNG, JPG) or a PDF.");
  let c: HTMLCanvasElement;
  if (isPdf) c = await pdfFirstPage(file);
  else {
    const d = await decode(file);
    if (!d.w || !d.h) { d.done(); throw new Error("That picture is empty."); }
    const k = Math.min(1, MAX_SIDE / Math.max(d.w, d.h));
    c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(d.w * k)); c.height = Math.max(1, Math.round(d.h * k));
    c.getContext("2d")!.drawImage(d.src, 0, 0, c.width, c.height);
    d.done();
  }
  let blob = await toBlob(c, "image/png");
  if (!blob || blob.size > MAX_BYTES) {
    // too big as PNG (a photo): JPEG on white, smaller each try
    const flat = document.createElement("canvas");
    flat.width = c.width; flat.height = c.height;
    const ctx = flat.getContext("2d")!;
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, flat.width, flat.height); ctx.drawImage(c, 0, 0);
    for (const q of [0.85, 0.7, 0.55]) { blob = await toBlob(flat, "image/jpeg", q); if (blob && blob.size <= MAX_BYTES) break; }
  }
  if (!blob || blob.size > MAX_BYTES) throw new Error("That picture is too big. Try a smaller screenshot.");
  return { dataUrl: await blobUrl(blob), w: c.width, h: c.height };
}
