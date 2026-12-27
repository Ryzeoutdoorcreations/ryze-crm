"use client";
/**
 * "Save picture" and "Print" for the builder drawings (BBQ builder drawing, pergola installer plan).
 * David 2026-12-03: nothing happened on his iPad. In the iPhone/iPad app a download link and window.print() do nothing,
 * and Safari only opens the share sheet straight after a tap, so the PNG is made ahead of time and the buttons open
 * the share sheet (Save Image, Print, Files, Messages, Mail…). If sharing isn't available, the picture opens full
 * screen to press and hold (Save to Photos), and on a computer it downloads / prints as before.
 */
import { useEffect, useState, type RefObject } from "react";
import { Capacitor, registerPlugin } from "@capacitor/core";
import { inApp } from "@/lib/native-app";

/** App 1.3+: Apple's share sheet from the app itself (ios/App/App/ShareImage.swift). Older app builds can't save to Photos (it would crash them). */
const ShareImage = registerPlugin<{ share(o: { data: string; filename: string }): Promise<{ done: boolean }> }>("ShareImage");
const nativeShare = () => inApp() && Capacitor.isPluginAvailable("ShareImage");
const b64 = (b: Blob) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1] ?? ""); r.onerror = rej; r.readAsDataURL(b); });

/** Opens the share sheet with a picture (Save Image, Messages, Mail…). False when this device can't, so the caller shows it another way. */
export async function sharePicture(file: File) {
  if (nativeShare()) {
    try { await ShareImage.share({ data: await b64(file), filename: file.name }); return true; } catch { /* fall through */ }
  }
  if (typeof navigator.canShare === "function" && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: file.name.replace(/\.(png|jpg)$/, "") }); return true; }
    catch (e) { if ((e as Error).name === "AbortError") return true; }
  }
  return false;
}

async function toPng(svg: SVGSVGElement, w: number, h: number): Promise<Blob | null> {
  const xml = new XMLSerializer().serializeToString(svg);
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`;
  await img.decode();
  const pxW = 2000, pxH = Math.round((pxW * h) / w);
  const c = document.createElement("canvas"); c.width = pxW; c.height = pxH;
  const g = c.getContext("2d")!; g.fillStyle = "#fff"; g.fillRect(0, 0, pxW, pxH); g.drawImage(img, 0, 0, pxW, pxH);
  return new Promise((res) => c.toBlob(res, "image/png"));
}

export const touchDevice = () => typeof navigator !== "undefined" && (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));

export function SaveDrawingButtons({ svgRef, w, h, filename, version, printLabel = "Print" }: {
  svgRef: RefObject<SVGSVGElement | null>; w: number; h: number; filename: string; version: string; printLabel?: string;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [show, setShow] = useState(false);
  const [msg, setMsg] = useState("");

  // make the picture ahead of time (and again when the drawing changes)
  useEffect(() => {
    let live = true, made: string | null = null;
    const t = setTimeout(async () => {
      const svg = svgRef.current; if (!svg) return;
      try {
        const b = await toPng(svg, w, h);
        if (!live || !b) return;
        made = URL.createObjectURL(b);
        setFile(new File([b], filename, { type: "image/png" })); setUrl(made);
      } catch { /* the buttons say so when tapped */ }
    }, 250);
    return () => { live = false; clearTimeout(t); if (made) URL.revokeObjectURL(made); };
  }, [svgRef, w, h, filename, version]);

  const share = async () => (file ? sharePicture(file) : false);
  const save = async () => {
    setMsg("");
    if (!file || !url) { setMsg("The picture is still being made. Try again in a second."); return; }
    if (inApp() || touchDevice()) { if (await share()) return; setShow(true); return; }
    const a = document.createElement("a"); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  };
  const print = async () => {
    setMsg("");
    // the app can't print a web page: the share sheet has Print
    if (inApp()) { if (await share()) return; if (url) { setShow(true); return; } setMsg("The picture is still being made. Try again in a second."); return; }
    window.print();
  };

  return (
    <>
      <div className="mb-2 flex flex-wrap items-center gap-2 print:hidden">
        <button type="button" onClick={save} className="min-h-11 rounded-xl bg-violet-700 px-4 text-sm font-semibold text-white active:bg-violet-800" data-testid="save-picture">⬇ Save picture</button>
        <button type="button" onClick={print} className="min-h-11 rounded-xl border border-violet-300 px-4 text-sm font-semibold text-violet-800" data-testid="print-drawing">{printLabel}</button>
        {msg && <span className="text-sm text-red-700">{msg}</span>}
      </div>
      {show && url && (
        <div className="fixed inset-0 z-[1000] flex flex-col bg-black p-3 pt-[max(0.75rem,env(safe-area-inset-top))] print:hidden" role="dialog" aria-modal="true" aria-label="Save the picture">
          <div className="flex items-center gap-3 pb-3 text-white">
            <p className="flex-1 text-sm">{inApp() && !nativeShare() ? <>Press and hold the picture, then tap <b>Share</b> › <b>Print</b> or <b>Save to Files</b>. Update the RyzeOS app to save to Photos.</> : <>Press and hold the picture, then tap <b>Save to Photos</b> (or Share › Print).</>}</p>
            <button type="button" onClick={() => setShow(false)} className="rounded-lg bg-white/15 px-4 py-2 text-sm font-semibold">Done</button>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={url} alt={filename} className="min-h-0 flex-1 rounded-lg bg-white object-contain" />
        </div>
      )}
    </>
  );
}
