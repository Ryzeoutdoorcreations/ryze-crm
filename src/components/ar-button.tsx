"use client";
/**
 * "📱 View in your yard": opens the 3D design in the iPhone/iPad camera at real size (src/lib/ar-view.ts).
 * Shows only where it works: the RyzeOS app on iPhone/iPad, or Safari on an iPhone/iPad.
 */
import { useEffect, useState } from "react";
import type { Object3D } from "three";
import { arAvailable } from "@/lib/ar-support";

export function ArButton({ getModel, name, label = "📱 View in your yard", className, disabledReason }: {
  /** The model in feet (three.js), built fresh for AR. */
  getModel: () => Promise<Object3D | null> | Object3D | null;
  name: string;
  label?: string;
  className?: string;
  /** When set, the button explains this instead of opening AR (e.g. "Set the size first"). */
  disabledReason?: string | null;
}) {
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  useEffect(() => { setOk(arAvailable()); }, []);
  useEffect(() => { if (!msg) return; const t = setTimeout(() => setMsg(""), 6000); return () => clearTimeout(t); }, [msg]);
  if (!ok) return null;

  const open = async () => {
    if (busy) return;
    if (disabledReason) { setMsg(disabledReason); return; }
    setBusy(true); setMsg("");
    try {
      const model = await getModel();
      if (!model) { setMsg("Nothing to show yet."); return; }
      const { openInYard } = await import("@/lib/ar-view");
      const r = await openInYard(model, name);
      if (r === "update-app") setMsg("Update the RyzeOS app from the App Store to view this in the yard.");
      else if (r === "unsupported") setMsg("View in your yard works on an iPhone or iPad.");
    } catch (e) {
      console.error(e);
      setMsg("Couldn't open the camera view. Try again.");
    } finally { setBusy(false); }
  };

  return (
    <span className="relative inline-flex">
      <button type="button" onClick={open} disabled={busy} data-testid="ar-button"
        className={className ?? "rounded-full bg-slate-900/85 px-3 py-1.5 text-xs font-semibold text-white shadow backdrop-blur disabled:opacity-60"}>
        {busy ? "Getting it ready…" : label}
      </button>
      {msg && <span role="status" className="absolute right-0 top-full z-20 mt-1 w-60 rounded-xl bg-white px-3 py-2 text-xs font-medium text-slate-800 shadow-lg ring-1 ring-slate-200">{msg}</span>}
    </span>
  );
}
