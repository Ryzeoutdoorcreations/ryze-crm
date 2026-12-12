"use client";
import { useEffect, useRef } from "react";
import "leaflet/dist/leaflet.css";

/** event = the event's map pin; in / out = where a phone was at clock-in / clock-out. */
export type ClockPin = { lat: number; lng: number; kind: "event" | "in" | "out"; title: string };

const LOOK = { event: { color: "#6d28d9", label: "★" }, in: { color: "#16a34a", label: "IN" }, out: { color: "#dc2626", label: "OUT" } } as const;

/**
 * Where brand ambassadors clocked in and out, next to the event's pin (David 2026-12-12: "when they clock in, it creates a
 * pinpoint on a map that we can see. Same thing with clocking out.").
 */
export function ClockPinsMap({ pins, height = 260 }: { pins: ClockPin[]; height?: number }) {
  const el = useRef<HTMLDivElement>(null);
  const key = JSON.stringify(pins);
  useEffect(() => {
    let map: import("leaflet").Map | undefined;
    let cancelled = false;
    (async () => {
      const L = (await import("leaflet")).default;
      if (cancelled || !el.current) return;
      map = L.map(el.current, { scrollWheelZoom: false });
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "&copy; OpenStreetMap contributors" }).addTo(map);
      map.attributionControl.setPrefix(false);
      const pts: ClockPin[] = JSON.parse(key);
      for (const p of pts) {
        const { color, label } = LOOK[p.kind];
        const w = p.kind === "event" ? 26 : 34;
        const html = `<div style="min-width:${w}px;height:24px;padding:0 5px;border-radius:12px;background:${color};color:#fff;display:flex;align-items:center;justify-content:center;
          font:700 11px system-ui;border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.45)">${label}</div>`;
        L.marker([p.lat, p.lng], { icon: L.divIcon({ html, className: "", iconSize: [w, 24], iconAnchor: [w / 2, 12] }), zIndexOffset: p.kind === "event" ? 0 : 500 })
          .addTo(map).bindTooltip(p.title);
      }
      if (pts.length > 1) map.fitBounds(L.latLngBounds(pts.map((p) => [p.lat, p.lng])), { padding: [36, 36], maxZoom: 17 });
      else if (pts.length) map.setView([pts[0].lat, pts[0].lng], 16);
      else map.setView([33.45, -112.07], 9);
    })();
    return () => { cancelled = true; map?.remove(); };
  }, [key]);
  return (
    <div>
      <div ref={el} style={{ height }} className="z-0 w-full rounded-xl border border-slate-200 bg-slate-100" data-testid="clock-pins-map" />
      <p className="mt-1 flex flex-wrap gap-3 text-xs text-slate-500">
        <span><b className="text-green-700">IN</b> clock-in</span><span><b className="text-red-700">OUT</b> clock-out</span><span><b className="text-violet-700">★</b> event address</span>
      </p>
    </div>
  );
}
