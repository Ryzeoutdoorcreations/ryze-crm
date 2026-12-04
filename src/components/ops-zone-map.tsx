"use client";
/**
 * Price book › Operations & Logistics (David 2026-12-03): outline areas on a map. Green (in town) areas get the standard
 * Operations & Logistics item; orange (out of town) areas get the out-of-town one. As many of each as needed (the out of
 * town ones are in different regions). Tap the map to add a corner to the area being drawn, drag a corner to move it,
 * tap a corner to remove it. Everywhere not in an area gets the "everywhere else" choice. Posts as the hidden "zone" field.
 */
import { useEffect, useRef, useState } from "react";
import "leaflet/dist/leaflet.css";

type LL = [number, number];
type Area = { kind: "near" | "far"; pts: LL[] };
type Zones = { areas: Area[]; outside: "near" | "far" };
const COLOR = { near: { line: "#15803d", fill: "#22c55e" }, far: { line: "#c2410c", fill: "#f97316" } };
const NAME = { near: "In town", far: "Out of town" };

export function OpsZoneMap({ initial, office, clients }: { initial: Zones; office: LL; clients: { lat: number; lng: number; name: string }[] }) {
  const el = useRef<HTMLDivElement>(null);
  const [areas, setAreas] = useState<Area[]>(initial.areas);
  const [outside, setOutside] = useState<"near" | "far">(initial.outside);
  const [active, setActive] = useState(initial.areas.length ? 0 : -1);
  const api = useRef<{ draw: () => void } | null>(null);
  // shown under the map if something goes wrong, so a screenshot says what (David 2026-12-03: taps added no corners on his iPad)
  const [problem, setProblem] = useState("");
  const [nudge, setNudge] = useState(0);
  const say = (e: unknown) => { console.error("[ops map]", e); setProblem(e instanceof Error ? `${e.name}: ${e.message}` : String(e)); };
  useEffect(() => {
    const onErr = (e: ErrorEvent) => say(e.error ?? e.message);
    const onRej = (e: PromiseRejectionEvent) => say(e.reason);
    window.addEventListener("error", onErr); window.addEventListener("unhandledrejection", onRej);
    return () => { window.removeEventListener("error", onErr); window.removeEventListener("unhandledrejection", onRej); };
  }, []);
  const st = useRef({ areas, active, outside });
  st.current = { areas, active, outside };

  const setPts = (fn: (p: LL[]) => LL[]) => setAreas((cur) => cur.map((a, i) => (i === st.current.active ? { ...a, pts: fn(a.pts) } : a)));
  const add = (kind: "near" | "far") => { setAreas((cur) => [...cur, { kind, pts: [] }]); setActive(areas.length); setNudge(0); };
  const remove = (i: number) => { setAreas((cur) => cur.filter((_, j) => j !== i)); setActive(-1); };

  useEffect(() => {
    let map: import("leaflet").Map | undefined, cancelled = false;
    (async () => { try {
      const L = (await import("leaflet")).default;
      if (cancelled || !el.current) return;
      map = L.map(el.current, { scrollWheelZoom: true });
      // Set the view before adding anything: layers added to a map with no view yet wait for it, and on live (with client
      // dots) the area shapes then got drawn before their drawing surface was ready ("Cannot read properties of undefined
      // (reading 'min')" - David 2026-12-03: no corners, areas or pins showed).
      const all = st.current.areas.flatMap((a) => a.pts);
      if (all.length >= 2) map.fitBounds(L.latLngBounds(all), { padding: [30, 30] });
      else map.setView(office, 9);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 18, attribution: "&copy; OpenStreetMap contributors" }).addTo(map);
      const layer = L.layerGroup().addTo(map);
      const pin = (color: string) => L.divIcon({ className: "", iconSize: [18, 18], iconAnchor: [9, 9],
        html: `<div style="width:18px;height:18px;border-radius:50%;background:${color};border:3px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.5)"></div>` });
      L.marker(office, { icon: L.divIcon({ className: "", iconSize: [30, 30], iconAnchor: [15, 15], html: `<div style="font-size:24px;line-height:30px;text-align:center">🏢</div>` }), zIndexOffset: 2000 })
        .addTo(map).bindTooltip("Ryze office");
      for (const c of clients) if (Number.isFinite(c.lat) && Number.isFinite(c.lng)) L.circleMarker([c.lat, c.lng], { radius: 4, color: "#334155", weight: 1, fillColor: "#334155", fillOpacity: 0.6 }).addTo(map).bindTooltip(c.name);
      const draw = () => { try { drawNow(); } catch (e) { say(e); } };
      const drawNow = () => {
        const { areas: as, active: act, outside: out } = st.current;
        layer.clearLayers();
        // everywhere not in an area, lightly tinted the colour it gets
        L.rectangle([[-85, -180], [85, 180]], { stroke: false, fillColor: COLOR[out].fill, fillOpacity: 0.1, interactive: false }).addTo(layer);
        as.forEach((a, i) => {
          const c = COLOR[a.kind], on = i === act;
          if (a.pts.length >= 3) L.polygon(a.pts, { color: c.line, weight: on ? 4 : 2, dashArray: on ? undefined : "6 4", fillColor: c.fill, fillOpacity: on ? 0.35 : 0.25, interactive: act < 0 })
            // with nothing being drawn, tap an area to pick it; while drawing, taps add corners even over other areas
            .addTo(layer).on("click", (e: import("leaflet").LeafletMouseEvent) => { L.DomEvent.stop(e); setActive(i); });
          else if (a.pts.length === 2) L.polyline(a.pts, { color: c.line, weight: 3, dashArray: "6 6", interactive: false }).addTo(layer);
          if (on) a.pts.forEach((q, k) => {
            const m = L.marker(q, { icon: pin(c.line), draggable: true, zIndexOffset: 1000 }).addTo(layer);
            m.on("dragend", () => { const ll = m.getLatLng(); setPts((cur) => cur.map((x, j) => (j === k ? [ll.lat, ll.lng] as LL : x))); });
            m.on("click", () => setPts((cur) => cur.filter((_, j) => j !== k)));
          });
        });
      };
      api.current = { draw };
      // a tap adds a corner to the area being drawn, between the two corners it's closest to
      map.on("click", (e: import("leaflet").LeafletMouseEvent) => {
        if (st.current.active < 0) { setNudge((n) => n + 1); return; }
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
      draw();
    } catch (e) { say(e); } })();
    return () => { cancelled = true; map?.remove(); api.current = null; };
  }, [office, clients]);
  // redraw just after the tap/drag that changed it has finished (removing a corner Leaflet is still handling crashed the screen on iPad)
  useEffect(() => { const t = setTimeout(() => { api.current?.draw(); }, 0); return () => clearTimeout(t); }, [areas, active, outside]);

  const kept = areas.filter((a) => a.pts.length >= 3);
  const cur = areas[active];
  return (
    <div className="space-y-3">
      <input type="hidden" name="zone" value={kept.length ? JSON.stringify({ outside, areas: kept.map((a) => ({ kind: a.kind, pts: a.pts.map(([x, y]) => [Math.round(x * 1e5) / 1e5, Math.round(y * 1e5) / 1e5]) })) }) : ""} />
      <div className="flex flex-wrap items-center gap-2 text-sm" data-testid="zone-areas">
        {areas.map((a, i) => (
          <span key={i} className={`flex items-center gap-1 rounded-full border-2 py-1 pl-3 pr-1 ${i === active ? "bg-slate-900 text-white" : "bg-white text-slate-700"}`} style={{ borderColor: COLOR[a.kind].line }}>
            <button type="button" onClick={() => setActive(i)} className="font-medium">{NAME[a.kind]} {areas.slice(0, i + 1).filter((x) => x.kind === a.kind).length}{a.pts.length < 3 ? " (drawing…)" : ""}</button>
            <button type="button" onClick={() => remove(i)} aria-label={`Delete ${NAME[a.kind]} area`} className="rounded-full px-1.5 text-base leading-none opacity-70 hover:opacity-100">×</button>
          </span>))}
        <button type="button" onClick={() => add("near")} className="rounded-full border-2 border-green-700 bg-green-50 px-3 py-1 font-medium text-green-800">＋ In-town area</button>
        <button type="button" onClick={() => add("far")} className="rounded-full border-2 border-orange-600 bg-orange-50 px-3 py-1 font-medium text-orange-800">＋ Out-of-town area</button>
      </div>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        {cur ? <span className="text-slate-700">Drawing <b>{NAME[cur.kind]} {areas.slice(0, active + 1).filter((x) => x.kind === cur.kind).length}</b>: tap the map to add corners{cur.pts.length < 3 ? ` (${cur.pts.length} of at least 3)` : ""}.</span>
          : <span key={nudge} className={nudge ? "rounded-md bg-amber-100 px-2 py-1 font-medium text-amber-900" : "text-slate-500"}>{nudge ? "Nothing is being drawn. Tap an area above, or ＋ In-town / ＋ Out-of-town, then tap the map." : "Tap an area above to change it, or add a new one."}</span>}
        {cur && <span className="ml-auto flex gap-2">
          <button type="button" onClick={() => setPts((c) => c.slice(0, -1))} disabled={!cur.pts.length} className="rounded-md border border-slate-300 px-3 py-1.5 disabled:opacity-40">↶ Undo corner</button>
          <button type="button" onClick={() => setActive(-1)} className="rounded-md bg-slate-900 px-3 py-1.5 font-medium text-white">Done</button>
        </span>}
      </div>
      <div ref={el} className="z-0 h-[60vh] min-h-[360px] w-full rounded-xl border border-slate-200 bg-slate-100" data-testid="ops-zone-map" />
      {problem && <p className="rounded-md bg-red-50 px-3 py-2 text-xs text-red-800" data-testid="map-problem">Map problem: {problem.slice(0, 300)}</p>}
      <label className="flex flex-wrap items-center gap-2 text-sm text-slate-700">Everywhere not in an area is
        <select value={outside} onChange={(e) => setOutside(e.target.value as "near" | "far")} className="rounded-md border border-slate-300 bg-white px-2 py-2 text-base sm:text-sm" data-testid="zone-outside">
          <option value="far">Out of town</option><option value="near">In town</option></select></label>
      <p className="text-xs text-slate-500">Drag a corner to move it, tap a corner to remove it. Where an out-of-town area overlaps an in-town one, out of town wins. Dots are your clients.</p>
    </div>
  );
}
