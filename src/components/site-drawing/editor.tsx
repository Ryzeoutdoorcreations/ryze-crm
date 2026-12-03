"use client";
/**
 * The site drawing screen (RyzeOS's own ArcSite). Full screen, made for a finger on the iPad:
 * draw outlines on the satellite map with Straight (tap corners), Pen (drag freehand: the Apple Pencil draws while a finger
 * moves the map) or Box (drag a rectangle), then tap a closed outline and fill it (Turf, Pavers…) and its price book items,
 * the way ArcSite works. Count drops pins (lights, trees). Tap a shape to fix its points, turn it, or change its items.
 * Moasure outlines (DXF, CSV, KML) come in with Import and are lined up on the map.
 * Saves by itself a moment after every change.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import "leaflet/dist/leaflet.css";
import type * as Leaflet from "leaflet";
import { CATEGORIES, categoryOf, edgeFt, fmtMeasure, footprintFt, isOutline, isReference, itemQty, rotatePoints, labelPoint, measureAll, UNIT_OF,
  type Basis, type DrawingData, type Pt, type Shape, type ShapeItem, type ShapeKind } from "@/lib/site-drawing";
import { parseMoasure, placeFlat, UNIT_FT, type Imported, type Unit } from "@/lib/moasure-import";
import { saveDrawing, makeQuoteFromDrawing, saveKit, copyDrawing, deleteDrawing } from "@/app/(app)/drawings/actions";
import { drawingPicture } from "./picture";

export type DrawProduct = { id: string; name: string; unit: string; price: number; section: string | null; sku: string | null };
type Props = {
  id: string; name: string; data: DrawingData; canEdit: boolean; canKits: boolean;
  customer: { id: string; name: string; address: string };
  products: DrawProduct[]; kits: Record<string, ShapeItem[]>;
  quotes: { id: string; number: number; title: string | null }[];
  linked: { id: string; number: number; status: string; option: string | null } | null;
  provider: "google" | "esri";
};
type Tool = "select" | "straight" | "pen" | "box" | "count";
type Panel = "none" | "shape" | "list" | "quote" | "import";
type ImportRow = { name: string; closed: boolean; include: boolean; category: string; flat?: [number, number][]; geo?: Pt[] };

const UNIT_LABEL: Record<string, string> = { EACH: "each", SQFT: "sq ft", LINFT: "lin ft", HOUR: "hr" };
const TOOL_NAME: Record<Exclude<Tool, "select">, string> = { straight: "Straight", pen: "Pen", box: "Box", count: "Count" };
const HINT: Record<Exclude<Tool, "select">, string> = {
  straight: "Tap each corner. Tap the first dot to close the shape, or Done for an open line.",
  pen: "Drag to draw. End where you started to close the shape. With an Apple Pencil, the Pencil draws and a finger moves the map.",
  box: "Drag from one corner to the opposite corner. Turn it afterwards if needed.",
  count: "Tap each spot, then Done.",
};
/** Drops points that sit on (nearly) the same line, so a Pencil stroke keeps its corners and curves without hundreds of points. */
function simplify(pts: [number, number][], eps: number): [number, number][] {
  if (pts.length < 3) return pts;
  const [a, b] = [pts[0], pts[pts.length - 1]];
  let best = 0, at = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const [x, y] = pts[i], dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
    // A closed loop starts and ends on the same spot: measure from that spot instead of from a line.
    const d = len < 1e-6 ? Math.hypot(x - a[0], y - a[1]) : Math.abs(dy * x - dx * y + b[0] * a[1] - b[1] * a[0]) / len;
    if (d > best) { best = d; at = i; }
  }
  return best > eps ? [...simplify(pts.slice(0, at + 1), eps).slice(0, -1), ...simplify(pts.slice(at), eps)] : [a, b];
}
const rid = () => Math.random().toString(36).slice(2, 10);
const usd = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const btn = "inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 py-2.5 text-sm font-semibold active:scale-[.98] disabled:opacity-40";
const field = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base sm:text-sm outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-200";

/** Which basis makes sense for a product on a shape: sq ft items on areas use the area, lin ft items on areas use the perimeter. */
function defaultBasis(kind: ShapeKind, unit: string): Basis {
  if (kind === "area" && unit === "LINFT") return "perimeter";
  if ((kind === "area" && unit !== "SQFT") || (kind === "line" && unit !== "LINFT")) return "fixed";
  return "measure";
}
const BASIS_LABEL: Record<ShapeKind, Partial<Record<Basis, string>>> = {
  area: { measure: "Square feet", perimeter: "Perimeter (ft)", fixed: "Set number" },
  line: { measure: "Length (ft)", fixed: "Set number" },
  count: { measure: "Count", fixed: "Set number" },
};

/** Right-hand panel on iPad and desktop, bottom sheet on phones. */
function SidePanel({ children, title, onClose }: { children: React.ReactNode; title: string; onClose: () => void }) {
  return (
    <aside className="absolute inset-x-0 bottom-0 z-[1001] flex max-h-[58%] flex-col rounded-t-2xl bg-white shadow-2xl md:inset-y-3 md:left-auto md:right-3 md:max-h-none md:w-[390px] md:rounded-2xl">
      <div className="flex items-center gap-2 border-b border-slate-100 px-4 py-3">
        <h2 className="min-w-0 flex-1 truncate text-base font-bold text-slate-900">{title}</h2>
        <button onClick={onClose} className="rounded-full p-2 text-slate-500 hover:bg-slate-100" aria-label="Close">✕</button>
      </div>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-3 pb-[calc(1rem+env(safe-area-inset-bottom))]">{children}</div>
    </aside>
  );
}

export function SiteDrawingEditor(p: Props) {
  const router = useRouter();
  const [name, setName] = useState(p.name);
  const [shapes, setShapes] = useState<Shape[]>(p.data.shapes);
  const [satellite, setSatellite] = useState(p.data.satellite !== false);
  const [history, setHistory] = useState<Shape[][]>([]);
  const [tool, setTool] = useState<Tool>("select");
  const [pickKind, setPickKind] = useState<"count" | null>(null);
  const [drawCat, setDrawCat] = useState<string>("turf");
  const [draft, setDraft] = useState<Pt[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [editPts, setEditPts] = useState(false);
  const [vertex, setVertex] = useState<number | null>(null);
  const [panel, setPanel] = useState<Panel>("none");
  const [save, setSave] = useState<"saved" | "saving" | "dirty" | "error">("saved");
  const [imp, setImp] = useState<{ file: string; rows: ImportRow[]; unit: Unit; unitKnown: boolean; kind: Imported["kind"]; error?: string } | null>(null);
  const [placing, setPlacing] = useState<{ deg: number } | null>(null);
  const [kits, setKits] = useState(p.kits);
  const [target, setTarget] = useState(p.linked?.status === "draft" ? "auto" : "new");
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  const el = useRef<HTMLDivElement>(null);
  const L = useRef<typeof Leaflet | null>(null);
  const map = useRef<Leaflet.Map | null>(null);
  const layer = useRef<Leaflet.LayerGroup | null>(null);
  const preview = useRef<Leaflet.LayerGroup | null>(null);
  const tiles = useRef<Leaflet.TileLayer | null>(null);
  const view = useRef({ center: p.data.center, zoom: p.data.zoom });
  const latest = useRef({ name, shapes, satellite });
  latest.current = { name, shapes, satellite };
  const [ready, setReady] = useState(false);
  const [mapTick, setMapTick] = useState(0);

  const measured = useMemo(() => measureAll(shapes), [shapes]);
  const sel = shapes.find((s) => s.id === selected) ?? null;
  const productById = useMemo(() => new Map(p.products.map((x) => [x.id, x])), [p.products]);

  // ───── saving ─────
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flush = useCallback(async () => {
    if (!p.canEdit) return;
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    setSave("saving");
    const { name: n, shapes: s, satellite: sat } = latest.current;
    try { await saveDrawing(p.id, n, { center: view.current.center, zoom: view.current.zoom, shapes: s, satellite: sat }); setSave("saved"); }
    catch { setSave("error"); }
  }, [p.id, p.canEdit]);
  const later = useCallback(() => {
    if (!p.canEdit) return;
    setSave("dirty");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, 1200);
  }, [flush, p.canEdit]);
  useEffect(() => () => { if (timer.current) { clearTimeout(timer.current); void flush(); } }, [flush]);

  const commit = useCallback((next: Shape[]) => {
    setHistory((h) => [...h.slice(-49), latest.current.shapes]);
    setShapes(next);
    later();
  }, [later]);
  const update = (id: string, patch: Partial<Shape>) => commit(shapes.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  const undo = () => {
    if (draft.length) { setDraft(draft.slice(0, -1)); return; }
    const prev = history[history.length - 1];
    if (!prev) return;
    setHistory(history.slice(0, -1)); setShapes(prev); later();
    if (selected && !prev.some((s) => s.id === selected)) { setSelected(null); setPanel("none"); }
  };

  // ───── map ─────
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const mod = (await import("leaflet")).default;
      if (cancelled || !el.current) return;
      L.current = mod;
      const m = mod.map(el.current, { zoomControl: false, maxZoom: 23, doubleClickZoom: false, attributionControl: true, zoomSnap: 0.5 })
        .setView(p.data.center, p.data.zoom);
      mod.control.zoom({ position: "bottomright" }).addTo(m);
      tiles.current = mod.tileLayer("/api/map-tile/{z}/{x}/{y}", { maxNativeZoom: p.provider === "google" ? 21 : 19, maxZoom: 23,
        attribution: p.provider === "google" ? "Imagery ©2026 Google" : "Imagery © Esri, Maxar, Earthstar Geographics" });
      if (p.data.satellite !== false) tiles.current.addTo(m);
      layer.current = mod.layerGroup().addTo(m);
      preview.current = mod.layerGroup().addTo(m);
      m.on("click", (e: Leaflet.LeafletMouseEvent) => onMapTap.current([e.latlng.lat, e.latlng.lng]));
      m.on("moveend", () => {
        const c = m.getCenter();
        view.current = { center: [c.lat, c.lng], zoom: m.getZoom() };
        setMapTick((t) => t + 1);
        if (p.canEdit) later();
      });
      m.on("move", () => { if (placingRef.current) setMapTick((t) => t + 1); });
      map.current = m;
      setReady(true);
    })();
    return () => { cancelled = true; map.current?.remove(); map.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const m = map.current, t = tiles.current;
    if (!m || !t) return;
    if (satellite && !m.hasLayer(t)) t.addTo(m); else if (!satellite && m.hasLayer(t)) m.removeLayer(t);
  }, [satellite, ready]);

  /** A finished outline (Straight, Pen, Box) or count. Outlines open the panel so the rep can fill them right away. */
  const finishShape = useCallback((pts: Pt[], kind: ShapeKind) => {
    if (pts.length < (kind === "area" ? 3 : kind === "line" ? 2 : 1)) return;
    const category = kind === "area" ? "outline" : kind === "line" ? "line_outline" : drawCat;
    const items = kind === "count" ? (kits[drawCat] ?? []).filter((i) => productById.has(i.productId)) : [];
    const base = kind === "area" ? "Outline" : kind === "line" ? "Line" : categoryOf(drawCat).label.replace(/ \(.*\)$/, "");
    const same = shapes.filter((s) => s.kind === kind && (kind !== "count" || s.category === drawCat)).length;
    const s: Shape = { id: rid(), kind, category, label: `${base}${same ? ` ${same + 1}` : ""}`, points: pts, items };
    commit([...shapes, s]);
    setDraft([]); setTool("select"); setSelected(s.id); setPanel("shape"); setEditPts(false);
  }, [kits, drawCat, productById, shapes, commit]);
  /** Fills an outline with a type (Turf, Pavers…): it takes that type's default items and name. */
  const fill = (s: Shape, category: string) => {
    const c = categoryOf(category);
    const named = /^(outline|line)( \d+)?$/i.test(s.label.trim()) || !s.label.trim() || CATEGORIES.some((k) => s.label.startsWith(k.label.replace(/ \(.*\)$/, "")));
    const same = shapes.filter((x) => x.category === category && x.id !== s.id).length;
    update(s.id, { category, label: named ? `${c.label.replace(/ \(.*\)$/, "")}${same ? ` ${same + 1}` : ""}` : s.label,
      items: s.items.length || isReference(category) ? s.items : (kits[category] ?? []).filter((i) => productById.has(i.productId)) });
  };

  const onMapTap = useRef<(pt: Pt) => void>(() => {});
  onMapTap.current = (pt) => {
    if (placing) return;
    if (tool === "pen" || tool === "box" || Date.now() - drewAt.current < 500) return; // the tap that ends a Pen/Box stroke
    if (tool !== "select") { setDraft((d) => [...d, pt]); return; }
    if (selected) { setSelected(null); setEditPts(false); setVertex(null); if (panel === "shape") setPanel("none"); }
  };
  const placingRef = useRef(false);
  placingRef.current = !!placing;

  // Draw everything
  useEffect(() => {
    const mod = L.current, g = layer.current, m = map.current;
    if (!mod || !g || !m) return;
    g.clearLayers();
    const drawing = tool !== "select" || !!placing;
    const label = (pt: Pt, html: string, cls = "") => mod.marker(pt, { interactive: false, keyboard: false,
      icon: mod.divIcon({ className: "", html: `<div class="sd-label ${cls}">${html}</div>`, iconSize: [0, 0] }) }).addTo(g);
    const edgeLabels = (pts: Pt[], closed: boolean) => {
      const n = pts.length, edges = closed && n >= 3 ? n : n - 1;
      for (let k = 0; k < edges; k++) {
        const a = pts[k], b = pts[(k + 1) % n], ft = edgeFt(a, b);
        if (ft < 1) continue;
        label([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], `${ft < 10 ? ft.toFixed(1) : Math.round(ft)}'`, "sd-edge");
      }
    };
    const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
    for (const s of shapes) {
      const c = categoryOf(s.category), isSel = s.id === selected, ref = isReference(s.category) && s.category !== "cutout";
      const out = isOutline(s.category);
      const style = { color: ref ? "#ffffff" : c.color, weight: isSel ? 5 : ref ? (out ? 3.5 : 2.5) : 3, dashArray: ref && !out ? "10 8" : undefined, fillColor: out ? "#ffffff" : c.color,
        fillOpacity: out ? 0.12 : ref ? 0 : s.category === "cutout" ? 0.5 : 0.35, interactive: !drawing, bubblingMouseEvents: false };
      const pick = () => { if (tool === "select" && !placing) { setSelected(s.id); setPanel("shape"); setVertex(null); setEditPts(false); } };
      let poly: { setLatLngs: (p: Pt[]) => unknown } | null = null;
      if (s.kind === "area" && s.points.length >= 3) poly = mod.polygon(s.points, style).on("click", pick).addTo(g);
      else if (s.kind === "line" && s.points.length >= 2) {
        if (!ref) mod.polyline(s.points, { color: "#0f172a", weight: (isSel ? 5 : 3) + 4, opacity: 0.45, interactive: false }).addTo(g);
        poly = mod.polyline(s.points, { ...style, weight: isSel ? 7 : 5 }).on("click", pick).addTo(g);
      } else if (s.kind === "count") for (const pt of s.points)
        mod.circleMarker(pt, { radius: isSel ? 11 : 9, color: "#fff", weight: 2.5, fillColor: c.color, fillOpacity: 1, interactive: !drawing, bubblingMouseEvents: false }).on("click", pick).addTo(g);
      const lp = labelPoint(s), m2 = measured.get(s.id);
      // A cutout sits inside its area, so its name only shows while it's tapped (else the two names overlap).
      if (lp && m2 && s.kind !== "count" && (s.category !== "cutout" || isSel)) label(lp, `<b>${esc(s.label || c.label)}</b> ${fmtMeasure(m2.measure, s.kind)}`, isSel ? "sd-sel" : "");
      if (isSel && s.kind !== "count") edgeLabels(s.points, s.kind === "area");
      // Points you can drag (and + between them to add one)
      if (isSel && editPts && p.canEdit) {
        const closed = s.kind === "area";
        s.points.forEach((pt, k) => {
          const mk = mod.marker(pt, { draggable: true, icon: mod.divIcon({ className: "", iconSize: [36, 36], iconAnchor: [18, 18],
            html: `<div class="sd-vertex ${vertex === k ? "sd-vertex-on" : ""}" style="--c:${c.color}"></div>` }) }).addTo(g);
          mk.on("drag", () => {
            if (!poly || s.kind === "count") return;
            const ll = mk.getLatLng(), pts = s.points.map((q, j) => (j === k ? [ll.lat, ll.lng] : q)) as Pt[];
            poly.setLatLngs(pts);
          });
          mk.on("dragend", () => { const ll = mk.getLatLng(); update(s.id, { points: s.points.map((q, j) => (j === k ? [ll.lat, ll.lng] : q)) as Pt[] }); setVertex(k); });
          mk.on("click", () => setVertex(k));
        });
        if (s.kind !== "count") {
          const n = s.points.length, edges = closed ? n : n - 1;
          for (let k = 0; k < edges; k++) {
            const a = s.points[k], b = s.points[(k + 1) % n], mid: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
            mod.marker(mid, { icon: mod.divIcon({ className: "", iconSize: [30, 30], iconAnchor: [15, 15], html: `<div class="sd-mid">+</div>` }) })
              .on("click", () => { const pts = [...s.points]; pts.splice(k + 1, 0, mid); update(s.id, { points: pts }); setVertex(k + 1); }).addTo(g);
          }
        }
      }
    }
    // The shape being drawn
    if (tool !== "select" && draft.length) {
      const c = categoryOf(drawCat);
      if (tool === "count") draft.forEach((pt) => mod.circleMarker(pt, { radius: 9, color: "#fff", weight: 2.5, fillColor: c.color, fillOpacity: 1, interactive: false }).addTo(g));
      else {
        mod.polyline(draft, { color: c.color, weight: 4, interactive: false }).addTo(g);
        if (tool === "straight" && draft.length >= 3) mod.polyline([draft[draft.length - 1], draft[0]], { color: c.color, weight: 2, dashArray: "6 6", interactive: false }).addTo(g);
        edgeLabels(draft, false);
        draft.forEach((pt, k) => {
          const first = k === 0 && tool === "straight" && draft.length >= 3;
          const mk = mod.marker(pt, { interactive: first, icon: mod.divIcon({ className: "", iconSize: [36, 36], iconAnchor: [18, 18],
            html: `<div class="sd-vertex ${first ? "sd-vertex-close" : ""}" style="--c:${c.color}"></div>` }) }).addTo(g);
          if (first) mk.on("click", (e) => { mod.DomEvent.stopPropagation(e); finishShape(draft, "area"); });
        });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shapes, selected, editPts, vertex, tool, draft, drawCat, measured, ready, placing, finishShape]);

  // Pen and Box: drawing by dragging. Once an Apple Pencil touches the screen, only the Pencil draws and fingers move the map.
  const penSeen = useRef(false);
  const drewAt = useRef(0);
  useEffect(() => {
    const m = map.current, mod = L.current, box = el.current;
    if (!m || !mod || !box || (tool !== "pen" && tool !== "box")) return;
    const sync = () => { if (penSeen.current) m.dragging.enable(); else m.dragging.disable(); };
    sync();
    let pts: [number, number][] = [], active: number | null = null;
    let temp: { setLatLngs: (p: Pt[]) => unknown; remove: () => unknown } | null = null;
    const xy = (e: PointerEvent): [number, number] => { const r = box.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const ll = (q: [number, number]): Pt => { const c = m.containerPointToLatLng(q); return [c.lat, c.lng]; };
    const corners = (a: [number, number], b: [number, number]): [number, number][] => [a, [b[0], a[1]], b, [a[0], b[1]]];
    const down = (e: PointerEvent) => {
      if (e.pointerType === "pen" && !penSeen.current) { penSeen.current = true; sync(); }
      if (active !== null || (penSeen.current && e.pointerType === "touch") || e.button > 0) return;
      e.stopPropagation(); e.preventDefault();
      active = e.pointerId;
      try { box.setPointerCapture(e.pointerId); } catch { /* keeps working without capture */ }
      pts = [xy(e)];
      const style = { color: "#7c3aed", weight: 4, interactive: false };
      temp = tool === "box" ? mod.polygon([], { ...style, dashArray: "6 6", fillOpacity: 0.12 }).addTo(m) : mod.polyline([], style).addTo(m);
    };
    const move = (e: PointerEvent) => {
      if (e.pointerId !== active) return;
      e.stopPropagation(); e.preventDefault();
      const q = xy(e), last = pts[pts.length - 1];
      if (tool === "box") { pts = [pts[0], q]; temp?.setLatLngs(corners(pts[0], q).map(ll)); return; }
      if (Math.hypot(q[0] - last[0], q[1] - last[1]) < 2) return;
      pts.push(q); temp?.setLatLngs(pts.map(ll));
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId !== active) return;
      e.stopPropagation(); active = null; temp?.remove(); temp = null; drewAt.current = Date.now();
      const a = pts[0], b = pts[pts.length - 1];
      if (tool === "box") {
        if (pts.length < 2 || Math.abs(b[0] - a[0]) < 12 || Math.abs(b[1] - a[1]) < 12) return;
        finishShape(corners(a, b).map(ll), "area");
        return;
      }
      if (pts.length < 3) return;
      let path = 0;
      for (let i = 1; i < pts.length; i++) path += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      const closed = path > 80 && Math.hypot(b[0] - a[0], b[1] - a[1]) < Math.max(36, path * 0.08);
      let simple = simplify(closed ? [...pts, a] : pts, 2.5);
      if (closed) simple = simple.slice(0, -1);
      if (closed && simple.length >= 3) finishShape(simple.map(ll), "area");
      else if (simple.length >= 2 && path > 20) finishShape(simple.map(ll), "line");
    };
    box.addEventListener("pointerdown", down, true);
    box.addEventListener("pointermove", move, true);
    box.addEventListener("pointerup", up, true);
    box.addEventListener("pointercancel", up, true);
    return () => {
      box.removeEventListener("pointerdown", down, true);
      box.removeEventListener("pointermove", move, true);
      box.removeEventListener("pointerup", up, true);
      box.removeEventListener("pointercancel", up, true);
      temp?.remove();
      m.dragging.enable();
    };
  }, [tool, ready, finishShape]);

  // Moasure outline being lined up: it stays in the middle of the screen while the map moves under it.
  const placed = useMemo(() => {
    if (!placing || !imp || imp.kind !== "flat" || !map.current) return null;
    const rows = imp.rows.filter((r) => r.include && r.flat);
    const c = map.current.getCenter();
    return { rows, pts: placeFlat(rows.map((r) => ({ points: r.flat! })), [c.lat, c.lng], placing.deg, UNIT_FT[imp.unit]) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placing, imp, mapTick]);
  useEffect(() => {
    const mod = L.current, g = preview.current;
    if (!mod || !g) return;
    g.clearLayers();
    if (!placed) return;
    placed.rows.forEach((r, k) => {
      const c = categoryOf(r.category), ref = isReference(r.category);
      const opts = { color: ref ? "#ffffff" : c.color, weight: 3, dashArray: "8 6", fillColor: c.color, fillOpacity: ref ? 0.05 : 0.25, interactive: false };
      (r.closed ? mod.polygon(placed.pts[k], opts) : mod.polyline(placed.pts[k], opts)).addTo(g);
    });
  }, [placed]);

  // ───── actions ─────
  const startTool = (k: Exclude<Tool, "select">) => {
    setSelected(null); setEditPts(false); setPanel("none"); setDraft([]);
    if (k === "count") setPickKind("count"); else { setPickKind(null); setTool(k); }
  };
  const chooseCategory = (cat: string) => { setDrawCat(cat); setTool("count"); setPickKind(null); setDraft([]); };
  const cancelDraw = () => { setTool("select"); setDraft([]); };
  const removeShape = (id: string) => { commit(shapes.filter((s) => s.id !== id).map((s) => (s.subtractFrom === id ? { ...s, subtractFrom: null } : s))); setSelected(null); setPanel("none"); };
  const locate = () => navigator.geolocation?.getCurrentPosition((pos) => map.current?.setView([pos.coords.latitude, pos.coords.longitude], 20), () => setProblem("Couldn't get your location. Check that location is allowed for RyzeOS."), { enableHighAccuracy: true, timeout: 10000 });
  const fitAll = () => {
    const pts = shapes.flatMap((s) => s.points);
    if (pts.length && L.current) map.current?.fitBounds(L.current.latLngBounds(pts), { padding: [60, 60], maxZoom: 21 });
  };

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    try {
      const text = await f.text();
      const r = parseMoasure(f.name, text);
      if (!r.paths.length) { setImp({ file: f.name, rows: [], unit: "ft", unitKnown: false, kind: r.kind, error: "No outlines found in that file. In Moasure, export as DXF, CSV (with Path Number ticked) or KML." }); setPanel("import"); return; }
      const rows: ImportRow[] = r.kind === "flat"
        ? r.paths.map((x) => ({ name: x.name, closed: x.closed, include: true, category: x.closed ? "reference" : "reference_line", flat: x.points }))
        : r.paths.map((x) => ({ name: x.name, closed: x.closed, include: true, category: x.closed ? "reference" : "reference_line", geo: x.points }));
      setImp({ file: f.name, rows, kind: r.kind, unit: r.kind === "flat" ? r.unit ?? "ft" : "ft", unitKnown: r.kind === "flat" && !!r.unit });
      setPanel("import"); setSelected(null);
    } catch { setProblem("Couldn't read that file."); }
  };
  const addImported = (geoPts: Pt[][], rows: ImportRow[]) => {
    const added: Shape[] = rows.map((r, k) => {
      const kind: ShapeKind = r.closed && geoPts[k].length >= 3 ? "area" : "line";
      const cat = categoryOf(r.category).kind === kind ? r.category : kind === "area" ? "reference" : "reference_line";
      // CAD layer names ("Layer 1") and our "Outline 2" mean nothing to a customer: use what it is instead.
      const label = /^(layer|outline|path)\s*\d+$/i.test(r.name.trim()) || !r.name.trim() ? categoryOf(cat).label.replace(/ \(.*\)$/, "") : r.name;
      return { id: rid(), kind, category: cat, label, points: geoPts[k], items: isReference(cat) ? [] : (kits[cat] ?? []).filter((i) => productById.has(i.productId)), notes: `From Moasure (${imp?.file ?? "file"})` };
    });
    commit([...shapes, ...added]);
    setImp(null); setPlacing(null); setPanel("list");
    const pts = added.flatMap((s) => s.points);
    if (pts.length && L.current) setTimeout(() => map.current?.fitBounds(L.current!.latLngBounds(pts), { padding: [60, 60], maxZoom: 21 }), 50);
  };

  const lines = useMemo(() => {
    const totals = new Map<string, number>();
    for (const s of shapes) if (!isReference(s.category)) for (const it of s.items) {
      const q = itemQty(it, measured.get(s.id)!);
      if (q > 0) totals.set(it.productId, (totals.get(it.productId) ?? 0) + q);
    }
    return [...totals].flatMap(([id, qty]) => { const pr = productById.get(id); return pr ? [{ ...pr, qty, total: qty * pr.price }] : []; });
  }, [shapes, measured, productById]);
  const missing = shapes.filter((s) => !s.items.length && !isReference(s.category));

  const makeQuote = async () => {
    setBusy("Making the drawing picture…"); setProblem(null);
    try {
      const pic = await drawingPicture({ center: view.current.center, zoom: view.current.zoom, shapes, satellite }, name, `${p.customer.name}${p.customer.address ? ` · ${p.customer.address}` : ""} · ${new Date().toLocaleDateString("en-US")}`, p.provider === "google" ? 21 : 19);
      setBusy("Filling in the quote…");
      const r = await makeQuoteFromDrawing(p.id, name, { center: view.current.center, zoom: view.current.zoom, shapes, satellite }, target, pic);
      if (!r.ok) { setProblem(r.error); setBusy(null); return; }
      setSave("saved");
      router.push(`/quotes/${r.quoteId}?option=${r.optionId}`);
    } catch (e) { setProblem((e as Error).message || "Something went wrong. Try again."); setBusy(null); }
  };

  // ───── panels ─────
  const shapePanel = sel && (() => {
    const m = measured.get(sel.id)!, c = categoryOf(sel.category), ref = isReference(sel.category);
    const foot = sel.category === "pergola" && sel.kind === "area" ? footprintFt(sel.points) : null;
    const q = search.trim().toLowerCase();
    const words = c.words;
    const found = p.products.filter((x) => !sel.items.some((i) => i.productId === x.id) && (!q || `${x.name} ${x.sku ?? ""} ${x.section ?? ""}`.toLowerCase().includes(q)))
      .map((x) => ({ x, rank: words.some((w) => `${x.name} ${x.section ?? ""}`.toLowerCase().includes(w)) ? 0 : 1 }))
      .sort((a, b) => a.rank - b.rank || a.x.name.localeCompare(b.x.name)).slice(0, q ? 40 : 12).map((r) => r.x);
    return (
      <SidePanel title={sel.label || c.label} onClose={() => { setSelected(null); setPanel("none"); setEditPts(false); }}>
        <div className="grid grid-cols-[auto_1fr] items-center gap-3">
          <span className="h-9 w-9 rounded-lg border border-slate-200" style={{ background: ref ? "#94a3b8" : c.color }} />
          <select value={sel.category} disabled={!p.canEdit} onChange={(e) => fill(sel, e.target.value)} className={field} aria-label="What it is">
            {CATEGORIES.filter((k) => k.kind === sel.kind).map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}
          </select>
        </div>
        <label className="block text-xs font-medium text-slate-500">Name
          <input value={sel.label} disabled={!p.canEdit} onChange={(e) => setShapes(shapes.map((s) => (s.id === sel.id ? { ...s, label: e.target.value } : s)))} onBlur={() => commit(shapes)} className={`mt-1 ${field}`} /></label>

        <div className="rounded-xl bg-slate-50 p-3">
          <p className="text-2xl font-bold tabular-nums text-slate-900">{fmtMeasure(m.measure, sel.kind)}{sel.kind === "count" && <span className="text-base font-medium text-slate-500"> {sel.points.length === 1 ? "spot" : "spots"}</span>}</p>
          <p className="mt-0.5 text-sm text-slate-500">
            {sel.override != null ? `Your number. The map measures ${fmtMeasure(m.mapped, sel.kind)}.` : sel.kind === "count" ? "Tap Done after adding spots, or Edit points to move them." : "Measured on the map."}
            {m.cutouts > 0 && sel.override == null && ` ${Math.round(m.cutouts).toLocaleString()} sq ft of cutouts taken out.`}
            {sel.kind === "area" && ` ${Math.round(m.perimeter).toLocaleString()} ft around.`}</p>
          {p.canEdit && sel.kind !== "count" && (
            <label className="mt-2 block text-xs font-medium text-slate-500">Use my own number ({UNIT_OF[sel.kind]})
              <input type="number" inputMode="decimal" min={0} placeholder="From the map" defaultValue={sel.override ?? ""} key={`${sel.id}-${sel.override}`}
                onBlur={(e) => { const v = e.target.value.trim(); update(sel.id, { override: v === "" ? null : Math.max(0, Number(v) || 0) }); }} className={`mt-1 ${field}`} /></label>)}
        </div>

        {sel.category === "cutout" && (
          <label className="block text-xs font-medium text-slate-500">Take these square feet out of
            <select value={sel.subtractFrom ?? ""} disabled={!p.canEdit} onChange={(e) => update(sel.id, { subtractFrom: e.target.value || null })} className={`mt-1 ${field}`}>
              <option value="">Nothing (just shown on the drawing)</option>
              {shapes.filter((s) => s.kind === "area" && s.id !== sel.id && s.category !== "cutout").map((s) => <option key={s.id} value={s.id}>{s.label || categoryOf(s.category).label}</option>)}
            </select></label>)}

        {foot && (
          <div className="rounded-xl border border-violet-200 bg-violet-50 p-3 text-sm text-violet-900">
            <p className="font-semibold">Pergola about {foot.width} × {foot.length} ft</p>
            <p className="mt-0.5 text-violet-800">{sel.pergolaDesignId ? "A 3D design is linked to this pergola." : "The 3D pergola designer will open from here with this size once it's ready."}</p>
          </div>)}

        {isOutline(sel.category) && p.canEdit && (
          <div>
            <h3 className="mb-2 text-sm font-bold text-slate-900">{sel.kind === "area" ? "Fill this shape with" : "This line is"}</h3>
            <div className="grid grid-cols-2 gap-2">{CATEGORIES.filter((k) => k.kind === sel.kind && !isOutline(k.key)).map((k) => (
              <button key={k.key} onClick={() => fill(sel, k.key)} className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-3 text-left text-sm font-medium text-slate-800 hover:border-violet-400 active:bg-violet-50">
                <span className="h-4 w-4 shrink-0 rounded" style={{ background: isReference(k.key) && k.key !== "cutout" ? "#94a3b8" : k.color }} />{k.label}</button>))}</div>
          </div>)}

        {!ref && <div>
          <h3 className="mb-2 text-sm font-bold text-slate-900">On the quote</h3>
          {sel.items.length ? (
            <ul className="space-y-2">{sel.items.map((it, k) => {
              const pr = productById.get(it.productId), qty = itemQty(it, m);
              const set = (patch: Partial<ShapeItem>) => update(sel.id, { items: sel.items.map((x, j) => (j === k ? { ...x, ...patch } : x)) });
              return (
                <li key={`${it.productId}-${k}`} className="rounded-xl border border-slate-200 p-3">
                  <div className="flex items-start gap-2">
                    <p className="min-w-0 flex-1 text-sm font-semibold text-slate-900">{pr?.name ?? "Item no longer in the price book"}</p>
                    {p.canEdit && <button onClick={() => update(sel.id, { items: sel.items.filter((_, j) => j !== k) })} className="-m-1 rounded-full p-1.5 text-slate-400 hover:bg-slate-100" aria-label="Remove item">✕</button>}
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <select value={it.basis} disabled={!p.canEdit} onChange={(e) => set({ basis: e.target.value as Basis, factor: e.target.value === "fixed" ? 1 : it.basis === "fixed" ? 1 : it.factor })} className={field} aria-label="Based on">
                      {Object.entries(BASIS_LABEL[sel.kind]).map(([b, l]) => <option key={b} value={b}>{l}</option>)}</select>
                    <label className="relative block">
                      <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm text-slate-400">{it.basis === "fixed" ? "Qty" : "×"}</span>
                      <input type="number" inputMode="decimal" step="any" min={0} disabled={!p.canEdit} defaultValue={it.factor} key={`${it.basis}-${it.factor}`}
                        onBlur={(e) => set({ factor: Math.max(0, Number(e.target.value) || 0) })} className={`${field} ${it.basis === "fixed" ? "pl-11" : "pl-7"}`} aria-label={it.basis === "fixed" ? "Quantity" : "Multiply by"} />
                    </label>
                  </div>
                  <p className="mt-1.5 text-xs text-slate-500">= <b className="text-slate-800">{qty.toLocaleString()} {pr ? UNIT_LABEL[pr.unit] : ""}</b>{pr && <> · {usd(qty * pr.price)}</>}</p>
                </li>);
            })}</ul>
          ) : <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">No price book items yet, so this won&apos;t be on the quote.</p>}
          {p.canEdit && <div className="mt-3">
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="＋ Add a price book item (search)" className={field} />
            <ul className="mt-1 divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200">
              {found.map((x) => (
                <li key={x.id}><button onClick={() => { update(sel.id, { items: [...sel.items, { productId: x.id, basis: defaultBasis(sel.kind, x.unit), factor: 1 }] }); setSearch(""); }}
                  className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-sm hover:bg-slate-50 active:bg-violet-50">
                  <span className="min-w-0 flex-1 truncate">{x.name}</span><span className="shrink-0 tabular-nums text-slate-500">${x.price.toFixed(2)}/{UNIT_LABEL[x.unit]}</span></button></li>))}
              {!found.length && <li className="px-3 py-2.5 text-sm text-slate-500">No match in the price book.</li>}
            </ul>
          </div>}
          {p.canKits && sel.items.length > 0 && (
            <button onClick={async () => { const r = await saveKit(sel.category, sel.items); if (r.ok) setKits(r.kits); }} className="mt-3 text-sm font-medium text-violet-700">
              {JSON.stringify(kits[sel.category] ?? []) === JSON.stringify(sel.items) ? `✓ These are the default items for every new ${c.label}` : `Make these the default items for every new ${c.label}`}</button>)}
        </div>}

        {p.canEdit && <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">
          <button onClick={() => { setEditPts(!editPts); setVertex(null); }} className={`${btn} ${editPts ? "bg-violet-700 text-white" : "border border-slate-300 text-slate-800"}`}>{editPts ? "✓ Done moving points" : "✥ Move points"}</button>
          {sel.kind !== "count" && <span className="inline-flex items-center gap-1 rounded-xl border border-slate-300 p-1">
            <span className="px-1.5 text-xs font-medium text-slate-500">Turn</span>
            {[-15, -1, 1, 15].map((d) => <button key={d} onClick={() => update(sel.id, { points: rotatePoints(sel.points, d) })} className="rounded-lg px-2 py-1.5 text-sm font-semibold text-slate-800 hover:bg-slate-100 active:bg-violet-50" aria-label={`Turn ${d} degrees`}>{d < 0 ? "↺" : "↻"}{Math.abs(d)}°</button>)}
          </span>}
          {sel.kind === "count" && <button onClick={() => { setDrawCat(sel.category); setTool("count"); setDraft([]); setPanel("none"); removeAfterMerge.current = sel.id; }} className={`${btn} border border-slate-300 text-slate-800`}>＋ Add spots</button>}
          <details className="confirm-pop">
            <summary className={`${btn} cursor-pointer border border-red-200 text-red-700`}>🗑 Delete</summary>
            <div className="confirm-pop-panel rounded-2xl border border-slate-200 bg-white p-5 text-sm shadow-xl">
              <p className="font-medium text-slate-900">Delete {sel.label || c.label}?</p>
              <p className="mt-1 text-slate-500">You can bring it back with Undo.</p>
              <button onClick={() => removeShape(sel.id)} className={`${btn} mt-3 w-full bg-red-600 text-white`}>Yes, delete it</button>
            </div>
          </details>
        </div>}
        {editPts && <p className="text-xs text-slate-500">Drag a dot to move it. Tap ＋ between two dots to add one. Tap a dot, then Remove point, to take it out.</p>}
      </SidePanel>);
  })();
  // "Add spots" to an existing count: the new spots are merged into it.
  const removeAfterMerge = useRef<string | null>(null);
  const finishCount = () => {
    const into = removeAfterMerge.current;
    if (into && tool === "count") {
      removeAfterMerge.current = null;
      const s = shapes.find((x) => x.id === into);
      if (s && draft.length) update(into, { points: [...s.points, ...draft] });
      setDraft([]); setTool("select"); setSelected(into); setPanel("shape");
      return;
    }
    finishShape(draft, "count");
  };

  const listPanel = (
    <SidePanel title={`Shapes (${shapes.length})`} onClose={() => setPanel("none")}>
      {shapes.length ? <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200">{shapes.map((s) => {
        const c = categoryOf(s.category), m = measured.get(s.id)!;
        return <li key={s.id}><button onClick={() => {
          setSelected(s.id); setPanel("shape");
          if (s.points.length && L.current) map.current?.fitBounds(L.current.latLngBounds(s.points), { padding: [80, 80], maxZoom: 21 });
        }} className="flex w-full items-center gap-3 px-3 py-3 text-left hover:bg-slate-50">
          <span className="h-5 w-5 shrink-0 rounded" style={{ background: isReference(s.category) && s.category !== "cutout" ? "#94a3b8" : c.color }} />
          <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-slate-900">{s.label || c.label}</span>
            <span className="block truncate text-xs text-slate-500">{c.label}{!isReference(s.category) && ` · ${s.items.length ? `${s.items.length} item${s.items.length > 1 ? "s" : ""}` : "no items yet"}`}</span></span>
          <span className="shrink-0 text-sm font-medium tabular-nums text-slate-700">{fmtMeasure(m.measure, s.kind)}</span></button></li>;
      })}</ul> : <p className="text-sm text-slate-500">Nothing drawn yet. Pick Area, Line or Count, or Import a Moasure file.</p>}
      {shapes.length > 0 && <button onClick={fitAll} className={`${btn} w-full border border-slate-300 text-slate-800`}>Show everything</button>}
      {p.canEdit && <div className="flex gap-2 border-t border-slate-100 pt-3">
        <form action={copyDrawing} onSubmit={() => void flush()} className="flex-1"><input type="hidden" name="drawingId" value={p.id} />
          <button className={`${btn} w-full border border-slate-300 text-slate-800`}>⧉ Copy drawing</button></form>
        <details className="confirm-pop flex-1">
          <summary className={`${btn} w-full cursor-pointer border border-red-200 text-red-700`}>🗑 Delete drawing</summary>
          <form action={deleteDrawing} className="confirm-pop-panel rounded-2xl border border-slate-200 bg-white p-5 text-sm shadow-xl">
            <input type="hidden" name="drawingId" value={p.id} />
            <p className="font-medium text-slate-900">Delete &quot;{name}&quot;?</p>
            <p className="mt-1 text-slate-500">Quotes already made from it stay as they are. This can&apos;t be undone.</p>
            <button className={`${btn} mt-3 w-full bg-red-600 text-white`}>Yes, delete the drawing</button>
          </form>
        </details>
      </div>}
    </SidePanel>
  );

  const total = lines.reduce((t, l) => t + l.total, 0);
  const quotePanel = (
    <SidePanel title="Quote from this drawing" onClose={() => setPanel("none")}>
      {lines.length ? <>
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 text-sm">{lines.map((l) => (
          <li key={l.id} className="flex gap-3 px-3 py-2.5"><span className="min-w-0 flex-1"><span className="block font-medium text-slate-900">{l.name}</span>
            <span className="text-xs text-slate-500">{l.qty.toLocaleString()} {UNIT_LABEL[l.unit]} × ${l.price.toFixed(2)}</span></span>
            <span className="shrink-0 tabular-nums text-slate-800">{usd(l.total)}</span></li>))}
          <li className="flex px-3 py-2.5 font-bold text-slate-900"><span className="flex-1">Estimated total</span><span className="tabular-nums">{usd(total)}</span></li>
        </ul>
        <p className="text-xs text-slate-500">Price book prices. Change prices, add other items and discounts on the quote. Turf and paver choices from the price book come along as options for the customer.</p>
      </> : <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">Nothing to quote yet. Tap a shape and add price book items to it.</p>}
      {shapes.some((x) => isOutline(x.category)) && <p className="rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-600">{shapes.filter((x) => isOutline(x.category)).length} outline(s) aren&apos;t filled yet, so they&apos;re only on the drawing. Tap one to fill it.</p>}
      {missing.length > 0 && <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">No items yet on: {missing.map((s) => s.label || categoryOf(s.category).label).join(", ")}.</p>}
      {p.canEdit && <>
        <label className="block text-xs font-medium text-slate-500">Put it on
          <select value={target} onChange={(e) => setTarget(e.target.value)} className={`mt-1 ${field}`}>
            {p.linked?.status === "draft" && <option value="auto">Quote #{p.linked.number}{p.linked.option ? ` (${p.linked.option})` : ""}: update it</option>}
            <option value="new">A new quote</option>
            {p.quotes.filter((q) => q.id !== (p.linked?.status === "draft" ? p.linked.id : "")).map((q) => <option key={q.id} value={q.id}>Quote #{q.number}{q.title ? ` ${q.title}` : ""}: add as another option</option>)}
          </select></label>
        {p.linked && p.linked.status !== "draft" && <p className="text-xs text-slate-500">Quote #{p.linked.number} was already sent, so it stays as it is.</p>}
        <button onClick={makeQuote} disabled={!lines.length || !!busy} className={`${btn} w-full bg-violet-700 py-3.5 text-base text-white`}>{busy ?? (target === "auto" ? `Update quote #${p.linked?.number}` : "Make quote")}</button>
        <p className="text-xs text-slate-500">The drawing&apos;s picture goes on the quote, the customer&apos;s proposal and the crew&apos;s work order.</p>
      </>}
    </SidePanel>
  );

  const importPanel = imp && (
    <SidePanel title="Import from Moasure" onClose={() => { setImp(null); setPanel("none"); }}>
      <p className="text-sm text-slate-500">{imp.file}</p>
      {imp.error ? <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">{imp.error}</p> : <>
        {imp.kind === "flat" && (
          <label className="block text-xs font-medium text-slate-500">The file&apos;s measurements are in{imp.unitKnown ? "" : " (the file doesn't say; pick what Moasure was set to)"}
            <select value={imp.unit} onChange={(e) => setImp({ ...imp, unit: e.target.value as Unit })} className={`mt-1 ${field}`}>
              <option value="ft">Feet</option><option value="in">Inches</option><option value="m">Meters</option><option value="cm">Centimeters</option><option value="mm">Millimeters</option></select></label>)}
        <ul className="space-y-2">{imp.rows.map((r, k) => {
          const set = (patch: Partial<ImportRow>) => setImp({ ...imp, rows: imp.rows.map((x, j) => (j === k ? { ...x, ...patch } : x)) });
          const kind: ShapeKind = r.closed ? "area" : "line";
          const size = r.flat ? (() => {
            const pts = placeFlat([{ points: r.flat }], [33.3, -111.8], 0, UNIT_FT[imp.unit])[0];
            return kind === "area" ? fmtMeasure(measureAll([{ id: "x", kind, category: "x", label: "", points: pts, items: [] }]).get("x")!.measure, "area") : fmtMeasure(measureAll([{ id: "x", kind, category: "x", label: "", points: pts, items: [] }]).get("x")!.measure, "line");
          })() : null;
          return (
            <li key={k} className={`rounded-xl border p-3 ${r.include ? "border-slate-200" : "border-slate-100 opacity-60"}`}>
              <label className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <input type="checkbox" checked={r.include} onChange={(e) => set({ include: e.target.checked })} className="h-5 w-5 accent-violet-700" />
                <span className="flex-1">{r.name}</span><span className="font-normal text-slate-500">{r.flat?.length ?? r.geo?.length} points{size && ` · ${size}`}</span></label>
              <div className="mt-2 grid grid-cols-[1fr_auto] gap-2">
                <select value={r.category} onChange={(e) => set({ category: e.target.value })} className={field} aria-label="What it is">
                  {CATEGORIES.filter((c) => c.kind === kind).map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}</select>
                {(r.flat?.length ?? r.geo?.length ?? 0) >= 3 && <label className="flex items-center gap-1.5 text-xs text-slate-600">
                  <input type="checkbox" checked={r.closed} onChange={(e) => set({ closed: e.target.checked, category: e.target.checked ? "reference" : "reference_line" })} className="h-5 w-5 accent-violet-700" />Closed</label>}
              </div>
            </li>);
        })}</ul>
        {imp.kind === "flat"
          ? <button disabled={!imp.rows.some((r) => r.include)} onClick={() => { setPlacing({ deg: 0 }); setPanel("none"); }} className={`${btn} w-full bg-violet-700 py-3.5 text-base text-white`}>Line it up on the map</button>
          : <button disabled={!imp.rows.some((r) => r.include)} onClick={() => { const rows = imp.rows.filter((r) => r.include); addImported(rows.map((r) => r.geo!), rows); }} className={`${btn} w-full bg-violet-700 py-3.5 text-base text-white`}>Add to the drawing</button>}
        <p className="text-xs text-slate-500">Moasure measurements are exact, so their size stays as measured. You only move and turn them to sit on the satellite view.</p>
      </>}
    </SidePanel>
  );

  const toolBtn = (k: Exclude<Tool, "select">, icon: React.ReactNode) => (
    <button onClick={() => (tool === k ? cancelDraw() : startTool(k))} className={`flex h-14 w-[3.6rem] flex-col items-center justify-center rounded-xl text-[11px] font-semibold md:h-16 md:w-16 ${tool === k || pickKind === k ? "bg-violet-700 text-white" : "text-slate-700 hover:bg-slate-100"}`}>
      {icon}<span className="mt-0.5">{TOOL_NAME[k]}</span></button>
  );
  const svg = (d: string) => <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>;

  return (
    <div className="fixed inset-0 z-[55] flex flex-col bg-slate-900" data-testid="site-drawing">
      <style>{`
        .sd-label{transform:translate(-50%,-50%);white-space:nowrap;width:max-content;background:rgba(255,255,255,.93);color:#0f172a;font:500 12px system-ui,sans-serif;padding:3px 8px;border-radius:999px;box-shadow:0 1px 3px rgba(0,0,0,.3);pointer-events:none}
        .sd-label b{font-weight:700;margin-right:3px}
        .sd-label.sd-sel{background:#6d28d9;color:#fff}
        .sd-label.sd-edge{background:rgba(15,23,42,.8);color:#fff;font-weight:600;font-size:11px;padding:2px 6px}
        .sd-vertex{width:36px;height:36px;display:flex;align-items:center;justify-content:center}
        .sd-vertex::after{content:"";width:16px;height:16px;border-radius:50%;background:#fff;border:3px solid var(--c);box-shadow:0 1px 4px rgba(0,0,0,.5)}
        .sd-vertex-on::after{width:22px;height:22px;background:var(--c);border-color:#fff}
        .sd-vertex-close::after{width:24px;height:24px;background:var(--c);border-color:#fff;animation:sdpulse 1.2s infinite}
        @keyframes sdpulse{50%{transform:scale(1.2)}}
        .sd-mid{width:30px;height:30px;display:flex;align-items:center;justify-content:center;color:#0f172a;font:700 16px system-ui}
        .sd-mid::before{content:"";position:absolute;width:20px;height:20px;border-radius:50%;background:rgba(255,255,255,.85);box-shadow:0 1px 3px rgba(0,0,0,.4);z-index:-1}
        .leaflet-container{background:#1e293b;font:inherit}
      `}</style>
      {/* Top bar */}
      <header className="flex items-center gap-2 bg-white px-2 pb-2 pt-[calc(0.5rem+env(safe-area-inset-top))] shadow-sm sm:px-3">
        <Link href={`/customers/${p.customer.id}#drawings`} onClick={() => { if (save !== "saved") void flush(); }} className="rounded-xl px-2.5 py-2 text-sm font-semibold text-violet-700 hover:bg-violet-50" aria-label={`Back to ${p.customer.name}`}>‹<span className="hidden sm:inline"> {p.customer.name}</span></Link>
        <input value={name} disabled={!p.canEdit} onChange={(e) => { setName(e.target.value); later(); }} aria-label="Drawing name"
          className="min-w-0 flex-1 rounded-lg border border-transparent px-2 py-1.5 text-base font-bold text-slate-900 hover:border-slate-200 focus:border-violet-400 focus:outline-none sm:max-w-xs" />
        <span className="hidden text-xs text-slate-500 sm:inline" aria-live="polite">{save === "saved" ? "Saved" : save === "error" ? <span className="text-red-600">Not saved, retrying…</span> : "Saving…"}</span>
        {p.canEdit && <button onClick={undo} disabled={!history.length && !draft.length} className={`${btn} text-slate-700 hover:bg-slate-100`} aria-label="Undo">↶<span className="hidden sm:inline">Undo</span></button>}
        <button onClick={() => setPanel(panel === "list" ? "none" : "list")} aria-label="Shapes" className={`${btn} border border-slate-300 text-slate-800`}>☰<span className="hidden sm:inline"> Shapes</span></button>
        <button onClick={() => { setPanel(panel === "quote" ? "none" : "quote"); setSelected(null); }} aria-label="Quote" className={`${btn} bg-violet-700 text-white`}>$<span className="hidden sm:inline"> Quote</span>{lines.length > 0 && <span className="ml-0.5 tabular-nums">{usd(total)}</span>}</button>
      </header>

      <div className="relative min-h-0 flex-1">
        <div ref={el} className="absolute inset-0 z-0" data-testid="drawing-map" />

        {/* Tools: down the left on iPad, along the bottom on phones */}
        {p.canEdit && !placing && (
          <nav className="absolute bottom-[calc(0.75rem+env(safe-area-inset-bottom))] left-1/2 z-[1000] flex -translate-x-1/2 gap-1 rounded-2xl bg-white/95 p-1.5 shadow-xl md:bottom-auto md:left-3 md:top-3 md:translate-x-0 md:flex-col">
            {toolBtn("straight", svg("M4 19L10 5l10 6-6 9z"))}
            {toolBtn("pen", svg("M3 21c3-1 4-4 7-4s3 3 6 2 3-6 5-8M15 4l5 5-9 9H6v-5z"))}
            {toolBtn("box", svg("M4 6h16v12H4z"))}
            {toolBtn("count", svg("M12 21s-6-5.5-6-11a6 6 0 0112 0c0 5.5-6 11-6 11zM12 12a2 2 0 100-4 2 2 0 000 4z"))}
            <label className="flex h-14 w-[3.6rem] cursor-pointer flex-col items-center justify-center rounded-xl text-[11px] font-semibold text-slate-700 hover:bg-slate-100 md:h-16 md:w-16">
              {svg("M12 3v12M7 10l5 5 5-5M5 21h14")}<span className="mt-0.5">Moasure</span>
              <input type="file" accept=".dxf,.csv,.kml,.txt,text/csv,application/dxf,application/vnd.google-earth.kml+xml" className="hidden" onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ""; }} data-testid="moasure-file" />
            </label>
          </nav>)}
        {/* Map buttons */}
        {tool === "select" && !placing && !pickKind && <div className="absolute right-3 top-3 z-[999] flex flex-col gap-2">
          <button onClick={() => { setSatellite(!satellite); later(); }} className="rounded-xl bg-white/95 px-3 py-2 text-xs font-semibold text-slate-800 shadow-lg">{satellite ? "🛰 Satellite" : "▦ Plain"}</button>
          <button onClick={locate} className="rounded-xl bg-white/95 px-3 py-2 text-xs font-semibold text-slate-800 shadow-lg" aria-label="Where I am">◎ Me</button>
          {shapes.length > 0 && <button onClick={fitAll} className="rounded-xl bg-white/95 px-3 py-2 text-xs font-semibold text-slate-800 shadow-lg">⤢ All</button>}
        </div>}

        {/* Picking what the new shape is */}
        {pickKind && (
          <div className="absolute inset-x-3 top-3 z-[1001] mx-auto max-w-lg rounded-2xl bg-white p-4 shadow-2xl md:left-24">
            <div className="mb-3 flex items-center"><h2 className="flex-1 text-base font-bold text-slate-900">Count: what are you counting?</h2>
              <button onClick={() => setPickKind(null)} className="rounded-full p-2 text-slate-500 hover:bg-slate-100" aria-label="Close">✕</button></div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{CATEGORIES.filter((c) => c.kind === pickKind).map((c) => (
              <button key={c.key} onClick={() => chooseCategory(c.key)} className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-3 text-left text-sm font-medium text-slate-800 hover:border-violet-400 active:bg-violet-50">
                <span className="h-4 w-4 shrink-0 rounded" style={{ background: isReference(c.key) && c.key !== "cutout" ? "#94a3b8" : c.color }} />{c.label}</button>))}</div>
          </div>)}

        {/* Drawing in progress */}
        {tool !== "select" && (
          <div className="absolute inset-x-3 top-3 z-[1001] mx-auto flex max-w-xl flex-wrap items-center gap-2 rounded-2xl bg-slate-900/90 p-2 pl-4 text-white shadow-2xl md:left-24">
            <b className="min-w-[3.5rem] flex-1 truncate text-sm">{tool === "count" ? categoryOf(drawCat).label : TOOL_NAME[tool]}</b>
            <p className="order-last basis-full pr-2 text-xs text-slate-300">{HINT[tool]}{draft.length > 0 && ` ${draft.length} point${draft.length > 1 ? "s" : ""}.`}</p>
            {(tool === "straight" || tool === "count") && <button onClick={() => setDraft(draft.slice(0, -1))} disabled={!draft.length} className={`${btn} bg-white/10`} aria-label="Undo point">↶</button>}
            <button onClick={() => { removeAfterMerge.current = null; cancelDraw(); }} className={`${btn} bg-white/10`}>Cancel</button>
            {tool === "straight" && <button onClick={() => finishShape(draft, "area")} disabled={draft.length < 3} className={`${btn} bg-white/10`}>Close<span className="hidden sm:inline">&nbsp;shape</span></button>}
            {tool === "straight" && <button onClick={() => finishShape(draft, "line")} disabled={draft.length < 2} className={`${btn} bg-violet-500 text-white`}>Done</button>}
            {tool === "count" && <button onClick={finishCount} disabled={!draft.length} className={`${btn} bg-violet-500 text-white`}>Done</button>}
          </div>)}

        {/* Removing a point */}
        {editPts && sel && vertex != null && sel.points.length > (sel.kind === "area" ? 3 : sel.kind === "line" ? 2 : 1) && (
          <div className="absolute left-1/2 top-3 z-[1001] -translate-x-1/2">
            <button onClick={() => { update(sel.id, { points: sel.points.filter((_, j) => j !== vertex) }); setVertex(null); }} className={`${btn} bg-red-600 text-white shadow-xl`}>Remove point</button>
          </div>)}

        {/* Lining up a Moasure outline */}
        {placing && (
          <div className="absolute inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-[1001] mx-auto max-w-xl rounded-2xl bg-white p-4 shadow-2xl">
            <p className="text-sm font-semibold text-slate-900">Move the map under the outline until it sits on the yard, then turn it.</p>
            <div className="mt-3 flex items-center gap-2">
              <button onClick={() => setPlacing({ deg: placing.deg - 15 })} className={`${btn} border border-slate-300`}>↺15°</button>
              <button onClick={() => setPlacing({ deg: placing.deg - 1 })} className={`${btn} border border-slate-300`}>−1°</button>
              <input type="range" min={-180} max={180} step={0.5} value={placing.deg} onChange={(e) => setPlacing({ deg: Number(e.target.value) })} className="min-w-0 flex-1 accent-violet-700" aria-label="Turn" />
              <button onClick={() => setPlacing({ deg: placing.deg + 1 })} className={`${btn} border border-slate-300`}>+1°</button>
              <button onClick={() => setPlacing({ deg: placing.deg + 15 })} className={`${btn} border border-slate-300`}>↻15°</button>
            </div>
            <p className="mt-1 text-center text-xs tabular-nums text-slate-500">Turned {placing.deg}°</p>
            <div className="mt-3 flex gap-2">
              <button onClick={() => { setPlacing(null); setPanel("import"); }} className={`${btn} flex-1 border border-slate-300`}>Back</button>
              <button onClick={() => placed && addImported(placed.pts, placed.rows)} className={`${btn} flex-[2] bg-violet-700 text-white`}>Place it here</button>
            </div>
          </div>)}

        {panel === "shape" && shapePanel}
        {panel === "list" && listPanel}
        {panel === "quote" && quotePanel}
        {panel === "import" && importPanel}

        {problem && (
          <div className="absolute inset-x-3 top-16 z-[1002] mx-auto max-w-md rounded-xl bg-red-600 px-4 py-3 text-sm text-white shadow-xl">
            {problem} <button onClick={() => setProblem(null)} className="ml-2 font-semibold underline">OK</button></div>)}
        {!p.canEdit && <p className="absolute bottom-3 left-3 z-[1000] rounded-xl bg-white/95 px-3 py-2 text-xs text-slate-600 shadow">View only</p>}
      </div>
    </div>
  );
}
