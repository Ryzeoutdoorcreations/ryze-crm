"use client";
/**
 * The site drawing screen (RyzeOS's own ArcSite). Rebuilt from David's ArcSite screen recordings (2026-12-03) to work
 * the way ArcSite does on the iPad:
 *  - a blank grid in feet with rulers along the top and left (the satellite view can go underneath instead)
 *  - Continuous Lines, Wall and Rectangle snap to whole feet and to straight/45° lines, show the side being drawn as a
 *    blue dimension, line up with other corners, and show green distances to the nearest lines. A magnifier shows what's
 *    under your finger or Pencil.
 *  - tap any dimension to type the exact length on a number pad
 *  - Fill (Pick Internal Point): tap inside any closed area made by the lines, even overlapping ones, to fill just that area
 *  - tap a shape to pick it: a dashed box with handles to move it (green distances to the nearest lines while it moves),
 *    stretch it from a corner, turn it, copy it, push a side in or out, drag its corners; a bar along the bottom with
 *    Deselect, Move, Rotate, Duplicate, Mirror, Zoom to Fit, Products, Attributes, Add Dimensions, Delete
 *  - Multi-Select (box), Symbols (trees, lights… sized in feet), Text, Callout, Measure, Products by section
 * One finger draws; two fingers move and zoom. Once an Apple Pencil touches the screen, the Pencil draws and one finger
 * moves the drawing. Shapes are saved as lat/lng (so the satellite view and Moasure imports line up) and saved by
 * themselves a moment after every change. "Quote" fills in a RyzeOS quote.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CATEGORIES, categoryOf, categoryForProduct, fmtMeasure, footprintFt, isOutline, isReference, itemQty, measureAll, symbolFt,
  UNIT_OF, type Basis, type DrawingData, type Pt, type Shape, type ShapeItem, type ShapeKind } from "@/lib/site-drawing";
import { parseMoasure, placeFlat, UNIT_FT, type Imported, type Unit } from "@/lib/moasure-import";
import { saveDrawing, makeQuoteFromDrawing, saveKit, copyDrawing, deleteDrawing } from "@/app/(app)/drawings/actions";
import { drawingPicture } from "./picture";
import { builtInFill, fillFor } from "./textures";
import { add, alignNudge, bbox, centroid, dist, edgeNormal, fmtFt, makeFrame, polyArea, pushEdge, raysToLines, regionAt,
  rotateAround, setEdgeLength, simplifyLoop, simplifyPath, snapPoint, sub, type Seg, type XY } from "./geometry";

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
type Tool = "select" | "multi" | "lines" | "pen" | "rect" | "wall" | "symbol" | "fill" | "distance" | "text" | "callout";
type Group = "draw" | "fill" | "measure" | "annotate" | "multi" | "product";
type Panel = "none" | "shape" | "list" | "quote" | "import" | "products";
/** What the next drawn shape becomes: a price book product's type (ArcSite: pick the product, then draw it), or a measurement. */
type DrawAs = { category?: string; productId?: string; measure?: boolean };
type ImportRow = { name: string; closed: boolean; include: boolean; category: string; flat?: [number, number][]; geo?: Pt[] };
type Dim = { a: XY; b: XY; text: string; color: string; off: number; h?: string };
type Live = { preview?: Record<string, XY[]>; size?: Record<string, number>; guides?: Seg[]; dims?: Dim[]; loupe?: XY | null; hover?: XY | null;
  box?: [XY, XY]; pen?: XY[]; rect?: [XY, XY]; moveLine?: [XY, XY]; note?: string };
type Gesture =
  | { k: "pan"; sx: number; sy: number; cx: number; cy: number; moved: boolean; sid: string | null }
  | { k: "pinch"; d0: number; m0: XY; s0: number; w0: XY }
  | { k: "seg"; down: XY; moved: boolean; started: boolean }
  | { k: "pen"; pts: XY[] }
  | { k: "rect"; a: XY }
  | { k: "box"; a: XY; sid: string | null; down: XY }
  | { k: "move"; start: XY; ids: string[]; down: XY; moved: boolean; sid: string | null }
  | { k: "vertex"; id: string; i: number }
  | { k: "edge"; id: string; e: number; start: XY }
  | { k: "rot"; c: XY; a0: number; ids: string[] }
  | { k: "scale"; ids: string[]; anchor: XY; corner: XY }
  | { k: "tap"; h: string; down: XY; moved: boolean };
type Keypad = { title: string; value: number; apply: (ft: number) => void };

const UNIT_LABEL: Record<string, string> = { EACH: "each", SQFT: "sq ft", LINFT: "lin ft", HOUR: "hr" };
const svg = (d: string, cls = "h-6 w-6") => <svg viewBox="0 0 24 24" className={cls} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>;
const ICON = {
  products: "M20.6 13.4l-7.2 7.2a2 2 0 01-2.8 0L3 13V3h10l7.6 7.6a2 2 0 010 2.8zM7.5 7.5h.01",
  multi: "M4 4h3M10 4h4M17 4h3v3M20 10v4M4 10v4M4 17v3h3M10 20h4M13 13l7 3-3 1-1 3z",
  draw: "M12 2l3 7v11H9V9zM9 9h6M12 2v4",
  wall: "M3 5h18v14H3zM3 9.7h18M3 14.3h18M8 5v4.7M15 5v4.7M11.5 9.7v4.6M6 14.3V19M17 14.3V19",
  fill: "M4 4h16v16H4zM4 9l5-5M4 14l10-10M4 19l15-15M9 20l11-11M14 20l6-6",
  measure: "M3 17h18v4H3zM7 17v-3M11 17v-5M15 17v-3M19 17v-5M11 3v9",
  annotate: "M4 4h16v16H4zM8 8h8M12 8v9",
  lines: "M4 6h6v8h10M4 6h.01M20 14h.01",
  pen: "M2 14c2-6 4-6 6 0s4 6 6 0 4-6 6 0",
  rect: "M4 6h16v12H4z",
  symbol: "M12 3a9 9 0 100 18 9 9 0 000-18zM12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6L5.6 18.4",
  moasure: "M5 4h11a3 3 0 013 3v9l-3 4H5zM9 9v3M12 9v5M15 9v3",
  distance: "M3 12h18M3 8v8M21 8v8M7 10l-4 2 4 2M17 10l4 2-4 2",
  areaPoly: "M4 18l2-12 9-2 5 9-7 7zM9 11h6",
  areaBox: "M4 5h16v14H4zM8 9h8M8 13h5",
  pick: "M4 4h16v16H4zM12 9v6M9 12h6",
  text: "M5 5h14M12 5v14M9 19h6",
  callout: "M12 4h8v6h-8zM16 10l-8 8M8 18l1-4M8 18l4-1",
  deselect: "M4 4h16v16H4zM9 9l6 6M15 9l-6 6",
  move: "M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3",
  rotate: "M20 11a8 8 0 10-2.3 5.7M20 4v7h-7",
  duplicate: "M8 8h12v12H8zM4 16V4h12",
  mirror: "M12 3v18M9 6L3 18h6zM15 6l6 12h-6z",
  fit: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5M9 9h6v6H9z",
  dims: "M3 8h18M3 5v6M21 5v6M3 15h8v5H3zM14 15h7v5h-7z",
  attributes: "M4 6h16M4 12h16M4 18h10",
  trash: "M4 7h16M10 11v6M14 11v6M5 7l1 13h12l1-13M9 7V4h6v3",
  undo: "M9 14L4 9l5-5M4 9h11a5 5 0 010 10h-3",
  redo: "M15 14l5-5-5-5M20 9H9a5 5 0 000 10h3",
  layers: "M12 3l9 5-9 5-9-5zM3 13l9 5 9-5",
};
type ToolDef = { key: Tool | "moasure"; label: string; icon: string; measure?: boolean };
const MENUS: Record<Exclude<Group, "product">, ToolDef[]> = {
  draw: [
    { key: "lines", label: "Continuous Lines", icon: ICON.lines },
    { key: "pen", label: "Freehand Forms", icon: ICON.pen },
    { key: "rect", label: "Rectangle", icon: ICON.rect },
    { key: "symbol", label: "Symbols", icon: ICON.symbol },
    { key: "moasure", label: "Measure with Moasure app", icon: ICON.moasure },
  ],
  fill: [{ key: "fill", label: "Pick Internal Point", icon: ICON.pick }],
  measure: [
    { key: "distance", label: "Distance", icon: ICON.distance },
    { key: "lines", label: "Area - Polygon", icon: ICON.areaPoly, measure: true },
    { key: "rect", label: "Area - Rectangle", icon: ICON.areaBox, measure: true },
    { key: "fill", label: "Area - Pick Internal Point", icon: ICON.pick, measure: true },
  ],
  annotate: [
    { key: "text", label: "Text", icon: ICON.text },
    { key: "callout", label: "Callout", icon: ICON.callout },
  ],
  multi: [{ key: "multi", label: "Box Select", icon: ICON.multi }],
};
const GROUP_NAME: Record<Group, string> = { draw: "Draw", fill: "Fill Area", measure: "Measure", annotate: "Annotate", multi: "Multi-Select", product: "Products" };
/** The ways to draw a product, by what it is (ArcSite's product menu). */
const PRODUCT_TOOLS: Record<ShapeKind, ToolDef[]> = {
  area: [
    { key: "fill", label: "Fill Area - Pick Internal Point", icon: ICON.pick },
    { key: "rect", label: "Draw Area - Rectangle", icon: ICON.areaBox },
    { key: "lines", label: "Draw Area - Polygon", icon: ICON.areaPoly },
    { key: "pen", label: "Draw Area - Freehand", icon: ICON.pen },
  ],
  line: [
    { key: "lines", label: "Draw Continuous Lines", icon: ICON.lines },
    { key: "pen", label: "Draw Freehand", icon: ICON.pen },
  ],
  count: [{ key: "symbol", label: "Place Symbols", icon: ICON.symbol }],
  text: [],
};
const HINT: Record<Exclude<Tool, "select">, string> = {
  multi: "Drag a box around what you want to pick. Tap a shape to add it or take it out.",
  lines: "Drag or tap from corner to corner. Lines snap to whole feet and straight angles. End on the first corner to close it.",
  wall: "Drag or tap from corner to corner to draw walls.",
  pen: "Draw with your finger or Pencil. End where you started to close the shape.",
  rect: "Drag from one corner to the opposite corner.",
  symbol: "Tap to place each one.",
  fill: "Tap inside any closed area to fill it.",
  distance: "Drag (or tap twice) from where the measurement starts to where it ends.",
  text: "Tap where the text goes.",
  callout: "Tap the thing to point at, then where the text goes.",
};
const rid = () => Math.random().toString(36).slice(2, 10);
const usd = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const btn = "inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 py-2.5 text-sm font-semibold active:scale-[.98] disabled:opacity-40";
const field = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base sm:text-sm outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-200";
const baseName = (cat: string) => categoryOf(cat).label.replace(/ \(.*\)$/, "");
const swatch = (cat: string) => (isReference(cat) && cat !== "cutout" ? "#94a3b8" : categoryOf(cat).color);
const ftPerPxAt = (lat: number, zoom: number) => (156543.03392 * Math.cos((lat * Math.PI) / 180)) / 2 ** zoom * 3.280839895;
const pathD = (pts: XY[], closed: boolean) => pts.length ? `M${pts.map((p) => `${p[0]},${p[1]}`).join("L")}${closed ? "Z" : ""}` : "";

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
    <aside className="absolute inset-x-0 bottom-0 z-[1003] flex max-h-[62%] flex-col rounded-t-2xl bg-white shadow-2xl md:inset-y-3 md:left-auto md:right-[6.25rem] md:max-h-none md:w-[380px] md:rounded-2xl">
      <div className="flex items-start gap-2 border-b border-slate-100 px-4 py-3">
        <div className="min-w-0 flex-1"><h2 className="truncate text-base font-bold text-slate-900">{title}</h2>{sub && <p className="mt-0.5 text-xs text-slate-500">{sub}</p>}</div>
        <button onClick={onClose} className="-mr-1 rounded-full p-2 text-slate-500 hover:bg-slate-100" aria-label="Close">✕</button>
      </div>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-3 pb-[calc(1rem+env(safe-area-inset-bottom))]">{children}</div>
      {footer}
    </aside>
  );
}

/** A product's picture: its drawing swatch, its price book photo, else how it shows on the drawing. */
function ProductThumb({ x }: { x: DrawProduct }) {
  const cat = categoryForProduct(x), c = categoryOf(cat);
  if (x.swatch) return <span className="h-16 w-16 rounded-lg border border-slate-200" style={{ backgroundImage: `url(/settings/price-book/swatch/${x.id}?v=${x.v ?? 0})`, backgroundSize: "cover" }} />;
  // eslint-disable-next-line @next/next/no-img-element
  if (x.photo) return <img src={`/settings/price-book/photo/${x.id}`} alt="" loading="lazy" className="h-16 w-16 rounded-lg object-cover" />;
  const tex = c.kind === "area" ? builtInFill(cat) : null;
  if (tex) return <span className="h-16 w-16 rounded-lg" style={{ backgroundImage: `url(${tex.url})`, backgroundSize: "48px 48px" }} />;
  if (c.kind === "line") return <span className="flex h-16 w-16 items-center justify-center"><span className="block h-1.5 w-14 rounded" style={{ background: `repeating-linear-gradient(90deg, ${c.color} 0 12px, transparent 12px 18px)` }} /></span>;
  if (c.kind === "count") return <span className="flex h-16 w-16 items-center justify-center text-slate-500">{svg(ICON.symbol, "h-10 w-10")}</span>;
  return <span className="h-16 w-16 rounded-lg" style={{ background: `linear-gradient(135deg, ${c.color}, ${c.color}cc)` }} />;
}

/** ArcSite's number pad for an exact length: feet, then inches. The current number is picked, so typing replaces it. */
function LengthPad({ pad, onClose }: { pad: Keypad; onClose: () => void }) {
  const inches = Math.round(pad.value * 12);
  const [ft, setFt] = useState(String(Math.floor(inches / 12)));
  const [inch, setInch] = useState(String(inches % 12));
  const [on, setOn] = useState<"ft" | "in">("ft");
  const [fresh, setFresh] = useState(true);
  const val = on === "ft" ? ft : inch, set = on === "ft" ? setFt : setInch;
  const press = (k: string) => {
    if (k === "del") { set(fresh ? "" : val.slice(0, -1)); setFresh(false); return; }
    if (k === "tab") { setOn(on === "ft" ? "in" : "ft"); setFresh(true); return; }
    if (k === "." && (on === "in" || val.includes("."))) return;
    const next = (fresh ? "" : val) + k;
    if (next.replace(".", "").length > 5) return;
    set(next); setFresh(false);
  };
  const done = () => { const v = (Number(ft) || 0) + (Number(inch) || 0) / 12; if (v > 0) pad.apply(v); onClose(); };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (/^[0-9.]$/.test(e.key)) press(e.key); else if (e.key === "Backspace") press("del"); else if (e.key === "Tab") { e.preventDefault(); press("tab"); }
      else if (e.key === "Enter") done(); else if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  const k = "flex h-14 items-center justify-center bg-white text-2xl text-slate-900 active:bg-slate-200";
  return (
    <div className="absolute left-1/2 top-[12%] z-[1006] w-[min(22rem,calc(100%-1.5rem))] -translate-x-1/2 overflow-hidden rounded-2xl bg-slate-700 shadow-2xl md:-ml-[2.9rem]" role="dialog" aria-label={pad.title} data-testid="length-pad">
      <div className="flex items-center px-4 pt-2 text-xs text-slate-300"><span className="flex-1">{pad.title}</span><button onClick={onClose} className="-mr-2 p-2 text-slate-300" aria-label="Cancel">✕</button></div>
      <div className="flex items-end gap-3 px-4 pb-3 text-white">
        <button onClick={() => { setOn("ft"); setFresh(true); }} className={`flex-1 rounded-lg py-1 text-right text-4xl tabular-nums ${on === "ft" ? "bg-slate-600" : ""}`}><span className={on === "ft" && fresh ? "rounded bg-blue-500/60 px-1" : ""}>{ft || "0"}</span><span className="text-2xl text-slate-300">&apos;</span></button>
        <button onClick={() => { setOn("in"); setFresh(true); }} className={`w-28 rounded-lg py-1 text-right text-4xl tabular-nums ${on === "in" ? "bg-slate-600" : ""}`}><span className={on === "in" && fresh ? "rounded bg-blue-500/60 px-1" : ""}>{inch || "0"}</span><span className="text-2xl text-slate-300">&quot;</span></button>
      </div>
      <div className="grid grid-cols-4 gap-px bg-slate-300">
        {["7", "8", "9"].map((d) => <button key={d} onClick={() => press(d)} className={k}>{d}</button>)}
        <button onClick={() => press("del")} className={`${k} text-red-500`} aria-label="Delete">⌫</button>
        {["4", "5", "6"].map((d) => <button key={d} onClick={() => press(d)} className={k}>{d}</button>)}
        <button onClick={() => press("tab")} className={`${k} text-xl`} aria-label="Feet / inches">{on === "ft" ? "in →" : "← ft"}</button>
        {["1", "2", "3"].map((d) => <button key={d} onClick={() => press(d)} className={k}>{d}</button>)}
        <button onClick={done} className="row-span-2 flex items-center justify-center bg-green-500 text-3xl text-white active:bg-green-600" aria-label="Done">✓</button>
        <button onClick={() => press("0")} className={`${k} col-span-2`}>0</button>
        <button onClick={() => press(".")} className={k}>.</button>
      </div>
    </div>
  );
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
  const [symbolCat, setSymbolCat] = useState<string>("tree");
  const [draft, setDraft] = useState<XY[]>([]);
  const [selIds, setSelIds] = useState<string[]>([]);
  const [turning, setTurning] = useState(false);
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
  const [pad, setPad] = useState<Keypad | null>(null);
  const [live, setLive] = useState<Live>({});
  const [zoomNote, setZoomNote] = useState(false);
  const symbolShape = useRef<string | null>(null);

  // ───── the canvas: feet around a fixed origin, a view (centre in feet, pixels per foot) and the screen size ─────
  const origin = useRef<Pt>(p.data.origin ?? p.data.center).current;
  const frame = useMemo(() => makeFrame(origin), [origin]);
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [view, setView] = useState(() => {
    const [cx, cy] = makeFrame(origin).toFt(p.data.center);
    const s = p.data.satellite !== false ? 1 / ftPerPxAt(p.data.center[0], p.data.zoom) : 8;
    return { cx, cy, s: Math.min(200, Math.max(0.3, s)) };
  });
  const viewRef = useRef(view); viewRef.current = view;
  const latest = useRef({ name, shapes, satellite }); latest.current = { name, shapes, satellite };
  const fileInput = useRef<HTMLInputElement>(null);

  const measured = useMemo(() => measureAll(shapes), [shapes]);
  const productById = useMemo(() => new Map(p.products.map((x) => [x.id, x])), [p.products]);
  const ftOf = useMemo(() => new Map(shapes.map((s) => [s.id, s.points.map(frame.toFt)])), [shapes, frame]);
  const sel = selIds.length === 1 ? shapes.find((s) => s.id === selIds[0]) ?? null : null;
  const selected = useMemo(() => shapes.filter((s) => selIds.includes(s.id)), [shapes, selIds]);
  const ptsOf = useCallback((id: string) => live.preview?.[id] ?? ftOf.get(id) ?? [], [live.preview, ftOf]);

  useEffect(() => { try { const r = JSON.parse(localStorage.getItem("sd-recent-products") ?? "[]"); if (Array.isArray(r)) setRecent(r.filter((x) => typeof x === "string")); } catch { /* no saved recents */ } }, []);
  useEffect(() => { if (!flash) return; const t = setTimeout(() => setFlash(null), 2600); return () => clearTimeout(t); }, [flash]);
  useEffect(() => { if (!zoomNote) return; const t = setTimeout(() => setZoomNote(false), 1100); return () => clearTimeout(t); }, [zoomNote, view.s]);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  const toS = useCallback((q: XY): XY => [(q[0] - view.cx) * view.s + size.w / 2, (q[1] - view.cy) * view.s + size.h / 2], [view, size]);
  const toW = useCallback((x: number, y: number): XY => { const v = viewRef.current; return [(x - size.w / 2) / v.s + v.cx, (y - size.h / 2) / v.s + v.cy]; }, [size]);
  /** Feet to round lengths to: whole feet, half feet when zoomed right in. */
  const step = view.s >= 28 ? 0.5 : view.s >= 4 ? 1 : view.s >= 1.5 ? 5 : 10;

  // ───── saving ─────
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flush = useCallback(async () => {
    if (!p.canEdit) return;
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    setSave("saving");
    const { name: n, shapes: s, satellite: sat } = latest.current, v = viewRef.current;
    const center = frame.toLL([v.cx, v.cy]);
    const zoom = Math.log2((156543.03392 * Math.cos((center[0] * Math.PI) / 180) * 3.280839895) * v.s);
    try { await saveDrawing(p.id, n, { center, zoom, shapes: s, satellite: sat, origin }); setSave("saved"); }
    catch { setSave("error"); }
  }, [p.id, p.canEdit, frame, origin]);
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
  const setPts = (map: Record<string, XY[]>, extra?: Record<string, Partial<Shape>>) =>
    commit(shapes.map((s) => (map[s.id] || extra?.[s.id] ? { ...s, ...(map[s.id] ? { points: map[s.id].map(frame.toLL) } : {}), ...(extra?.[s.id] ?? {}) } : s)));
  const forgetGone = (next: Shape[]) => setSelIds((ids) => ids.filter((id) => next.some((s) => s.id === id)));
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

  const pick = useCallback((ids: string[], open: Panel = "none") => { setSelIds(ids); setTurning(false); setMenu(null); setPanel(open); }, []);
  const fitTo = useCallback((pts: XY[]) => {
    if (!pts.length || !size.w) return;
    const b = bbox(pts), w = Math.max(b.x1 - b.x0, 4), h = Math.max(b.y1 - b.y0, 4);
    const s = Math.min(60, Math.max(0.3, Math.min((size.w - 140) / w, (size.h - 170) / h)));
    setView({ cx: (b.x0 + b.x1) / 2, cy: (b.y0 + b.y1) / 2, s }); later();
  }, [size, later]);
  const allPts = useCallback(() => shapes.flatMap((s) => ftOf.get(s.id) ?? []), [shapes, ftOf]);
  const fitAll = () => fitTo(allPts());
  const didFit = useRef(false);
  useEffect(() => { if (!didFit.current && size.w && shapes.length) { didFit.current = true; fitTo(allPts()); } else if (size.w) didFit.current = true; }, [size.w, shapes.length, fitTo, allPts]);

  // ───── what snaps to what ─────
  /** Every side of every shape (not notes, symbols or dimensions), for snapping, guides and Fill. */
  const segsExcept = useCallback((skip: string[] = []): Seg[] => {
    const out: Seg[] = [];
    for (const s of shapes) {
      if (skip.includes(s.id) || s.kind === "text" || s.kind === "count" || s.category === "dimension") continue;
      const pts = ftOf.get(s.id) ?? [];
      for (let i = 0; i + 1 < pts.length; i++) out.push([pts[i], pts[i + 1]]);
      if (s.kind === "area" && pts.length > 2) out.push([pts[pts.length - 1], pts[0]]);
    }
    return out;
  }, [shapes, ftOf]);
  const cornersExcept = useCallback((skip: string[] = []) => shapes.flatMap((s) => (skip.includes(s.id) || s.kind === "text" || (ftOf.get(s.id)?.length ?? 0) > 60 ? [] : ftOf.get(s.id) ?? [])), [shapes, ftOf]);

  /** The nearest line straight across and straight up/down from a point, as green dimensions. */
  const greenGuides = useCallback((from: XY[], segs: Seg[]): Dim[] => {
    const out: Dim[] = [];
    let bestH: { a: XY; b: XY; d: number } | null = null, bestV: { a: XY; b: XY; d: number } | null = null;
    for (const f of from) for (const r of raysToLines(f, segs, 40)) {
      if ((r.dir === "L" || r.dir === "R") && (!bestH || r.d < bestH.d)) bestH = { a: f, b: r.to, d: r.d };
      if ((r.dir === "U" || r.dir === "D") && (!bestV || r.d < bestV.d)) bestV = { a: f, b: r.to, d: r.d };
    }
    for (const g of [bestH, bestV]) if (g && g.d >= 0.5) out.push({ a: g.a, b: g.b, text: fmtFt(g.d), color: "#16a34a", off: 0 });
    return out;
  }, []);

  // ───── finishing shapes ─────
  const finishShape = useCallback((ptsFt: XY[], kind: ShapeKind, opts: { wall?: boolean; dimension?: boolean } = {}) => {
    if (ptsFt.length < (kind === "area" ? 3 : kind === "line" ? 2 : 1)) return null;
    const pts = ptsFt.map(frame.toLL);
    const product = drawAs.productId ? productById.get(drawAs.productId) : undefined;
    let category: string;
    if (opts.wall) category = "structure";
    else if (opts.dimension) category = "dimension";
    else if (drawAs.measure) category = kind === "area" ? "reference" : "reference_line";
    else if (kind === "count") category = drawAs.category ?? symbolCat;
    else if (drawAs.category) category = categoryOf(drawAs.category).kind === kind ? drawAs.category : `${kind === "area" ? "area" : kind}_other`;
    else category = kind === "area" ? "outline" : "line_outline";
    const items: ShapeItem[] = product ? [{ productId: product.id, basis: defaultBasis(kind, product.unit), factor: 1 }]
      : isReference(category) ? [] : (kits[category] ?? []).filter((i) => productById.has(i.productId));
    const base = opts.wall ? "Wall" : opts.dimension ? "Dimension" : drawAs.measure ? "Measurement" : product ? product.name
      : kind === "area" && isOutline(category) ? "Outline" : kind === "line" && isOutline(category) ? "Line" : baseName(category);
    const same = shapes.filter((s) => s.label.startsWith(base)).length;
    const s: Shape = { id: rid(), kind, category, label: `${base}${same ? ` ${same + 1}` : ""}`, points: pts, items };
    commit([...shapes, s]);
    return s;
  }, [drawAs, kits, symbolCat, productById, shapes, commit, frame]);
  /** Fills an outline with a type (Turf, Pavers…): it takes that type's default items and name. */
  const filled = (s: Shape, category: string, extra?: ShapeItem): Shape => {
    const named = /^(outline|line|measurement)( \d+)?$/i.test(s.label.trim()) || !s.label.trim() || CATEGORIES.some((k) => s.label.startsWith(baseName(k.key)));
    const same = shapes.filter((x) => x.category === category && x.id !== s.id).length;
    let items = s.items.length || isReference(category) || extra ? s.items : (kits[category] ?? []).filter((i) => productById.has(i.productId));
    if (extra && !items.some((i) => i.productId === extra.productId)) items = [...items, extra];
    const pname = extra ? productById.get(extra.productId)?.name : null;
    return { ...s, category, label: named ? `${pname ?? baseName(category)}${same && !pname ? ` ${same + 1}` : ""}` : s.label, items };
  };
  const fill = (s: Shape, category: string) => commit(shapes.map((x) => (x.id === s.id ? filled(s, category) : x)));
  /** A product goes on a shape: an outline is filled with the product's type, a filled shape gets it as another item. */
  const productOnShape = (s: Shape, x: DrawProduct): Shape => {
    const cat = categoryForProduct(x), kind = categoryOf(cat).kind;
    const item: ShapeItem = { productId: x.id, basis: defaultBasis(s.kind, x.unit), factor: 1 };
    const typed = isOutline(s.category) || (isReference(s.category) && s.category !== "cutout" && s.category !== "structure" && s.category !== "dimension");
    return typed ? filled(s, kind === s.kind ? cat : `${s.kind === "area" ? "area" : s.kind}_other`, item)
      : s.items.some((i) => i.productId === x.id) ? s : { ...s, items: [...s.items, item] };
  };
  const afterDraw = (s: Shape | null, keepTool = false) => {
    setDraft([]); setLive({});
    if (!s) return;
    if (!keepTool) { setTool("select"); setDrawAs({}); }
    pick([s.id], isOutline(s.category) ? "products" : panel === "products" ? "products" : "none");
  };
  const addText = (pts: XY[]) => {
    const s: Shape = { id: rid(), kind: "text", category: "text", label: pts.length > 1 ? "Note" : "Text", points: pts.map(frame.toLL), items: [] };
    commit([...shapes, s]); setDraft([]); setTool("select"); pick([s.id], "shape");
  };
  /** Fill - Pick Internal Point: the closed area around the tap becomes a shape (or fills the shape that already is it). */
  const fillAt = (w: XY) => {
    const region = regionAt(w, segsExcept());
    if (!region) { setFlash("That spot isn't inside a closed shape. Close the outline first, or tap inside it."); return; }
    const ra = polyArea(region), rc = centroid(region);
    const same = shapes.find((s) => s.kind === "area" && (ftOf.get(s.id)?.length ?? 0) >= 3 && Math.abs(polyArea(ftOf.get(s.id)!) - ra) < Math.max(0.5, ra * 0.01) && dist(centroid(ftOf.get(s.id)!), rc) < 0.5);
    const product = drawAs.productId ? productById.get(drawAs.productId) : undefined;
    if (same) {
      const next = product ? productOnShape(same, product) : drawAs.measure ? same : same;
      if (next !== same) commit(shapes.map((s) => (s.id === same.id ? next : s)));
      // with a product picked, keep filling (ArcSite): nothing gets picked, so the next product tap picks the next product
      if (product) setFlash(`${product.name} fills ${Math.round(ra).toLocaleString()} sq ft`);
      else pick([same.id], isOutline(same.category) ? "products" : panel === "products" ? "products" : "none");
      return;
    }
    const s = finishShape(region, "area");
    if (s && product) setFlash(`${product.name} fills ${Math.round(ra).toLocaleString()} sq ft`);
    else if (s) pick([s.id], isOutline(s.category) ? "products" : panel === "products" ? "products" : "none");
  };
  const placeSymbol = (w: XY) => {
    const into = symbolShape.current ? shapes.find((s) => s.id === symbolShape.current) : null;
    if (into) { update(into.id, { points: [...into.points, frame.toLL(w)] }); return; }
    const s = finishShape([w], "count");
    if (s) { symbolShape.current = s.id; setSelIds([]); }
  };

  // ───── pointer handling: one finger/Pencil/mouse draws or drags, two fingers move and zoom ─────
  const pointers = useRef(new Map<number, { x: number; y: number; type: string }>());
  const g = useRef<Gesture | null>(null);
  const penSeen = useRef(false);
  const spaceDown = useRef(false);
  const localXY = (e: { clientX: number; clientY: number }): XY => { const r = box.current!.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const tolFt = 14 / view.s;
  const loupeFor = (e: { pointerType: string }, sp: XY) => (e.pointerType === "mouse" ? null : sp);

  const snapDraw = (raw: XY, last: XY | null) => {
    const own = draft.length >= 3 ? [draft[0]] : [];
    return snapPoint(raw, { last, pts: [...cornersExcept(), ...own, ...draft.slice(0, -1)], segs: segsExcept(), tolFt, step });
  };
  /** Live picture of the segment being drawn: blue dimension, green guides, the magnifier. */
  const segLive = (hover: XY, sp: XY | null, guides: Seg[]) => {
    const last = draft[draft.length - 1];
    const dims: Dim[] = last && dist(last, hover) > 0.05 ? [{ a: last, b: hover, text: fmtFt(dist(last, hover)), color: "#2563eb", off: 22 }] : [];
    setLive({ hover, guides, loupe: sp, dims: [...dims, ...greenGuides([hover], segsExcept())] });
  };

  const onDown = (e: React.PointerEvent) => {
    if (!box.current || placingRef.current) return;
    const sp = localXY(e);
    pointers.current.set(e.pointerId, { x: sp[0], y: sp[1], type: e.pointerType });
    if (e.pointerType === "pen") penSeen.current = true;
    try { box.current.setPointerCapture(e.pointerId); } catch { /* still works */ }
    setMenu(null);
    if (pointers.current.size === 2) {
      // second finger: whatever the first finger started becomes a pinch (an unfinished drag is dropped)
      if (g.current?.k === "pen" || g.current?.k === "rect" || g.current?.k === "box") setLive({});
      if (g.current && ["move", "vertex", "edge", "rot", "scale"].includes(g.current.k)) setLive({});
      const [a, b] = [...pointers.current.values()];
      const m0: XY = [(a.x + b.x) / 2, (a.y + b.y) / 2];
      g.current = { k: "pinch", d0: Math.hypot(b.x - a.x, b.y - a.y) || 1, m0, s0: viewRef.current.s, w0: toW(m0[0], m0[1]) };
      return;
    }
    if (pointers.current.size > 2) return;
    const w = toW(sp[0], sp[1]);
    const el = e.target as Element;
    const h = el.closest("[data-h]")?.getAttribute("data-h") ?? null;
    const sid = el.closest("[data-sid]")?.getAttribute("data-sid") ?? null;
    const fingerPans = (penSeen.current && e.pointerType === "touch") || (e.pointerType === "mouse" && (e.button === 1 || e.button === 2 || spaceDown.current));
    if (fingerPans || !p.canEdit) { g.current = { k: "pan", sx: sp[0], sy: sp[1], cx: view.cx, cy: view.cy, moved: false, sid: null }; return; }
    if (h && (tool === "select" || tool === "multi" || ((tool === "lines" || tool === "wall") && h === "dd"))) {
      if (h.startsWith("v:") && sel) { g.current = { k: "vertex", id: sel.id, i: Number(h.slice(2)) }; return; }
      if (h.startsWith("e:") && sel) { g.current = { k: "edge", id: sel.id, e: Number(h.slice(2)), start: w }; return; }
      if (h === "move") { g.current = { k: "move", start: w, ids: selIds, down: sp, moved: false, sid: null }; return; }
      if (h === "rot") { const c = groupCenter(); g.current = { k: "rot", c, a0: Math.atan2(w[1] - c[1], w[0] - c[0]), ids: selIds }; return; }
      if (h.startsWith("sc:")) {
        const b = groupBox(), [cx, cy] = h.slice(3).split(",").map(Number);
        g.current = { k: "scale", ids: selIds, anchor: [cx ? b.x0 : b.x1, cy ? b.y0 : b.y1], corner: [cx ? b.x1 : b.x0, cy ? b.y1 : b.y0] };
        return;
      }
      g.current = { k: "tap", h, down: sp, moved: false };
      return;
    }
    switch (tool) {
      case "select":
        if (sid && selIds.includes(sid)) g.current = { k: "move", start: w, ids: selIds, down: sp, moved: false, sid };
        else g.current = { k: "pan", sx: sp[0], sy: sp[1], cx: view.cx, cy: view.cy, moved: false, sid };
        return;
      case "multi": g.current = { k: "box", a: w, sid, down: sp }; return;
      case "lines": case "wall": case "distance": {
        const last = draft[draft.length - 1] ?? null;
        if (!last) { const s0 = snapDraw(w, null); setDraft([s0.p]); setLive({ hover: s0.p, loupe: loupeFor(e, sp), guides: s0.guides }); g.current = { k: "seg", down: sp, moved: false, started: true }; return; }
        const s1 = snapDraw(w, last); segLive(s1.p, loupeFor(e, sp), s1.guides);
        g.current = { k: "seg", down: sp, moved: false, started: false };
        return;
      }
      case "pen": g.current = { k: "pen", pts: [w] }; setLive({ pen: [w], loupe: loupeFor(e, sp) }); return;
      case "rect": { const a = snapPoint(w, { pts: cornersExcept(), segs: segsExcept(), tolFt, step }).p; g.current = { k: "rect", a }; setLive({ rect: [a, a], loupe: loupeFor(e, sp) }); return; }
      default: g.current = { k: "tap", h: `tool:${tool}`, down: sp, moved: false };
    }
  };

  const onMove = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId)) {
      // hover with a mouse while drawing lines: show where the next corner lands
      if (e.pointerType === "mouse" && (tool === "lines" || tool === "wall" || tool === "distance") && draft.length && box.current) {
        const sp = localXY(e), s1 = snapDraw(toW(sp[0], sp[1]), draft[draft.length - 1]); segLive(s1.p, null, s1.guides);
      }
      return;
    }
    const sp = localXY(e);
    pointers.current.set(e.pointerId, { x: sp[0], y: sp[1], type: e.pointerType });
    const G = g.current;
    if (!G) return;
    const w = toW(sp[0], sp[1]);
    switch (G.k) {
      case "pinch": {
        const [a, b] = [...pointers.current.values()];
        if (!a || !b) return;
        const m: XY = [(a.x + b.x) / 2, (a.y + b.y) / 2], d = Math.hypot(b.x - a.x, b.y - a.y);
        const s = Math.min(200, Math.max(0.3, G.s0 * (d / G.d0)));
        setView({ s, cx: G.w0[0] - (m[0] - size.w / 2) / s, cy: G.w0[1] - (m[1] - size.h / 2) / s }); setZoomNote(true);
        return;
      }
      case "pan": {
        const dx = sp[0] - G.sx, dy = sp[1] - G.sy;
        if (!G.moved && Math.hypot(dx, dy) < 6) return;
        G.moved = true;
        setView((v) => ({ ...v, cx: G.cx - dx / v.s, cy: G.cy - dy / v.s }));
        return;
      }
      case "seg": {
        if (Math.hypot(sp[0] - G.down[0], sp[1] - G.down[1]) > 8) G.moved = true;
        const last = G.started ? draft[0] : draft[draft.length - 1];
        if (!last) return;
        const s1 = snapDraw(w, last);
        segLive(s1.p, loupeFor(e, sp), s1.guides);
        return;
      }
      case "pen": {
        const last = G.pts[G.pts.length - 1];
        if (dist(last, w) * view.s < 2) return;
        G.pts.push(w); setLive({ pen: [...G.pts], loupe: loupeFor(e, sp) });
        return;
      }
      case "rect": {
        const raw = w, dx = raw[0] - G.a[0], dy = raw[1] - G.a[1];
        const b: XY = [G.a[0] + Math.round(dx / step) * step, G.a[1] + Math.round(dy / step) * step];
        const x0 = Math.min(G.a[0], b[0]), x1 = Math.max(G.a[0], b[0]), y0 = Math.min(G.a[1], b[1]), y1 = Math.max(G.a[1], b[1]);
        const dims: Dim[] = x1 - x0 > 0 && y1 - y0 > 0 ? [{ a: [x0, y0], b: [x1, y0], text: fmtFt(x1 - x0), color: "#2563eb", off: -22 }, { a: [x0, y1], b: [x0, y0], text: fmtFt(y1 - y0), color: "#2563eb", off: -22 }] : [];
        setLive({ rect: [G.a, b], dims: [...dims, ...greenGuides([[x0, (y0 + y1) / 2], [(x0 + x1) / 2, y0]], segsExcept())], loupe: loupeFor(e, sp),
          note: x1 - x0 > 0 && y1 - y0 > 0 ? `${Math.round((x1 - x0) * (y1 - y0)).toLocaleString()} sq ft` : undefined });
        return;
      }
      case "box": setLive({ box: [G.a, w] }); return;
      case "tap": if (Math.hypot(sp[0] - G.down[0], sp[1] - G.down[1]) > 8) G.moved = true; return;
      case "move": {
        if (!G.moved && Math.hypot(sp[0] - G.down[0], sp[1] - G.down[1]) < 6) return;
        G.moved = true;
        let d = sub(w, G.start);
        const orig = G.ids.flatMap((id) => ftOf.get(id) ?? []);
        if (!orig.length) return;
        const b0 = bbox(orig), skip = G.ids, others = cornersExcept(skip);
        const keyPts = (dx: number, dy: number): XY[] => [[b0.x0 + dx, b0.y0 + dy], [b0.x1 + dx, b0.y1 + dy], [b0.x0 + dx, b0.y1 + dy], [b0.x1 + dx, b0.y0 + dy], [(b0.x0 + b0.x1) / 2 + dx, (b0.y0 + b0.y1) / 2 + dy]];
        const nudge = alignNudge(keyPts(d[0], d[1]), others, 10 / view.s);
        d = [nudge.dx ? d[0] + nudge.dx : Math.round((b0.x0 + d[0]) / step) * step - b0.x0, nudge.dy ? d[1] + nudge.dy : Math.round((b0.y0 + d[1]) / step) * step - b0.y0];
        const preview: Record<string, XY[]> = {};
        for (const id of G.ids) preview[id] = (ftOf.get(id) ?? []).map((q) => add(q, d));
        const c0: XY = [(b0.x0 + b0.x1) / 2, (b0.y0 + b0.y1) / 2], c1 = add(c0, d);
        const segs = segsExcept(skip), nb = { x0: b0.x0 + d[0], x1: b0.x1 + d[0], y0: b0.y0 + d[1], y1: b0.y1 + d[1] };
        const edgesMid: XY[] = [[nb.x0, (nb.y0 + nb.y1) / 2], [nb.x1, (nb.y0 + nb.y1) / 2], [(nb.x0 + nb.x1) / 2, nb.y0], [(nb.x0 + nb.x1) / 2, nb.y1]];
        const dims = [...greenGuides(edgesMid, segs)];
        if (dist(c0, c1) > 0.5) dims.push({ a: c0, b: c1, text: fmtFt(dist(c0, c1)), color: "#dc2626", off: 0 });
        setLive({ preview, dims, guides: nudge.guides, moveLine: [c0, c1], loupe: loupeFor(e, sp) });
        return;
      }
      case "vertex": {
        const pts = ftOf.get(G.id) ?? [], s = shapes.find((x) => x.id === G.id);
        if (!s) return;
        const closed = s.kind === "area", n = pts.length;
        const prev = G.i > 0 ? pts[G.i - 1] : closed ? pts[n - 1] : n > 1 ? pts[1] : null;
        const others = [...cornersExcept([G.id]), ...pts.filter((_, j) => j !== G.i)];
        const sn = s.kind === "count" ? { p: [Math.round(w[0] / step) * step, Math.round(w[1] / step) * step] as XY, guides: [] }
          : snapPoint(w, { last: prev, pts: others, segs: segsExcept([G.id]), tolFt, step });
        const next = pts.map((q, j) => (j === G.i ? sn.p : q));
        setLive({ preview: { [G.id]: next }, guides: sn.guides, loupe: loupeFor(e, sp), dims: s.kind === "count" ? [] : greenGuides([sn.p], segsExcept([G.id])) });
        return;
      }
      case "edge": {
        const pts = ftOf.get(G.id) ?? [], a = pts[G.e], b = pts[(G.e + 1) % pts.length], nrm = edgeNormal(a, b);
        const raw = (w[0] - G.start[0]) * nrm[0] + (w[1] - G.start[1]) * nrm[1], off = Math.round(raw / step) * step;
        setLive({ preview: { [G.id]: pushEdge(pts, G.e, off) }, loupe: loupeFor(e, sp) });
        return;
      }
      case "rot": {
        let deg = ((Math.atan2(w[1] - G.c[1], w[0] - G.c[0]) - G.a0) * 180) / Math.PI;
        deg = ((deg + 540) % 360) - 180;
        const snap15 = Math.round(deg / 15) * 15;
        deg = Math.abs(deg - snap15) < 3 ? snap15 : Math.round(deg);
        const preview: Record<string, XY[]> = {};
        for (const id of G.ids) preview[id] = rotateAround(ftOf.get(id) ?? [], G.c, (deg * Math.PI) / 180);
        setLive({ preview, note: `Turned ${deg}°` });
        return;
      }
      case "scale": {
        const { anchor: an, corner: co } = G;
        const ow = co[0] - an[0], oh = co[1] - an[1];
        const nwRaw = w[0] - an[0], nhRaw = w[1] - an[1];
        const nw = Math.abs(ow) < 1e-6 ? ow : Math.sign(nwRaw || ow) * Math.max(step, Math.round(Math.abs(nwRaw) / step) * step);
        const nh = Math.abs(oh) < 1e-6 ? oh : Math.sign(nhRaw || oh) * Math.max(step, Math.round(Math.abs(nhRaw) / step) * step);
        const sx = Math.abs(ow) < 1e-6 ? 1 : nw / ow, sy = Math.abs(oh) < 1e-6 ? 1 : nh / oh;
        const single = G.ids.length === 1 ? shapes.find((s) => s.id === G.ids[0]) : null;
        if (single?.kind === "count" && single.points.length === 1) {
          const sz = Math.max(0.5, Math.abs(nw));
          setLive({ size: { [single.id]: sz }, note: `${fmtFt(sz)} wide` });
          return;
        }
        const preview: Record<string, XY[]> = {};
        for (const id of G.ids) preview[id] = (ftOf.get(id) ?? []).map(([x, y]) => [an[0] + (x - an[0]) * sx, an[1] + (y - an[1]) * sy]);
        const x0 = Math.min(an[0], an[0] + nw), x1 = Math.max(an[0], an[0] + nw), y0 = Math.min(an[1], an[1] + nh), y1 = Math.max(an[1], an[1] + nh);
        setLive({ preview, loupe: loupeFor(e, sp), dims: [{ a: [x0, y0], b: [x1, y0], text: fmtFt(x1 - x0), color: "#2563eb", off: -26 }, { a: [x0, y1], b: [x0, y0], text: fmtFt(y1 - y0), color: "#2563eb", off: -26 }] });
        return;
      }
    }
  };

  const onUp = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.delete(e.pointerId);
    const G = g.current;
    if (!G) return;
    if (G.k === "pinch") { if (pointers.current.size === 0) { g.current = null; later(); } return; }
    g.current = null;
    const sp = localXY(e), w = toW(sp[0], sp[1]);
    switch (G.k) {
      case "pan":
        if (G.moved) { later(); return; }
        if (G.sid) pick([G.sid], panel === "products" || panel === "shape" ? panel : "none");
        else if (selIds.length) pick([], panel === "shape" || panel === "products" ? "none" : panel);
        return;
      case "seg": {
        const hover = live.hover;
        setLive({});
        if (!hover) return;
        if (G.started) {
          // first corner placed; a drag from it draws the first side
          if (G.moved && dist(draft[0], hover) > 0.05) addCorner(hover, [draft[0]]);
          return;
        }
        addCorner(hover, draft);
        return;
      }
      case "pen": {
        setLive({});
        const pts = G.pts;
        if (pts.length < 3) return;
        let path = 0;
        for (let i = 1; i < pts.length; i++) path += dist(pts[i - 1], pts[i]);
        const a = pts[0], b = pts[pts.length - 1], pathPx = path * view.s;
        const closed = pathPx > 80 && dist(a, b) * view.s < Math.max(36, pathPx * 0.08);
        const eps = 1.5 / view.s;
        const simple = closed ? simplifyLoop(pts, eps) : simplifyPath(pts, eps);
        const s = closed && simple.length >= 3 ? finishShape(simple, "area") : simple.length >= 2 && pathPx > 20 ? finishShape(simple, "line") : null;
        afterDraw(s);
        return;
      }
      case "rect": {
        const r = live.rect;
        setLive({});
        if (!r) return;
        const [a, b] = r;
        if (Math.abs(b[0] - a[0]) < 0.25 || Math.abs(b[1] - a[1]) < 0.25) return;
        afterDraw(finishShape([a, [b[0], a[1]], b, [a[0], b[1]]], "area"));
        return;
      }
      case "box": {
        const r = live.box;
        setLive({});
        if (!r || Math.hypot(sp[0] - G.down[0], sp[1] - G.down[1]) < 8) {
          if (G.sid) setSelIds(selIds.includes(G.sid) ? selIds.filter((x) => x !== G.sid) : [...selIds, G.sid]);
          return;
        }
        const b = bbox(r), hit = shapes.filter((s) => { const pts = ftOf.get(s.id) ?? []; if (!pts.length) return false; const q = bbox(pts); return q.x0 >= b.x0 && q.x1 <= b.x1 && q.y0 >= b.y0 && q.y1 <= b.y1; }).map((s) => s.id);
        setSelIds(hit); setTool("select");
        if (!hit.length) setFlash("Nothing is all the way inside that box.");
        return;
      }
      case "move": case "vertex": case "edge": case "rot": {
        const pv = live.preview;
        setLive({});
        if (G.k === "move" && !G.moved) { if (G.sid && selIds.length > 1) pick([G.sid]); return; }
        if (pv) setPts(pv);
        return;
      }
      case "scale": {
        const pv = live.preview, sz = live.size;
        setLive({});
        if (sz) { const [id, v] = Object.entries(sz)[0]; update(id, { size: Math.round(v * 100) / 100 }); return; }
        if (pv) setPts(pv);
        return;
      }
      case "tap": {
        if (G.moved) return;
        onTap(G.h, w);
        return;
      }
    }
  };

  /** A corner for Continuous Lines / Wall / Distance. Landing on the first corner closes the shape. */
  const addCorner = (q: XY, cur: XY[]) => {
    const last = cur[cur.length - 1];
    if (last && dist(last, q) < 0.05) return;
    if (tool === "distance") {
      if (cur.length >= 1) { const s = finishShape([cur[0], q], "line", { dimension: true }); afterDraw(s); setTool("distance"); setDrawAs({}); pick([]); }
      else setDraft([q]);
      return;
    }
    if (cur.length >= 3 && dist(cur[0], q) < 0.05) {
      if (tool === "wall") { afterDraw(finishShape([...cur, cur[0]], "line", { wall: true })); return; }
      afterDraw(finishShape(cur, "area"));
      return;
    }
    setDraft([...cur, q]);
  };
  const finishLines = () => {
    if (tool === "wall") afterDraw(finishShape(draft, "line", { wall: true }));
    else afterDraw(finishShape(draft, "line"));
  };
  const closeLines = () => {
    if (draft.length < 3) return;
    if (tool === "wall") afterDraw(finishShape([...draft, draft[0]], "line", { wall: true }));
    else afterDraw(finishShape(draft, "area"));
  };

  const onTap = (h: string, w: XY) => {
    if (h === "tool:fill") { fillAt(w); return; }
    if (h === "tool:symbol") { placeSymbol(w); return; }
    if (h === "tool:text") { addText([w]); return; }
    if (h === "tool:callout") { if (draft.length) addText([w, draft[0]]); else setDraft([w]); return; }
    if (h === "dup") { duplicateSel(); return; }
    if (h === "dd") {
      // the side just drawn: type its exact length
      if (draft.length < 2) return;
      const a = draft[draft.length - 2], b = draft[draft.length - 1], L = dist(a, b);
      setPad({ title: "Length of this side", value: L, apply: (v) => { const u: XY = [(b[0] - a[0]) / L, (b[1] - a[1]) / L]; setDraft([...draft.slice(0, -1), [a[0] + u[0] * v, a[1] + u[1] * v]]); } });
      return;
    }
    if (h.startsWith("dim:")) {
      const [, id, ks] = h.split(":"), k = Number(ks), s = shapes.find((x) => x.id === id), pts = ftOf.get(id);
      if (!s || !pts) return;
      const closed = s.kind === "area", a = pts[k], b = pts[(k + 1) % pts.length];
      if (s.category === "dimension") { setFlash("A measurement shows the distance. Drag its ends to change it."); return; }
      setPad({ title: `Side length (${s.label || categoryOf(s.category).label})`, value: dist(a, b), apply: (v) => setPts({ [id]: setEdgeLength(pts, k, closed, v) }) });
    }
  };

  const onWheel = (e: React.WheelEvent) => {
    if (!box.current) return;
    const sp = localXY(e), w0 = toW(sp[0], sp[1]);
    const f = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015));
    setView((v) => { const s = Math.min(200, Math.max(0.3, v.s * f)); return { s, cx: w0[0] - (sp[0] - size.w / 2) / s, cy: w0[1] - (sp[1] - size.h / 2) / s }; });
    setZoomNote(true); later();
  };
  const zoomBy = (f: number) => { setView((v) => ({ ...v, s: Math.min(200, Math.max(0.3, v.s * f)) })); setZoomNote(true); later(); };
  // stop Safari's page pinch from fighting ours; space-drag pans with a mouse; keyboard shortcuts
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const stop = (e: Event) => e.preventDefault();
    el.addEventListener("gesturestart", stop); el.addEventListener("wheel", stop, { passive: false }); el.addEventListener("contextmenu", stop);
    return () => { el.removeEventListener("gesturestart", stop); el.removeEventListener("wheel", stop); el.removeEventListener("contextmenu", stop); };
  }, []);
  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  keys.current = (e) => {
    if ((e.target as HTMLElement)?.closest?.("input,textarea,select") || pad) return;
    if (e.key === " ") spaceDown.current = e.type === "keydown";
    if (e.type !== "keydown") return;
    if (e.key === "Escape") { if (draft.length || tool !== "select") cancelDraw(); else pick([]); }
    else if (e.key === "Enter" && draft.length >= 2 && (tool === "lines" || tool === "wall")) finishLines();
    else if ((e.key === "Delete" || e.key === "Backspace") && selIds.length && p.canEdit) removeSel();
    else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
  };
  useEffect(() => { const k = (e: KeyboardEvent) => keys.current(e); window.addEventListener("keydown", k); window.addEventListener("keyup", k); return () => { window.removeEventListener("keydown", k); window.removeEventListener("keyup", k); }; }, []);

  // ───── the picked shapes' box ─────
  const groupBox = useCallback(() => {
    const pts = selIds.flatMap((id) => {
      const s = shapes.find((x) => x.id === id), q = ptsOf(id);
      if (s?.kind === "count") { const r = (live.size?.[id] ?? symbolFt(s)) / 2; return q.flatMap(([x, y]) => [[x - r, y - r], [x + r, y + r]] as XY[]); }
      if (s?.kind === "text" && q[0]) { const r = 14 / view.s; return [...q, [q[0][0] - r * 3, q[0][1] - r] as XY, [q[0][0] + r * 3, q[0][1] + r] as XY]; }
      return q;
    });
    return pts.length ? bbox(pts) : { x0: 0, y0: 0, x1: 0, y1: 0 };
  }, [selIds, shapes, ptsOf, live.size, view.s]);
  const groupCenter = (): XY => { const b = groupBox(); return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2]; };

  // ───── actions ─────
  const cancelDraw = () => { setTool("select"); setDraft([]); setDrawAs({}); setLive({}); symbolShape.current = null; };
  const startTool = (def: ToolDef) => {
    setMenu(null); setDraft([]); setLive({});
    if (def.key === "moasure") { fileInput.current?.click(); return; }
    pick([], panel === "products" ? "products" : "none");
    symbolShape.current = null;
    const keep = drawAs.productId && !def.measure;
    setDrawAs(def.measure ? { measure: true } : keep ? drawAs : {});
    if (def.key === "symbol" && !keep) { setPickCount(true); setTool("select"); return; }
    setPickCount(false); setTool(def.key as Tool);
  };
  const chooseSymbol = (cat: string) => { setSymbolCat(cat); setDrawAs({ category: cat }); setTool("symbol"); setPickCount(false); symbolShape.current = null; };
  const removeSel = () => { const gone = new Set(selIds); commit(shapes.filter((s) => !gone.has(s.id)).map((s) => (s.subtractFrom && gone.has(s.subtractFrom) ? { ...s, subtractFrom: null } : s))); pick([]); };
  const duplicateSel = () => {
    const copies = selected.map((s): Shape => ({ ...s, id: rid(), points: (ftOf.get(s.id) ?? []).map((q) => frame.toLL(add(q, [3, 3]))), label: s.kind === "text" ? s.label : `${s.label} copy`, pergolaDesignId: null }));
    commit([...shapes, ...copies]); pick(copies.map((c) => c.id));
  };
  const mirrorSel = () => {
    const b = groupBox(), c = (b.x0 + b.x1) / 2, map: Record<string, XY[]> = {};
    for (const s of selected) map[s.id] = (ftOf.get(s.id) ?? []).map(([x, y]) => [2 * c - x, y]);
    setPts(map);
  };
  const rotateSel = (deg: number) => {
    const c = groupCenter(), map: Record<string, XY[]> = {};
    for (const s of selected) map[s.id] = rotateAround(ftOf.get(s.id) ?? [], c, (deg * Math.PI) / 180);
    setPts(map);
  };
  const toggleDims = () => {
    const on = !selected.every((s) => s.dims);
    commit(shapes.map((s) => (selIds.includes(s.id) && (s.kind === "area" || s.kind === "line") ? { ...s, dims: on || undefined } : s)));
    setFlash(on ? "Dimensions added. They show on the quote picture too." : "Dimensions taken off.");
  };
  const pushRecent = (id: string) => {
    const next = [id, ...recent.filter((x) => x !== id)].slice(0, 16);
    setRecent(next);
    try { localStorage.setItem("sd-recent-products", JSON.stringify(next)); } catch { /* recents just aren't kept */ }
  };
  /** Products: with a shape picked, the product goes on it; with nothing picked, the product is what you draw or fill next. */
  const applyProduct = (x: DrawProduct) => {
    pushRecent(x.id);
    const cat = categoryForProduct(x), kind = categoryOf(cat).kind;
    if (sel && sel.kind !== "text") {
      const next = productOnShape(sel, x);
      if (next !== sel) commit(shapes.map((s) => (s.id === sel.id ? next : s)));
      setFlash(`${x.name} is on ${next.label}`);
      return;
    }
    setDrawAs({ category: cat, productId: x.id }); setDraft([]); setMenu(null); setSelIds([]); symbolShape.current = null;
    if (typeof window !== "undefined" && window.innerWidth < 768) setPanel("none");
    if (kind === "count") { setSymbolCat(cat); setTool("symbol"); }
    else if (kind === "line") setTool(tool === "pen" ? "pen" : "lines");
    else setTool(tool === "rect" || tool === "lines" || tool === "pen" ? tool : "fill");
  };

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    try {
      const text = await f.text();
      const r = parseMoasure(f.name, text);
      if (!r.paths.length) { setImp({ file: f.name, rows: [], unit: "ft", unitKnown: false, kind: r.kind, error: "No outlines found in that file. In Moasure, export as DXF, CSV (with Path Number ticked) or KML." }); setPanel("import"); return; }
      const rows: ImportRow[] = r.kind === "flat"
        ? r.paths.map((x) => ({ name: x.name, closed: x.closed, include: true, category: x.closed ? "outline" : "line_outline", flat: x.points }))
        : r.paths.map((x) => ({ name: x.name, closed: x.closed, include: true, category: x.closed ? "outline" : "line_outline", geo: x.points }));
      setImp({ file: f.name, rows, kind: r.kind, unit: r.kind === "flat" ? r.unit ?? "ft" : "ft", unitKnown: r.kind === "flat" && !!r.unit });
      setSelIds([]); setPanel("import");
    } catch { setProblem("Couldn't read that file."); }
  };
  const addImported = (geoPts: Pt[][], rows: ImportRow[]) => {
    const added: Shape[] = rows.map((r, k) => {
      const kind: ShapeKind = r.closed && geoPts[k].length >= 3 ? "area" : "line";
      const cat = categoryOf(r.category).kind === kind ? r.category : kind === "area" ? "outline" : "line_outline";
      const label = /^(layer|outline|path)\s*\d+$/i.test(r.name.trim()) || !r.name.trim() ? baseName(cat) : r.name;
      return { id: rid(), kind, category: cat, label, points: geoPts[k], items: isReference(cat) ? [] : (kits[cat] ?? []).filter((i) => productById.has(i.productId)), notes: `From Moasure (${imp?.file ?? "file"})` };
    });
    commit([...shapes, ...added]);
    setImp(null); setPlacing(null); setPanel("none");
    const pts = added.flatMap((s) => s.points.map(frame.toFt));
    if (pts.length) setTimeout(() => fitTo(pts), 50);
  };
  // Moasure outline being lined up: it stays in the middle of the screen while the drawing moves under it.
  const placingRef = useRef(false);
  placingRef.current = !!placing;
  const placed = useMemo(() => {
    if (!placing || !imp || imp.kind !== "flat") return null;
    const rows = imp.rows.filter((r) => r.include && r.flat);
    return { rows, pts: placeFlat(rows.map((r) => ({ points: r.flat! })), frame.toLL([view.cx, view.cy]), placing.deg, UNIT_FT[imp.unit]) };
  }, [placing, imp, view.cx, view.cy, frame]);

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
      const v = viewRef.current, center = frame.toLL([v.cx, v.cy]);
      const data: DrawingData = { center, zoom: 20, shapes, satellite, origin };
      const pic = await drawingPicture(data, name, `${p.customer.name}${p.customer.address ? ` · ${p.customer.address}` : ""} · ${new Date().toLocaleDateString("en-US")}`, p.provider === "google" ? 21 : 19, productById);
      setBusy("Filling in the quote…");
      const r = await makeQuoteFromDrawing(p.id, name, data, target, pic);
      if (!r.ok) { setProblem(r.error); setBusy(null); return; }
      setSave("saved");
      router.push(`/quotes/${r.quoteId}?option=${r.optionId}`);
    } catch (e) { setProblem((e as Error).message || "Something went wrong. Try again."); setBusy(null); }
  };

  // ───── drawing the canvas ─────
  const { w: W, h: H } = size;
  const T = `translate(${W / 2 - view.cx * view.s} ${H / 2 - view.cy * view.s}) scale(${view.s})`;
  const gridStep = [1, 2, 4, 8, 16, 32, 64, 128].find((f) => f * view.s >= 9) ?? 128, major = gridStep * 4;
  const offX = W / 2 - view.cx * view.s, offY = H / 2 - view.cy * view.s;
  const ink = satellite ? "#ffffff" : "#111827";

  // satellite tiles under the drawing (Web Mercator tiles placed in feet)
  const tiles = useMemo(() => {
    if (!satellite || !W) return [];
    const lat = origin[0], maxZ = p.provider === "google" ? 21 : 19;
    let z = Math.min(maxZ, Math.max(3, Math.ceil(Math.log2(156543.03392 * Math.cos((lat * Math.PI) / 180) * 3.280839895 * view.s))));
    const nw = frame.toLL([view.cx - W / 2 / view.s, view.cy - H / 2 / view.s]), se = frame.toLL([view.cx + W / 2 / view.s, view.cy + H / 2 / view.s]);
    const tx = (lng: number, zz: number) => Math.floor(((lng + 180) / 360) * 2 ** zz);
    const ty = (la: number, zz: number) => { const r = (la * Math.PI) / 180; return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** zz); };
    while (z > 3 && (tx(se[1], z) - tx(nw[1], z) + 1) * (ty(se[0], z) - ty(nw[0], z) + 1) > 80) z--;
    const lng = (x: number) => (x / 2 ** z) * 360 - 180, la = (y: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** z))) * 180) / Math.PI;
    const out: { k: string; x: number; y: number; w: number; h: number }[] = [];
    for (let x = tx(nw[1], z); x <= tx(se[1], z); x++) for (let y = ty(nw[0], z); y <= ty(se[0], z); y++) {
      const a = frame.toFt([la(y), lng(x)]), b = frame.toFt([la(y + 1), lng(x + 1)]);
      out.push({ k: `${z}/${x}/${y}`, x: a[0], y: a[1], w: b[0] - a[0], h: b[1] - a[1] });
    }
    return out;
  }, [satellite, W, H, view, frame, origin, p.provider]);

  const drawing = tool !== "select" || !!placing;
  const areaOrder = useMemo(() => shapes.filter((s) => s.kind === "area").sort((a, b) => polyArea(ftOf.get(b.id) ?? []) - polyArea(ftOf.get(a.id) ?? [])), [shapes, ftOf]);
  const fills = new Map<string, { key: string; url: string; ft: number }>();
  for (const s of areaOrder) { const f = !isReference(s.category) ? fillFor(s, productById) : null; if (f) fills.set(s.id, f); }
  const patternDefs = [...new Map([...fills.values()].map((f) => [f.key, f])).values()];
  const patId = (key: string) => `sdp-${key.replace(/[^a-zA-Z0-9_-]/g, "")}`;

  const shapeEls = (
    <>
      {areaOrder.map((s) => {
        const pts = ptsOf(s.id);
        if (pts.length < 3) return null;
        const f = fills.get(s.id), c = categoryOf(s.category), out = isOutline(s.category) || s.category === "reference";
        const fillAttr = f ? `url(#${patId(f.key)})` : out ? "transparent" : s.category === "cutout" ? "#bae6fd" : `${c.color}66`;
        return <path key={s.id} data-sid={s.id} d={pathD(pts, true)} fill={fillAttr} stroke="none" style={{ pointerEvents: drawing ? "none" : "visiblePainted" }} />;
      })}
      {shapes.map((s) => {
        if (s.kind === "count" || s.kind === "text") return null;
        const pts = ptsOf(s.id);
        if (pts.length < 2) return null;
        const c = categoryOf(s.category), closed = s.kind === "area";
        if (s.category === "structure") {
          const wpx = Math.max(6, 0.7 * view.s);
          return <g key={s.id} data-sid={s.id} style={{ pointerEvents: drawing ? "none" : "stroke" }}>
            <path d={pathD(pts, false)} fill="none" stroke="#111827" strokeWidth={wpx + 3} strokeLinejoin="miter" vectorEffect="non-scaling-stroke" />
            <path d={pathD(pts, false)} fill="none" stroke="#6b7280" strokeWidth={wpx} strokeLinejoin="miter" vectorEffect="non-scaling-stroke" />
          </g>;
        }
        if (s.category === "dimension") return <path key={s.id} data-sid={s.id} d={pathD(pts, false)} fill="none" stroke="transparent" strokeWidth={18} vectorEffect="non-scaling-stroke" style={{ pointerEvents: drawing ? "none" : "stroke" }} />;
        const priced = !isReference(s.category) && s.kind === "line";
        const col = priced ? c.color : closed && fills.has(s.id) ? (satellite ? "#ffffff" : "#1f2937") : s.category === "cutout" ? "#0284c7" : ink;
        return <g key={s.id}>
          <path d={pathD(pts, closed)} fill="none" stroke={col} strokeWidth={priced ? 4 : closed && fills.has(s.id) ? 1.6 : 2.4} strokeDasharray={s.category === "reference_line" || s.category === "reference" ? "8 6" : priced && /border|curb|edg/i.test(s.label) ? "12 5 3 5" : undefined}
            strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" style={{ pointerEvents: "none" }} />
          <path data-sid={s.id} d={pathD(pts, closed)} fill="none" stroke="transparent" strokeWidth={18} vectorEffect="non-scaling-stroke" style={{ pointerEvents: drawing ? "none" : "stroke" }} />
        </g>;
      })}
      {shapes.filter((s) => s.kind === "count").map((s) => {
        const pts = ptsOf(s.id), r = (live.size?.[s.id] ?? symbolFt(s)) / 2, c = categoryOf(s.category);
        const prod = s.items[0] ? productById.get(s.items[0].productId) : undefined;
        return <g key={s.id} data-sid={s.id} style={{ pointerEvents: drawing ? "none" : "visiblePainted" }}>{pts.map(([x, y], i) => (
          prod?.swatch
            ? <image key={i} href={`/settings/price-book/swatch/${prod.id}?v=${prod.v ?? 0}`} x={x - r} y={y - r} width={r * 2} height={r * 2} />
            : s.category === "tree" ? <g key={i}>
                <circle cx={x} cy={y} r={r} fill="rgba(255,255,255,.92)" stroke="#15803d" strokeWidth={1.6} vectorEffect="non-scaling-stroke" />
                {Array.from({ length: 10 }, (_, k) => { const a = (k / 10) * Math.PI * 2; return <path key={k} d={`M${x},${y}L${x + Math.cos(a) * r * 0.92},${y + Math.sin(a) * r * 0.92}`} stroke="#15803d" strokeWidth={1} vectorEffect="non-scaling-stroke" />; })}
                {Array.from({ length: 10 }, (_, k) => { const a = ((k + 0.5) / 10) * Math.PI * 2; return <circle key={`l${k}`} cx={x + Math.cos(a) * r * 0.62} cy={y + Math.sin(a) * r * 0.62} r={r * 0.2} fill="none" stroke="#16a34a" strokeWidth={1} vectorEffect="non-scaling-stroke" />; })}
              </g>
            : s.category === "light" ? <g key={i}>
                <circle cx={x} cy={y} r={r} fill="#fef08a" stroke="#a16207" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
                <circle cx={x} cy={y} r={r * 0.4} fill="#facc15" stroke="#a16207" strokeWidth={1} vectorEffect="non-scaling-stroke" />
              </g>
            : <g key={i}>
                <circle cx={x} cy={y} r={r} fill={`${c.color}33`} stroke={c.color} strokeWidth={2} vectorEffect="non-scaling-stroke" />
                <circle cx={x} cy={y} r={r * 0.45} fill={c.color} />
              </g>))}</g>;
      })}
    </>
  );

  /** A dimension line in screen space: extension ticks, arrows, the length in a box (tap it to type a length when it has `h`). */
  const dimEl = (d: Dim, key: string) => {
    const A = toS(d.a), B = toS(d.b), L = Math.hypot(B[0] - A[0], B[1] - A[1]);
    if (L < 4) return null;
    const ux = (B[0] - A[0]) / L, uy = (B[1] - A[1]) / L, nx = -uy * d.off, ny = ux * d.off;
    const a: XY = [A[0] + nx, A[1] + ny], b: XY = [B[0] + nx, B[1] + ny], m: XY = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    let ang = (Math.atan2(uy, ux) * 180) / Math.PI;
    if (ang > 90) ang -= 180; if (ang < -90) ang += 180;
    const tw = d.text.length * 7.4 + 12, ar = 7;
    return <g key={key}>
      {d.off !== 0 && <path d={`M${A[0]},${A[1]}L${a[0] + nx * 0.25},${a[1] + ny * 0.25}M${B[0]},${B[1]}L${b[0] + nx * 0.25},${b[1] + ny * 0.25}`} stroke={d.color} strokeWidth={1} opacity={0.7} />}
      <path d={`M${a[0]},${a[1]}L${b[0]},${b[1]}`} stroke={d.color} strokeWidth={1.4} />
      {L > 24 && <path d={`M${a[0]},${a[1]}l${(ux * ar - uy * ar * 0.45).toFixed(1)},${(uy * ar + ux * ar * 0.45).toFixed(1)}M${a[0]},${a[1]}l${(ux * ar + uy * ar * 0.45).toFixed(1)},${(uy * ar - ux * ar * 0.45).toFixed(1)}M${b[0]},${b[1]}l${(-ux * ar - uy * ar * 0.45).toFixed(1)},${(-uy * ar + ux * ar * 0.45).toFixed(1)}M${b[0]},${b[1]}l${(-ux * ar + uy * ar * 0.45).toFixed(1)},${(-uy * ar - ux * ar * 0.45).toFixed(1)}`} stroke={d.color} strokeWidth={1.4} fill="none" />}
      <g transform={`translate(${m[0]} ${m[1]}) rotate(${ang})`} data-h={d.h} style={{ cursor: d.h ? "pointer" : undefined, pointerEvents: d.h ? "all" : "none" }}>
        {d.h && <rect x={-tw / 2 - 10} y={-18} width={tw + 20} height={36} fill="transparent" />}
        <rect x={-tw / 2} y={-10} width={tw} height={20} rx={5} fill="#fff" stroke={d.color} strokeWidth={1.2} />
        <text y={4.5} textAnchor="middle" fontSize={13} fontWeight={600} fill={d.color} fontFamily="system-ui,-apple-system,sans-serif">{d.text}</text>
      </g>
    </g>;
  };
  /** Dimensions on every side of a shape, outside it. */
  const sideDims = (s: Shape, pts: XY[], color: string, tappable: boolean): Dim[] => {
    if (s.kind !== "area" && s.kind !== "line") return [];
    if (pts.length > 12) return []; // freehand curves: no side lengths (ArcSite doesn't either)
    const closed = s.kind === "area", n = pts.length, c = closed ? centroid(pts) : null, out: Dim[] = [];
    for (let k = 0; k < (closed ? n : n - 1); k++) {
      const a = pts[k], b = pts[(k + 1) % n], L = dist(a, b);
      if (L < 0.5 || L * view.s < 34) continue;
      let off = 20;
      if (c) { const nrm = edgeNormal(a, b), mid: XY = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; if ((c[0] - mid[0]) * nrm[0] + (c[1] - mid[1]) * nrm[1] > 0) off = -20; }
      out.push({ a, b, text: fmtFt(L), color, off, h: tappable ? `dim:${s.id}:${k}` : undefined });
    }
    return out;
  };

  const overlay = (() => {
    const els: React.ReactNode[] = [];
    // area sizes inside shapes (ArcSite writes "234 sq ft" in the middle)
    for (const s of areaOrder) {
      const pts = ptsOf(s.id);
      if (pts.length < 3 || isOutline(s.category) && !selIds.includes(s.id)) continue;
      const b = bbox(pts);
      if ((b.x1 - b.x0) * view.s < 54 || (b.y1 - b.y0) * view.s < 22) continue;
      const m = measured.get(s.id), c0 = toS(centroid(pts)), cpt: XY = selIds.includes(s.id) && tool === "select" ? [c0[0], c0[1] + 30] : c0;
      const txt = live.preview?.[s.id] ? `${Math.round(polyArea(pts)).toLocaleString()} sq ft` : m ? fmtMeasure(m.measure, "area") : "";
      els.push(<text key={`a${s.id}`} x={cpt[0]} y={cpt[1] + 4} textAnchor="middle" fontSize={12.5} fontWeight={600} fill="#0f172a" stroke="rgba(255,255,255,.85)" strokeWidth={3} paintOrder="stroke" fontFamily="system-ui,-apple-system,sans-serif" style={{ pointerEvents: "none" }}>{txt}</text>);
    }
    // measurements (Distance) and shapes with Add Dimensions
    for (const s of shapes) {
      const pts = ptsOf(s.id);
      if (s.category === "dimension" && pts.length >= 2) els.push(dimEl({ a: pts[0], b: pts[pts.length - 1], text: fmtFt(dist(pts[0], pts[pts.length - 1])), color: selIds.includes(s.id) ? "#2563eb" : "#111827", off: 0 }, `d${s.id}`));
      else if (s.dims && !(sel && sel.id === s.id)) sideDims(s, pts, "#111827", false).forEach((d, i) => els.push(dimEl(d, `sd${s.id}${i}`)));
    }
    // notes and callouts
    for (const s of shapes.filter((x) => x.kind === "text")) {
      const pts = ptsOf(s.id);
      if (!pts.length) continue;
      const P = toS(pts[0]), on = selIds.includes(s.id), col = on ? "#2563eb" : satellite ? "#ffffff" : "#111827";
      if (pts[1]) {
        const Q = toS(pts[1]), ang = Math.atan2(Q[1] - P[1], Q[0] - P[0]);
        els.push(<g key={`c${s.id}`} style={{ pointerEvents: "none" }}>
          <path d={`M${P[0]},${P[1]}L${Q[0]},${Q[1]}`} stroke={col} strokeWidth={1.6} />
          <path d={`M${Q[0]},${Q[1]}L${Q[0] - 13 * Math.cos(ang - 0.38)},${Q[1] - 13 * Math.sin(ang - 0.38)}L${Q[0] - 13 * Math.cos(ang + 0.38)},${Q[1] - 13 * Math.sin(ang + 0.38)}Z`} fill={col} />
        </g>);
      }
      const linesTxt = (s.label || "Text").split("\n");
      els.push(<text key={`t${s.id}`} data-sid={s.id} x={P[0]} y={P[1] + 6 - (linesTxt.length - 1) * 9} textAnchor="middle" fontSize={17} fontWeight={500} fill={col}
        stroke={satellite ? "rgba(15,23,42,.8)" : "rgba(255,255,255,.9)"} strokeWidth={4} paintOrder="stroke" fontFamily="system-ui,-apple-system,sans-serif"
        style={{ pointerEvents: drawing ? "none" : "visiblePainted", cursor: "pointer" }}>
        {linesTxt.map((l, i) => <tspan key={i} x={P[0]} dy={i ? 18 : 0}>{l}</tspan>)}</text>);
    }
    // picked shape(s): the dashed box and its handles (ArcSite), corner squares and side diamonds, blue side lengths
    if (selIds.length && tool === "select" && !placing) {
      const b = groupBox(), A = toS([b.x0, b.y0]), B = toS([b.x1, b.y1]);
      const pad = 10, x0 = A[0] - pad, y0 = A[1] - pad, x1 = B[0] + pad, y1 = B[1] + pad;
      for (const s of selected) {
        const pts = ptsOf(s.id);
        if ((s.kind === "area" || s.kind === "line") && pts.length >= 2 && s.category !== "dimension")
          els.push(<path key={`hl${s.id}`} d={pathD(pts.map(toS), s.kind === "area")} fill="none" stroke="#2563eb" strokeWidth={2} strokeDasharray="6 4" style={{ pointerEvents: "none" }} />);
      }
      els.push(<rect key="selbox" x={x0} y={y0} width={x1 - x0} height={y1 - y0} fill="none" stroke="#ef4444" strokeWidth={1.2} strokeDasharray="5 4" style={{ pointerEvents: "none" }} />);
      if (p.canEdit) {
        const single = sel;
        if (single && (single.kind === "area" || single.kind === "line") && single.category !== "dimension") {
          const pts = ptsOf(single.id);
          if (!g.current || g.current.k !== "move") sideDims(single, pts, "#2563eb", true).forEach((d, i) => els.push(dimEl(d, `sel${i}`)));
          if (pts.length <= 12) for (let k = 0; k < (single.kind === "area" ? pts.length : pts.length - 1); k++) {
            const a = toS(pts[k]), c2 = toS(pts[(k + 1) % pts.length]);
            if (Math.hypot(c2[0] - a[0], c2[1] - a[1]) < 70) continue;
            const m: XY = [(a[0] + c2[0]) / 2, (a[1] + c2[1]) / 2];
            els.push(<g key={`e${k}`} data-h={`e:${k}`} style={{ cursor: "move" }}><circle cx={m[0]} cy={m[1]} r={16} fill="transparent" />
              <rect x={m[0] - 6} y={m[1] - 6} width={12} height={12} transform={`rotate(45 ${m[0]} ${m[1]})`} fill="#fff" stroke="#ef4444" strokeWidth={1.6} /></g>);
          }
          if (pts.length <= 16) pts.forEach((q, i) => {
            const P = toS(q);
            els.push(<g key={`v${i}`} data-h={`v:${i}`} style={{ cursor: "crosshair" }}><circle cx={P[0]} cy={P[1]} r={17} fill="transparent" />
              <rect x={P[0] - 5.5} y={P[1] - 5.5} width={11} height={11} fill="#fff" stroke="#ea580c" strokeWidth={2} /></g>);
          });
        }
        if (single?.kind === "count" && single.points.length > 1) ptsOf(single.id).forEach((q, i) => {
          const P = toS(q);
          els.push(<g key={`v${i}`} data-h={`v:${i}`}><circle cx={P[0]} cy={P[1]} r={17} fill="transparent" /><rect x={P[0] - 5.5} y={P[1] - 5.5} width={11} height={11} fill="#fff" stroke="#ea580c" strokeWidth={2} /></g>);
        });
        // corners stretch (not for notes); ✥ moves; ↻ turns; ⧉ copies
        if (!(single?.kind === "text") && !(single?.kind === "count" && single.points.length > 1) && !(single?.category === "dimension"))
          for (const [cx, cy] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
            const X = cx ? x1 : x0, Y = cy ? y1 : y0;
            els.push(<g key={`sc${cx}${cy}`} data-h={`sc:${cx},${cy}`} style={{ cursor: "nwse-resize" }}><circle cx={X} cy={Y} r={16} fill="transparent" /><rect x={X - 5} y={Y - 5} width={10} height={10} fill="#fff" stroke="#ef4444" strokeWidth={1.6} /></g>);
          }
        const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
        els.push(<g key="mv" data-h="move" style={{ cursor: "move" }} aria-label="Move"><circle cx={mx} cy={my} r={18} fill="rgba(255,255,255,.9)" stroke="#ef4444" strokeWidth={1.4} />
          <path d={`M${mx - 9},${my}H${mx + 9}M${mx},${my - 9}V${my + 9}M${mx - 9},${my}l3,-3M${mx - 9},${my}l3,3M${mx + 9},${my}l-3,-3M${mx + 9},${my}l-3,3M${mx},${my - 9}l-3,3M${mx},${my - 9}l3,3M${mx},${my + 9}l-3,-3M${mx},${my + 9}l3,-3`} stroke="#ef4444" strokeWidth={1.8} fill="none" /></g>);
        if (!(single?.kind === "text")) els.push(<g key="rot" data-h="rot" style={{ cursor: "grab" }} aria-label="Turn"><circle cx={x1 + 30} cy={my} r={16} fill="#fff" stroke="#ef4444" strokeWidth={1.2} />
          <path d={`M${x1 + 37},${my - 1}a7,7 0 1,1 -2.5,-5.4M${x1 + 37},${my - 9}v6h-6`} stroke="#ef4444" strokeWidth={1.8} fill="none" /></g>);
        els.push(<g key="dup" data-h="dup" style={{ cursor: "copy" }} aria-label="Duplicate"><circle cx={mx} cy={y1 + 30} r={16} fill="#fff" stroke="#ef4444" strokeWidth={1.2} />
          <path d={`M${mx - 3},${y1 + 24}h8v8h-8zM${mx - 6},${y1 + 33}v-8`} stroke="#ef4444" strokeWidth={1.6} fill="none" /></g>);
      }
    }
    // the shape being drawn
    if (draft.length && (tool === "lines" || tool === "wall" || tool === "distance" || tool === "callout")) {
      const S = draft.map(toS), hover = live.hover && (tool !== "callout") ? toS(live.hover) : null;
      const col = tool === "distance" ? "#2563eb" : drawAs.measure ? "#64748b" : satellite ? "#ffffff" : "#111827";
      const wpx = tool === "wall" ? Math.max(6, 0.7 * view.s) : 2.4;
      if (tool === "wall") els.push(<path key="dw0" d={pathD(hover ? [...S, hover] : S, false)} fill="none" stroke="#111827" strokeWidth={wpx + 3} style={{ pointerEvents: "none" }} />);
      els.push(<path key="dw" d={pathD(S, false)} fill="none" stroke={tool === "wall" ? "#6b7280" : col} strokeWidth={wpx} strokeLinejoin="round" style={{ pointerEvents: "none" }} />);
      if (hover) els.push(<path key="dh" d={`M${S[S.length - 1][0]},${S[S.length - 1][1]}L${hover[0]},${hover[1]}`} stroke={tool === "wall" ? "#6b7280" : col} strokeWidth={wpx} style={{ pointerEvents: "none" }} />);
      if (draft.length >= 3 && tool !== "distance") { const f = S[0]; els.push(<circle key="first" cx={f[0]} cy={f[1]} r={9} fill="#16a34a" stroke="#fff" strokeWidth={2.5} style={{ pointerEvents: "none" }} />); }
      S.forEach((q, i) => els.push(<circle key={`dp${i}`} cx={q[0]} cy={q[1]} r={3.5} fill="#fff" stroke={col === "#ffffff" ? "#111827" : col} strokeWidth={1.6} style={{ pointerEvents: "none" }} />));
      if (draft.length >= 2 && !live.dims?.some((d) => d.color === "#2563eb")) {
        const a = draft[draft.length - 2], b = draft[draft.length - 1];
        els.push(dimEl({ a, b, text: fmtFt(dist(a, b)), color: "#2563eb", off: 22, h: "dd" }, "ddim"));
      }
    }
    if (live.pen && live.pen.length > 1) els.push(<path key="pen" d={pathD(live.pen.map(toS), false)} fill="none" stroke={satellite ? "#fff" : "#111827"} strokeWidth={2.4} strokeLinejoin="round" style={{ pointerEvents: "none" }} />);
    if (live.rect) {
      const [a, b] = live.rect, A = toS(a), B = toS(b);
      els.push(<rect key="lr" x={Math.min(A[0], B[0])} y={Math.min(A[1], B[1])} width={Math.abs(B[0] - A[0])} height={Math.abs(B[1] - A[1])} fill={drawAs.productId ? "rgba(34,197,94,.18)" : "rgba(37,99,235,.06)"} stroke={satellite ? "#fff" : "#111827"} strokeWidth={2.4} style={{ pointerEvents: "none" }} />);
      if (live.note) els.push(<text key="ln" x={(A[0] + B[0]) / 2} y={(A[1] + B[1]) / 2 + 5} textAnchor="middle" fontSize={14} fontWeight={600} fill="#0f172a" stroke="#fff" strokeWidth={3} paintOrder="stroke" style={{ pointerEvents: "none" }}>{live.note}</text>);
    }
    if (live.box) { const A = toS(live.box[0]), B = toS(live.box[1]); els.push(<rect key="bx" x={Math.min(A[0], B[0])} y={Math.min(A[1], B[1])} width={Math.abs(B[0] - A[0])} height={Math.abs(B[1] - A[1])} fill="rgba(239,68,68,.12)" stroke="#ef4444" strokeDasharray="5 4" style={{ pointerEvents: "none" }} />); }
    if (live.moveLine) {
      // where it came from, faintly
      for (const id of selIds) { const pts = ftOf.get(id) ?? [], s = shapes.find((x) => x.id === id); if (pts.length > 1) els.push(<path key={`gh${id}`} d={pathD(pts.map(toS), s?.kind === "area")} fill="none" stroke="#94a3b8" strokeDasharray="4 4" style={{ pointerEvents: "none" }} />); }
    }
    (live.guides ?? []).forEach(([a, b], i) => { const A = toS(a), B = toS(b); els.push(<path key={`g${i}`} d={`M${A[0]},${A[1]}L${B[0]},${B[1]}`} stroke="#16a34a" strokeWidth={1.2} strokeDasharray="5 4" style={{ pointerEvents: "none" }} />); });
    (live.dims ?? []).forEach((d, i) => els.push(dimEl(d, `ld${i}`)));
    if (live.hover && (tool === "lines" || tool === "wall" || tool === "distance")) { const P = toS(live.hover); els.push(<circle key="hv" cx={P[0]} cy={P[1]} r={5} fill="#2563eb" stroke="#fff" strokeWidth={2} style={{ pointerEvents: "none" }} />); }
    // Moasure outline being lined up
    if (placed) placed.rows.forEach((r, k) => { const S = placed.pts[k].map((q) => toS(frame.toFt(q))); els.push(<path key={`pl${k}`} d={pathD(S, r.closed)} fill={r.closed ? "rgba(124,58,237,.12)" : "none"} stroke="#7c3aed" strokeWidth={2.5} strokeDasharray="8 6" style={{ pointerEvents: "none" }} />); });
    if (live.note && !live.rect) els.push(<text key="note" x={W / 2} y={70} textAnchor="middle" fontSize={15} fontWeight={700} fill="#0f172a" stroke="#fff" strokeWidth={4} paintOrder="stroke">{live.note}</text>);
    return els;
  })();

  // rulers (feet from the drawing's origin), like ArcSite's
  const rulers = (() => {
    if (!W) return null;
    const lab = gridStep * (gridStep * view.s >= 40 ? 2 : 4);
    const xs: React.ReactNode[] = [], ys: React.ReactNode[] = [];
    const fx = Math.floor((view.cx - W / 2 / view.s) / gridStep) * gridStep, tx = view.cx + W / 2 / view.s;
    for (let f = fx; f <= tx; f += gridStep) {
      const X = (f - view.cx) * view.s + W / 2, big = Math.abs(f % lab) < 1e-6;
      xs.push(<path key={`x${f}`} d={`M${X},${big ? 6 : 13}V18`} stroke="#64748b" strokeWidth={1} />);
      if (big) xs.push(<text key={`xt${f}`} x={X + 3} y={11} fontSize={9.5} fill="#475569">{Math.round(f)}&apos;</text>);
    }
    const fy = Math.floor((view.cy - H / 2 / view.s) / gridStep) * gridStep, ty = view.cy + H / 2 / view.s;
    for (let f = fy; f <= ty; f += gridStep) {
      const Y = (f - view.cy) * view.s + H / 2, big = Math.abs(f % lab) < 1e-6;
      ys.push(<path key={`y${f}`} d={`M${big ? 6 : 13},${Y}H18`} stroke="#64748b" strokeWidth={1} />);
      if (big) ys.push(<text key={`yt${f}`} x={9} y={Y + 3} fontSize={9.5} fill="#475569" transform={`rotate(-90 9 ${Y + 3})`} textAnchor="end">{Math.round(f)}&apos;</text>);
    }
    return <g style={{ pointerEvents: "none" }}>
      <rect x={0} y={0} width={W} height={18} fill="rgba(255,255,255,.94)" /><path d={`M0,18.5H${W}`} stroke="#cbd5e1" />{xs}
      <rect x={0} y={0} width={18} height={H} fill="rgba(255,255,255,.94)" /><path d={`M18.5,0V${H}`} stroke="#cbd5e1" />{ys}
      <rect x={0} y={0} width={18} height={18} fill="#fff" />
    </g>;
  })();

  const loupe = live.loupe && W ? (() => {
    const R = 62, Z = 2, [lx, ly] = live.loupe;
    const pos: XY = lx < 200 && ly < 200 ? [W - R - 16, R + 28] : [R + 28, R + 28];
    return <g style={{ pointerEvents: "none" }} data-testid="loupe">
      <clipPath id="sd-loupe-clip"><circle cx={pos[0]} cy={pos[1]} r={R} /></clipPath>
      <g clipPath="url(#sd-loupe-clip)">
        <rect x={pos[0] - R} y={pos[1] - R} width={R * 2} height={R * 2} fill={satellite ? "#1e293b" : "#fbfaf7"} />
        <g transform={`translate(${pos[0]} ${pos[1]}) scale(${Z}) translate(${-lx} ${-ly})`}><use href="#sd-scene" /></g>
        <path d={`M${pos[0] - 10},${pos[1]}H${pos[0] + 10}M${pos[0]},${pos[1] - 10}V${pos[1] + 10}`} stroke="#ef4444" strokeWidth={1.5} />
      </g>
      <circle cx={pos[0]} cy={pos[1]} r={R} fill="none" stroke="#94a3b8" strokeWidth={2} />
    </g>;
  })() : null;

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
            {sel.override != null ? `Your number. The drawing measures ${fmtMeasure(m.mapped, sel.kind)}.` : sel.kind === "count" ? "Drag a symbol's corner square to size it." : "Measured from the drawing. Tap a side's length on the drawing to type an exact one."}
            {m.cutouts > 0 && sel.override == null && ` ${Math.round(m.cutouts).toLocaleString()} sq ft of cutouts taken out.`}
            {sel.kind === "area" && ` ${Math.round(m.perimeter).toLocaleString()} ft around.`}</p>
          {p.canEdit && sel.kind !== "count" && !ref && (
            <label className="mt-2 block text-xs font-medium text-slate-500">Use my own number ({UNIT_OF[sel.kind]})
              <input type="number" inputMode="decimal" min={0} placeholder="From the drawing" defaultValue={sel.override ?? ""} key={`${sel.id}-${sel.override}`}
                onBlur={(e) => { const v = e.target.value.trim(); update(sel.id, { override: v === "" ? null : Math.max(0, Number(v) || 0) }); }} className={`mt-1 ${field}`} /></label>)}
          {p.canEdit && sel.kind === "count" && (
            <label className="mt-2 block text-xs font-medium text-slate-500">Symbol width (ft)
              <input type="number" inputMode="decimal" min={0.5} step="any" defaultValue={symbolFt(sel)} key={`${sel.id}-${sel.size}`}
                onBlur={(e) => { const v = Number(e.target.value); if (v > 0) update(sel.id, { size: v }); }} className={`mt-1 ${field}`} /></label>)}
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
        {p.canEdit && sel.kind === "count" && <button onClick={() => { setSymbolCat(sel.category); setDrawAs({ category: sel.category, productId: sel.items[0]?.productId }); setTool("symbol"); symbolShape.current = sel.id; setPanel("none"); setSelIds([]); }} className={`${btn} border border-slate-300 text-slate-800`}>＋ Place more</button>}
      </SidePanel>);
  })();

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
      : "Tap a product, then tap inside an area to fill it, or draw it.";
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
                  className={`flex flex-col items-center gap-1.5 rounded-xl px-1 py-2 text-center hover:bg-slate-50 active:bg-violet-50 ${drawAs.productId === x.id ? "bg-orange-500 text-white ring-2 ring-orange-500 [&_span]:text-white" : ""}`}>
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
        return <li key={s.id}><button onClick={() => { pick([s.id], "shape"); fitTo(ftOf.get(s.id) ?? []); }} className="flex w-full items-center gap-3 px-3 py-3 text-left hover:bg-slate-50">
          <span className="h-5 w-5 shrink-0 rounded" style={{ background: swatch(s.category) }} />
          <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-slate-900">{s.label || c.label}</span>
            <span className="block truncate text-xs text-slate-500">{c.label}{!isReference(s.category) && ` · ${s.items.length ? `${s.items.length} item${s.items.length > 1 ? "s" : ""}` : "no items yet"}`}</span></span>
          <span className="shrink-0 text-sm font-medium tabular-nums text-slate-700">{fmtMeasure(m.measure, s.kind)}</span></button></li>;
      })}</ul> : <p className="text-sm text-slate-500">Nothing drawn yet. Use Draw, Wall or Products on the right, or Draw › Measure with Moasure app.</p>}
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
      </> : <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">Nothing to quote yet. Fill shapes with products (Products on the right).</p>}
      {shapes.some((x) => isOutline(x.category)) && <p className="rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-600">{shapes.filter((x) => isOutline(x.category)).length} outline(s) aren&apos;t filled yet, so they&apos;re only on the drawing.</p>}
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
          const sz = r.flat ? (() => {
            const pts = placeFlat([{ points: r.flat }], [33.3, -111.8], 0, UNIT_FT[imp.unit])[0];
            return fmtMeasure(measureAll([{ id: "x", kind, category: "x", label: "", points: pts, items: [] }]).get("x")!.measure, kind);
          })() : null;
          return (
            <li key={k} className={`rounded-xl border p-3 ${r.include ? "border-slate-200" : "border-slate-100 opacity-60"}`}>
              <label className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <input type="checkbox" checked={r.include} onChange={(e) => set({ include: e.target.checked })} className="h-5 w-5 accent-violet-700" />
                <span className="flex-1">{r.name}</span><span className="font-normal text-slate-500">{r.flat?.length ?? r.geo?.length} points{sz && ` · ${sz}`}</span></label>
              <div className="mt-2 grid grid-cols-[1fr_auto] gap-2">
                <select value={r.category} onChange={(e) => set({ category: e.target.value })} className={field} aria-label="What it is">
                  {CATEGORIES.filter((c) => c.kind === kind).map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}</select>
                {(r.flat?.length ?? r.geo?.length ?? 0) >= 3 && <label className="flex items-center gap-1.5 text-xs text-slate-600">
                  <input type="checkbox" checked={r.closed} onChange={(e) => set({ closed: e.target.checked, category: e.target.checked ? "outline" : "line_outline" })} className="h-5 w-5 accent-violet-700" />Closed</label>}
              </div>
            </li>);
        })}</ul>
        {imp.kind === "flat"
          ? <button disabled={!imp.rows.some((r) => r.include)} onClick={() => { setPlacing({ deg: 0 }); setPanel("none"); }} className={`${btn} w-full bg-violet-700 py-3.5 text-base text-white`}>Place it on the drawing</button>
          : <button disabled={!imp.rows.some((r) => r.include)} onClick={() => { const rows = imp.rows.filter((r) => r.include); addImported(rows.map((r) => r.geo!), rows); }} className={`${btn} w-full bg-violet-700 py-3.5 text-base text-white`}>Add to the drawing</button>}
        <p className="text-xs text-slate-500">Moasure measurements are exact, so their size stays as measured. Fill them with products afterwards, like any outline.</p>
      </>}
    </SidePanel>
  );

  // ───── tool rail (right side on iPad, along the bottom on phones) ─────
  const activeDef = (() => {
    if (tool === "select") return null;
    if (drawAs.productId) {
      const pr = productById.get(drawAs.productId), kind = pr ? categoryOf(categoryForProduct(pr)).kind : "area";
      const d = PRODUCT_TOOLS[kind].find((x) => x.key === tool);
      return d ? { group: "product" as Group, def: d } : null;
    }
    if (tool === "wall") return { group: "draw" as Group, def: { key: "wall" as Tool, label: "Wall", icon: ICON.wall } };
    const g2 = (["draw", "fill", "measure", "annotate", "multi"] as const).find((k) => MENUS[k].some((d) => d.key === tool && !!d.measure === !!drawAs.measure));
    const d = g2 ? MENUS[g2].find((x) => x.key === tool && !!x.measure === !!drawAs.measure) : null;
    return g2 && d ? { group: g2 as Group, def: d } : null;
  })();
  const product = drawAs.productId ? productById.get(drawAs.productId) : null;
  const modeName = activeDef ? (activeDef.group === "product" ? activeDef.def.label : activeDef.def.key === "wall" ? "Wall" : `${GROUP_NAME[activeDef.group]} - ${activeDef.def.label}`) : "";
  const railBtn = (key: string, label: string, icon: string, on: boolean, onClick: () => void) => (
    <button key={key} onClick={onClick} aria-label={label} aria-pressed={on}
      className={`flex h-[3.6rem] w-[3.9rem] shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl text-[10.5px] font-medium leading-tight md:h-[3.9rem] md:w-[4.75rem] ${on ? "bg-orange-600 text-white" : "text-slate-600 hover:bg-slate-100"}`}>
      {svg(icon)}<span>{label}</span></button>);
  const openGroup = (g2: Group) => { setMenu(menu === g2 ? null : g2); };
  const rail = p.canEdit && !placing && (
    <nav className="absolute inset-x-0 bottom-0 z-[1002] flex gap-0.5 overflow-x-auto border-t border-slate-200 bg-white px-1 pb-[calc(0.25rem+env(safe-area-inset-bottom))] pt-1 md:inset-x-auto md:bottom-0 md:right-0 md:top-0 md:w-[5.75rem] md:flex-col md:items-center md:overflow-y-auto md:border-l md:border-t-0 md:px-0 md:py-2"
      aria-label="Drawing tools">
      {railBtn("products", "Products", ICON.products, panel === "products" || !!drawAs.productId, () => { setMenu(null); setPanel(panel === "products" ? "none" : "products"); })}
      {railBtn("multi", "Multi-Select", ICON.multi, tool === "multi", () => { cancelDraw(); setTool("multi"); setMenu(null); })}
      {railBtn("draw", "Draw", ICON.draw, menu === "draw" || (activeDef?.group === "draw" && tool !== "wall"), () => openGroup("draw"))}
      {railBtn("wall", "Wall", ICON.wall, tool === "wall", () => { setMenu(null); setDraft([]); setLive({}); setDrawAs({}); pick([]); setTool(tool === "wall" ? "select" : "wall"); })}
      {railBtn("fill", "Fill", ICON.fill, menu === "fill" || activeDef?.group === "fill", () => startTool(MENUS.fill[0]))}
      {railBtn("measure", "Measure", ICON.measure, menu === "measure" || activeDef?.group === "measure", () => openGroup("measure"))}
      {railBtn("annotate", "Annotate", ICON.annotate, menu === "annotate" || activeDef?.group === "annotate", () => openGroup("annotate"))}
    </nav>);
  const menuDefs = menu === "product" ? (product ? PRODUCT_TOOLS[categoryOf(categoryForProduct(product)).kind] : []) : menu ? MENUS[menu] : [];
  const flyout = menu && (
    <div className={`absolute inset-x-2 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-[1004] rounded-2xl bg-white/97 p-2 shadow-2xl md:inset-x-auto md:bottom-auto md:w-auto md:min-w-[17rem] md:bg-white/95 ${menu === "product" ? "md:left-1/2 md:top-16 md:-translate-x-1/2" : "md:right-[6.25rem] md:top-3"}`}
      role="menu" aria-label={GROUP_NAME[menu]}>
      {menuDefs.map((d) => {
        const on = activeDef?.def.key === d.key && !!activeDef?.def.measure === !!d.measure;
        return (
          <button key={d.label} role="menuitem" onClick={() => startTool(d)} className="flex w-full items-center justify-end gap-3 rounded-xl py-1.5 pl-4 pr-1.5 text-right text-[15px] text-slate-700 hover:bg-slate-50">
            <span>{d.label}</span>
            <span className={`flex h-11 w-11 items-center justify-center rounded-full ${on ? "border-2 border-orange-600 text-orange-600" : "text-slate-600"}`}>{svg(d.icon)}</span>
          </button>);
      })}
      {menu === "product" && <button onClick={cancelDraw} className="mt-1 w-full rounded-xl py-2 text-sm font-semibold text-slate-500 hover:bg-slate-50">Stop drawing {product?.name}</button>}
    </div>);

  const barAction = (key: string, label: string, icon: string, onClick: () => void, cls = "text-slate-700") => (
    <button key={key} onClick={onClick} className={`flex min-w-[3.9rem] shrink-0 flex-col items-center gap-0.5 rounded-xl px-1.5 py-1.5 text-[11px] font-medium hover:bg-slate-100 ${cls}`}>{svg(icon, "h-6 w-6")}<span className="whitespace-nowrap leading-tight">{label}</span></button>);
  const bottomSpot = "absolute left-1/2 z-[1001] -translate-x-1/2 bottom-[calc(4.6rem+env(safe-area-inset-bottom))] md:bottom-[calc(0.75rem+env(safe-area-inset-bottom))] md:-ml-[2.9rem]";
  const panelOpen = panel !== "none";
  const zoomPct = Math.round((view.s / 8) * 100);
  const chipProduct = sel && sel.items[0] ? productById.get(sel.items[0].productId) : null;

  return (
    <div className="fixed inset-0 z-[55] flex flex-col bg-slate-900" data-testid="site-drawing">
      {/* Top bar */}
      <header className="flex items-center gap-1.5 bg-white px-2 pb-2 pt-[calc(0.5rem+env(safe-area-inset-top))] shadow-sm sm:gap-2 sm:px-3">
        <Link href={`/customers/${p.customer.id}#drawings`} onClick={() => { if (save !== "saved") void flush(); }} className="rounded-xl px-2.5 py-2 text-sm font-semibold text-violet-700 hover:bg-violet-50" aria-label={`Back to ${p.customer.name}`}>‹<span className="hidden sm:inline"> {p.customer.name}</span></Link>
        {p.canEdit && <button onClick={undo} disabled={!history.length && !draft.length} className="rounded-xl p-2 text-violet-700 hover:bg-violet-50 disabled:text-slate-300" aria-label="Undo">{svg(ICON.undo)}</button>}
        {p.canEdit && <button onClick={redo} disabled={!future.length} className="rounded-xl p-2 text-violet-700 hover:bg-violet-50 disabled:text-slate-300" aria-label="Redo">{svg(ICON.redo)}</button>}
        <input value={name} disabled={!p.canEdit} onChange={(e) => { setName(e.target.value); later(); }} aria-label="Drawing name"
          className="min-w-0 flex-1 rounded-lg border border-transparent px-2 py-1.5 text-center text-base font-bold text-slate-900 hover:border-slate-200 focus:border-violet-400 focus:outline-none" />
        <span className="hidden text-xs text-slate-500 lg:inline" aria-live="polite">{save === "saved" ? "Saved" : save === "error" ? <span className="text-red-600">Not saved, retrying…</span> : "Saving…"}</span>
        <button onClick={() => setPanel(panel === "list" ? "none" : "list")} aria-label="Shapes" className={`${btn} border border-slate-300 text-slate-800`}>☰<span className="hidden sm:inline"> Shapes</span></button>
        <button onClick={() => { const open = panel === "quote" ? "none" : "quote"; pick([], open); }} aria-label="Quote" className={`${btn} bg-violet-700 text-white`}>$<span className="hidden sm:inline"> Quote</span>{lines.length > 0 && <span className="ml-0.5 tabular-nums">{usd(total)}</span>}</button>
      </header>

      <div className="relative min-h-0 flex-1">
        <div ref={box} className="absolute inset-0 z-0 touch-none select-none md:right-[5.75rem]" style={{ background: satellite ? "#1e293b" : "#fbfaf7", cursor: tool === "select" ? "default" : "crosshair" }}
          onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onWheel={onWheel} data-testid="drawing-canvas">
          {W > 0 && <svg width={W} height={H} className="absolute inset-0 block" style={{ touchAction: "none" }}>
            <defs>
              <pattern id="sd-g1" width={gridStep * view.s} height={gridStep * view.s} patternUnits="userSpaceOnUse" x={offX} y={offY}>
                <path d={`M${gridStep * view.s},0H0V${gridStep * view.s}`} fill="none" stroke={satellite ? "rgba(255,255,255,.12)" : "#efe4dc"} strokeWidth={1} />
              </pattern>
              <pattern id="sd-g4" width={major * view.s} height={major * view.s} patternUnits="userSpaceOnUse" x={offX} y={offY}>
                <path d={`M${major * view.s},0H0V${major * view.s}`} fill="none" stroke={satellite ? "rgba(255,255,255,.22)" : "#f0c9b8"} strokeWidth={1} />
              </pattern>
              {patternDefs.map((f) => (
                <pattern key={f.key} id={patId(f.key)} width={f.ft} height={f.ft} patternUnits="userSpaceOnUse">
                  <image href={f.url} width={f.ft} height={f.ft} preserveAspectRatio="xMidYMid slice" />
                </pattern>))}
            </defs>
            <g id="sd-scene">
              <rect width={W} height={H} fill={satellite ? "#1e293b" : "#fbfaf7"} style={{ pointerEvents: "none" }} />
              <g transform={T} style={{ pointerEvents: "none" }}>
                {tiles.map((t) => <image key={t.k} href={`/api/map-tile/${t.k}`} x={t.x} y={t.y} width={t.w} height={t.h} preserveAspectRatio="none" />)}
              </g>
              {!satellite || view.s > 2 ? <><rect width={W} height={H} fill="url(#sd-g1)" style={{ pointerEvents: "none" }} /><rect width={W} height={H} fill="url(#sd-g4)" style={{ pointerEvents: "none" }} /></> : null}
              <g transform={T}>{shapeEls}</g>
              <g>{overlay}</g>
            </g>
            {rulers}
            {loupe}
          </svg>}
        </div>
        <input ref={fileInput} type="file" accept=".dxf,.csv,.kml,.txt,text/csv,application/dxf,application/vnd.google-earth.kml+xml" className="hidden" onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ""; }} data-testid="moasure-file" />

        {rail}
        {flyout}

        {/* Grid or satellite, show everything, zoom (top left, like ArcSite's Layer button) */}
        {!placing && !live.loupe && <div className="absolute left-7 top-7 z-[999] flex flex-col items-start gap-2">
          <button onClick={() => { setSatellite(!satellite); later(); }} className="flex items-center gap-1.5 rounded-xl bg-white/95 px-3 py-2 text-xs font-semibold text-slate-800 shadow-lg" aria-label="Background">{svg(ICON.layers, "h-4 w-4")}{satellite ? "Satellite" : "Grid"}</button>
          {tool === "select" && shapes.length > 0 && <button onClick={fitAll} className="rounded-xl bg-white/95 px-3 py-2 text-xs font-semibold text-slate-800 shadow-lg">⤢ Fit all</button>}
          <div className="hidden overflow-hidden rounded-xl bg-white/95 shadow-lg md:flex md:flex-col">
            <button onClick={() => zoomBy(1.4)} className="px-3 py-1.5 text-lg font-semibold text-slate-700 hover:bg-slate-100" aria-label="Zoom in">+</button>
            <button onClick={() => zoomBy(1 / 1.4)} className="border-t border-slate-200 px-3 py-1.5 text-lg font-semibold text-slate-700 hover:bg-slate-100" aria-label="Zoom out">−</button>
          </div>
        </div>}

        {/* The tool in use at the top (ArcSite: "Draw - Continuous Lines ⌄"), or the picked shape's product */}
        {activeDef ? (
          <button onClick={() => setMenu(menu ? null : activeDef.group)} className="absolute left-1/2 top-7 z-[1001] flex max-w-[calc(100%-11rem)] -translate-x-1/2 items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-slate-900 shadow-lg md:-ml-[2.9rem]" data-testid="mode-chip">
            <span className="truncate">{product ? `${product.name}: ` : tool === "symbol" && drawAs.category ? `${baseName(drawAs.category)}: ` : ""}{modeName}</span><span aria-hidden>⌄</span></button>
        ) : sel && sel.kind !== "text" && tool === "select" ? (
          <button onClick={() => setPanel(panel === "shape" ? "none" : "shape")} className="absolute left-1/2 top-7 z-[1001] flex max-w-[calc(100%-11rem)] -translate-x-1/2 flex-col items-start rounded-xl bg-white px-4 py-1.5 text-left shadow-lg md:-ml-[2.9rem]">
            <span className="truncate text-sm font-semibold text-slate-900">{chipProduct?.name ?? (sel.label || categoryOf(sel.category).label)}</span>
            <span className="truncate text-[11px] text-slate-500">{baseName(sel.category)} · {fmtMeasure(measured.get(sel.id)?.measure ?? 0, sel.kind) || "note"}</span></button>
        ) : null}
        {zoomNote && <p className="pointer-events-none absolute left-1/2 top-[4.6rem] z-[1001] -translate-x-1/2 rounded-lg bg-white/90 px-2 py-1 text-xs text-slate-600 shadow md:-ml-[2.9rem]">Zoom: {zoomPct}%</p>}

        {/* Picking which symbol */}
        {pickCount && (
          <div className="absolute inset-x-3 top-3 z-[1003] mx-auto max-w-lg rounded-2xl bg-white p-4 shadow-2xl md:right-[6.25rem]">
            <div className="mb-3 flex items-center"><h2 className="flex-1 text-base font-bold text-slate-900">Symbols: what are you placing?</h2>
              <button onClick={() => setPickCount(false)} className="rounded-full p-2 text-slate-500 hover:bg-slate-100" aria-label="Close">✕</button></div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{CATEGORIES.filter((c) => c.kind === "count").map((c) => (
              <button key={c.key} onClick={() => chooseSymbol(c.key)} className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-3 text-left text-sm font-medium text-slate-800 hover:border-violet-400 active:bg-violet-50">
                <span className="h-4 w-4 shrink-0 rounded-full" style={{ background: c.color }} />{c.label}</button>))}</div>
            <p className="mt-3 text-xs text-slate-500">Or pick the exact plant, light or fire pit in Products.</p>
          </div>)}

        {/* Drawing: the hint and Close / Undo point / Close shape / Done along the bottom (ArcSite's bottom bar) */}
        {tool !== "select" && !placing && (
          <div className={`${bottomSpot} w-[min(34rem,calc(100%-1.5rem))] rounded-2xl bg-white p-2 shadow-2xl md:w-[min(34rem,calc(100%-8.5rem))] ${panelOpen ? "max-md:hidden md:left-6 md:ml-0 md:max-w-[calc(100%-32rem)] md:translate-x-0" : ""}`}>
            <p className="px-2 pb-2 pt-1 text-xs text-slate-600">{HINT[tool]}{(tool === "lines" || tool === "wall") && draft.length >= 2 ? " Tap the blue length to type it exactly." : ""}</p>
            <div className="flex items-center gap-1.5">
              <button onClick={cancelDraw} className={`${btn} border border-slate-200 text-slate-700`}>✕ Close</button>
              {(tool === "lines" || tool === "wall" || tool === "distance") && <button onClick={() => setDraft(draft.slice(0, -1))} disabled={!draft.length} className={`${btn} border border-slate-200 text-slate-700`} aria-label="Undo point">↶</button>}
              <span className="flex-1" />
              {(tool === "lines" || tool === "wall") && <button onClick={closeLines} disabled={draft.length < 3} className={`${btn} border border-slate-200 text-slate-800`}>Close shape</button>}
              {(tool === "lines" || tool === "wall") && <button onClick={finishLines} disabled={draft.length < 2} className={`${btn} bg-orange-600 text-white`}>Done</button>}
              {tool === "symbol" && <button onClick={() => { const id = symbolShape.current; cancelDraw(); if (id) pick([id]); }} className={`${btn} bg-orange-600 text-white`}>Done</button>}
            </div>
          </div>)}

        {/* Something is picked: ArcSite's bottom bar */}
        {selIds.length > 0 && tool === "select" && !placing && p.canEdit && (
          <div className={`${bottomSpot} flex max-w-[calc(100%-1rem)] items-stretch gap-1.5 md:max-w-[calc(100%-7rem)] ${panelOpen ? "max-md:hidden md:left-3 md:ml-0 md:max-w-[calc(100%-32.5rem)] md:translate-x-0" : ""}`} data-testid="selection-bar">
            {turning && (
              <div className="absolute bottom-full left-1/2 mb-2 flex -translate-x-1/2 items-center gap-1 rounded-xl bg-white p-1 shadow-xl">
                {[-90, -15, -1, 1, 15, 90].map((d) => <button key={d} onClick={() => rotateSel(d)} className="rounded-lg px-2.5 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-100 active:bg-violet-50" aria-label={`Turn ${d} degrees`}>{d < 0 ? "↺" : "↻"} {Math.abs(d)}°</button>)}
              </div>)}
            <div className="flex shrink-0 rounded-2xl bg-white p-1 shadow-2xl">{barAction("deselect", selIds.length > 1 ? `Deselect (${selIds.length})` : "Deselect", ICON.deselect, () => pick([]), "text-slate-500")}</div>
            <div className="flex min-w-0 items-stretch overflow-x-auto rounded-2xl bg-white p-1 shadow-2xl">
              {barAction("move", "Move", ICON.move, () => setFlash("Drag the shape, or the ✥ in its middle, to move it."))}
              {!(sel?.kind === "text") && barAction("rotate", "Rotate", ICON.rotate, () => setTurning(!turning), turning ? "text-orange-600" : "text-slate-700")}
              {barAction("duplicate", "Duplicate", ICON.duplicate, duplicateSel)}
              {!(sel?.kind === "text") && barAction("mirror", "Mirror", ICON.mirror, mirrorSel)}
              {barAction("fit", "Zoom to Fit", ICON.fit, () => fitTo(selIds.flatMap((id) => ftOf.get(id) ?? [])))}
              {sel && sel.kind !== "text" && barAction("products", "Products", ICON.products, () => setPanel(panel === "products" ? "none" : "products"), panel === "products" ? "text-orange-600" : "text-slate-700")}
              {sel && barAction("attributes", "Attributes", ICON.attributes, () => setPanel(panel === "shape" ? "none" : "shape"), panel === "shape" ? "text-orange-600" : "text-slate-700")}
              {selected.some((s) => s.kind === "area" || s.kind === "line") && barAction("dims", selected.every((s) => s.dims || !(s.kind === "area" || s.kind === "line")) ? "Hide Dimensions" : "Add Dimensions", ICON.dims, toggleDims)}
              <details className="confirm-pop flex">
                <summary className="flex min-w-[3.9rem] cursor-pointer list-none flex-col items-center gap-0.5 rounded-xl px-1.5 py-1.5 text-[11px] font-medium text-red-600 hover:bg-red-50">{svg(ICON.trash)}<span>Delete</span></summary>
                <div className="confirm-pop-panel rounded-2xl border border-slate-200 bg-white p-5 text-sm shadow-xl">
                  <p className="font-medium text-slate-900">Delete {selIds.length > 1 ? `${selIds.length} shapes` : sel?.label || "this"}?</p>
                  <p className="mt-1 text-slate-500">You can bring it back with Undo.</p>
                  <button onClick={removeSel} className={`${btn} mt-3 w-full bg-red-600 text-white`}>Yes, delete</button>
                </div>
              </details>
            </div>
          </div>)}
        {flash && panel !== "products" && <div className="absolute left-1/2 top-[4.6rem] z-[1002] max-w-[calc(100%-2rem)] -translate-x-1/2 rounded-xl bg-slate-900/90 px-4 py-2 text-sm text-white shadow-xl md:-ml-[2.9rem]" aria-live="polite">{flash}</div>}

        {/* Lining up a Moasure outline */}
        {placing && (
          <div className="absolute inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-[1003] mx-auto max-w-xl rounded-2xl bg-white p-4 shadow-2xl">
            <p className="text-sm font-semibold text-slate-900">Drag the drawing under the outline until it sits where it belongs, then turn it.</p>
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
        {pad && <LengthPad pad={pad} onClose={() => setPad(null)} />}

        {problem && (
          <div className="absolute inset-x-3 top-16 z-[1004] mx-auto max-w-md rounded-xl bg-red-600 px-4 py-3 text-sm text-white shadow-xl">
            {problem} <button onClick={() => setProblem(null)} className="ml-2 font-semibold underline">OK</button></div>)}
        {!p.canEdit && <p className="absolute bottom-3 left-3 z-[1000] rounded-xl bg-white/95 px-3 py-2 text-xs text-slate-600 shadow">View only</p>}
      </div>
    </div>
  );
}
