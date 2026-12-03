"use client";
/**
 * Price book › Operations & Logistics (David 2026-12-03): outline the in-town area on a map. Inside it (green) quotes get
 * the standard Operations & Logistics item; outside it (orange) the out-of-town one. Tap the map to add corners, drag a
 * corner to move it, tap a corner to remove it. The outline posts with the form as the hidden "zone" field.
 */
import { useEffect, useRef, useState } from "react";
import "leaflet/dist/leaflet.css";

type LL = [number, number];

export function OpsZoneMap({ initial, office, clients }: { initial: LL[]; office: LL; clients: { lat: number; lng: number; name: string }[] }) {
  const el = useRef<HTMLDivElement>(null);
  const [pts, setPts] = useState<LL[]>(initial);
  const api = useRef<{ draw: (p: LL[]) => void } | null>(null);
  const ptsRef = useRef(pts);
  ptsRef.current = pts;

  useEffect(() => {
    let map: import("leaflet").Map | undefined, cancelled = false;
    (async () => {
      const L = (await import("leaflet")).default;
      if (cancelled || !el.current) return;
      map = L.map(el.current, { scrollWheelZoom: true });
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 18, attribution: "&copy; OpenStreetMap contributors" }).addTo(map);
      const layer = L.layerGroup().addTo(map);
      const pin = (color: string, size: number) => L.divIcon({ className: "", iconSize: [size, size], iconAnchor: [size / 2, size / 2],
        html: `<div style="width:${size}px;height:${size}px;border-radius:50%;background:${color};border:3px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.5)"></div>` });
      L.marker(office, { icon: L.divIcon({ className: "", iconSize: [30, 30], iconAnchor: [15, 15], html: `<div style="font-size:24px;line-height:30px;text-align:center">🏢</div>` }), zIndexOffset: 2000 })
        .addTo(map).bindTooltip("Ryze office");
      for (const c of clients) L.circleMarker([c.lat, c.lng], { radius: 4, color: "#334155", weight: 1, fillColor: "#334155", fillOpacity: 0.6 }).addTo(map).bindTooltip(c.name);
      const draw = (p: LL[]) => {
        layer.clearLayers();
        if (p.length >= 3) {
          // orange everywhere outside the outline (a world-sized shape with the in-town area cut out), green inside
          L.polygon([[[85, -180], [85, 180], [-85, 180], [-85, -180]], p], { stroke: false, fillColor: "#f97316", fillOpacity: 0.28, interactive: false }).addTo(layer);
          L.polygon(p, { color: "#15803d", weight: 3, fillColor: "#22c55e", fillOpacity: 0.25, interactive: false }).addTo(layer);
        } else if (p.length === 2) L.polyline(p, { color: "#15803d", weight: 3, dashArray: "6 6" }).addTo(layer);
        p.forEach((q, i) => {
          const m = L.marker(q, { icon: pin("#15803d", 18), draggable: true, zIndexOffset: 1000 }).addTo(layer);
          m.on("dragend", () => { const ll = m.getLatLng(); setPts((cur) => cur.map((x, j) => (j === i ? [ll.lat, ll.lng] as LL : x))); });
          m.on("click", () => setPts((cur) => cur.filter((_, j) => j !== i)));
        });
      };
      api.current = { draw };
      // a tap adds a corner where it fits best: between the two neighbouring corners it's closest to
      map.on("click", (e: import("leaflet").LeafletMouseEvent) => {
        const q: LL = [e.latlng.lat, e.latlng.lng];
        setPts((cur) => {
          if (cur.length < 3) return [...cur, q];
          let best = cur.length, bestD = Infinity;
          for (let i = 0; i < cur.length; i++) {
            const a = cur[i], b = cur[(i + 1) % cur.length];
            const d = Math.hypot(q[0] - a[0], q[1] - a[1]) + Math.hypot(q[0] - b[0], q[1] - b[1]) - Math.hypot(a[0] - b[0], a[1] - b[1]);
            if (d < bestD) { bestD = d; best = i + 1; }
          }
          return [...cur.slice(0, best), q, ...cur.slice(best)];
        });
      });
      draw(ptsRef.current);
      if (ptsRef.current.length >= 2) map.fitBounds(L.latLngBounds(ptsRef.current), { padding: [30, 30] });
      else map.setView(office, 9);
    })();
    return () => { cancelled = true; map?.remove(); api.current = null; };
  }, [office, clients]);
  useEffect(() => { api.current?.draw(pts); }, [pts]);

  return (
    <div className="space-y-2">
      <input type="hidden" name="zone" value={pts.length >= 3 ? JSON.stringify(pts.map(([a, b]) => [Math.round(a * 1e5) / 1e5, Math.round(b * 1e5) / 1e5])) : ""} />
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span className="flex items-center gap-1.5"><span className="h-4 w-4 rounded bg-green-500/60 ring-2 ring-green-700" /> In town (standard)</span>
        <span className="flex items-center gap-1.5"><span className="h-4 w-4 rounded bg-orange-400/60" /> Out of town</span>
        <span className="ml-auto flex gap-2">
          <button type="button" onClick={() => setPts((c) => c.slice(0, -1))} disabled={!pts.length} className="rounded-md border border-slate-300 px-3 py-1.5 disabled:opacity-40">↶ Undo corner</button>
          <button type="button" onClick={() => setPts([])} disabled={!pts.length} className="rounded-md border border-red-200 px-3 py-1.5 text-red-700 disabled:opacity-40">Clear</button>
        </span>
      </div>
      <div ref={el} className="z-0 h-[60vh] min-h-[360px] w-full rounded-xl border border-slate-200 bg-slate-100" data-testid="ops-zone-map" />
      <p className="text-xs text-slate-500">{pts.length >= 3 ? `${pts.length} corners. ` : `Tap the map to add corners (${pts.length} of at least 3). `}Tap the map to add a corner, drag a corner to move it, tap a corner to remove it. Dots are your clients.</p>
    </div>
  );
}
