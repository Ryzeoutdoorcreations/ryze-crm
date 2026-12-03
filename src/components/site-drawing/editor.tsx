"use client";
/**
 * The site drawing screen (RyzeOS's own ArcSite). Laid out the way ArcSite is, from David's iPad screenshots (2026-12-03):
 *  - a tool rail down the right (Products, Select, Draw, Measure, Annotate, Edit); tapping one pops out its tools
 *    with their names, and the tool in use shows at the top ("Draw - Freehand Forms")
 *  - Draw: Continuous Lines (tap corners), Freehand Forms (Apple Pencil draws, a finger moves the map), Rectangle,
 *    Symbols (count) and "Measure with Moasure app" (import a Moasure DXF, CSV or KML and line it up)
 *  - Products: the price book by section, with picture tiles, search and Recents. Tap a product with a shape picked to
 *    fill it; with nothing picked, the product is what you draw next (turf draws an area, border a line, lights pins)
 *  - a bar along the bottom when a shape is picked: Deselect, Move, Rotate, Duplicate, Mirror, Zoom to fit, Points,
 *    Attributes, Delete. Every side shows its length, like ArcSite's dimensions.
 * Unlike ArcSite it draws on the satellite view (or a plain grid), and "Quote" fills in a RyzeOS quote.
 * Saves by itself a moment after every change.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import "leaflet/dist/leaflet.css";
import type * as Leaflet from "leaflet";
import { CATEGORIES, categoryOf, categoryForProduct, edgeFt, angleDeg, fmtMeasure, footprintFt, isOutline, isReference, itemQty, rotatePoints, mirrorPoints, offsetPoints,
  labelPoint, measureAll, UNIT_OF, type Basis, type DrawingData, type Pt, type Shape, type ShapeItem, type ShapeKind } from "@/lib/site-drawing";
import { parseMoasure, placeFlat, UNIT_FT, type Imported, type Unit } from "@/lib/moasure-import";
import { saveDrawing, makeQuoteFromDrawing, saveKit, copyDrawing, deleteDrawing } from "@/app/(app)/drawings/actions";
import { drawingPicture } from "./picture";
import { builtInFill, fillFor, ftPerPx } from "./textures";

export type DrawProduct = { id: string; name: string; unit: string; price: number; section: string | null; sku: string | null; photo?: boolean;
  /** Has a drawing swatch (the pattern it fills shapes with), how many feet one copy covers, and a cache-buster */
  swatch?: boolean; swatchFt?: number | null; v?: number };
type Props = {
  id: string; name: string; data: DrawingData; canEdit: boolean; canKits: boolean;
  customer: { id: string; name: string; address: string };
  products: DrawProduct[]; kits: Record<string, ShapeItem[]>;
  quotes: { id: string; number: number; title: string | null }[];
  linked: { id: string; number: number; status: string; option: string | null } | null;
  provider: "google" | "esri";
};
type Tool = "select" | "straight" | "pen" | "box" | "count" | "distance" | "text" | "callout";
type Group = "draw" | "measure" | "annotate";
type Panel = "none" | "shape" | "list" | "quote" | "import" | "products";
/** What the next drawn shape becomes: a price book product's type (ArcSite: pick the product, then draw it), or a measurement. */
type DrawAs = { category?: string; productId?: string; measure?: boolean };
type ImportRow = { name: string; closed: boolean; include: boolean; category: string; flat?: [number, number][]; geo?: Pt[] };

const UNIT_LABEL: Record<string, string> = { EACH: "each", SQFT: "sq ft", LINFT: "lin ft", HOUR: "hr" };
const GROUP_NAME: Record<Group, string> = { draw: "Draw", measure: "Measure", annotate: "Annotate" };
const svg = (d: string, cls = "h-6 w-6") => <svg viewBox="0 0 24 24" className={cls} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>;
const ICON = {
  products: "M20.6 13.4l-7.2 7.2a2 2 0 01-2.8 0L3 13V3h10l7.6 7.6a2 2 0 010 2.8zM7.5 7.5h.01",
  select: "M4 4h3M10 4h4M17 4h3v3M20 10v4M4 10v4M4 17v3h3M10 20h4M13 13l7 3-3 1-1 3z",
  draw: "M12 2l3 7v11H9V9zM9 9h6M12 2v4",
  measure: "M3 17h18v4H3zM7 17v-3M11 17v-5M15 17v-3M19 17v-5M11 3v9",
  annotate: "M4 4h16v16H4zM8 8h8M12 8v9",
  edit: "M6 3a3 3 0 100 6 3 3 0 000-6zM6 15a3 3 0 100 6 3 3 0 000-6zM8.1 8.1L20 20M8.1 15.9L20 4",
  straight: "M4 6h6v8h10M4 6h.01M20 14h.01",
  pen: "M2 14c2-6 4-6 6 0s4 6 6 0 4-6 6 0",
  box: "M4 6h16v12H4z",
  count: "M12 21s-6-5.5-6-11a6 6 0 0112 0c0 5.5-6 11-6 11zM12 12a2 2 0 100-4 2 2 0 000 4z",
  moasure: "M5 4h11a3 3 0 013 3v9l-3 4H5zM9 9v3M12 9v5M15 9v3",
  distance: "M3 9h18v6H3zM7 9v3M11 9v3M15 9v3M19 9v3",
  areaPoly: "M4 18l2-12 9-2 5 9-7 7zM9 11h6",
  areaBox: "M4 5h16v14H4zM8 9h8M8 13h5",
  text: "M5 5h14M12 5v14M9 19h6",
  callout: "M12 4h8v6h-8zM16 10l-8 8M8 18l1-4M8 18l4-1",
  deselect: "M4 4h16v16H4zM9 9l6 6M15 9l-6 6",
  move: "M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3",
  rotate: "M20 11a8 8 0 10-2.3 5.7M20 4v7h-7",
  duplicate: "M8 8h12v12H8zM4 16V4h12",
  mirror: "M12 3v18M9 6L3 18h6zM15 6l6 12h-6z",
  fit: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5M9 9h6v6H9z",
  points: "M5 5h.01M19 5h.01M19 19h.01M5 19h.01M5 5l14 0 0 14-14 0z",
  attributes: "M20.6 13.4l-7.2 7.2a2 2 0 01-2.8 0L3 13V3h10l7.6 7.6a2 2 0 010 2.8zM7.5 7.5h.01",
  trash: "M4 7h16M10 11v6M14 11v6M5 7l1 13h12l1-13M9 7V4h6v3",
  undo: "M9 14L4 9l5-5M4 9h11a5 5 0 010 10h-3",
  redo: "M15 14l5-5-5-5M20 9H9a5 5 0 000 10h3",
};
type ToolDef = { key: Tool | "moasure"; label: string; icon: string; measure?: boolean };
const MENUS: Record<Group, ToolDef[]> = {
  draw: [
    { key: "straight", label: "Continuous Lines", icon: ICON.straight },
    { key: "pen", label: "Freehand Forms", icon: ICON.pen },
    { key: "box", label: "Rectangle", icon: ICON.box },
    { key: "count", label: "Symbols (count)", icon: ICON.count },
    { key: "moasure", label: "Measure with Moasure app", icon: ICON.moasure },
  ],
  measure: [
    { key: "distance", label: "Distance", icon: ICON.distance },
    { key: "straight", label: "Area - Polygon", icon: ICON.areaPoly, measure: true },
    { key: "box", label: "Area - Rectangle", icon: ICON.areaBox, measure: true },
  ],
  annotate: [
    { key: "text", label: "Text", icon: ICON.text },
    { key: "callout", label: "Callout", icon: ICON.callout },
  ],
};
const HINT: Record<Exclude<Tool, "select">, string> = {
  straight: "Tap each corner. Tap the first dot to close the shape, or Done for an open line.",
  pen: "Drag to draw. End where you started to close the shape. With an Apple Pencil, the Pencil draws and a finger moves the map.",
  box: "Drag from one corner to the opposite corner.",
  count: "Tap each spot, then Done.",
  distance: "Tap where the measurement starts, then where it ends.",
  text: "Tap where the text goes.",
  callout: "Tap the thing to point at, then where the text goes.",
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
const baseName = (cat: string) => categoryOf(cat).label.replace(/ \(.*\)$/, "");
const swatch = (cat: string) => (isReference(cat) && cat !== "cutout" ? "#94a3b8" : categoryOf(cat).color);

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
  text: {},
};

/** Panel beside the tool rail on iPad and desktop, bottom sheet on phones. */
function SidePanel({ children, title, sub, onClose, footer }: { children: React.ReactNode; title: string; sub?: React.ReactNode; onClose: () => void; footer?: React.ReactNode }) {
  return (
    <aside className="absolute inset-x-0 bottom-0 z-[1003] flex max-h-[62%] flex-col rounded-t-2xl bg-white shadow-2xl md:inset-y-3 md:left-auto md:right-[6.25rem] md:max-h-none md:w-[400px] md:rounded-2xl">
      <div className="flex items-start gap-2 border-b border-slate-100 px-4 py-3">
        <div className="min-w-0 flex-1"><h2 className="truncate text-base font-bold text-slate-900">{title}</h2>{sub && <p className="mt-0.5 text-xs text-slate-500">{sub}</p>}</div>
        <button onClick={onClose} className="-mr-1 rounded-full p-2 text-slate-500 hover:bg-slate-100" aria-label="Close">✕</button>
      </div>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-3 pb-[calc(1rem+env(safe-area-inset-bottom))]">{children}</div>
      {footer}
    </aside>
  );
}

/** A product's picture: its price book photo, else a swatch the way it shows on the drawing (area fill, line, or pin). */
function ProductThumb({ x }: { x: DrawProduct }) {
  const cat = categoryForProduct(x), c = categoryOf(cat);
  if (x.swatch) return <span className="h-16 w-16 rounded-lg border border-slate-200" style={{ backgroundImage: `url(/settings/price-book/swatch/${x.id}?v=${x.v ?? 0})`, backgroundSize: "cover" }} />;
  // eslint-disable-next-line @next/next/no-img-element
  if (x.photo) return <img src={`/settings/price-book/photo/${x.id}`} alt="" loading="lazy" className="h-16 w-16 rounded-lg object-cover" />;
  const tex = c.kind === "area" ? builtInFill(cat) : null;
  if (tex) return <span className="h-16 w-16 rounded-lg" style={{ backgroundImage: `url(${tex.url})`, backgroundSize: "48px 48px" }} />;
  if (c.kind === "line") return <span className="flex h-16 w-16 items-center justify-center"><span className="block h-1.5 w-14 rounded" style={{ background: `repeating-linear-gradient(90deg, ${c.color} 0 12px, transparent 12px 18px)` }} /></span>;
  if (c.kind === "count") return <span className="flex h-16 w-16 items-center justify-center"><span className="h-7 w-7 rounded-full border-[3px] border-white shadow" style={{ background: c.color }} /></span>;
  return <span className="h-16 w-16 rounded-lg" style={{ background: `linear-gradient(135deg, ${c.color}, ${c.color}cc)` }} />;
}

export function SiteDrawingEditor(p: Props) {
  const router = useRouter();
  const [name, setName] = useState(p.name);
  const [shapes, setShapes] = useState<Shape[]>(p.data.shapes);
  const [satellite, setSatellite] = useState(p.data.satellite !== false);
  const [history, setHistory] = useState<Shape[][]>([]);
  const [future, setFuture] = useState<Shape[][]>([]);
  const [tool, setTool] = useState<Tool>("select");
  const [drawAs, setDrawAs] = useState<DrawAs>({});
  const [menu, setMenu] = useState<Group | null>(null);
  const [pickCount, setPickCount] = useState(false);
  const [drawCat, setDrawCat] = useState<string>("tree");
  const [draft, setDraft] = useState<Pt[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [editPts, setEditPts] = useState(false);
  const [turning, setTurning] = useState(false);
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
  const [psearch, setPsearch] = useState("");
  const [ptab, setPtab] = useState<"all" | "recent">("all");
  const [closedSections, setClosedSections] = useState<string[]>([]);
  const [recent, setRecent] = useState<string[]>([]);
  const [flash, setFlash] = useState<string | null>(null);

  const el = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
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

  useEffect(() => { try { const r = JSON.parse(localStorage.getItem("sd-recent-products") ?? "[]"); if (Array.isArray(r)) setRecent(r.filter((x) => typeof x === "string")); } catch { /* no saved recents */ } }, []);
  useEffect(() => { if (!flash) return; const t = setTimeout(() => setFlash(null), 2500); return () => clearTimeout(t); }, [flash]);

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
    setFuture([]);
    setShapes(next);
    later();
  }, [later]);
  const update = (id: string, patch: Partial<Shape>) => commit(shapes.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  const forgetGone = (next: Shape[]) => { if (selected && !next.some((s) => s.id === selected)) { setSelected(null); setEditPts(false); if (panel === "shape") setPanel("none"); } };
  const undo = () => {
    if (draft.length) { setDraft(draft.slice(0, -1)); return; }
    const prev = history[history.length - 1];
    if (!prev) return;
    setHistory(history.slice(0, -1)); setFuture([shapes, ...future].slice(0, 50)); setShapes(prev); later(); forgetGone(prev);
  };
  const redo = () => {
    const next = future[0];
    if (!next) return;
    setFuture(future.slice(1)); setHistory([...history.slice(-49), shapes]); setShapes(next); later(); forgetGone(next);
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
      mod.control.zoom({ position: "bottomleft" }).addTo(m);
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

  const pick = useCallback((id: string | null, open: Panel = "none") => {
    setSelected(id); setEditPts(false); setTurning(false); setVertex(null); setMenu(null);
    setPanel(open);
  }, []);
  /** A finished shape. A plain outline opens Products so the rep can fill it right away (ArcSite: draw, then fill). */
  const finishShape = useCallback((pts: Pt[], kind: ShapeKind) => {
    if (pts.length < (kind === "area" ? 3 : kind === "line" ? 2 : 1)) return;
    const product = drawAs.productId ? productById.get(drawAs.productId) : undefined;
    let category: string;
    if (drawAs.measure || tool === "distance") category = kind === "area" ? "reference" : "reference_line";
    else if (kind === "count") category = drawAs.category ?? drawCat;
    else if (drawAs.category) category = categoryOf(drawAs.category).kind === kind ? drawAs.category : `${kind === "area" ? "area" : kind}_other`;
    else category = kind === "area" ? "outline" : "line_outline";
    const items: ShapeItem[] = product ? [{ productId: product.id, basis: defaultBasis(kind, product.unit), factor: 1 }]
      : isReference(category) ? [] : (kits[category] ?? []).filter((i) => productById.has(i.productId));
    const base = drawAs.measure || tool === "distance" ? "Measurement" : kind === "area" && isOutline(category) ? "Outline" : kind === "line" && isOutline(category) ? "Line" : baseName(category);
    const same = shapes.filter((s) => s.label.startsWith(base)).length;
    const s: Shape = { id: rid(), kind, category, label: `${base}${same ? ` ${same + 1}` : ""}`, points: pts, items };
    commit([...shapes, s]);
    setDraft([]); setTool("select"); setDrawAs({});
    pick(s.id, isOutline(category) ? "products" : "none");
  }, [drawAs, tool, kits, drawCat, productById, shapes, commit, pick]);
  /** Fills an outline with a type (Turf, Pavers…): it takes that type's default items and name. */
  const filled = (s: Shape, category: string, extra?: ShapeItem): Shape => {
    const named = /^(outline|line|measurement)( \d+)?$/i.test(s.label.trim()) || !s.label.trim() || CATEGORIES.some((k) => s.label.startsWith(baseName(k.key)));
    const same = shapes.filter((x) => x.category === category && x.id !== s.id).length;
    let items = s.items.length || isReference(category) || extra ? s.items : (kits[category] ?? []).filter((i) => productById.has(i.productId));
    if (extra && !items.some((i) => i.productId === extra.productId)) items = [...items, extra];
    return { ...s, category, label: named ? `${baseName(category)}${same ? ` ${same + 1}` : ""}` : s.label, items };
  };
  const fill = (s: Shape, category: string) => commit(shapes.map((x) => (x.id === s.id ? filled(s, category) : x)));

  const addText = (pts: Pt[]) => {
    const s: Shape = { id: rid(), kind: "text", category: "text", label: pts.length > 1 ? "Note" : "Text", points: pts, items: [] };
    commit([...shapes, s]); setDraft([]); setTool("select"); pick(s.id, "shape");
  };
  const onMapTap = useRef<(pt: Pt) => void>(() => {});
  onMapTap.current = (pt) => {
    if (placing) return;
    if (tool === "pen" || tool === "box" || Date.now() - drewAt.current < 500) return; // the tap that ends a Pen/Box stroke
    if (tool === "distance") { if (draft.length) finishShape([draft[0], pt], "line"); else setDraft([pt]); return; }
    if (tool === "text") { addText([pt]); return; }
    if (tool === "callout") { if (draft.length) addText([pt, draft[0]]); else setDraft([pt]); return; }
    if (tool !== "select") { setDraft((d) => [...d, pt]); return; }
    setMenu(null);
    if (selected) pick(null, panel === "shape" || panel === "products" ? "none" : panel);
  };
  const placingRef = useRef(false);
  placingRef.current = !!placing;

  // Draw everything
  useEffect(() => {
    const mod = L.current, g = layer.current, m = map.current;
    if (!mod || !g || !m) return;
    g.clearLayers();
    const drawing = tool !== "select" || !!placing;
    const label = (pt: Pt, html: string, cls = "", onTap?: () => void) => {
      const mk = mod.marker(pt, { interactive: !!onTap && !drawing, keyboard: false, bubblingMouseEvents: false,
        icon: mod.divIcon({ className: "", html: `<div class="sd-label ${cls}">${html}</div>`, iconSize: [0, 0] }) }).addTo(g);
      if (onTap) mk.on("click", onTap);
      return mk;
    };
    const px = (a: Pt) => m.latLngToContainerPoint(a);
    // Every side's length (ArcSite's dimensions). Sides too short to read on screen skip theirs unless the shape is picked.
    const edgeLabels = (pts: Pt[], closed: boolean, all: boolean) => {
      const n = pts.length, edges = closed && n >= 3 ? n : n - 1;
      for (let k = 0; k < edges; k++) {
        const a = pts[k], b = pts[(k + 1) % n], ft = edgeFt(a, b);
        if (ft < 1 || (!all && (ft < 2 || px(a).distanceTo(px(b)) < 70))) continue;
        label([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], `${ft < 10 ? ft.toFixed(1) : Math.round(ft)}'`, all ? "sd-edge sd-edge-on" : "sd-edge");
      }
    };
    const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
    for (const s of shapes) {
      const c = categoryOf(s.category), isSel = s.id === selected, ref = isReference(s.category) && s.category !== "cutout";
      const out = isOutline(s.category);
      const tap = () => { if (tool === "select" && !placing) pick(s.id, panel === "products" || panel === "shape" ? panel : "none"); };
      if (s.kind === "text") {
        if (!s.points.length) continue;
        if (s.points[1]) {
          mod.polyline([s.points[0], s.points[1]], { color: isSel ? "#6d28d9" : "#0f172a", weight: 2.5, interactive: false }).addTo(g);
          const a = px(s.points[0]), b = px(s.points[1]), deg = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
          mod.marker(s.points[1], { interactive: false, icon: mod.divIcon({ className: "", iconSize: [0, 0], html: `<div class="sd-arrow" style="transform:translate(-100%,-50%) rotate(${deg}deg);transform-origin:100% 50%;--c:${isSel ? "#6d28d9" : "#0f172a"}"></div>` }) }).addTo(g);
        }
        label(s.points[0], esc(s.label || "Text").replace(/\n/g, "<br>"), `sd-text ${isSel ? "sd-text-on" : ""}`, tap);
        continue;
      }
      const style = { color: ref ? "#ffffff" : c.color, weight: isSel ? 5 : ref ? (out ? 3.5 : 2.5) : 3, dashArray: ref && !out ? "10 8" : undefined, fillColor: out ? "#ffffff" : c.color,
        fillOpacity: out ? 0.12 : ref ? 0 : s.category === "cutout" ? 0.5 : 0.35, interactive: !drawing, bubblingMouseEvents: false };
      let poly: { setLatLngs: (p: Pt[]) => unknown } | null = null;
      if (s.kind === "area" && s.points.length >= 3) {
        const pg = mod.polygon(s.points, style).on("click", tap).addTo(g);
        poly = pg;
        // Pattern fill (ArcSite-style swatch): the product's drawing swatch, else a built-in turf/paver/rock pattern
        const f = !ref && s.category !== "cutout" ? fillFor(s, productById) : null;
        const path = pg.getElement() as SVGPathElement | undefined, svgEl = path?.ownerSVGElement;
        if (f && path && svgEl) {
          const ns = "http://www.w3.org/2000/svg", id = `sdp-${f.key.replace(/[^a-zA-Z0-9_-]/g, "")}`;
          let defs = svgEl.querySelector("defs");
          if (!defs) { defs = document.createElementNS(ns, "defs"); svgEl.insertBefore(defs, svgEl.firstChild); }
          let pat = defs.querySelector<SVGPatternElement>(`#${id}`);
          if (!pat) {
            pat = document.createElementNS(ns, "pattern"); pat.setAttribute("id", id); pat.setAttribute("patternUnits", "userSpaceOnUse");
            const img = document.createElementNS(ns, "image"); img.setAttribute("href", f.url); img.setAttribute("preserveAspectRatio", "xMidYMid slice");
            pat.appendChild(img); defs.appendChild(pat);
          }
          const size = Math.max(4, f.ft / ftPerPx(s.points[0][0], m.getZoom()));
          pat.setAttribute("width", String(size)); pat.setAttribute("height", String(size));
          const img = pat.firstElementChild!; img.setAttribute("width", String(size)); img.setAttribute("height", String(size));
          path.setAttribute("fill", `url(#${id})`); path.setAttribute("fill-opacity", isSel ? "0.8" : "0.95");
        }
      }
      else if (s.kind === "line" && s.points.length >= 2) {
        if (!ref) mod.polyline(s.points, { color: "#0f172a", weight: (isSel ? 5 : 3) + 4, opacity: 0.45, interactive: false }).addTo(g);
        poly = mod.polyline(s.points, { ...style, weight: isSel ? 7 : 5 }).on("click", tap).addTo(g);
      } else if (s.kind === "count") for (const pt of s.points)
        mod.circleMarker(pt, { radius: isSel ? 11 : 9, color: "#fff", weight: 2.5, fillColor: c.color, fillOpacity: 1, interactive: !drawing, bubblingMouseEvents: false }).on("click", tap).addTo(g);
      const lp = labelPoint(s), m2 = measured.get(s.id);
      // A cutout sits inside its area, so its name only shows while it's tapped (else the two names overlap).
      if (lp && m2 && s.kind !== "count" && (s.category !== "cutout" || isSel)) label(lp, `<b>${esc(s.label || c.label)}</b> ${fmtMeasure(m2.measure, s.kind)}`, isSel ? "sd-sel" : "");
      // A freehand curve has many tiny sides, and a two-point line's name already says its length: those skip side lengths.
      if (s.kind !== "count" && (isSel || !drawing) && s.points.length <= 12 && !(s.kind === "line" && s.points.length === 2)) edgeLabels(s.points, s.kind === "area", isSel);
      // Move handle in the middle of the picked shape (ArcSite's ✥): drag it to move the whole shape.
      if (isSel && !editPts && p.canEdit && lp && tool === "select") {
        const h = mod.marker(lp, { draggable: true, icon: mod.divIcon({ className: "", iconSize: [44, 44], iconAnchor: [22, -14], html: `<div class="sd-move" aria-label="Move">✥</div>` }) }).addTo(g);
        h.on("drag", () => {
          const ll = h.getLatLng(), dLat = ll.lat - lp[0], dLng = ll.lng - lp[1];
          poly?.setLatLngs(s.points.map(([a, b]) => [a + dLat, b + dLng] as Pt));
        });
        h.on("dragend", () => { const ll = h.getLatLng(), dLat = ll.lat - lp[0], dLng = ll.lng - lp[1]; update(s.id, { points: s.points.map(([a, b]) => [a + dLat, b + dLng] as Pt) }); });
      }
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
            mod.marker(mid, { icon: mod.divIcon({ className: "", iconSize: [30, 30], iconAnchor: [15, -6], html: `<div class="sd-mid">+</div>` }) })
              .on("click", () => { const pts = [...s.points]; pts.splice(k + 1, 0, mid); update(s.id, { points: pts }); setVertex(k + 1); }).addTo(g);
          }
        }
      }
    }
    // The shape being drawn
    if (tool !== "select" && draft.length) {
      const c = categoryOf(drawAs.category ?? (tool === "count" ? drawCat : "area_other"));
      const col = drawAs.measure || tool === "distance" || tool === "callout" ? "#ffffff" : drawAs.category || tool === "count" ? c.color : "#7c3aed";
      if (tool === "count") draft.forEach((pt) => mod.circleMarker(pt, { radius: 9, color: "#fff", weight: 2.5, fillColor: c.color, fillOpacity: 1, interactive: false }).addTo(g));
      else {
        mod.polyline(draft, { color: col, weight: 4, interactive: false }).addTo(g);
        if (tool === "straight" && draft.length >= 3) mod.polyline([draft[draft.length - 1], draft[0]], { color: col, weight: 2, dashArray: "6 6", interactive: false }).addTo(g);
        edgeLabels(draft, false, true);
        draft.forEach((pt, k) => {
          const first = k === 0 && tool === "straight" && draft.length >= 3;
          const mk = mod.marker(pt, { interactive: first, icon: mod.divIcon({ className: "", iconSize: [36, 36], iconAnchor: [18, 18],
            html: `<div class="sd-vertex ${first ? "sd-vertex-close" : ""}" style="--c:${col === "#ffffff" ? "#0f172a" : col}"></div>` }) }).addTo(g);
          if (first) mk.on("click", (e) => { mod.DomEvent.stopPropagation(e); finishShape(draft, "area"); });
        });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shapes, selected, editPts, vertex, tool, draft, drawCat, drawAs, measured, ready, placing, finishShape, mapTick, panel]);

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
      const style = { color: drawAs.measure ? "#ffffff" : "#7c3aed", weight: 4, interactive: false };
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
      // Keeps enough points that a freehand curve still looks like a curve (ArcSite draws Freehand Forms smooth).
      let simple = simplify(closed ? [...pts, a] : pts, 1.5);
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
  }, [tool, ready, finishShape, drawAs]);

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
  const startTool = (def: ToolDef) => {
    setMenu(null); setDraft([]);
    if (def.key === "moasure") { fileInput.current?.click(); return; }
    pick(null);
    // Switching between Lines, Freehand and Rectangle keeps the product being drawn.
    setDrawAs(def.measure ? { measure: true } : def.key === "straight" || def.key === "pen" || def.key === "box" ? (drawAs.measure ? {} : drawAs) : {});
    if (def.key === "count") { setPickCount(true); setTool("select"); return; }
    setPickCount(false); setTool(def.key);
  };
  const chooseCategory = (cat: string) => { setDrawCat(cat); setDrawAs({ category: cat }); setTool("count"); setPickCount(false); setDraft([]); };
  const cancelDraw = () => { setTool("select"); setDraft([]); setDrawAs({}); removeAfterMerge.current = null; };
  const removeShape = (id: string) => { commit(shapes.filter((s) => s.id !== id).map((s) => (s.subtractFrom === id ? { ...s, subtractFrom: null } : s))); pick(null); };
  const locate = () => navigator.geolocation?.getCurrentPosition((pos) => map.current?.setView([pos.coords.latitude, pos.coords.longitude], 20), () => setProblem("Couldn't get your location. Check that location is allowed for RyzeOS."), { enableHighAccuracy: true, timeout: 10000 });
  const fitTo = (pts: Pt[]) => { if (pts.length && L.current) map.current?.fitBounds(L.current.latLngBounds(pts), { padding: [70, 70], maxZoom: 21 }); };
  const fitAll = () => fitTo(shapes.flatMap((s) => s.points));
  const duplicate = (s: Shape) => {
    const copy: Shape = { ...s, id: rid(), points: offsetPoints(s.points, 6, -6), label: s.kind === "text" ? s.label : `${s.label} copy`, subtractFrom: s.subtractFrom ?? null, pergolaDesignId: null };
    commit([...shapes, copy]); pick(copy.id);
  };
  const pushRecent = (id: string) => {
    const next = [id, ...recent.filter((x) => x !== id)].slice(0, 16);
    setRecent(next);
    try { localStorage.setItem("sd-recent-products", JSON.stringify(next)); } catch { /* recents just aren't kept */ }
  };
  /** Products: with a shape picked, the product goes on it (an outline is filled with the product's type);
   *  with nothing picked, the product is what gets drawn next. */
  const applyProduct = (x: DrawProduct) => {
    pushRecent(x.id);
    const cat = categoryForProduct(x), kind = categoryOf(cat).kind;
    if (sel && sel.kind !== "text") {
      const item: ShapeItem = { productId: x.id, basis: defaultBasis(sel.kind, x.unit), factor: 1 };
      const typed = isOutline(sel.category) || (isReference(sel.category) && sel.category !== "cutout");
      const next = typed ? filled(sel, kind === sel.kind ? cat : `${sel.kind === "area" ? "area" : sel.kind}_other`, item)
        : sel.items.some((i) => i.productId === x.id) ? sel : { ...sel, items: [...sel.items, item] };
      if (next !== sel) commit(shapes.map((s) => (s.id === sel.id ? next : s)));
      setFlash(`${x.name} is on ${next.label}`);
      return;
    }
    setDrawAs({ category: cat, productId: x.id }); setDraft([]); setPanel("none"); setMenu(null);
    if (kind === "count") { setDrawCat(cat); setTool("count"); } else setTool(tool === "pen" || tool === "box" ? tool : "straight");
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
      setSelected(null); setPanel("import");
    } catch { setProblem("Couldn't read that file."); }
  };
  const addImported = (geoPts: Pt[][], rows: ImportRow[]) => {
    const added: Shape[] = rows.map((r, k) => {
      const kind: ShapeKind = r.closed && geoPts[k].length >= 3 ? "area" : "line";
      const cat = categoryOf(r.category).kind === kind ? r.category : kind === "area" ? "reference" : "reference_line";
      // CAD layer names ("Layer 1") and our "Outline 2" mean nothing to a customer: use what it is instead.
      const label = /^(layer|outline|path)\s*\d+$/i.test(r.name.trim()) || !r.name.trim() ? baseName(cat) : r.name;
      return { id: rid(), kind, category: cat, label, points: geoPts[k], items: isReference(cat) ? [] : (kits[cat] ?? []).filter((i) => productById.has(i.productId)), notes: `From Moasure (${imp?.file ?? "file"})` };
    });
    commit([...shapes, ...added]);
    setImp(null); setPlacing(null); setPanel("list");
    const pts = added.flatMap((s) => s.points);
    if (pts.length) setTimeout(() => fitTo(pts), 50);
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
      const pic = await drawingPicture({ center: view.current.center, zoom: view.current.zoom, shapes, satellite }, name, `${p.customer.name}${p.customer.address ? ` · ${p.customer.address}` : ""} · ${new Date().toLocaleDateString("en-US")}`, p.provider === "google" ? 21 : 19, productById);
      setBusy("Filling in the quote…");
      const r = await makeQuoteFromDrawing(p.id, name, { center: view.current.center, zoom: view.current.zoom, shapes, satellite }, target, pic);
      if (!r.ok) { setProblem(r.error); setBusy(null); return; }
      setSave("saved");
      router.push(`/quotes/${r.quoteId}?option=${r.optionId}`);
    } catch (e) { setProblem((e as Error).message || "Something went wrong. Try again."); setBusy(null); }
  };

  // ───── panels ─────
  const closeShapePanel = () => setPanel("none");
  const shapePanel = sel && (() => {
    if (sel.kind === "text") return (
      <SidePanel title={sel.points[1] ? "Callout" : "Text"} onClose={closeShapePanel}>
        <label className="block text-xs font-medium text-slate-500">What it says
          <textarea autoFocus rows={3} value={sel.label} disabled={!p.canEdit} onFocus={(e) => { if (/^(Text|Note)$/.test(sel.label)) e.target.select(); }}
            onChange={(e) => setShapes(shapes.map((s) => (s.id === sel.id ? { ...s, label: e.target.value } : s)))} onBlur={() => commit(shapes)} className={`mt-1 ${field}`} /></label>
        <p className="text-xs text-slate-500">Shows on the drawing and its picture on the quote. Drag ✥ to move it.</p>
      </SidePanel>);
    const m = measured.get(sel.id)!, c = categoryOf(sel.category), ref = isReference(sel.category);
    const foot = sel.category === "pergola" && sel.kind === "area" ? footprintFt(sel.points) : null;
    const q = search.trim().toLowerCase();
    const words = c.words;
    const found = p.products.filter((x) => !sel.items.some((i) => i.productId === x.id) && (!q || `${x.name} ${x.sku ?? ""} ${x.section ?? ""}`.toLowerCase().includes(q)))
      .map((x) => ({ x, rank: words.some((w) => `${x.name} ${x.section ?? ""}`.toLowerCase().includes(w)) ? 0 : 1 }))
      .sort((a, b) => a.rank - b.rank || a.x.name.localeCompare(b.x.name)).slice(0, q ? 40 : 12).map((r) => r.x);
    return (
      <SidePanel title={sel.label || c.label} sub="Attributes" onClose={closeShapePanel}>
        <div className="grid grid-cols-[auto_1fr] items-center gap-3">
          <span className="h-9 w-9 rounded-lg border border-slate-200" style={{ background: swatch(sel.category) }} />
          <select value={sel.category} disabled={!p.canEdit} onChange={(e) => fill(sel, e.target.value)} className={field} aria-label="What it is">
            {CATEGORIES.filter((k) => k.kind === sel.kind).map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}
          </select>
        </div>
        <label className="block text-xs font-medium text-slate-500">Name
          <input value={sel.label} disabled={!p.canEdit} onChange={(e) => setShapes(shapes.map((s) => (s.id === sel.id ? { ...s, label: e.target.value } : s)))} onBlur={() => commit(shapes)} className={`mt-1 ${field}`} /></label>

        <div className="rounded-xl bg-slate-50 p-3">
          <p className="text-2xl font-bold tabular-nums text-slate-900">{fmtMeasure(m.measure, sel.kind)}{sel.kind === "count" && <span className="text-base font-medium text-slate-500"> {sel.points.length === 1 ? "spot" : "spots"}</span>}</p>
          <p className="mt-0.5 text-sm text-slate-500">
            {sel.override != null ? `Your number. The map measures ${fmtMeasure(m.mapped, sel.kind)}.` : sel.kind === "count" ? "Points (bottom bar) moves the spots." : "Measured on the map."}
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
            <p className="mt-0.5 text-violet-800">{sel.pergolaDesignId ? "A 3D design is linked to this pergola." : "Design it in 3D from the quote once this drawing is quoted."}</p>
          </div>)}

        {isOutline(sel.category) && p.canEdit && (
          <div>
            <h3 className="mb-1 text-sm font-bold text-slate-900">{sel.kind === "area" ? "Fill this shape with" : "This line is"}</h3>
            <p className="mb-2 text-xs text-slate-500">Or pick an exact product in <button onClick={() => setPanel("products")} className="font-semibold text-violet-700">Products</button>.</p>
            <div className="grid grid-cols-2 gap-2">{CATEGORIES.filter((k) => k.kind === sel.kind && !isOutline(k.key)).map((k) => (
              <button key={k.key} onClick={() => fill(sel, k.key)} className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-3 text-left text-sm font-medium text-slate-800 hover:border-violet-400 active:bg-violet-50">
                <span className="h-4 w-4 shrink-0 rounded" style={{ background: swatch(k.key) }} />{k.label}</button>))}</div>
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
        {p.canEdit && sel.kind === "count" && <button onClick={() => { setDrawCat(sel.category); setDrawAs({ category: sel.category }); setTool("count"); setDraft([]); setPanel("none"); removeAfterMerge.current = sel.id; }} className={`${btn} border border-slate-300 text-slate-800`}>＋ Add spots</button>}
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
      setDraft([]); setTool("select"); setDrawAs({}); pick(into);
      return;
    }
    finishShape(draft, "count");
  };

  // Products: the price book by section, like ArcSite's product library
  const productsPanel = (() => {
    const q = psearch.trim().toLowerCase();
    const pool = ptab === "recent" ? recent.map((id) => productById.get(id)).filter((x): x is DrawProduct => !!x) : p.products;
    const list = pool.filter((x) => !q || `${x.name} ${x.sku ?? ""} ${x.section ?? ""}`.toLowerCase().includes(q));
    const groups = new Map<string, DrawProduct[]>();
    if (ptab === "recent") groups.set("Recently used", list);
    else for (const x of list) { const k = x.section?.trim() || "Other"; groups.set(k, [...(groups.get(k) ?? []), x]); }
    const ordered = [...groups].sort((a, b) => (a[0] === "Other" ? 1 : b[0] === "Other" ? -1 : a[0].localeCompare(b[0])));
    const onShape = sel && sel.kind !== "text" ? sel : null;
    const sub = onShape ? (isOutline(onShape.category) ? <>Tap a product to fill <b className="text-slate-700">{onShape.label}</b>.</> : <>Tap a product to add it to <b className="text-slate-700">{onShape.label}</b>.</>)
      : "Tap a product, then draw it on the map.";
    return (
      <SidePanel title="Products" sub={sub} onClose={() => setPanel("none")} footer={
        <div className="grid grid-cols-2 border-t border-slate-100 pb-[env(safe-area-inset-bottom)]">
          {(["recent", "all"] as const).map((t) => <button key={t} onClick={() => setPtab(t)} className={`py-2.5 text-xs font-semibold ${ptab === t ? "text-violet-700" : "text-slate-400"}`}>
            {t === "recent" ? "🕘 Recents" : "🏷 All Products"}</button>)}
        </div>}>
        <input value={psearch} onChange={(e) => setPsearch(e.target.value)} placeholder="Search" type="search" className={field} aria-label="Search products" />
        {flash && <p className="rounded-xl bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-800" aria-live="polite">✓ {flash}</p>}
        {!list.length && <p className="text-sm text-slate-500">{ptab === "recent" && !q ? "Products you use show up here." : "No match in the price book."}</p>}
        {ordered.map(([sec, xs]) => {
          const shut = closedSections.includes(sec) && !q;
          return (
            <section key={sec} className="-mx-4">
              <button onClick={() => setClosedSections(shut ? closedSections.filter((x) => x !== sec) : [...closedSections, sec])}
                className="flex w-full items-center bg-slate-100 px-4 py-2 text-left text-xs font-semibold text-slate-600">
                <span className="flex-1">{sec} ({xs.length})</span><span className={`transition ${shut ? "-rotate-90" : ""}`}>⌄</span></button>
              {!shut && <div className="grid grid-cols-3 gap-x-1 gap-y-3 px-2 py-3">{xs.map((x) => (
                <button key={x.id} onClick={() => applyProduct(x)} disabled={!p.canEdit} title={`${x.name} · $${x.price.toFixed(2)}/${UNIT_LABEL[x.unit] ?? x.unit}`}
                  className={`flex flex-col items-center gap-1.5 rounded-xl px-1 py-2 text-center hover:bg-slate-50 active:bg-violet-50 ${drawAs.productId === x.id ? "bg-violet-50 ring-2 ring-violet-500" : ""}`}>
                  <ProductThumb x={x} />
                  <span className="line-clamp-2 text-xs leading-tight text-slate-800">{x.name}</span>
                </button>))}</div>}
            </section>);
        })}
      </SidePanel>);
  })();

  const listPanel = (
    <SidePanel title={`Shapes (${shapes.length})`} onClose={() => setPanel("none")}>
      {shapes.length ? <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200">{shapes.map((s) => {
        const c = categoryOf(s.category), m = measured.get(s.id)!;
        return <li key={s.id}><button onClick={() => { pick(s.id, "shape"); fitTo(s.points); }} className="flex w-full items-center gap-3 px-3 py-3 text-left hover:bg-slate-50">
          <span className="h-5 w-5 shrink-0 rounded" style={{ background: swatch(s.category) }} />
          <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-slate-900">{s.label || c.label}</span>
            <span className="block truncate text-xs text-slate-500">{c.label}{!isReference(s.category) && ` · ${s.items.length ? `${s.items.length} item${s.items.length > 1 ? "s" : ""}` : "no items yet"}`}</span></span>
          <span className="shrink-0 text-sm font-medium tabular-nums text-slate-700">{fmtMeasure(m.measure, s.kind)}</span></button></li>;
      })}</ul> : <p className="text-sm text-slate-500">Nothing drawn yet. Use Draw or Products on the right, or Draw › Measure with Moasure app.</p>}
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
      </> : <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">Nothing to quote yet. Tap a shape and add products to it.</p>}
      {shapes.some((x) => isOutline(x.category)) && <p className="rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-600">{shapes.filter((x) => isOutline(x.category)).length} outline(s) aren&apos;t filled yet, so they&apos;re only on the drawing. Tap one, then Products.</p>}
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
    <SidePanel title="Measure with Moasure app" sub={imp.file} onClose={() => { setImp(null); setPanel("none"); }}>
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
            return fmtMeasure(measureAll([{ id: "x", kind, category: "x", label: "", points: pts, items: [] }]).get("x")!.measure, kind);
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

  // ───── tool rail (right side on iPad, along the bottom on phones) ─────
  const activeDef = (() => {
    if (tool === "select") return null;
    const g = (Object.keys(MENUS) as Group[]).find((k) => MENUS[k].some((d) => d.key === tool && !!d.measure === !!drawAs.measure));
    const d = g ? MENUS[g].find((x) => x.key === tool && !!x.measure === !!drawAs.measure) : null;
    return g && d ? { group: g, def: d } : null;
  })();
  const product = drawAs.productId ? productById.get(drawAs.productId) : null;
  const modeName = activeDef ? `${GROUP_NAME[activeDef.group]} - ${activeDef.def.label}` : "";
  const railBtn = (key: string, label: string, icon: string, on: boolean, onClick: () => void) => (
    <button key={key} onClick={onClick} aria-label={label} aria-pressed={on}
      className={`flex h-[3.6rem] w-[3.9rem] shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl text-[10.5px] font-medium leading-tight md:h-[4.25rem] md:w-[4.75rem] ${on ? "bg-orange-600 text-white" : "text-slate-600 hover:bg-slate-100"}`}>
      {svg(icon)}<span>{label}</span></button>);
  const openGroup = (g: Group) => { setMenu(menu === g ? null : g); setPanel(panel === "products" ? "none" : panel); };
  const rail = p.canEdit && !placing && (
    <nav className="absolute inset-x-0 bottom-0 z-[1002] flex gap-0.5 overflow-x-auto border-t border-slate-200 bg-white px-1 pb-[calc(0.25rem+env(safe-area-inset-bottom))] pt-1 md:inset-x-auto md:bottom-0 md:right-0 md:top-0 md:w-[5.75rem] md:flex-col md:items-center md:overflow-y-auto md:border-l md:border-t-0 md:px-0 md:py-2"
      aria-label="Drawing tools">
      {railBtn("products", "Products", ICON.products, panel === "products", () => { setMenu(null); setPanel(panel === "products" ? "none" : "products"); })}
      {railBtn("select", "Select", ICON.select, tool === "select" && !menu && panel !== "products", () => { cancelDraw(); setMenu(null); setPickCount(false); })}
      {(Object.keys(MENUS) as Group[]).map((g) => railBtn(g, GROUP_NAME[g], ICON[g], menu === g || activeDef?.group === g, () => openGroup(g)))}
      {railBtn("edit", "Edit", ICON.edit, editPts, () => { setMenu(null); if (sel && sel.kind !== "text") { setEditPts(!editPts); setVertex(null); } else setProblem("Tap a shape first, then Edit to move its points."); })}
    </nav>);
  const flyout = menu && (
    <div className="absolute inset-x-2 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-[1003] rounded-2xl bg-white/97 p-2 shadow-2xl md:inset-x-auto md:bottom-auto md:right-[6.25rem] md:top-3 md:w-auto md:min-w-[17rem] md:bg-white/95"
      role="menu" aria-label={GROUP_NAME[menu]}>
      {MENUS[menu].map((d) => {
        const on = activeDef?.def === d;
        return (
          <button key={d.label} role="menuitem" onClick={() => startTool(d)} className="flex w-full items-center justify-end gap-3 rounded-xl py-1.5 pl-4 pr-1.5 text-right text-[15px] text-slate-700 hover:bg-slate-50">
            <span>{d.label}</span>
            <span className={`flex h-11 w-11 items-center justify-center rounded-full ${on ? "border-2 border-orange-600 text-orange-600" : "text-slate-600"}`}>{svg(d.icon)}</span>
          </button>);
      })}
    </div>);

  // Live side length and angle while drawing with Continuous Lines (ArcSite shows both next to the line)
  const lastSide = draft.length >= 2 && (tool === "straight" || tool === "distance") ? (() => {
    const a = draft[draft.length - 2], b = draft[draft.length - 1], ft = edgeFt(a, b);
    return `Last side ${ft < 10 ? ft.toFixed(1) : Math.round(ft)}' at ${angleDeg(a, b)}°.`;
  })() : "";
  const barAction = (key: string, label: string, icon: string, onClick: () => void, cls = "text-slate-700") => (
    <button key={key} onClick={onClick} className={`flex min-w-[4.1rem] shrink-0 flex-col items-center gap-0.5 rounded-xl px-1.5 py-1.5 text-[11px] font-medium hover:bg-slate-100 ${cls}`}>{svg(icon, "h-6 w-6")}<span className="whitespace-nowrap">{label}</span></button>);
  const bottomSpot = "absolute left-1/2 z-[1001] -translate-x-1/2 bottom-[calc(4.6rem+env(safe-area-inset-bottom))] md:bottom-[calc(0.75rem+env(safe-area-inset-bottom))] md:-ml-[2.9rem]";

  return (
    <div className="fixed inset-0 z-[55] flex flex-col bg-slate-900" data-testid="site-drawing">
      <style>{`
        .sd-label{transform:translate(-50%,-50%);white-space:nowrap;width:max-content;background:rgba(255,255,255,.93);color:#0f172a;font:500 12px system-ui,sans-serif;padding:3px 8px;border-radius:999px;box-shadow:0 1px 3px rgba(0,0,0,.3);pointer-events:none}
        .sd-label b{font-weight:700;margin-right:3px}
        .sd-label.sd-sel{background:#6d28d9;color:#fff}
        .sd-label.sd-edge{background:rgba(15,23,42,.72);color:#fff;font-weight:600;font-size:11px;padding:1px 6px}
        .sd-label.sd-edge-on{background:#2563eb;font-size:12px;padding:2px 7px}
        .sd-label.sd-text{pointer-events:auto;cursor:pointer;border-radius:8px;font:600 15px system-ui,sans-serif;padding:5px 10px;white-space:nowrap;line-height:1.25}
        .sd-label.sd-text-on{outline:3px solid #6d28d9}
        .sd-arrow{width:0;height:0;border-top:8px solid transparent;border-bottom:8px solid transparent;border-left:16px solid var(--c)}
        .sd-move{width:44px;height:44px;margin-left:0;display:flex;align-items:center;justify-content:center;border-radius:50%;background:#fff;color:#ea580c;font:700 22px system-ui;box-shadow:0 1px 6px rgba(0,0,0,.45);cursor:grab}
        .sd-vertex{width:36px;height:36px;display:flex;align-items:center;justify-content:center}
        .sd-vertex::after{content:"";width:16px;height:16px;border-radius:50%;background:#fff;border:3px solid var(--c);box-shadow:0 1px 4px rgba(0,0,0,.5)}
        .sd-vertex-on::after{width:22px;height:22px;background:var(--c);border-color:#fff}
        .sd-vertex-close::after{width:24px;height:24px;background:var(--c);border-color:#fff;animation:sdpulse 1.2s infinite}
        @keyframes sdpulse{50%{transform:scale(1.2)}}
        .sd-mid{width:30px;height:30px;display:flex;align-items:center;justify-content:center;color:#0f172a;font:700 16px system-ui}
        .sd-mid::before{content:"";position:absolute;width:20px;height:20px;border-radius:50%;background:rgba(255,255,255,.85);box-shadow:0 1px 3px rgba(0,0,0,.4);z-index:-1}
        .leaflet-container{background:#1e293b;font:inherit}
        .sd-plain .leaflet-container{background-color:#fbfaf7;background-image:linear-gradient(#f3d9cf 1px,transparent 1px),linear-gradient(90deg,#f3d9cf 1px,transparent 1px),linear-gradient(#ece9e2 1px,transparent 1px),linear-gradient(90deg,#ece9e2 1px,transparent 1px);background-size:80px 80px,80px 80px,16px 16px,16px 16px}
        .sd-plain .sd-label.sd-edge{background:#475569}
        @media (max-width:767px){.sd-map .leaflet-bottom.leaflet-left{display:none}.sd-map .leaflet-bottom.leaflet-right{bottom:4.4rem}}
      `}</style>
      {/* Top bar */}
      <header className="flex items-center gap-1.5 bg-white px-2 pb-2 pt-[calc(0.5rem+env(safe-area-inset-top))] shadow-sm sm:gap-2 sm:px-3">
        <Link href={`/customers/${p.customer.id}#drawings`} onClick={() => { if (save !== "saved") void flush(); }} className="rounded-xl px-2.5 py-2 text-sm font-semibold text-violet-700 hover:bg-violet-50" aria-label={`Back to ${p.customer.name}`}>‹<span className="hidden sm:inline"> {p.customer.name}</span></Link>
        {p.canEdit && <button onClick={undo} disabled={!history.length && !draft.length} className="rounded-xl p-2 text-violet-700 hover:bg-violet-50 disabled:text-slate-300" aria-label="Undo">{svg(ICON.undo)}</button>}
        {p.canEdit && <button onClick={redo} disabled={!future.length} className="rounded-xl p-2 text-violet-700 hover:bg-violet-50 disabled:text-slate-300" aria-label="Redo">{svg(ICON.redo)}</button>}
        <input value={name} disabled={!p.canEdit} onChange={(e) => { setName(e.target.value); later(); }} aria-label="Drawing name"
          className="min-w-0 flex-1 rounded-lg border border-transparent px-2 py-1.5 text-center text-base font-bold text-slate-900 hover:border-slate-200 focus:border-violet-400 focus:outline-none" />
        <span className="hidden text-xs text-slate-500 lg:inline" aria-live="polite">{save === "saved" ? "Saved" : save === "error" ? <span className="text-red-600">Not saved, retrying…</span> : "Saving…"}</span>
        <button onClick={() => setPanel(panel === "list" ? "none" : "list")} aria-label="Shapes" className={`${btn} border border-slate-300 text-slate-800`}>☰<span className="hidden sm:inline"> Shapes</span></button>
        <button onClick={() => { setPanel(panel === "quote" ? "none" : "quote"); pick(null, panel === "quote" ? "none" : "quote"); }} aria-label="Quote" className={`${btn} bg-violet-700 text-white`}>$<span className="hidden sm:inline"> Quote</span>{lines.length > 0 && <span className="ml-0.5 tabular-nums">{usd(total)}</span>}</button>
      </header>

      <div className={`sd-map relative min-h-0 flex-1 ${satellite ? "" : "sd-plain"}`}>
        <div ref={el} className="absolute inset-0 z-0 md:right-[5.75rem]" data-testid="drawing-map" />
        <input ref={fileInput} type="file" accept=".dxf,.csv,.kml,.txt,text/csv,application/dxf,application/vnd.google-earth.kml+xml" className="hidden" onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ""; }} data-testid="moasure-file" />

        {rail}
        {flyout}

        {/* Map view: satellite or plain grid, where I am, show everything (top left, like ArcSite's Layer button) */}
        {!placing && <div className="absolute left-3 top-3 z-[999] flex flex-col gap-2">
          <button onClick={() => { setSatellite(!satellite); later(); }} className="rounded-xl bg-white/95 px-3 py-2 text-xs font-semibold text-slate-800 shadow-lg">{satellite ? "🛰 Satellite" : "▦ Plain grid"}</button>
          {tool === "select" && <>
            <button onClick={locate} className="rounded-xl bg-white/95 px-3 py-2 text-xs font-semibold text-slate-800 shadow-lg" aria-label="Where I am">◎ Me</button>
            {shapes.length > 0 && <button onClick={fitAll} className="rounded-xl bg-white/95 px-3 py-2 text-xs font-semibold text-slate-800 shadow-lg">⤢ All</button>}
          </>}
        </div>}

        {/* The tool in use, at the top (ArcSite: "Draw - Freehand Forms ⌄") */}
        {activeDef && (
          <button onClick={() => setMenu(menu ? null : activeDef.group)} className="absolute left-1/2 top-3 z-[1001] flex max-w-[calc(100%-9rem)] -translate-x-1/2 items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-slate-900 shadow-lg md:-ml-[2.9rem]">
            <span className="truncate">{product ? `${product.name}: ` : drawAs.category && tool === "count" ? `${baseName(drawAs.category)}: ` : ""}{modeName}</span><span aria-hidden>⌄</span></button>)}

        {/* Picking what the count is */}
        {pickCount && (
          <div className="absolute inset-x-3 top-3 z-[1003] mx-auto max-w-lg rounded-2xl bg-white p-4 shadow-2xl md:right-[6.25rem]">
            <div className="mb-3 flex items-center"><h2 className="flex-1 text-base font-bold text-slate-900">Symbols: what are you counting?</h2>
              <button onClick={() => setPickCount(false)} className="rounded-full p-2 text-slate-500 hover:bg-slate-100" aria-label="Close">✕</button></div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{CATEGORIES.filter((c) => c.kind === "count").map((c) => (
              <button key={c.key} onClick={() => chooseCategory(c.key)} className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-3 text-left text-sm font-medium text-slate-800 hover:border-violet-400 active:bg-violet-50">
                <span className="h-4 w-4 shrink-0 rounded-full" style={{ background: c.color }} />{c.label}</button>))}</div>
            <p className="mt-3 text-xs text-slate-500">Or pick the exact light, tree or fire pit in Products.</p>
          </div>)}

        {/* Drawing in progress: the hint and Close / Close shape / Done along the bottom (ArcSite's bottom bar) */}
        {tool !== "select" && (
          <div className={`${bottomSpot} w-[min(36rem,calc(100%-1.5rem))] rounded-2xl bg-white p-2 shadow-2xl md:w-[min(36rem,calc(100%-8.5rem))]`}>
            <p className="px-2 pb-2 pt-1 text-xs text-slate-600">{HINT[tool]} {lastSide}{draft.length > 0 && tool !== "distance" && tool !== "callout" && ` ${draft.length} point${draft.length > 1 ? "s" : ""}.`}</p>
            <div className="flex items-center gap-1.5">
              <button onClick={cancelDraw} className={`${btn} border border-slate-200 text-slate-700`}>✕ Close</button>
              {(tool === "straight" || tool === "count") && <button onClick={() => setDraft(draft.slice(0, -1))} disabled={!draft.length} className={`${btn} border border-slate-200 text-slate-700`} aria-label="Undo point">↶</button>}
              <span className="flex-1" />
              {tool === "straight" && <button onClick={() => finishShape(draft, "area")} disabled={draft.length < 3} className={`${btn} border border-slate-200 text-slate-800`}>Close shape</button>}
              {tool === "straight" && <button onClick={() => finishShape(draft, "line")} disabled={draft.length < 2} className={`${btn} bg-orange-600 text-white`}>Done</button>}
              {tool === "count" && <button onClick={finishCount} disabled={!draft.length} className={`${btn} bg-orange-600 text-white`}>Done</button>}
            </div>
          </div>)}

        {/* A shape is picked: ArcSite's bottom bar */}
        {sel && tool === "select" && !placing && p.canEdit && (
          <div className={`${bottomSpot} flex max-w-[calc(100%-1rem)] items-stretch gap-1.5 md:max-w-[calc(100%-7rem)] ${panel !== "none" ? "max-md:hidden md:left-3 md:ml-0 md:max-w-[calc(100%-33.5rem)] md:translate-x-0" : ""}`}>
            {turning && sel.kind !== "text" && (
              <div className="absolute bottom-full left-1/2 mb-2 flex -translate-x-1/2 items-center gap-1 rounded-xl bg-white p-1 shadow-xl">
                {[-15, -1, 1, 15].map((d) => <button key={d} onClick={() => update(sel.id, { points: rotatePoints(sel.points, d) })} className="rounded-lg px-3 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-100 active:bg-violet-50" aria-label={`Turn ${d} degrees`}>{d < 0 ? "↺" : "↻"} {Math.abs(d)}°</button>)}
              </div>)}
            <div className="flex shrink-0 rounded-2xl bg-white p-1 shadow-2xl">{barAction("deselect", "Deselect", ICON.deselect, () => pick(null), "text-slate-500")}</div>
            <div className="flex min-w-0 items-stretch overflow-x-auto rounded-2xl bg-white p-1 shadow-2xl">
              {barAction("move", "Move", ICON.move, () => setFlash("Drag ✥ on the shape to move it."))}
              {sel.kind !== "text" && barAction("rotate", "Rotate", ICON.rotate, () => setTurning(!turning), turning ? "text-orange-600" : "text-slate-700")}
              {barAction("duplicate", "Duplicate", ICON.duplicate, () => duplicate(sel))}
              {sel.kind !== "text" && sel.kind !== "count" && barAction("mirror", "Mirror", ICON.mirror, () => update(sel.id, { points: mirrorPoints(sel.points) }))}
              {barAction("fit", "Zoom to Fit", ICON.fit, () => fitTo(sel.points))}
              {sel.kind !== "text" && barAction("points", "Points", ICON.points, () => { setEditPts(!editPts); setVertex(null); }, editPts ? "text-orange-600" : "text-slate-700")}
              {sel.kind !== "text" && barAction("products", "Products", ICON.products, () => setPanel("products"), panel === "products" ? "text-orange-600" : "text-slate-700")}
              {barAction("attributes", "Attributes", ICON.attributes, () => setPanel(panel === "shape" ? "none" : "shape"), panel === "shape" ? "text-orange-600" : "text-slate-700")}
              <details className="confirm-pop flex">
                <summary className="flex min-w-[4.1rem] cursor-pointer list-none flex-col items-center gap-0.5 rounded-xl px-1.5 py-1.5 text-[11px] font-medium text-red-600 hover:bg-red-50">{svg(ICON.trash)}<span>Delete</span></summary>
                <div className="confirm-pop-panel rounded-2xl border border-slate-200 bg-white p-5 text-sm shadow-xl">
                  <p className="font-medium text-slate-900">Delete {sel.label || categoryOf(sel.category).label}?</p>
                  <p className="mt-1 text-slate-500">You can bring it back with Undo.</p>
                  <button onClick={() => removeShape(sel.id)} className={`${btn} mt-3 w-full bg-red-600 text-white`}>Yes, delete it</button>
                </div>
              </details>
            </div>
          </div>)}
        {flash && panel !== "products" && <div className="absolute left-1/2 top-16 z-[1002] -translate-x-1/2 rounded-xl bg-slate-900/90 px-4 py-2 text-sm text-white shadow-xl md:-ml-[2.9rem]" aria-live="polite">{flash}</div>}

        {/* Removing a point */}
        {editPts && sel && vertex != null && sel.points.length > (sel.kind === "area" ? 3 : sel.kind === "line" ? 2 : 1) && (
          <div className="absolute left-1/2 top-3 z-[1001] -translate-x-1/2 md:-ml-[2.9rem]">
            <button onClick={() => { update(sel.id, { points: sel.points.filter((_, j) => j !== vertex) }); setVertex(null); }} className={`${btn} bg-red-600 text-white shadow-xl`}>Remove point</button>
          </div>)}
        {editPts && sel && vertex == null && <p className="absolute left-1/2 top-3 z-[1001] -translate-x-1/2 rounded-xl bg-slate-900/90 px-3 py-2 text-xs text-white shadow-xl md:-ml-[2.9rem]">Drag a dot to move it. Tap ＋ to add one. Tap a dot to remove it.</p>}

        {/* Lining up a Moasure outline */}
        {placing && (
          <div className="absolute inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-[1003] mx-auto max-w-xl rounded-2xl bg-white p-4 shadow-2xl">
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
        {panel === "products" && productsPanel}
        {panel === "list" && listPanel}
        {panel === "quote" && quotePanel}
        {panel === "import" && importPanel}

        {problem && (
          <div className="absolute inset-x-3 top-16 z-[1004] mx-auto max-w-md rounded-xl bg-red-600 px-4 py-3 text-sm text-white shadow-xl">
            {problem} <button onClick={() => setProblem(null)} className="ml-2 font-semibold underline">OK</button></div>)}
        {!p.canEdit && <p className="absolute bottom-3 left-3 z-[1000] rounded-xl bg-white/95 px-3 py-2 text-xs text-slate-600 shadow">View only</p>}
      </div>
    </div>
  );
}
