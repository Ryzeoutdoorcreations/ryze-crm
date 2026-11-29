"use client";
import { useEffect, useState } from "react";

/**
 * "Save or share PDF": on an iPad/iPhone this opens the share sheet with the PO's PDF attached (Mail, Messages,
 * Save to Files, AirDrop…). Elsewhere it downloads the file. The PDF is fetched ahead of time because Safari only
 * allows the share sheet straight after a tap.
 */
export function PoPdfShare({ id, version, filename, text, className }: { id: string; version: string; filename: string; text: string; className?: string }) {
  const [file, setFile] = useState<File | null>(null);
  const [msg, setMsg] = useState("");
  const url = `/purchase-orders/${id}/pdf?v=${encodeURIComponent(version)}`;
  useEffect(() => {
    let live = true;
    fetch(url).then((r) => (r.ok ? r.blob() : null)).then((b) => { if (live && b) setFile(new File([b], filename, { type: "application/pdf" })); }).catch(() => {});
    return () => { live = false; };
  }, [url, filename]);
  return (
    <span className="inline-flex flex-col gap-1">
      <button type="button" className={className} onClick={async () => {
        setMsg("");
        if (file && typeof navigator.canShare === "function" && navigator.canShare({ files: [file] })) {
          try { await navigator.share({ files: [file], title: filename.replace(/\.pdf$/, ""), text }); }
          catch (e) { if ((e as Error).name !== "AbortError") setMsg("Couldn't open the share sheet. Use Download PDF instead."); }
          return;
        }
        const a = document.createElement("a");
        a.href = `${url}&download=1`; a.download = filename; a.click();
      }}>Save or share PDF</button>
      {msg && <span className="text-sm text-red-700">{msg}</span>}
    </span>
  );
}
