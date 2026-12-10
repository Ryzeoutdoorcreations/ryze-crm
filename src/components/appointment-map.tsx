"use client";
import { useEffect, useRef } from "react";
import "leaflet/dist/leaflet.css";

export type { MapPoint } from "@/lib/day-map";
import type { MapPoint } from "@/lib/day-map";

/** Map of a day's appointments: numbered pins in each rep's colour, and the lead being booked as a large pin. */
export function AppointmentMap({ points, height = 460 }: { points: MapPoint[]; height?: number }) {
  const el = useRef<HTMLDivElement>(null);
  const key = JSON.stringify(points);
  useEffect(() => {
    let map: import("leaflet").Map | undefined;
    let cancelled = false;
    (async () => {
      const L = (await import("leaflet")).default;
      if (cancelled || !el.current) return;
      // keyboard off and no Tab stops: Tab on the booking forms goes from Notes straight to the Book button (David 2026-12-09).
      map = L.map(el.current, { scrollWheelZoom: false, keyboard: false });
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 18, attribution: "&copy; OpenStreetMap contributors" }).addTo(map);
      const pts: MapPoint[] = JSON.parse(key);
      for (const p of pts) {
        const size = p.focus ? 34 : 26;
        const html = `<div style="width:${size}px;height:${size}px;border-radius:50%;background:${p.color};color:#fff;display:flex;align-items:center;justify-content:center;
          font:600 ${p.focus ? 15 : 12}px system-ui;border:${p.focus ? "3px solid #fff;box-shadow:0 0 0 3px " + p.color : "2px solid #fff;box-shadow:0 1px 3px rgba(0,0,0,.4)"};
          ${p.approx ? "opacity:.75;border-style:dashed;" : ""}">${p.label}</div>`;
        L.marker([p.lat, p.lng], { icon: L.divIcon({ html, className: "", iconSize: [size, size], iconAnchor: [size / 2, size / 2] }), zIndexOffset: p.focus ? 1000 : 0, keyboard: false })
          .addTo(map).bindTooltip(p.title + (p.approx ? " (approximate: city centre)" : ""));
      }
      map.attributionControl.setPrefix(false); // the "Leaflet" link was a Tab stop too
      el.current.querySelectorAll("a, [tabindex]").forEach((n) => n.setAttribute("tabindex", "-1"));
      if (pts.length) map.fitBounds(L.latLngBounds(pts.map((p) => [p.lat, p.lng])), { padding: [40, 40], maxZoom: 12 });
      else map.setView([33.45, -112.07], 9);
    })();
    return () => { cancelled = true; map?.remove(); };
  }, [key]);
  return <div ref={el} style={{ height }} className="w-full rounded-xl border border-slate-200 bg-slate-100 z-0" data-testid="appointment-map" />;
}
