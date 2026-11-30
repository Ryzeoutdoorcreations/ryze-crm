"use client";
import { useState } from "react";

export const appleMapsUrl = (a: string) => `https://maps.apple.com/?daddr=${encodeURIComponent(a)}`;
export const googleMapsUrl = (a: string) => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(a)}`;

/**
 * Tapping opens a small menu: Apple Maps or Google Maps. Each link opens that maps app on a phone or iPad
 * (Google Maps opens in the browser if the app isn't installed) with directions to the address.
 */
export function Directions({ address, className, children }: { address: string; className?: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const opt = "flex items-center justify-center gap-2 rounded-xl bg-slate-100 py-3.5 text-base font-semibold text-slate-900 hover:bg-slate-200 active:bg-slate-200";
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={className}>{children}</button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center" onClick={() => setOpen(false)}>
          <div role="dialog" aria-label="Get directions" onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm space-y-2 rounded-t-2xl bg-white p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:rounded-2xl">
            <p className="text-center text-sm font-semibold text-slate-900">Directions to</p>
            <p className="pb-1 text-center text-sm text-slate-500">{address}</p>
            <a href={appleMapsUrl(address)} target="_blank" rel="noreferrer" onClick={() => setOpen(false)} className={opt}>Apple Maps</a>
            <a href={googleMapsUrl(address)} target="_blank" rel="noreferrer" onClick={() => setOpen(false)} className={opt}>Google Maps</a>
            <button type="button" onClick={() => setOpen(false)} className="w-full py-2.5 text-sm text-slate-500">Cancel</button>
          </div>
        </div>
      )}
    </>
  );
}
