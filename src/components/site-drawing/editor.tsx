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
 *  - Multi-Select (tap shapes or drag a box), Symbols (trees, lights… sized in feet), Text, Callout, Measure, Products by section
 * One finger draws; two fingers move and zoom. Once an Apple Pencil touches the screen, the Pencil draws and one finger
 * moves the drawing. Shapes are saved as lat/lng (so the satellite view and Moasure imports line up) and saved by
 * themselves a moment after every change. "Quote" fills in a RyzeOS quote.
 */
import { BrickPath, brickCss } from "./brick-line";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CATEGORIES, categoryOf, categoryForProduct, dashArray, fmtMeasure, footprintFt, isOutline, isReference, itemQty, LINE_COLORS, measureAll, ROLL_FT, symbolFt,
  UNIT_OF, OPS_ITEM, drawOf, START_TOOLS, perOf, finishQty, rollSpec, ownInstall, overOf, palletOf, withOverage, isInstallFor, bestInstallFor, isTurfItem, isTurfInstall, turfLinePrice, turfRolls, coversOf, cutOut, turfRollsXY, rollsText, OPS_FALLBACK, surfaceRank, topFirst, layerCategory, blockOf, wallBlocks, blocksBought, blockLinePrice, isWallInstall, wallHeightText, WALL_H_DEFAULT, WALL_COLORS, wallColor, stoneOf, stoneWallH, stoneSqft, stoneGroups, stoneNote, STONE_LINE_NAME, capOf, capsFor, capGroups, capLineName, capColor, isCmuWall, isFillItem, fillAmount, FILL_IN_DEFAULT, STONE_COLORS, STONE_FACES, STONE_FACE_LABEL, type StoneFace, fringeSqFt, FRINGE_FT_DEFAULT, type Basis, type DrawingData, type DrawFill, type DrawSymbol, type LineLook, type ProductDraw, type Pt, type SatFit, type TraceFit, type Shape, type ShapeItem, type ShapeKind, fillKey } from "@/lib/site-drawing";
import { parseMoasure, placeFlat, UNIT_FT, type Imported, type Unit } from "@/lib/moasure-import";
import { clearMeasure, hasCameraMeasure, measureWithCamera, pendingMeasure, squareDeg, type CameraResult, type PlanShape } from "@/lib/camera-measure";
import { CameraPanel } from "./camera-panel";
import { enqueue, findQueued, isNetworkError, OUTBOX_EVENT, removeOutbox } from "@/lib/offline/outbox";
import { findDrawingSpot, saveDrawing, saveDrawingPicture, makeQuoteFromDrawing, saveKit, copyDrawing, deleteDrawing, saveSymbol, saveLineLook, saveDrawingTrace, removeDrawingTrace } from "@/app/(app)/drawings/actions";
import { readTraceFile } from "./trace-image";
import { drawingPicture } from "./picture";
import { actionErrorText, isServerCrash } from "@/lib/action-error";
import dynamic from "next/dynamic";
import type { PieceMove, YardDesigns } from "./yard-3d";
import type { Pergola3DHandle } from "@/components/pergola/pergola-3d";
import type { Bbq3DHandle } from "@/components/bbq/bbq-3d";
import { PAVER_COLORS, TRAVERTINE_COLORS, SURFACE_COLORS, paverOf, wallLayers, BLOCK_H_IN, RAISE_CATS, type ModelSpot, type DesignTag } from "@/lib/site-drawing";
import { EMPTY_DESIGN, MAX_PERGOLAS, allPergolaLines, designComplete, designPalette, resizePergola, type PergolaChoices, type PergolaDesign, type PergolaPrices } from "@/lib/pergola-design";
import { EMPTY_BBQ, EMPTY_FIREPIT, bbqDeliveryFor, bbqLines, bbqPalette, frontEdge, newFirepit, newIsland, refitIslandItems, toYard, LIMITS as BBQ_LIMITS, type Accessory, type BbqChoices, type BbqDesign, type BbqPrices } from "@/lib/bbq-design";
import { bbqPieces, boxCenter, pergolaPieces, placePieces, sizeAlong, turnDir, turnedCenter } from "@/lib/drawing-designs";
import { saveDrawingDesign, deleteDrawingDesign } from "@/app/(app)/drawings/actions";
import { DOOR_TYPES, doorDef, doorOnWall, nearestWall, type DoorType } from "@/lib/house-doors";
import { flagGlyph, plantGlyph, plantModel, plantModelOf } from "@/lib/plant-models";
import { isPuttingFlag, isPuttName } from "@/lib/site-drawing";
import { PlantModelPicker } from "./plant-model-picker";

// The pergola / BBQ builders (three.js) only load when one of the tools is opened
const PergolaDesigner = dynamic(() => import("@/components/pergola/pergola-designer").then((m) => m.PergolaDesigner), { ssr: false,
  loading: () => <div className="grid min-h-[60vh] place-items-center text-sm text-slate-500">Opening the pergola builder…</div> });
const BbqDesigner = dynamic(() => import("@/components/bbq/bbq-designer").then((m) => m.BbqDesigner), { ssr: false,
  loading: () => <div className="grid min-h-[60vh] place-items-center text-sm text-slate-500">Opening the builder…</div> });

// A fresh 3D picture of a design resized on the drawing, taken off screen (David 2026-12-15)
const Pergola3DShot = dynamic(() => import("@/components/pergola/pergola-3d").then((m) => m.Pergola3D), { ssr: false });
const Bbq3DShot = dynamic(() => import("@/components/bbq/bbq-3d").then((m) => m.Bbq3D), { ssr: false });

// View in 3D: three.js only loads when it's opened
const Yard3DView = dynamic(() => import("./yard-3d").then((m) => m.Yard3DView), { ssr: false,
  loading: () => <div className="fixed inset-0 z-[1200] grid place-items-center bg-[#dfe9f3] text-sm text-slate-500">Building 3D…</div> });
import { builtInFill, fillFor, fillOfChoice, registerFills, type Fill } from "./textures";
import { add, alignNudge, bbox, centroid, dist, edgeNormal, fmtFt, makeFrame, nearestOnSeg, polyArea, pushEdge, raysToLines, regionAt,
  rotateAround, setEdgeLength, simplifyLoop, trimAt, type TrimCut, closeStroke, circlePoints, pointInPoly, sidesOf, cornerIdx, bendSide, refitArcs, arcLength, bulgeForLength, type Side, simplifyPath, snapPoint, sub, type Seg, type XY } from "./geometry";
import { LIB_GROUPS, LIB_OBJECTS, LIB_OUTLINES, libOutlinePts, type LibOutline } from "@/lib/shape-library";
import { ShapeThumb } from "./shape-thumb";

export type DrawProduct = { id: string; name: string; unit: string; price: number; section: string | null; sku: string | null; photo?: boolean;
  /** Has a drawing swatch (the pattern it fills shapes with), how many feet one copy covers, and a cache-buster */
  swatch?: boolean; swatchFt?: number | null; v?: number;
  /** The custom shape (Settings › Drawing shapes) this item is drawn as */
  symbol?: string | null;
  /** The colour and dashes new lines drawn with this item start with (Settings › Drawing shapes › Line looks) */
  look?: LineLook | null;
  /** Design tool settings from the price book (section, draws as, fill, quantity rule) */
  draw?: ProductDraw | null };
type Props = {
  id: string; name: string; data: DrawingData; canEdit: boolean; canKits: boolean;
  customer: { id: string; name: string; address: string };
  products: DrawProduct[]; kits: Record<string, ShapeItem[]>;
  quotes: { id: string; number: number; title: string | null }[];
  linked: { id: string; number: number; status: string; option: string | null } | null;
  provider: "google" | "esri";
  /** "symbol": drawing a custom shape in Settings › Drawing shapes (no customer, quote, products or satellite) */
  mode?: "site" | "symbol";
  symbols?: DrawSymbol[];
  /** Built-in Shapes library shapes a manager took out (Settings › Drawing shapes) */
  libraryHidden?: string[];
  backHref?: string;
  /** What the Fill tool offers (Settings › Drawing shapes › Fill colours & textures) */
  fills?: DrawFill[];
  /** The product list's section order (Price book › Design tool) */
  sectionOrder?: string[];
  /** The Operations & Logistics item for this client (standard or outskirts, by distance from the office) and why */
  ops?: { id: string; note: string } | null;
  /** The client's 3D pergola / BBQ designs, dropped into View in 3D */
  designs?: YardDesigns;
  /** The Pergola / Outdoor kitchen / Fire pit tools (David 2026-12-05): the same builders as the quote's, opened right in the drawing */
  builder?: DrawingBuilder;
};
export type DrawingBuilder = { pergolas: PergolaDesign[]; bbq: BbqDesign | null; quote: number | null; pergolaChoices: PergolaChoices; bbqChoices: BbqChoices;
  prices: BbqPrices; pergolaPrices: PergolaPrices; accessories: Accessory[] };
type BuilderOpen = { kind: "pergola" | "bbq"; start: "island" | "firepit" | null; initial: PergolaDesign | BbqDesign; link?: string | null; /** which pergola (0 = the first) */ index?: number };
const TEXT_SIZES = [{ k: 0.75, l: "S" }, { k: 1, l: "M" }, { k: 1.5, l: "L" }, { k: 2, l: "XL" }, { k: 3, l: "XXL" }];

/** A fill choice's little square (pattern or colour) */
function FillChip({ f, on, onClick }: { f: DrawFill | null; on: boolean; onClick: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => { setUrl(f ? fillOfChoice(f)?.url ?? null : null); }, [f]);
  return <button type="button" onClick={onClick} aria-pressed={on} title={f?.name ?? "No fill"} aria-label={f ? `Fill with ${f.name}` : "No fill (outline only)"}
    className={`flex w-14 shrink-0 flex-col items-center gap-1 rounded-xl p-1 text-[10px] font-medium leading-tight text-slate-700 ${on ? "bg-orange-50 ring-2 ring-orange-500" : "hover:bg-slate-100"}`}>
    <span className="h-9 w-9 rounded-lg border border-slate-300" style={f ? { backgroundImage: url ? `url(${url})` : undefined, backgroundSize: "22px 22px", backgroundColor: "#fff" } : { background: "linear-gradient(135deg,#fff 45%,#ef4444 45%,#ef4444 55%,#fff 55%)" }} />
    <span className="line-clamp-2 w-full text-center">{f?.name ?? "None"}</span></button>;
}
/** The Fill tool's "House" choice: tap inside the house walls and it becomes the house (View in 3D builds its walls and roof). */
const HOUSE_FILL = "house";
function HouseChip({ on, onClick }: { on: boolean; onClick: () => void }) {
  return <button type="button" onClick={onClick} aria-pressed={on} title="House" aria-label="Fill as the house" data-testid="fill-house"
    className={`flex w-14 shrink-0 flex-col items-center gap-1 rounded-xl p-1 text-[10px] font-medium leading-tight text-slate-700 ${on ? "bg-orange-50 ring-2 ring-orange-500" : "hover:bg-slate-100"}`}>
    <span className="grid h-9 w-9 place-items-center rounded-lg border border-slate-300 bg-slate-200 text-lg">🏠</span>
    <span className="w-full text-center">House</span></button>;
}
const PATIO_FILL = "patio";
/** Covered patio (David 2026-12-06): a roof on posts with no walls in 3D. */
function PatioChip({ on, onClick }: { on: boolean; onClick: () => void }) {
  return <button type="button" onClick={onClick} aria-pressed={on} title="Covered patio" aria-label="Fill as a covered patio" data-testid="fill-patio"
    className={`flex w-14 shrink-0 flex-col items-center gap-1 rounded-xl p-1 text-[10px] font-medium leading-tight text-slate-700 ${on ? "bg-orange-50 ring-2 ring-orange-500" : "hover:bg-slate-100"}`}>
    <span className="grid h-9 w-9 place-items-center rounded-lg border border-slate-300 bg-stone-200 text-lg">⛱️</span>
    <span className="w-full text-center">Covered patio</span></button>;
}
type Tool = "select" | "multi" | "erase" | "trim" | "lines" | "arc" | "pen" | "rect" | "circle" | "wall" | "symbol" | "fill" | "distance" | "text" | "callout" | "roll" | "calibrate" | "door" | "imgcal" | "imgmove";
type Group = "draw" | "fill" | "measure" | "annotate" | "multi" | "edit" | "product";
type Panel = "none" | "camera" | "shape" | "list" | "quote" | "import" | "products" | "library";
/** What the next drawn shape becomes: a price book product's type (ArcSite: pick the product, then draw it), or a measurement. */
type DrawAs = { category?: string; productId?: string; measure?: boolean };
type ImportRow = { name: string; closed: boolean; include: boolean; category: string; flat?: [number, number][]; geo?: Pt[]; arcPts?: number[] };
/** `apex`: a curved side's length, written just off the middle of the curve (no dimension line) */
type Dim = { a: XY; b: XY; text: string; color: string; off: number; h?: string; apex?: XY };
type Live = { preview?: Record<string, XY[]>; size?: Record<string, number>; guides?: Seg[]; dims?: Dim[]; loupe?: XY | null; hover?: XY | null;
  box?: [XY, XY]; pen?: XY[]; rect?: [XY, XY]; circle?: [XY, number]; closeAt?: XY | null; willClose?: boolean; moveLine?: [XY, XY]; note?: string; arcs?: Record<string, number[]>; arcLine?: [XY, XY]; rot?: Record<string, number>; lock?: 0 | 1; cal?: [XY, XY];
  /** Delete / Cut tools: what comes off when the finger lifts, in red */
  gone?: { pts: XY[]; closed: boolean }[]; goneDot?: XY };
type Gesture =
  | { k: "pan"; sx: number; sy: number; cx: number; cy: number; moved: boolean; sid: string | null }
  | { k: "pinch"; d0: number; m0: XY; s0: number; w0: XY }
  | { k: "seg"; down: XY; moved: boolean; started: boolean }
  /** Continuous Lines / Wall: one stroke, corners made where the Pencil turns (no lifting). `cur` is the line so far. */
  | { k: "cline"; down: XY; moved: boolean; cur: XY[]; raw: XY[]; fresh: boolean; sid: string | null; hadDraft: boolean }
  | { k: "roll"; a: XY; down: XY; moved: boolean }
  | { k: "cal"; a: XY }
  | { k: "img"; start: XY; x0: number; y0: number }
  | { k: "pen"; pts: XY[]; sid: string | null }
  | { k: "rect"; a: XY; sid: string | null }
  | { k: "circle"; c: XY; sid: string | null }
  /** Arc tool: bending side `side` of a line or outline (or a new arc's only side); `arcDraw` drags out a new arc's ends */
  | { k: "bend"; id: string; side: number; moved: boolean }
  | { k: "arcDraw"; a: XY; sid: string | null }
  | { k: "box"; a: XY; sid: string | null; down: XY }
  | { k: "move"; start: XY; ids: string[]; down: XY; moved: boolean; sid: string | null }
  | { k: "vertex"; id: string; i: number }
  | { k: "edge"; id: string; e: number; start: XY }
  | { k: "rot"; c: XY; a0: number; ids: string[] }
  | { k: "scale"; ids: string[]; anchor: XY; corner: XY }
  | { k: "tap"; h: string; down: XY; moved: boolean }
  /** Delete tool: the shape (or one symbol of a group) under the finger; Cut tool: the piece under the finger */
  | { k: "erase"; hit: EraseHit | null }
  | { k: "trim"; hit: TrimHit | null };
type EraseHit = { id: string; dot?: number };
type TrimHit = { id: string; cut: TrimCut | null; why?: string };
/** `next`: Tab from the inches saves this length and moves on to the next side's (ArcSite; David 2026-12-09) */
type Keypad = { title: string; value: number; apply: (ft: number) => void; next?: (ft: number) => void };

const UNIT_LABEL: Record<string, string> = { EACH: "each", SQFT: "sq ft", LINFT: "lin ft", HOUR: "hr" };
const svg = (d: string, cls = "h-6 w-6") => <svg viewBox="0 0 24 24" className={cls} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>;
const ICON = {
  products: "M20.6 13.4l-7.2 7.2a2 2 0 01-2.8 0L3 13V3h10l7.6 7.6a2 2 0 010 2.8zM7.5 7.5h.01",
  library: "M3 3h7v7H3zM17.5 3.5a3.5 3.5 0 110 7 3.5 3.5 0 010-7zM6.5 14l4 7h-8zM14 14h7v7h-7z",
  multi: "M4 4h3M10 4h4M17 4h3v3M20 10v4M4 10v4M4 17v3h3M10 20h4M13 13l7 3-3 1-1 3z",
  draw: "M12 2l3 7v11H9V9zM9 9h6M12 2v4",
  wall: "M3 5h18v14H3zM3 9.7h18M3 14.3h18M8 5v4.7M15 5v4.7M11.5 9.7v4.6M6 14.3V19M17 14.3V19",
  fill: "M4 4h16v16H4zM4 9l5-5M4 14l10-10M4 19l15-15M9 20l11-11M14 20l6-6",
  measure: "M3 17h18v4H3zM7 17v-3M11 17v-5M15 17v-3M19 17v-5M11 3v9",
  annotate: "M4 4h16v16H4zM8 8h8M12 8v9",
  lines: "M4 6h6v8h10M4 6h.01M20 14h.01",
  pen: "M2 14c2-6 4-6 6 0s4 6 6 0 4-6 6 0",
  rect: "M4 6h16v12H4z",
  circle: "M12 4a8 8 0 100 16 8 8 0 000-16zM12 12h8",
  arc: "M4 19C4 10 10 5 20 5M4 19h.01M20 5h.01",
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
  pergola: "M2 6h20M2 9h20M5 3v3M9.5 3v3M14.5 3v3M19 3v3M4 9v12M20 9v12",
  kitchen: "M3 11h18v9H3zM3 14.5h18M7 11V7h10v4M9 7V4.5M15 7V4.5M8 17.5h2M14 17.5h2",
  door: "M5 21V3h14v18M2 21h20M12 3v18M10 12h0.01M14 12h0.01",
  firepit: "M3 16h18v4H3zM12 3c1.5 2.5 4 4 4 7.5a4 4 0 01-8 0c0-1.8 1-3 2-4 .2 1.6.9 2.5 2 3 .4-2-.3-4.3 0-6.5z",
  cube: "M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 12l8-4.5M12 12L4 7.5M12 12v9",
  undo: "M9 14L4 9l5-5M4 9h11a5 5 0 010 10h-3",
  redo: "M15 14l5-5-5-5M20 9H9a5 5 0 000 10h3",
  layers: "M12 3l9 5-9 5-9-5zM3 13l9 5 9-5",
  image: "M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15.5 9.5a1 1 0 100-.01",
  roll: "M3 7h14v10H3zM17 7a3 5 0 010 10M7 7v10M11 7v10",
  lineStyle: "M3 6h18M3 12h4M10 12h4M17 12h4M3 18h.01M7 18h.01M11 18h.01M15 18h.01M19 18h.01",
  front: "M8 8h12v12H8zM4 4h10v3M4 4v10h3",
  calibrate: "M3 17L17 3l4 4L7 21zM7 13l2 2M10 10l2 2M13 7l2 2",
  search: "M11 4a7 7 0 100 14 7 7 0 000-14zM16 16l5 5",
  camera: "M4 8h3l2-3h6l2 3h3v11H4zM12 10a3.2 3.2 0 100 6.4 3.2 3.2 0 000-6.4z",
  erase: "M7 21h10M5.5 15.5l8.5-8.5 5 5-6 6H8zM9.5 11.5l5 5",
  cut: "M6 5a2.5 2.5 0 100 5 2.5 2.5 0 000-5zM6 14a2.5 2.5 0 100 5 2.5 2.5 0 000-5zM8.2 8.8L20 17M8.2 15.2L20 7",
};
type ToolDef = { key: Tool | "moasure" | "camera" | "image"; label: string; icon: string; measure?: boolean };
const MENUS: Record<Exclude<Group, "product">, ToolDef[]> = {
  draw: [
    { key: "lines", label: "Continuous Lines", icon: ICON.lines },
    { key: "arc", label: "Arc", icon: ICON.arc },
    { key: "pen", label: "Freehand Forms", icon: ICON.pen },
    { key: "rect", label: "Rectangle", icon: ICON.rect },
    { key: "circle", label: "Circle", icon: ICON.circle },
    { key: "symbol", label: "Symbols", icon: ICON.symbol },
    { key: "camera", label: "Measure with camera (test)", icon: ICON.camera },
    { key: "moasure", label: "Measure with Moasure app", icon: ICON.moasure },
    { key: "image", label: "Add image (Moasure layout, plan)", icon: ICON.image },
  ],
  fill: [{ key: "fill", label: "Pick Internal Point", icon: ICON.pick }],
  measure: [
    { key: "distance", label: "Distance", icon: ICON.distance },
    { key: "lines", label: "Area - Polygon", icon: ICON.areaPoly, measure: true },
    { key: "rect", label: "Area - Rectangle", icon: ICON.areaBox, measure: true },
    { key: "circle", label: "Area - Circle", icon: ICON.circle, measure: true },
    { key: "fill", label: "Area - Pick Internal Point", icon: ICON.pick, measure: true },
  ],
  annotate: [
    { key: "text", label: "Text", icon: ICON.text },
    { key: "callout", label: "Callout", icon: ICON.callout },
  ],
  multi: [{ key: "multi", label: "Tap or Box Select", icon: ICON.multi }],
  // a rep asked for a delete tool and a cut tool for lines (2026-12-15)
  edit: [
    { key: "erase", label: "Delete (tap a shape)", icon: ICON.trash },
    { key: "trim", label: "Cut (trim a piece of line)", icon: ICON.cut },
  ],
};
const GROUP_NAME: Record<Group, string> = { draw: "Draw", fill: "Fill Area", measure: "Measure", annotate: "Annotate", multi: "Multi-Select", edit: "Erase", product: "Products" };
/** The ways to draw a product, by what it is (ArcSite's product menu). */
const PRODUCT_TOOLS: Record<ShapeKind, ToolDef[]> = {
  area: [
    { key: "fill", label: "Fill Area - Pick Internal Point", icon: ICON.pick },
    { key: "rect", label: "Draw Area - Rectangle", icon: ICON.areaBox },
    { key: "circle", label: "Draw Area - Circle", icon: ICON.circle },
    { key: "lines", label: "Draw Area - Polygon", icon: ICON.areaPoly },
    { key: "pen", label: "Draw Area - Freehand", icon: ICON.pen },
  ],
  line: [
    { key: "lines", label: "Draw Continuous Lines", icon: ICON.lines },
    { key: "arc", label: "Draw Arc", icon: ICON.arc },
    { key: "pen", label: "Draw Freehand", icon: ICON.pen },
  ],
  count: [{ key: "symbol", label: "Place Symbols", icon: ICON.symbol }],
  text: [],
};
const ROLL_TOOL: ToolDef = { key: "roll", label: `Turf - ${ROLL_FT} ft wide roll`, icon: ICON.roll };
/** Turf (David 2026-12-03, second pass): fill the closed area by tapping inside it; the 15 ft rolls are worked out for it. */
const isTurf = (x: DrawProduct) => isTurfItem(x);
/** Pipe, wire and tubing products bend around the yard, so they start on Freehand. */
const isFreehand = (x: Pick<DrawProduct, "name">) => /drain|pipe|wire|wiring|poly|tube|tubing|conduit|drip/i.test(x.name);
/** A product's shape type on the drawing. One with a custom shape is placed as a symbol, whatever its unit. */
const drawCategory = (x: DrawProduct) => x.symbol ? categoryForProduct({ ...x, unit: "EACH" }) : categoryForProduct(x);
/** The tool the price book set for this product, if it suits how the product is drawn */
const startToolOf = (x: DrawProduct, kind: ShapeKind): Tool | null => {
  const t = drawOf(x)?.tool;
  return t && START_TOOLS.some((s) => s.key === t && (s.kinds as readonly string[]).includes(kind)) ? (t as Tool) : null;
};
/** The ways a product can be drawn. Turf starts on Fill - Pick Internal Point; a single 15 ft roll is still offered last. */
function productTools(x: DrawProduct, manager: boolean): ToolDef[] {
  const kind = categoryOf(drawCategory(x)).kind;
  // the tool the price book says it opens with goes first (Price book › Design tool › Opens with)
  const own = startToolOf(x, kind);
  if (own) { const all = kind === "area" ? [...PRODUCT_TOOLS.area, ROLL_TOOL] : PRODUCT_TOOLS[kind]; const first = all.find((t) => t.key === own); if (first) return [first, ...all.filter((t) => t !== first)]; }
  if (kind === "area" && isTurf(x)) { void manager; return [...PRODUCT_TOOLS.area, ROLL_TOOL]; }
  if (kind === "line" && isFreehand(x)) return [...PRODUCT_TOOLS.line].reverse();
  return PRODUCT_TOOLS[kind];
}
const HINT: Record<Exclude<Tool, "select">, string> = {
  multi: "Tap shapes to add or take them out, or drag a box. Drag any picked shape to move them all.",
  erase: "Tap anything to delete it (it turns red under your finger; slide off it to change your mind). Undo brings it back.",
  trim: "Tap a piece of line to cut it off, up to the nearest crossing line or corner. Slide along to pick the piece; it turns red.",
  lines: "Draw without lifting: a corner goes in wherever you turn. Lines snap to whole feet and straight angles. End on the first corner to close it. Tap off the line to stop.",
  wall: "Draw walls without lifting: a corner goes in wherever you turn. Tap off the wall to stop.",
  arc: "Drag the middle of any side to curve it (drag back to straighten). Or drag on open space from one end to the other, then drag the dot in its middle to bend it. Tap the curve's length to type it.",
  pen: "Draw with your finger or Pencil. Come back to the green dot to close the shape.",
  rect: "Drag from one corner to the opposite corner.",
  circle: "Put your finger or Pencil on the middle and drag out to the edge. Tap the size after to type it exactly.",
  symbol: "Tap to place each one.",
  fill: "Tap inside any closed area to fill it.",
  distance: "Drag (or tap twice) from where the measurement starts to where it ends.",
  text: "Tap where the text goes.",
  callout: "Tap the thing to point at, then where the text goes.",
  roll: `Drag along the yard to roll out the turf. It's ${ROLL_FT} ft wide; drag a short end later to change the length.`,
  door: "Tap the house wall where the door goes. It snaps onto the wall; drag it along the wall after.",
  calibrate: "Drag along something in the satellite picture you know the length of (a garage door, a house wall). Then type its real length.",
  imgcal: "Scale the image: drag from one end of a side you know the length of (a Moasure measurement, a house wall) to the other. Then type its real length.",
  imgmove: "Drag the image to line it up. Two fingers still zoom.",
};
const rid = () => Math.random().toString(36).slice(2, 10);
const usd = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const btn = "inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 py-2.5 text-sm font-semibold active:scale-[.98] disabled:opacity-40";
const field = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base sm:text-sm outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-200";
const baseName = (cat: string) => categoryOf(cat).label.replace(/ \(.*\)$/, "");
const swatch = (cat: string) => (isReference(cat) && cat !== "cutout" ? "#94a3b8" : categoryOf(cat).color);
const ftPerPxAt = (lat: number, zoom: number) => (156543.03392 * Math.cos((lat * Math.PI) / 180)) / 2 ** zoom * 3.280839895;
/** Lines and outlines can take a line look (colour, dashes); walls and measurements keep theirs. */
const KIND_RANK: Record<ShapeKind, number> = { area: 0, line: 1, count: 2, text: 3 };
const styleable = (s: Shape) => (s.kind === "line" || s.kind === "area") && s.category !== "structure" && s.category !== "dimension";
const pathD = (pts: XY[], closed: boolean) => pts.length ? `M${pts.map((p) => `${p[0]},${p[1]}`).join("L")}${closed ? "Z" : ""}` : "";

/** Which basis makes sense for a product on a shape: sq ft items on areas use the area, lin ft items on areas use the perimeter. */
function defaultBasis(kind: ShapeKind, unit: string): Basis {
  if (kind === "area" && unit === "LINFT") return "perimeter";
  if ((kind === "area" && unit !== "SQFT") || (kind === "line" && unit !== "LINFT")) return "fixed";
  return "measure";
}
/** Block wall items are priced per block but measured along the wall */
const basisFor = (kind: ShapeKind, x: DrawProduct): Basis => (blockOf(x) || (kind === "area" && isFillItem(x)) ? "measure" : defaultBasis(kind, x.unit));
/** The area has fill dirt on it (priced by sq ft × its height, David 2026-12-15) */
const hasFillItem = (s: Shape, byId: Map<string, DrawProduct>) => s.kind === "area" && s.items.some((it) => it.basis !== "fixed" && isFillItem(byId.get(it.productId)));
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
function ProductThumb({ x, sym }: { x: DrawProduct; sym?: DrawSymbol }) {
  const cat = categoryForProduct(x), c = categoryOf(cat);
  if (sym) {
    const pad = Math.max(sym.w, sym.h) * 0.08 + 0.3;
    return <svg viewBox={`${-sym.w / 2 - pad} ${-sym.h / 2 - pad} ${sym.w + pad * 2} ${sym.h + pad * 2}`} className="h-16 w-16 rounded-lg border border-slate-200 bg-white">
      {sym.parts.filter((pt) => pt.kind === "area" || pt.kind === "line").map((pt, i) => <path key={i} d={pathD(pt.pts, pt.kind === "area")} fill={pt.kind === "area" ? "#fff" : "none"} stroke={pt.color ?? "#111827"} strokeWidth={1.2} vectorEffect="non-scaling-stroke" />)}
    </svg>;
  }
  // the look set in the price book (Design tool): pattern or plain colour, outline colour and dashes
  const pat = x.draw?.pattern, edge = x.look?.color ? { outline: `3px ${x.look.dash === "brick" ? "double" : x.look.dash ?? "solid"} ${x.look.color}`, outlineOffset: "-3px" } : {};
  if (c.kind === "area" && pat === "none" && x.draw?.fill) return <span className="h-16 w-16 rounded-lg" style={{ background: `${x.draw.fill}99`, ...edge }} />;
  if (c.kind === "area" && pat && pat !== "none") { const t = builtInFill(pat); if (t) return <span className="h-16 w-16 rounded-lg" style={{ backgroundImage: `url(${t.url})`, backgroundSize: "48px 48px", ...edge }} />; }
  if (x.swatch) return <span className="h-16 w-16 rounded-lg border border-slate-200" style={{ backgroundImage: `url(/settings/price-book/swatch/${x.id}?v=${x.v ?? 0})`, backgroundSize: "cover", ...edge }} />;
  // eslint-disable-next-line @next/next/no-img-element
  if (x.photo) return <img src={`/settings/price-book/photo/${x.id}`} alt="" loading="lazy" className="h-16 w-16 rounded-lg object-cover" />;
  const tex = c.kind === "area" ? builtInFill(cat) : null;
  if (tex) return <span className="h-16 w-16 rounded-lg" style={{ backgroundImage: `url(${tex.url})`, backgroundSize: "48px 48px", ...edge }} />;
  if (c.kind === "line") { const lc = x.look?.color ?? c.color, solid = x.look?.dash == null && !!x.look?.color;
    return <span className="flex h-16 w-16 items-center justify-center">{x.look?.dash === "brick" ? <span className="block h-2.5 w-14" style={brickCss(lc)} /> : <span className="block h-1.5 w-14 rounded" style={{ background: solid ? lc : x.look?.dash === "dotted" ? `radial-gradient(circle, ${lc} 45%, transparent 50%) 0 0 / 8px 6px repeat-x` : `repeating-linear-gradient(90deg, ${lc} 0 12px, transparent 12px 18px)` }} />}</span>; }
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
    if (k === "tab") {
      if (on === "in" && pad.next) { const v = (Number(ft) || 0) + (Number(inch) || 0) / 12; if (v > 0) { pad.next(v); return; } }
      setOn(on === "ft" ? "in" : "ft"); setFresh(true); return;
    }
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
        <button onClick={() => press("tab")} className={`${k} text-xl`} aria-label={on === "in" && pad.next ? "Next side" : "Feet / inches"}>{on === "ft" ? "in →" : pad.next ? "next ⇥" : "← ft"}</button>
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
  // Fill colours & textures (David 2026-12-03): what the Fill tool fills with when no product is picked, and the next text's size
  useMemo(() => registerFills(p.fills ?? []), [p.fills]);
  const [fillWith, setFillWith] = useState<string | null>(null);
  /** Arc tool: the arc just drawn, which shows the dot to bend it */
  const [arcNew, setArcNew] = useState<string | null>(null);
  const [textSize, setTextSize] = useState(1);
  const [drawAs, setDrawAs] = useState<DrawAs>({});
  const [menu, setMenu] = useState<Group | null>(null);
  const [pickCount, setPickCount] = useState(false);
  const [symbolCat, setSymbolCat] = useState<string>("tree");
  const [draft, setDraft] = useState<XY[]>([]);
  const [selIds, setSelIds] = useState<string[]>([]);
  /** Show in design (David 2026-12-16): a quote line tapped in the Quote panel, the shapes that make it, and which one is in view (-1 = all) */
  const [spot, setSpot] = useState<{ key: string; name: string; ids: string[]; at: number } | null>(null);
  /** The quote line opened in the Quote panel (its "Show in design" button) */
  const [openLine, setOpenLine] = useState<string | null>(null);
  /** Which pop-up sits above the bottom bar: Rotate's angles, Line's styles and colours, or Layer's front/back */
  const [pop, setPop] = useState<"turn" | "style" | "layer" | "rolls" | "fillpick" | null>(null);
  const [sat, setSat] = useState<SatFit>(p.data.sat ?? { rot: 0, scale: 1, dx: 0, dy: 0 });
  const [bgMenu, setBgMenu] = useState<"menu" | "rotate" | "image" | "find" | null>(null);
  /** Find address on the satellite (David 2026-12-09): what was typed, the matches, and whether the drawing moves along */
  const [find, setFind] = useState<{ q: string; busy: boolean; spots: { label: string; lat: number; lng: number }[]; error?: string; bring: boolean }>({ q: "", busy: false, spots: [], bring: true });
  /** Add image (David 2026-12-09): a Moasure layout / screenshot / plan under the drawing to trace over */
  const [trace, setTrace] = useState<TraceFit | null>(p.data.trace ?? null);
  const traceInput = useRef<HTMLInputElement>(null);
  const symbolMode = p.mode === "symbol";
  /** Line looks per product (saved by managers); starts from the price book's, changes here show straight away */
  const [looks, setLooks] = useState<Record<string, LineLook | null>>(() => Object.fromEntries(p.products.map((x) => [x.id, x.look ?? null])));
  // Ryze's own shapes (Settings › Drawing shapes) and the Shapes library's built-in objects
  const symbolById = useMemo(() => new Map([...LIB_OBJECTS, ...(p.symbols ?? [])].map((x) => [x.id, x as DrawSymbol])), [p.symbols]);
  const libThumbs = useMemo(() => LIB_OUTLINES.map((o) => ({ o, pts: libOutlinePts(o, o.w, o.h) })), []);
  /** Shapes library (David 2026-12-10): what's searched, and the outline being sized before it's placed */
  const [lsearch, setLsearch] = useState("");
  const [libSize, setLibSize] = useState<{ o: LibOutline; w: string; h: string } | null>(null);
  const [panel, setPanel] = useState<Panel>("none");
  /** "phone": no signal, so the latest version is saved on this phone and uploads later (src/lib/offline) */
  const [save, setSave] = useState<"saved" | "saving" | "dirty" | "error" | "phone">("saved");
  const [imp, setImp] = useState<{ file: string; rows: ImportRow[]; unit: Unit; unitKnown: boolean; kind: Imported["kind"]; error?: string; /** measured with the camera: how, for the shape's notes */ camera?: string } | null>(null);
  /** Measure with camera (David 2026-12-26): what the app measured, until it's placed. Only in app builds that have the camera screen. */
  const [cam, setCam] = useState<CameraResult | null>(null);
  /** Marking the sides of an outline as house or yard wall (David 2026-12-26): the outline being marked */
  const [marking, setMarking] = useState<string | null>(null);
  const [canCamera, setCanCamera] = useState(false);
  useEffect(() => {
    if (!p.canEdit || p.mode === "symbol" || !hasCameraMeasure()) return;
    setCanCamera(true);
    let on = true;
    pendingMeasure(p.id).then((r) => { if (on && r) { setCam(r); setPanel("camera"); } }).catch(() => { /* nothing kept */ });
    return () => { on = false; };
  }, [p.id, p.canEdit, p.mode]);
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
  /** View in 3D, and where the pergola / BBQ designs were moved to in it */
  const [show3d, setShow3d] = useState(false);
  const [models, setModels] = useState<ModelSpot[]>(p.data.models ?? []);
  /** The Pergola / Outdoor kitchen / Fire pit builders: the designs as last saved, and the one open now */
  const [built, setBuilt] = useState<{ pergolas: PergolaDesign[]; bbq: BbqDesign | null }>({ pergolas: p.builder?.pergolas ?? [], bbq: p.builder?.bbq ?? null });
  /** The Pergola tool's little menu once the drawing has a pergola: open one of them, or start another (David 2026-12-05) */
  const [pergolaMenu, setPergolaMenu] = useState(false);
  /** Doors tool (David 2026-12-05): the door picked to put on the house, and its little menu */
  const [doorType, setDoorType] = useState<DoorType>("slider6");
  const [doorMenu, setDoorMenu] = useState(false);
  const [building, setBuilding] = useState<BuilderOpen | null>(null);
  const symbolShape = useRef<string | null>(null);

  // ───── the canvas: feet around a fixed origin, a view (centre in feet, pixels per foot) and the screen size ─────
  const origin = useRef<Pt>(p.data.origin ?? p.data.center).current;
  const frame = useMemo(() => makeFrame(origin), [origin]);
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [view, setView] = useState(() => {
    const [cx, cy] = makeFrame(origin).toFt(p.data.center);
    // a custom shape is small (a 12 ft kitchen), so its grid starts zoomed in
    const s = p.mode === "symbol" ? 24 : p.data.satellite !== false ? 1 / ftPerPxAt(p.data.center[0], p.data.zoom) : 8;
    return { cx, cy, s: Math.min(200, Math.max(0.3, s)) };
  });
  const viewRef = useRef(view); viewRef.current = view;
  const latest = useRef({ name, shapes, satellite, sat, models, trace }); latest.current = { name, shapes, satellite, sat, models, trace };
  const fileInput = useRef<HTMLInputElement>(null);

  const measured = useMemo(() => measureAll(shapes), [shapes]);
  const productById = useMemo(() => new Map(p.products.map((x) => [x.id, x])), [p.products]);
  const ftOf = useMemo(() => new Map(shapes.map((s) => [s.id, s.points.map(frame.toFt)])), [shapes, frame]);
  const sel = selIds.length === 1 ? shapes.find((s) => s.id === selIds[0]) ?? null : null;
  const selected = useMemo(() => shapes.filter((s) => selIds.includes(s.id)), [shapes, selIds]);
  const shapeById = useMemo(() => new Map(shapes.map((s) => [s.id, s])), [shapes]);
  /** Curved sides follow their corners: after a drag, push, typed length, turn or stretch, each one is a true arc again. */
  const refit = useCallback((id: string, next: XY[], arcs?: number[]) => {
    const s = shapeById.get(id);
    if (arcs || !s?.arcPts?.length) return next;
    return refitArcs(ftOf.get(id) ?? [], next, s.kind === "area", s.arcPts);
  }, [shapeById, ftOf]);
  const ptsOf = useCallback((id: string) => { const pv = live.preview?.[id]; return pv ? refit(id, pv, live.arcs?.[id]) : ftOf.get(id) ?? []; }, [live.preview, live.arcs, ftOf, refit]);
  /** The corner-to-corner sides of a line or outline (a curved side counts as one side) */
  const sidesFor = useCallback((s: Shape, pts: XY[]): Side[] => sidesOf(pts, s.kind === "area", live.arcs?.[s.id] ?? s.arcPts), [live.arcs]);
  /** The custom shape a symbol is drawn as (its product has one in Settings › Drawing shapes) */
  const symOf = useCallback((s: Shape) => {
    if (s.kind !== "count") return undefined;
    // placed from the Shapes library, else its product's shape
    const id = s.sym ?? (s.items[0] ? productById.get(s.items[0].productId)?.symbol : null);
    return id ? symbolById.get(id) : undefined;
  }, [productById, symbolById]);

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
  /** Everything that gets saved: shapes, satellite fit, 3D models and the trace image (autosave and Make quote both use this). */
  const currentData = useCallback((): DrawingData => {
    const { shapes: s, satellite: on, sat: fit, models: ms, trace: tr } = latest.current, v = viewRef.current;
    const center = frame.toLL([v.cx, v.cy]);
    const zoom = Math.log2((156543.03392 * Math.cos((center[0] * Math.PI) / 180) * 3.280839895) * v.s);
    return { center, zoom, shapes: s, satellite: on, origin, sat: fit, ...(ms.length ? { models: ms } : {}), ...(tr && !symbolMode ? { trace: tr } : {}) };
  }, [frame, origin, symbolMode]);
  // The quote's drawing picture after the quote lines followed an edit: drawn on the phone a few seconds after the last change
  const [synced, setSynced] = useState<number | null>(null);
  const picTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const picArgs = useRef<{ name: string; sub: string; native: number; products: typeof productById; symbols: typeof symbolById } | null>(null);
  const quotePicLater = useCallback(() => {
    if (picTimer.current) clearTimeout(picTimer.current);
    picTimer.current = setTimeout(async () => {
      picTimer.current = null;
      const a = picArgs.current;
      if (!a) return;
      const pic = await drawingPicture({ ...currentData(), zoom: 20 }, a.name, a.sub, a.native, a.products, a.symbols).catch(() => null);
      if (pic) await saveDrawingPicture(p.id, pic).catch(() => {});
    }, 2500);
  }, [currentData, p.id]);
  const flush = useCallback(async () => {
    if (!p.canEdit) return;
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    setSave("saving");
    const n = latest.current.name, data = currentData();
    try {
      const r = await (symbolMode ? saveSymbol(p.id, n, data) : saveDrawing(p.id, n, data));
      setSave("saved");
      // the draft quote followed the edit (David 2026-12-16): say so, and redraw its picture once drawing stops
      if (!symbolMode && r && "quote" in r && typeof r.quote === "number") { setSynced(r.quote); quotePicLater(); }
      // an older copy still waiting on the phone must not land on top of this newer one
      if (!symbolMode) { const old = await findQueued(`drawing:${p.id}`).catch(() => null); if (old) await removeOutbox(old.id).catch(() => {}); }
    } catch (e) {
      // No signal: keep this version on the phone (it replaces any older one waiting) and upload it later.
      if (!symbolMode && isNetworkError(e)) {
        try {
          await enqueue({ kind: "drawing", key: `drawing:${p.id}`, label: `Drawing: ${n || "Design"} (${p.customer.name})`, payload: { drawingId: p.id, name: n, data } });
          setSave("phone"); return;
        } catch { /* phone storage full or blocked: fall through to the retry note */ }
      }
      setSave("error");
    }
  }, [p.id, p.canEdit, p.customer.name, currentData, symbolMode, quotePicLater]);
  // Opened again before the signal came back: carry on from the copy waiting on this phone, not the older server one.
  useEffect(() => {
    if (symbolMode || !p.canEdit) return;
    let live = true;
    findQueued(`drawing:${p.id}`).then((q) => {
      const d = q?.payload.data as DrawingData | undefined;
      if (!live || !q || !d || !Array.isArray(d.shapes)) return;
      setShapes(d.shapes); setName(String(q.payload.name ?? p.name)); setSatellite(d.satellite !== false);
      if (d.sat) setSat(d.sat);
      if (d.trace) setTrace(d.trace);
      setSave("phone");
    }).catch(() => {});
    // and once the phone has uploaded it, say Saved
    const sent = () => findQueued(`drawing:${p.id}`).then((q) => { if (live && !q) setSave((v) => (v === "phone" ? "saved" : v)); }).catch(() => {});
    window.addEventListener(OUTBOX_EVENT, sent);
    return () => { live = false; window.removeEventListener(OUTBOX_EVENT, sent); };
  }, [p.id, p.name, p.canEdit, symbolMode]);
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
  const setPts = (map0: Record<string, XY[]>, extra?: Record<string, Partial<Shape>>) => {
    // doors stay on the house wall when they're dragged (David 2026-12-05)
    const map = { ...map0 };
    for (const s of shapes) if (s.category === "door" && map[s.id]) map[s.id] = resnapDoor(map[s.id], null, map0);
    for (const id of Object.keys(map)) map[id] = refit(id, map[id], extra?.[id]?.arcPts);
    return commit(shapes.map((s) => (map[s.id] || extra?.[s.id] ? { ...s, ...(map[s.id] ? { points: map[s.id].map(frame.toLL) } : {}), ...(extra?.[s.id] ?? {}) } : s)));
  };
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

  const pick = useCallback((ids: string[], open: Panel = "none") => { setSelIds(ids); setPop(null); setMenu(null); setPanel(open); }, []);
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
  const finishShape = useCallback((ptsFt: XY[], kind: ShapeKind, opts: { wall?: boolean; dimension?: boolean; lock?: Shape["lock"]; fill?: string | null; house?: boolean; patio?: boolean; circle?: boolean } = {}) => {
    const product = drawAs.productId ? productById.get(drawAs.productId) : undefined;
    // A border or curbing product closed into a loop stays a line (its linear feet), not a pink-filled area
    if (kind === "area" && !drawAs.measure && ((product && categoryOf(drawCategory(product)).kind === "line") || (!product && drawAs.category && categoryOf(drawAs.category).kind === "line"))) {
      kind = "line"; ptsFt = [...ptsFt, ptsFt[0]];
    }
    if (ptsFt.length < (kind === "area" ? 3 : kind === "line" ? 2 : 1)) return null;
    const pts = ptsFt.map(frame.toLL);
    let category: string;
    if (opts.wall) category = "structure";
    else if (opts.house) category = "house";
    else if (opts.patio) category = "patio";
    else if (opts.dimension) category = "dimension";
    else if (drawAs.measure) category = kind === "area" ? "reference" : "reference_line";
    else if (kind === "count") category = drawAs.category ?? symbolCat;
    else if (drawAs.category) category = categoryOf(drawAs.category).kind === kind ? drawAs.category : `${kind === "area" ? "area" : kind}_other`;
    else category = kind === "area" ? "outline" : "line_outline";
    const sym = product?.symbol ? symbolById.get(product.symbol) : undefined;
    // a custom shape priced by the foot or square foot: its own size is the quantity (a 12 ft kitchen is 12 lin ft)
    const symFactor = sym && product ? (product.unit === "LINFT" ? Math.round(Math.max(sym.w, sym.h) * 10) / 10 : product.unit === "SQFT" ? Math.round(sym.w * sym.h) : 1) : 1;
    const items: ShapeItem[] = product ? [{ productId: product.id, basis: basisFor(kind, product), factor: symFactor }]
      : isReference(category) ? [] : (kits[category] ?? []).filter((i) => productById.has(i.productId));
    const base = opts.wall ? "Wall" : opts.house ? "House" : opts.patio ? "Covered patio" : opts.dimension ? "Dimension" : drawAs.measure ? "Measurement" : product ? product.name
      : kind === "area" && isOutline(category) ? "Outline" : kind === "line" && isOutline(category) ? "Line" : baseName(category);
    const same = shapes.filter((s) => s.label.startsWith(base)).length;
    const look = product && (kind === "line" || kind === "area") && !opts.wall && !opts.dimension ? looks[product.id] : null;
    const s: Shape = { id: rid(), kind, category, label: `${base}${same ? ` ${same + 1}` : ""}`, points: pts, items, ...(opts.lock ? { lock: opts.lock } : {}), ...(opts.fill && kind === "area" ? { fill: opts.fill } : {}),
      ...(look?.color ? { color: look.color } : {}), ...(look?.dash ? { dash: look.dash } : {}), ...(opts.circle && kind === "area" ? { circle: true } : {}) };
    commit([...shapes, s]);
    return s;
  }, [drawAs, kits, symbolCat, productById, shapes, commit, frame, symbolById, looks]);
  /** Fills an outline with a type (Turf, Pavers…): it takes that type's default items and name. */
  const filled = (s: Shape, category: string, extra?: ShapeItem): Shape => {
    const named = /^(outline|line|measurement)( \d+)?$/i.test(s.label.trim()) || !s.label.trim() || CATEGORIES.some((k) => s.label.startsWith(baseName(k.key)));
    const same = shapes.filter((x) => x.category === category && x.id !== s.id).length;
    let items = s.items.length || isReference(category) || extra ? s.items : (kits[category] ?? []).filter((i) => productById.has(i.productId));
    if (extra && !items.some((i) => i.productId === extra.productId)) items = [...items, extra];
    const pname = extra ? productById.get(extra.productId)?.name : null;
    // remember the outline it was, so deleting the product puts the outline back
    const from = s.from ?? (isOutline(s.category) || (isReference(s.category) && !isReference(category)) ? { category: s.category, label: s.label } : null);
    return { ...s, category, label: named ? `${pname ?? baseName(category)}${same && !pname ? ` ${same + 1}` : ""}` : s.label, items, ...(from && !isReference(category) ? { from } : {}) };
  };
  const fill = (s: Shape, category: string) => commit(shapes.map((x) => (x.id === s.id ? filled(s, category) : x)));
  /** A product goes on a shape: an outline is filled with the product's type, a filled shape gets it as another item. */
  const productOnShape = (s: Shape, x: DrawProduct): Shape => {
    const cat = drawCategory(x), kind = categoryOf(cat).kind;
    const item: ShapeItem = { productId: x.id, basis: basisFor(s.kind, x), factor: 1 };
    const typed = isOutline(s.category) || (isReference(s.category) && s.category !== "cutout" && s.category !== "structure" && s.category !== "dimension");
    const look = looks[x.id];
    if (typed) {
      const f = filled(s, kind === s.kind ? cat : `${s.kind === "area" ? "area" : s.kind}_other`, item);
      return look && !s.color && !s.dash ? { ...f, ...(look.color ? { color: look.color } : {}), ...(look.dash ? { dash: look.dash } : {}) } : f;
    }
    // Filled over (David 2026-12-11): pavers or turf filled on top of ground prep both stay priced, and the one you'd see from
    // above becomes what the area is (its look, type, name and legend row). Prep / demo filled over pavers just goes underneath.
    if (s.kind === "area" && kind === "area" && surfaceRank(layerOf(x)) > 0) {
      const tops = topFirst(s.items, layerCat), was = tops[0] ? productById.get(tops[0].productId) : undefined;
      const wasRank = tops.length ? surfaceRank(layerCat(tops[0].productId) ?? "") : surfaceRank(s.category);
      if (surfaceRank(layerOf(x)) >= wasRank) return showOnTop(s, x, item, was);
    }
    return s.items.some((i) => i.productId === x.id) ? s : { ...s, items: [...s.items, item] };
  };
  const itemCat = (id: string) => { const pr = productById.get(id); return pr ? drawCategory(pr) : null; };
  /** Which fill shows on top: ground prep and removal never do, even when they're in the Turf section (2026-12-14) */
  const layerOf = (x: DrawProduct) => (x.symbol ? drawCategory(x) : layerCategory(x));
  const layerCat = (id: string) => { const pr = productById.get(id); return pr ? layerOf(pr) : null; };
  /** `x` goes on top of an area that's already filled: first item, its type, its name (if the name was the old product's) and its look. */
  const showOnTop = (s: Shape, x: DrawProduct, item: ShapeItem, was: DrawProduct | undefined): Shape => {
    const cat = drawCategory(x), old = s.items.find((i) => i.productId === x.id);
    const rest = s.items.filter((i) => i.productId !== x.id), wasLook = was ? looks[was.id] : undefined, look = looks[x.id];
    const named = !s.label.trim() || (was && s.label.startsWith(was.name)) || s.label.startsWith(baseName(s.category));
    const ownLook = (s.color || s.dash) && !(wasLook && (s.color ?? null) === (wasLook.color ?? null) && (s.dash ?? null) === (wasLook.dash ?? null));
    const { color: _c, dash: _d, ...bare } = s; void _c; void _d;
    return { ...(ownLook ? s : bare), category: cat, items: [old ?? item, ...rest], label: named ? x.name : s.label,
      ...(ownLook ? {} : { ...(look?.color ? { color: look.color } : {}), ...(look?.dash ? { dash: look.dash } : {}) }) };
  };
  /** An item came off an area: if it was the one showing, the next one down shows (pavers removed → ground prep shows again). */
  const withoutItem = (s: Shape, k: number): Shape => {
    const items = s.items.filter((_, j) => j !== k), gone = s.items[k];
    if (s.kind !== "area" || !gone || itemCat(gone.productId) !== s.category || !items.length) return { ...s, items };
    const next = topFirst(items, layerCat)[0], np = productById.get(next.productId);
    if (!np) return { ...s, items };
    const nc = drawCategory(np), gp = productById.get(gone.productId);
    if (categoryOf(nc).kind !== "area") return { ...s, items };
    const { color: _c, dash: _d, ...bare } = s, look = looks[np.id]; void _c; void _d;
    return { ...bare, category: nc, items: [next, ...items.filter((i) => i !== next)], label: gp && s.label.startsWith(gp.name) ? np.name : s.label,
      ...(look?.color ? { color: look.color } : {}), ...(look?.dash ? { dash: look.dash } : {}) };
  };
  /** A shape was drawn. Like ArcSite, the tool stays on for the next one and nothing pops up: products are picked later. */
  const afterDraw = (s: Shape | null) => {
    setDraft([]); setLive({});
    if (!s) return;
    if (drawAs.measure || s.category === "dimension") {
      const m = measureAll([s]).get(s.id)!;
      setFlash(s.category === "dimension" ? `Measured ${fmtFt(m.measure)}` : `Measured ${fmtMeasure(m.measure, s.kind)}${s.kind === "area" ? ` · ${Math.round(m.perimeter)} ft around` : ""}`);
    }
  };
  // ───── Shapes library (David 2026-12-10): ready-made shapes dropped in the middle of the screen at real size ─────
  const nextLabel = (base: string, taken: Shape[] = shapes) => { const n = taken.filter((s) => s.label.startsWith(base)).length; return `${base}${n ? ` ${n + 1}` : ""}`; };
  /** Covered patio over pavers (David 2026-12-15): the patio is a roof on top, so whatever area is already there (pavers, turf,
   *  a property outline, a fill colour) stays drawn, in 3D and priced, and the patio is added as its own shape over it. Only a
   *  bare outline (nothing on it yet) turns into the patio itself. */
  const asPatio = (list: Shape[], ids: string[]): { list: Shape[]; added: string[] } => {
    const out: Shape[] = [], added: string[] = [];
    for (const s of list) {
      if (!ids.includes(s.id) || s.kind !== "area" || s.category === "patio") { out.push(s); continue; }
      if (isOutline(s.category) && !s.fill && !s.items.length) { out.push({ ...filled(s, "patio"), items: [], fill: null }); continue; }
      // already a patio on this exact spot: don't stack another one
      const twin = list.find((x) => x.category === "patio" && x.kind === "area" && x.points.length === s.points.length && x.points.every((p, i) => p[0] === s.points[i][0] && p[1] === s.points[i][1]));
      if (twin) continue;
      const roof: Shape = { id: rid(), kind: "area", category: "patio", label: nextLabel("Covered patio", [...list, ...out]), points: s.points.map((p) => [p[0], p[1]] as Pt), items: [],
        ...(s.z ? { z: s.z } : {}), ...(s.circle ? { circle: true } : {}), ...(s.arcPts?.length ? { arcPts: [...s.arcPts] } : {}) };
      out.push(s, roof); added.push(roof.id);
    }
    return { list: out, added };
  };
  /** A product put on a shape. On a covered patio it goes on a new area under the patio (pavers under the roof), so the patio stays. */
  const putProduct = (list: Shape[], target: Shape, x: DrawProduct): { list: Shape[]; shape: Shape } => {
    if (target.kind === "area" && target.category === "patio") {
      const base: Shape = { id: rid(), kind: "area", category: "outline", label: "Outline", points: target.points.map((p) => [p[0], p[1]] as Pt), items: [],
        ...(target.z ? { z: target.z } : {}), ...(target.circle ? { circle: true } : {}), ...(target.arcPts?.length ? { arcPts: [...target.arcPts] } : {}) };
      const under = productOnShape(base, x);
      return { list: list.flatMap((s) => (s.id === target.id ? [under, s] : [s])), shape: under };
    }
    const next = productOnShape(target, x);
    return { list: next === target ? list : list.map((s) => (s.id === target.id ? next : s)), shape: next };
  };
  const libPlaced = (added: Shape[], note: string) => {
    if (!added.length) return;
    commit([...shapes, ...added]); cancelDraw(); setLibSize(null); pick(added.map((x) => x.id));
    setFlash(note);
  };
  /** An outline (rectangle, kidney pool…) at the size typed: a plain closed outline to fill, or water for pools and spas. */
  const placeOutline = (o: LibOutline, w: number, h: number) => {
    const v = viewRef.current, pts = libOutlinePts(o, w, h).map(([x, y]) => frame.toLL([x + v.cx, y + v.cy]));
    const s: Shape = { id: rid(), kind: "area", category: o.category, label: nextLabel(o.name), points: pts, items: [], ...(o.circle ? { circle: true } : {}) };
    libPlaced([s], `${o.name} placed, ${o.circle ? `${fmtFt(w)} across` : `${fmtFt(w)} × ${fmtFt(o.square ? w : h)}`}. Drag it into place${o.category === "cutout" ? "" : ", then fill it with a product"}.`);
  };
  /** An object (patio set, car…) or one of Ryze's own shapes: one piece you can move and turn. Ryze's own shapes attached to a
   *  price book item come in priced, like picking that item; ones set to "outlines" come in as loose outlines to fill. */
  const placeLibSymbol = (sy: DrawSymbol) => {
    const v = viewRef.current, at = (x: number, y: number) => frame.toLL([x + v.cx, y + v.cy]);
    if (sy.asOutlines) {
      const added: Shape[] = [];
      for (const pt of sy.parts) {
        const pts = pt.pts.map(([x, y]) => at(x, y)), cat = pt.kind === "text" ? "text" : pt.category;
        if (pt.kind === "text") { if (pt.label && pts[0]) added.push({ id: rid(), kind: "text", category: "text", label: pt.label, points: [pts[0]], items: [] }); continue; }
        if (pts.length < (pt.kind === "area" ? 3 : pt.kind === "line" ? 2 : 1)) continue;
        const base = isOutline(cat) ? (pt.kind === "area" ? "Outline" : "Line") : baseName(cat);
        added.push({ id: rid(), kind: pt.kind, category: cat, label: nextLabel(base, [...shapes, ...added]), points: pts,
          items: isReference(cat) ? [] : (kits[cat] ?? []).filter((i) => productById.has(i.productId)), ...(pt.color ? { color: pt.color } : {}), ...(pt.dash ? { dash: pt.dash } : {}) });
      }
      libPlaced(added, `${sy.name} placed. Drag it into place, then fill its outlines with products.`);
      return;
    }
    const prod = sy.id.startsWith("lib:") ? undefined : p.products.find((x) => x.symbol === sy.id);
    const factor = prod ? (prod.unit === "LINFT" ? Math.round(Math.max(sy.w, sy.h) * 10) / 10 : prod.unit === "SQFT" ? Math.round(sy.w * sy.h) : 1) : 1;
    const pc = prod ? drawCategory(prod) : "object";
    const s: Shape = { id: rid(), kind: "count", category: categoryOf(pc).kind === "count" ? pc : "feature", label: nextLabel(prod?.name ?? sy.name), points: [at(0, 0)],
      items: prod ? [{ productId: prod.id, basis: basisFor("count", prod), factor }] : [], sym: sy.id };
    libPlaced([s], `${sy.name} placed${prod ? `, priced as ${prod.name}` : ""}. Drag it into place and Turn it to fit.`);
  };

  const addText = (pts: XY[]) => {
    const s: Shape = { id: rid(), kind: "text", category: "text", label: pts.length > 1 ? "Note" : "Text", points: pts.map(frame.toLL), items: [], ...(textSize !== 1 ? { size: textSize } : {}) };
    commit([...shapes, s]); setDraft([]); setTool("select"); pick([s.id], "shape");
  };
  /** Fill - Pick Internal Point: the closed area around the tap becomes a shape (or fills the shape that already is it). */
  const fillAt = (w: XY) => {
    const region = regionAt(w, segsExcept());
    if (!region) { setFlash("That spot isn't inside a closed shape. Close the outline first, or tap inside it."); return; }
    const ra = polyArea(region), rc = centroid(region);
    const sames = shapes.filter((s) => s.kind === "area" && (ftOf.get(s.id)?.length ?? 0) >= 3 && Math.abs(polyArea(ftOf.get(s.id)!) - ra) < Math.max(0.5, ra * 0.01) && dist(centroid(ftOf.get(s.id)!), rc) < 0.5);
    const product = drawAs.productId ? productById.get(drawAs.productId) : undefined;
    // a covered patio over pavers is two shapes on one spot: a patio fill finds the patio, a product finds what's under it
    const same = !product && !drawAs.measure && fillWith === PATIO_FILL ? sames.find((s) => s.category === "patio") ?? sames[0]
      : sames.find((s) => s.category !== "patio") ?? sames[0];
    // House: the area inside the walls becomes the house (not priced)
    if (!product && !drawAs.measure && fillWith === PATIO_FILL) {
      if (same) commit(asPatio(shapes, [same.id]).list);
      else if (!finishShape(region, "area", { patio: true })) return;
      setFlash("Covered patio filled. Pick a flat roof or one that matches the house, then tap 3D.");
      return;
    }
    if (!product && !drawAs.measure && fillWith === HOUSE_FILL) {
      if (same) commit(shapes.map((s) => (s.id === same.id ? filled(s, "house") : s)));
      else if (!finishShape(region, "area", { house: true })) return;
      setFlash("House filled. Tap 3D to see it built.");
      return;
    }
    // a fill colour or texture (no product): just the look, not priced
    if (!product && !drawAs.measure && fillWith) {
      if (same) { commit(shapes.map((s) => (s.id === same.id ? { ...s, fill: fillWith } : s))); setFlash("Filled"); }
      else if (finishShape(region, "area", { fill: fillWith })) setFlash("Filled");
      return;
    }
    if (same) {
      if (product) { const r = putProduct(shapes, same, product); if (r.list !== shapes) commit(r.list); }
      // with a product picked, keep filling (ArcSite): nothing gets picked, so the next product tap picks the next product
      if (product) setFlash(`${product.name} fills ${Math.round(ra).toLocaleString()} sq ft`);
      else if (drawAs.measure) setFlash(`Measured ${Math.round(ra).toLocaleString()} sq ft`);
      else pick([same.id], panel === "products" ? "products" : "none");
      return;
    }
    const s = finishShape(region, "area");
    if (s && product) setFlash(`${product.name} fills ${Math.round(ra).toLocaleString()} sq ft`);
    else if (s && drawAs.measure) setFlash(`Measured ${Math.round(ra).toLocaleString()} sq ft`);
    else if (s) pick([s.id], panel === "products" ? "products" : "none");
  };
  /** The house's walls in feet: house outlines (closed) and Wall lines (open). `moved` = points being moved right now. */
  const houseWalls = (moved?: Record<string, XY[]>) => shapes.filter((s) => (s.kind === "area" && s.category === "house") || (s.kind === "line" && s.category === "structure"))
    .map((s) => ({ pts: moved?.[s.id] ?? ftOf.get(s.id) ?? [], closed: s.kind === "area" }));
  const pickDoor = (k: DoorType) => {
    setDoorMenu(false); setMenu(null);
    if (!houseWalls().length) { setFlash("Draw the house first: outline it, then Fill › House (or draw its walls with Wall)."); return; }
    cancelDraw(); pick([]); setDoorType(k); setTool("door");
  };
  const placeDoor = (w: XY) => {
    const d = doorDef(doorType), hit = nearestWall(w, houseWalls(), Math.max(4, 30 / view.s));
    if (!hit) { setFlash("Tap right on a house wall."); return; }
    const ab = doorOnWall(hit, d.width);
    if (!ab) { setFlash(`That wall is too short for a ${d.short} (${d.width} ft).`); return; }
    const s: Shape = { id: rid(), kind: "line", category: "door", label: d.label, points: ab.map(frame.toLL), items: [], doorType: d.key, z: 8 };
    commit([...shapes, s]); setTool("select"); pick([s.id]);
    setFlash(`${d.label} on the house. Tap 3D to see it.`);
  };
  /** A door moved, or turned into another type: back onto the nearest wall (it keeps its width unless `width` is given). */
  const resnapDoor = (pts: XY[], width: number | null, moved?: Record<string, XY[]>): XY[] => {
    if (pts.length < 2) return pts;
    const c: XY = [(pts[0][0] + pts[1][0]) / 2, (pts[0][1] + pts[1][1]) / 2], hit = nearestWall(c, houseWalls(moved), 6);
    return (hit && doorOnWall(hit, width ?? dist(pts[0], pts[1]))) || pts;
  };
  const placeSymbol = (w: XY) => {
    // custom shapes (an outdoor kitchen) are one shape each, so each can be turned on its own
    const pr = drawAs.productId ? productById.get(drawAs.productId) : undefined;
    if (pr?.symbol && symbolById.has(pr.symbol)) { finishShape([w], "count"); return; }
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
  /** Freehand Forms: the closed loop this stroke makes, if any (ending near the start, crossing over it, or a short tail). Pipe,
   *  wire and border products only close when the stroke really ends back on its start. */
  const penLoop = (pts: XY[]): XY[] | null => {
    let path = 0;
    for (let i = 1; i < pts.length; i++) path += dist(pts[i - 1], pts[i]);
    const px = path * view.s;
    if (px < 80 || pts.length < 4) return null;
    const lineOnly = !drawAs.measure && !!drawAs.category && categoryOf(drawAs.category).kind === "line";
    if (lineOnly) return dist(pts[0], pts[pts.length - 1]) * view.s < 30 ? pts : null;
    return closeStroke(pts, Math.max(48, Math.min(px * 0.15, 120)) / view.s);
  };
  const loupeFor = (e: { pointerType: string }, sp: XY) => (e.pointerType === "mouse" ? null : sp);

  /** Lines and outlines whose sides can be curved (not circles, turf rolls, doors, measurements or builder footprints) */
  const bendable = (s: Shape) => (s.kind === "line" || s.kind === "area") && !s.circle && !s.lock && !s.design && s.category !== "door" && s.category !== "dimension";
  /** Arc tool: the side under the finger (a curved side counts as one side) */
  const sideAt = (w: XY): { id: string; side: number } | null => {
    let best: { id: string; side: number } | null = null, bd = 24 / view.s;
    for (const s of shapes) {
      if (!bendable(s)) continue;
      const pts = ftOf.get(s.id) ?? [];
      if (pts.length < 2 || cornerIdx(pts.length, s.arcPts).length > 60) continue;
      for (const sd of sidesOf(pts, s.kind === "area", s.arcPts)) {
        const run = [pts[sd.a], ...sd.inner.map((i) => pts[i]), pts[sd.b]];
        for (let i = 0; i + 1 < run.length; i++) { const d = nearestOnSeg(w, run[i], run[i + 1]).d; if (d < bd) { bd = d; best = { id: s.id, side: sd.k }; } }
      }
    }
    return best;
  };
  /** The line or outline side nearest the finger, within reach: the shape, which segment and how far along it */
  const segAt = (w: XY, ok: (s: Shape) => boolean = () => true) => {
    let best: { s: Shape; i: number; t: number } | null = null, bd = 22 / view.s;
    for (const s of shapes) {
      if ((s.kind !== "line" && s.kind !== "area") || !ok(s)) continue;
      const pts = ftOf.get(s.id) ?? [], N = s.kind === "area" ? pts.length : pts.length - 1;
      for (let i = 0; i < N; i++) { const r = nearestOnSeg(w, pts[i], pts[(i + 1) % pts.length]); if (r.d < bd) { bd = r.d; best = { s, i, t: r.t }; } }
    }
    return best;
  };
  /** Delete tool: what's under the finger. Symbols and text first, then the nearest line or outline side, then a filled area
   *  tapped inside (tapping inside an empty outline or the property outline doesn't delete it: tap its line). */
  const eraseAt = (w: XY, el: Element | null): EraseHit | null => {
    const sid = el?.closest("[data-sid]")?.getAttribute("data-sid") ?? null, under = sid ? shapeById.get(sid) : undefined;
    let s: Shape | undefined = under && (under.kind === "count" || under.kind === "text") ? under : undefined;
    if (!s) s = segAt(w)?.s;
    if (!s && under && under.kind === "area" && !isOutline(under.category) && under.category !== "reference") s = under;
    if (!s) return null;
    if (s.kind === "count" && s.points.length > 1) {
      // a group of symbols (trees placed one after another): just the one under the finger
      const pts = ftOf.get(s.id) ?? [];
      let dot = 0; pts.forEach((q, i) => { if (dist(q, w) < dist(pts[dot], w)) dot = i; });
      return { id: s.id, dot };
    }
    return { id: s.id };
  };
  const erasePreview = (h: EraseHit | null): Partial<Live> => {
    const s = h ? shapeById.get(h.id) : undefined;
    if (!h || !s) return {};
    const pts = ftOf.get(s.id) ?? [];
    if (s.kind === "count" || s.kind === "text") return { goneDot: pts[h.dot ?? 0] };
    return { gone: [{ pts, closed: s.kind === "area" }] };
  };
  /** Cut tool: the piece of line under the finger, or why that shape can't be cut */
  const trimAtW = (w: XY): TrimHit | null => {
    const b = segAt(w);
    if (!b) return null;
    const s = b.s;
    if (s.lock || s.design || s.category === "door") return { id: s.id, cut: null, why: "That one can't be cut. Use Delete to take it off." };
    if (s.kind === "area" && !isOutline(s.category) && s.category !== "reference") return { id: s.id, cut: null, why: "Cut works on lines and outlines that aren't filled. Use Delete to take this one off." };
    const pts = ftOf.get(s.id) ?? [];
    return { id: s.id, cut: trimAt(pts, s.kind === "area", s.arcPts, b.i, b.t, segsExcept([s.id]), !!s.circle) };
  };
  const applyTrim = (h: TrimHit) => {
    const s = shapeById.get(h.id);
    if (!s) return;
    if (!h.cut) { if (h.why) setFlash(h.why); return; }
    const cutFt = fmtFt(h.cut.gone.reduce((t, q, i) => (i ? t + dist(h.cut!.gone[i - 1], q) : 0), 0));
    if (h.cut.whole) { removeIds([s.id], true); setFlash("Nothing crossed it, so the whole line came off. Undo brings it back."); return; }
    // an outline that loses a piece is an open line now
    const cat = s.kind === "area" ? (s.category === "outline" ? "line_outline" : s.category === "reference" ? "reference_line" : s.category) : s.category;
    const pieces = h.cut.keep.map((k, j): Shape => {
      const { circle: _c, arcPts: _a, subtractFrom: _f, ...rest } = s; void _c; void _a; void _f;
      // a priced line keeps its product on every piece (each priced by its own length); a set number stays on the first piece only
      return { ...rest, id: j ? rid() : s.id, kind: "line", category: cat, points: k.pts.map(frame.toLL), ...(k.arcPts.length ? { arcPts: k.arcPts } : {}),
        items: j ? s.items.filter((it) => it.basis !== "fixed") : s.items };
    });
    commit(shapes.flatMap((x) => (x.id === s.id ? pieces : [x.subtractFrom === s.id ? { ...x, subtractFrom: null } : x])));
    setFlash(`Cut off ${cutFt}.`);
  };
  const snapDraw = (raw: XY, last: XY | null, cur: XY[] = draft) => {
    const own = cur.length >= 3 ? [cur[0]] : [];
    return snapPoint(raw, { last, pts: [...cornersExcept(), ...own, ...cur.slice(0, -1)], segs: segsExcept(), tolFt, step });
  };
  /** Live picture of the segment being drawn: blue dimension, green guides, the magnifier. */
  const segLive = (hover: XY, sp: XY | null, guides: Seg[], cur: XY[] = draft) => {
    const last = cur[cur.length - 1];
    const dims: Dim[] = last && dist(last, hover) > 0.05 ? [{ a: last, b: hover, text: fmtFt(dist(last, hover)), color: "#2563eb", off: 22 }] : [];
    setLive({ hover, guides, loupe: sp, dims: [...dims, ...greenGuides([hover], segsExcept())] });
  };

  const onDown = (e: React.PointerEvent) => {
    if (!box.current || placingRef.current) return;
    const sp = localXY(e);
    pointers.current.set(e.pointerId, { x: sp[0], y: sp[1], type: e.pointerType });
    if (e.pointerType === "pen") penSeen.current = true;
    try { box.current.setPointerCapture(e.pointerId); } catch { /* still works */ }
    setMenu(null); setPergolaMenu(false); setDoorMenu(false);
    if (pointers.current.size === 2) {
      // second finger: whatever the first finger started becomes a pinch (an unfinished drag is dropped)
      if (g.current?.k === "pen" || g.current?.k === "rect" || g.current?.k === "circle" || g.current?.k === "box") setLive({});
      if (g.current && ["move", "vertex", "edge", "rot", "scale", "bend", "arcDraw"].includes(g.current.k)) setLive({});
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
    if ((fingerPans && tool !== "imgmove") || !p.canEdit) { g.current = { k: "pan", sx: sp[0], sy: sp[1], cx: view.cx, cy: view.cy, moved: false, sid: null }; return; }
    if (h?.startsWith("ab:") && (tool === "select" || tool === "arc")) {
      const [, id, k] = h.split(":");
      g.current = { k: "bend", id, side: Number(k), moved: false };
      setLive({ loupe: loupeFor(e, sp) });
      return;
    }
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
      case "multi":
        // tap-to-add: dragging a picked shape moves the whole group; anywhere else taps a shape in or drags a box
        if (sid && selIds.includes(sid)) g.current = { k: "move", start: w, ids: selIds, down: sp, moved: false, sid };
        else g.current = { k: "box", a: w, sid, down: sp };
        return;
      case "lines": case "wall": {
        const last = draft[draft.length - 1];
        if (last && dist(toS(last), sp) < 34) {
          // starting on the end of the line: keep drawing it
          g.current = { k: "cline", down: sp, moved: false, cur: draft, raw: [last], fresh: false, sid, hadDraft: true };
          setLive({ hover: last, loupe: loupeFor(e, sp) });
          return;
        }
        // starting anywhere else: the line in progress is finished ("tap off the line to stop"), and this may start a new one
        const hadDraft = draft.length > 0;
        if (hadDraft) finishOpen(draft);
        const s0 = snapDraw(w, null, []);
        g.current = { k: "cline", down: sp, moved: false, cur: [s0.p], raw: [s0.p], fresh: true, sid, hadDraft };
        setDraft([s0.p]); setLive({ hover: s0.p, loupe: loupeFor(e, sp), guides: s0.guides });
        return;
      }
      case "roll": { const a = snapPoint(w, { pts: cornersExcept(), segs: segsExcept(), tolFt, step }).p; g.current = { k: "roll", a, down: sp, moved: false }; setLive({ loupe: loupeFor(e, sp) }); return; }
      case "calibrate": case "imgcal": g.current = { k: "cal", a: w }; setLive({ cal: [w, w], loupe: loupeFor(e, sp) }); return;
      case "imgmove": if (trace && !trace.locked) g.current = { k: "img", start: w, x0: trace.x, y0: trace.y }; return;
      case "distance": {
        const last = draft[draft.length - 1] ?? null;
        if (!last) { const s0 = snapDraw(w, null); setDraft([s0.p]); setLive({ hover: s0.p, loupe: loupeFor(e, sp), guides: s0.guides }); g.current = { k: "seg", down: sp, moved: false, started: true }; return; }
        const s1 = snapDraw(w, last); segLive(s1.p, loupeFor(e, sp), s1.guides);
        g.current = { k: "seg", down: sp, moved: false, started: false };
        return;
      }
      case "arc": {
        // on a side: bend it; on open space: drag out a new arc's two ends
        const hit = sideAt(w);
        if (hit) { g.current = { k: "bend", id: hit.id, side: hit.side, moved: false }; setLive({ loupe: loupeFor(e, sp) }); return; }
        const a = snapDraw(w, null, []).p;
        g.current = { k: "arcDraw", a, sid }; setArcNew(null); setLive({ arcLine: [a, a], loupe: loupeFor(e, sp) });
        return;
      }
      case "pen": g.current = { k: "pen", pts: [w], sid }; setLive({ pen: [w], loupe: loupeFor(e, sp) }); return;
      case "rect": { const a = snapPoint(w, { pts: cornersExcept(), segs: segsExcept(), tolFt, step }).p; g.current = { k: "rect", a, sid }; setLive({ rect: [a, a], loupe: loupeFor(e, sp) }); return; }
      case "circle": { const c = snapPoint(w, { pts: cornersExcept(), segs: segsExcept(), tolFt, step }).p; g.current = { k: "circle", c, sid }; setLive({ circle: [c, 0], loupe: loupeFor(e, sp) }); return; }
      case "erase": { const hit = eraseAt(w, el); g.current = { k: "erase", hit }; setLive({ ...erasePreview(hit), loupe: loupeFor(e, sp) }); return; }
      case "trim": { const hit = trimAtW(w); g.current = { k: "trim", hit }; setLive({ gone: hit?.cut ? [{ pts: hit.cut.gone, closed: false }] : [], loupe: loupeFor(e, sp) }); return; }
      default: g.current = { k: "tap", h: `tool:${tool}`, down: sp, moved: false };
    }
  };

  const onMove = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId)) {
      // hover with a mouse while drawing lines: show where the next corner lands
      if (e.pointerType === "mouse" && tool === "distance" && draft.length && box.current) {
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
      case "cline": {
        if (!G.moved && Math.hypot(sp[0] - G.down[0], sp[1] - G.down[1]) < 6) return;
        G.moved = true;
        G.raw.push(w);
        const anchor = G.cur[G.cur.length - 1];
        // A corner goes in where the stroke turns: the point that strays furthest from a straight line back to the last corner
        if (dist(anchor, w) * view.s > 24 && G.raw.length > 3) {
          let best = -1, bd = 0;
          for (let i = 1; i < G.raw.length - 1; i++) { const d = nearestOnSeg(G.raw[i], anchor, w).d; if (d > bd) { bd = d; best = i; } }
          if (best > 0 && bd * view.s > 14 && dist(G.raw[best], anchor) * view.s > 20 && dist(G.raw[best], w) * view.s > 14) {
            const c = snapDraw(G.raw[best], anchor, G.cur).p;
            if (dist(c, anchor) > 0.05) {
              if (G.cur.length >= 3 && dist(c, G.cur[0]) < 0.05) { g.current = null; closeDraft(G.cur); return; }
              G.cur = [...G.cur, c]; setDraft(G.cur);
            }
            G.raw = [c, ...G.raw.slice(best + 1)];
          }
        }
        const s1 = snapDraw(w, G.cur[G.cur.length - 1], G.cur);
        segLive(s1.p, loupeFor(e, sp), s1.guides, G.cur);
        return;
      }
      case "roll": {
        if (!G.moved && Math.hypot(sp[0] - G.down[0], sp[1] - G.down[1]) < 6) return;
        G.moved = true;
        const dx = w[0] - G.a[0], dy = w[1] - G.a[1], along = Math.abs(dx) >= Math.abs(dy);
        const L = Math.max(step, Math.round(Math.abs(along ? dx : dy) / step) * step), sL = Math.sign(along ? dx : dy) || 1, sW = Math.sign(along ? dy : dx) || 1;
        const b: XY = along ? [G.a[0] + sL * L, G.a[1] + sW * ROLL_FT] : [G.a[0] + sW * ROLL_FT, G.a[1] + sL * L];
        const x0 = Math.min(G.a[0], b[0]), x1 = Math.max(G.a[0], b[0]), y0 = Math.min(G.a[1], b[1]), y1 = Math.max(G.a[1], b[1]);
        setLive({ rect: [G.a, b], lock: along ? 1 : 0, loupe: loupeFor(e, sp), note: `${fmtFt(ROLL_FT)} × ${fmtFt(L)} · ${Math.round(L * ROLL_FT).toLocaleString()} sq ft`,
          dims: [{ a: [x0, y0], b: [x1, y0], text: fmtFt(x1 - x0), color: "#2563eb", off: -22 }, { a: [x0, y1], b: [x0, y0], text: fmtFt(y1 - y0), color: "#2563eb", off: -22 }] });
        return;
      }
      case "cal": setLive({ cal: [G.a, w], loupe: loupeFor(e, sp), dims: [{ a: G.a, b: w, text: fmtFt(dist(G.a, w)), color: "#dc2626", off: 22 }] }); return;
      case "img": setTrace((t) => (t ? { ...t, x: G.x0 + w[0] - G.start[0], y: G.y0 + w[1] - G.start[1] } : t)); return;
      case "pen": {
        const last = G.pts[G.pts.length - 1];
        if (dist(last, w) * view.s < 2) return;
        G.pts.push(w);
        setLive({ pen: [...G.pts], loupe: loupeFor(e, sp), closeAt: G.pts[0], willClose: !!penLoop(G.pts) });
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
      case "circle": {
        const r = Math.round(dist(G.c, w) / (step / 2)) * (step / 2);
        const area = Math.PI * r * r;
        setLive({ circle: [G.c, r], loupe: loupeFor(e, sp), dims: r > 0 ? [{ a: G.c, b: [G.c[0] + r, G.c[1]], text: fmtFt(r), color: "#2563eb", off: 0 }] : [],
          note: r > 0 ? `${fmtFt(r * 2)} across · ${Math.round(area).toLocaleString()} sq ft` : undefined });
        return;
      }
      case "box": setLive({ box: [G.a, w] }); return;
      case "tap": if (Math.hypot(sp[0] - G.down[0], sp[1] - G.down[1]) > 8) G.moved = true; return;
      // Delete / Cut: slide to pick what comes off; lifting off nothing takes nothing
      case "erase": G.hit = eraseAt(w, document.elementFromPoint(e.clientX, e.clientY)); setLive({ ...erasePreview(G.hit), loupe: loupeFor(e, sp) }); return;
      case "trim": G.hit = trimAtW(w); setLive({ gone: G.hit?.cut ? [{ pts: G.hit.cut.gone, closed: false }] : [], loupe: loupeFor(e, sp) }); return;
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
        const s = shapes.find((x) => x.id === G.id);
        if (!s) return;
        // a callout's bend: dragging the middle of a straight arrow adds the bend point
        const pts = s.kind === "text" && G.i === 2 && (ftOf.get(G.id)?.length ?? 0) === 2 ? [...(ftOf.get(G.id) ?? []), w] : ftOf.get(G.id) ?? [];
        const closed = s.kind === "area", n = pts.length;
        // straight-angle snapping is to the corner before it (not to a point along a curve)
        const cs = cornerIdx(n, s.arcPts), ci = cs.indexOf(G.i), pc = ci > 0 ? cs[ci - 1] : closed ? cs[cs.length - 1] : cs.length > 1 ? cs[1] : -1;
        const prev = s.arcPts?.length ? (pc >= 0 && pc !== G.i ? pts[pc] : null) : G.i > 0 ? pts[G.i - 1] : closed ? pts[n - 1] : n > 1 ? pts[1] : null;
        const others = [...cornersExcept([G.id]), ...pts.filter((_, j) => j !== G.i)];
        const sn = s.kind === "text" ? { p: w, guides: [] } : s.kind === "count" ? { p: [Math.round(w[0] / step) * step, Math.round(w[1] / step) * step] as XY, guides: [] }
          : snapPoint(w, { last: prev, pts: others, segs: segsExcept([G.id]), tolFt, step });
        const next = pts.map((q, j) => (j === G.i ? sn.p : q));
        setLive({ preview: { [G.id]: next }, guides: sn.guides, loupe: loupeFor(e, sp), dims: s.kind === "count" || s.kind === "text" ? [] : greenGuides([sn.p], segsExcept([G.id])) });
        return;
      }
      case "arcDraw": {
        const b = snapDraw(w, G.a, []);
        const L = dist(G.a, b.p);
        setLive({ arcLine: [G.a, b.p], guides: b.guides, loupe: loupeFor(e, sp), dims: L > 0.05 ? [{ a: G.a, b: b.p, text: fmtFt(L), color: "#2563eb", off: 22 }] : [] });
        return;
      }
      case "bend": {
        const s = shapeById.get(G.id), pts = ftOf.get(G.id) ?? [];
        if (!s) return;
        const sd = sidesOf(pts, s.kind === "area", s.arcPts)[G.side];
        if (!sd) return;
        G.moved = true;
        const A = pts[sd.a], B = pts[sd.b], c = dist(A, B), nr = edgeNormal(A, B), M: XY = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
        // the middle of the curve follows the finger straight out from the side; snaps to whole (or half) feet, and back to straight
        let h = (w[0] - M[0]) * nr[0] + (w[1] - M[1]) * nr[1];
        const hs = step >= 1 ? step / 2 : step;
        h = Math.abs(h) * view.s < 10 ? 0 : Math.round(h / hs) * hs;
        h = Math.max(-c * 1.5, Math.min(c * 1.5, h));
        const bent = bendSide(pts, s.kind === "area", s.arcPts, G.side, h), apex: XY = [M[0] + nr[0] * h, M[1] + nr[1] * h];
        const dims: Dim[] = h ? [{ a: A, b: B, apex, text: `⌒ ${fmtFt(arcLength(c, h))}`, color: "#2563eb", off: Math.sign(h) * 20 }, { a: M, b: apex, text: fmtFt(Math.abs(h)), color: "#16a34a", off: 0 }]
          : [{ a: A, b: B, text: fmtFt(c), color: "#2563eb", off: 20 }];
        setLive({ preview: { [G.id]: bent.pts }, arcs: { [G.id]: bent.arcPts }, dims, loupe: loupeFor(e, sp) });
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
        const preview: Record<string, XY[]> = {}, rot: Record<string, number> = {};
        for (const id of G.ids) {
          preview[id] = rotateAround(ftOf.get(id) ?? [], G.c, (deg * Math.PI) / 180);
          const s = shapes.find((x) => x.id === id);
          if (s && (symOf(s) || s.design)) rot[id] = (s.rot ?? 0) + deg;
        }
        setLive({ preview, rot, note: `Turned ${deg}°` });
        return;
      }
      case "scale": {
        const { anchor: an, corner: co } = G;
        const ow = co[0] - an[0], oh = co[1] - an[1];
        const nwRaw = w[0] - an[0], nhRaw = w[1] - an[1];
        const nw = Math.abs(ow) < 1e-6 ? ow : Math.sign(nwRaw || ow) * Math.max(step, Math.round(Math.abs(nwRaw) / step) * step);
        const nh = Math.abs(oh) < 1e-6 ? oh : Math.sign(nhRaw || oh) * Math.max(step, Math.round(Math.abs(nhRaw) / step) * step);
        let sx = Math.abs(ow) < 1e-6 ? 1 : nw / ow, sy = Math.abs(oh) < 1e-6 ? 1 : nh / oh;
        const single = G.ids.length === 1 ? shapes.find((s) => s.id === G.ids[0]) : null;
        // a circle stays round: both ways grow by the bigger stretch
        if (single?.circle) { const k = Math.abs(sx) > Math.abs(sy) ? Math.abs(sx) : Math.abs(sy); sx = Math.sign(sx || 1) * k; sy = Math.sign(sy || 1) * k; }
        if (single?.kind === "count" && single.points.length === 1) {
          const sz = Math.max(0.5, Math.abs(nw));
          setLive({ size: { [single.id]: sz }, note: `${fmtFt(sz)} wide` });
          return;
        }
        const preview: Record<string, XY[]> = {};
        for (const id of G.ids) preview[id] = (ftOf.get(id) ?? []).map(([x, y]) => [an[0] + (x - an[0]) * sx, an[1] + (y - an[1]) * sy]);
        const fw = ow * sx, fh = oh * sy;
        const x0 = Math.min(an[0], an[0] + fw), x1 = Math.max(an[0], an[0] + fw), y0 = Math.min(an[1], an[1] + fh), y1 = Math.max(an[1], an[1] + fh);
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
      case "cline": {
        const hover = live.hover;
        setLive({});
        if (!G.moved) {
          if (!G.fresh) return; // a tap on the end of the line: nothing to do
          setDraft([]);
          // a tap with nothing being drawn: put the tool down and pick what was tapped
          if (!G.hadDraft) { cancelDraw(); if (G.sid) pick([G.sid]); }
          return;
        }
        const last = G.cur[G.cur.length - 1];
        const end = hover ?? snapDraw(w, last, G.cur).p;
        if (dist(last, end) > 0.05) {
          if (G.cur.length >= 3 && dist(end, G.cur[0]) < 0.05) { closeDraft(G.cur); return; }
          setDraft([...G.cur, end]);
        } else if (G.cur.length < 2) setDraft([]);
        else setDraft(G.cur);
        return;
      }
      case "roll": {
        const r = live.rect, e2 = live.lock;
        setLive({});
        const [a, b]: [XY, XY] = G.moved && r ? r : [G.a, [G.a[0] + ROLL_FT, G.a[1] + ROLL_FT]];
        const s = finishShape([a, [b[0], a[1]], b, [a[0], b[1]]], "area", { lock: { w: ROLL_FT, e: G.moved && e2 !== undefined ? e2 : 1 } });
        if (s) setFlash(`${s.label}: ${fmtFt(Math.abs(b[0] - a[0]))} × ${fmtFt(Math.abs(b[1] - a[1]))} = ${Math.round(Math.abs((b[0] - a[0]) * (b[1] - a[1]))).toLocaleString()} sq ft`);
        return;
      }
      case "cal": {
        setLive({});
        const L = dist(G.a, w);
        if (L * view.s < 20) { setFlash("Drag along something you know the length of."); return; }
        if (tool === "imgcal") { setPad({ title: "Real length of that line", value: L, apply: (v) => { scaleTrace(G.a, w, v); cancelDraw(); setBgMenu("image"); } }); return; }
        setPad({ title: "Real length of that line", value: L, apply: (v) => { calibrate(G.a, w, v); cancelDraw(); } });
        return;
      }
      case "img": later(); return;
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
      case "arcDraw": {
        const ln = live.arcLine;
        setLive({});
        if (!ln || dist(ln[0], ln[1]) < 0.5) { if (G.sid) { cancelDraw(); pick([G.sid]); } else setFlash("Drag from one end of the arc to the other, or drag the middle of a side to curve it."); return; }
        const made = finishShape([ln[0], ln[1]], "line");
        if (made) { setArcNew(made.id); setFlash("Now drag the dot in the middle to bend it."); }
        return;
      }
      case "bend": {
        const pv = live.preview, arcs = live.arcs;
        setLive({});
        if (!G.moved) { if (tool === "arc") setFlash("Drag the side to curve it."); return; }
        if (pv && arcs) setPts(pv, { [G.id]: { arcPts: arcs[G.id] ?? [] } });
        return;
      }
      case "pen": {
        setLive({});
        const pts = G.pts;
        if (pts.length < 3 || Math.hypot(sp[0] - toS(pts[0])[0], sp[1] - toS(pts[0])[1]) < 6 && pts.length < 6) { cancelDraw(); if (G.sid) pick([G.sid]); return; }
        let path = 0;
        for (let i = 1; i < pts.length; i++) path += dist(pts[i - 1], pts[i]);
        const pathPx = path * view.s, eps = 1.5 / view.s;
        const loop = penLoop(pts);
        if (loop) {
          const simple = simplifyLoop(loop, eps);
          if (simple.length >= 3) { afterDraw(finishShape(simple, "area")); return; }
        }
        if (pathPx <= 20) { afterDraw(null); return; }
        // an open stroke: its ends join any line or corner they finish on, so Fill can find the closed area
        const open = simplifyPath(pts, eps);
        const near = (q: XY) => snapPoint(q, { pts: cornersExcept(), segs: segsExcept(), tolFt: 22 / view.s, step, free: false });
        const stick = (q: XY) => { const sn = near(q); return sn.on === "point" || sn.on === "line" ? sn.p : q; };
        if (open.length >= 2) { open[0] = stick(open[0]); open[open.length - 1] = stick(open[open.length - 1]); }
        afterDraw(open.length >= 2 ? finishShape(open, "line") : null);
        return;
      }
      case "circle": {
        const c = live.circle;
        setLive({});
        if (!c || c[1] < 0.25) { cancelDraw(); if (G.sid) pick([G.sid]); return; }
        const s = finishShape(circlePoints(c[0], c[1]), "area", { circle: true });
        if (s) setFlash(`${s.label}: ${fmtFt(c[1] * 2)} across = ${Math.round(Math.PI * c[1] * c[1]).toLocaleString()} sq ft`);
        afterDraw(s);
        return;
      }
      case "rect": {
        const r = live.rect;
        setLive({});
        const [a, b] = r ?? [G.a, G.a];
        if (Math.abs(b[0] - a[0]) < 0.25 || Math.abs(b[1] - a[1]) < 0.25) { cancelDraw(); if (G.sid) pick([G.sid]); return; }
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
        if (!hit.length) { setFlash("Nothing is all the way inside that box."); return; }
        setSelIds([...new Set([...selIds, ...hit])]);
        return;
      }
      case "move": case "vertex": case "edge": case "rot": {
        const pv = live.preview, rot = live.rot;
        setLive({});
        if (G.k === "move" && !G.moved) {
          if (tool === "multi" && G.sid) setSelIds(selIds.filter((x) => x !== G.sid));
          else if (G.sid && selIds.length > 1) pick([G.sid]);
          return;
        }
        if (pv) setPts(pv, rot ? Object.fromEntries(Object.entries(rot).map(([id, r]) => [id, { rot: r }])) : undefined);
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
      case "erase": case "trim": {
        setLive({});
        if (e.type === "pointercancel") return;
        if (!G.hit) { setFlash(G.k === "erase" ? "Nothing there. Tap right on a line or shape." : "No line there. Tap right on the piece to cut off."); return; }
        if (G.k === "erase") applyErase(G.hit); else applyTrim(G.hit);
        return;
      }
    }
  };

  /** Distance: the second end finishes the measurement, and the tool stays on for the next one. */
  const addCorner = (q: XY, cur: XY[]) => {
    const last = cur[cur.length - 1];
    if (last && dist(last, q) < 0.05) return;
    if (cur.length >= 1) afterDraw(finishShape([cur[0], q], "line", { dimension: true }));
    else setDraft([q]);
  };
  /** Continuous Lines / Wall ended by tapping off it: an open line (a measurement with 3+ corners closes into an area by itself). */
  const finishOpen = (cur: XY[]) => {
    if (cur.length < 2) { setDraft([]); return; }
    if (tool === "wall") afterDraw(finishShape(cur, "line", { wall: true }));
    else if (drawAs.measure && cur.length >= 3) afterDraw(finishShape(cur, "area"));
    else afterDraw(finishShape(cur, "line"));
  };
  /** The line came back to its first corner: a closed shape. */
  const closeDraft = (cur: XY[]) => {
    setLive({});
    if (tool === "wall") afterDraw(finishShape([...cur, cur[0]], "line", { wall: true }));
    else afterDraw(finishShape(cur, "area"));
  };
  const finishLines = () => finishOpen(draft);

  const onTap = (h: string, w: XY) => {
    if (h === "tool:fill") { fillAt(w); return; }
    if (h === "tool:symbol") { placeSymbol(w); return; }
    if (h === "tool:door") { placeDoor(w); return; }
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
    if (h.startsWith("dia:")) {
      const id = h.slice(4), s = shapes.find((x) => x.id === id), pts = ftOf.get(id);
      if (!s || !pts?.length) return;
      const b = bbox(pts), c: XY = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2], d0 = b.x1 - b.x0;
      setPad({ title: `Circle size across (${s.label || "Circle"})`, value: d0, apply: (v) => { if (v > 0 && d0 > 0) setPts({ [id]: pts.map((q) => [c[0] + (q[0] - c[0]) * (v / d0), c[1] + (q[1] - c[1]) * (v / d0)] as XY) }); } });
      return;
    }
    if (h.startsWith("dim:")) {
      const [, id, ks] = h.split(":"), s = shapes.find((x) => x.id === id);
      if (s?.category === "dimension") { setFlash("A measurement shows the distance. Drag its ends to change it."); return; }
      if (s?.lock && Number(ks) % 2 === s.lock.e) { setFlash(`Turf rolls are ${fmtFt(s.lock.w)} wide, so this side stays. Tap a long side to change the length.`); return; }
      openSide(id, Number(ks));
    }
  };
  /** The number pad for one side's length. Tab after the inches saves it and opens the next side (round the shape). */
  const openSide = (id: string, k: number) => {
    const s = shapes.find((x) => x.id === id), pts = ftOf.get(id);
    if (!s || !pts || pts.length < 2) return;
    const closed = s.kind === "area", sides = sidesOf(pts, closed, s.arcPts), n = sides.length, sd = sides[k];
    if (!sd) return;
    const a = pts[sd.a], b = pts[sd.b];
    // the next side that can change: not a turf roll's fixed width
    let nk = -1;
    for (let j = 1; j < n; j++) { const c = (k + j) % n; if (!closed && c <= k) break; if (!(s.lock && c % 2 === s.lock.e)) { nk = c; break; } }
    const curved = sd.inner.length > 0, c = dist(a, b);
    // a curved side: type how long the curve is; its ends stay put and it bows more or less (shorter than straight = straight)
    const apply = curved
      ? (v: number) => { const bent = bendSide(pts, closed, s.arcPts, k, (Math.sign(sd.h) || 1) * bulgeForLength(c, v)); setPts({ [id]: bent.pts }, { [id]: { arcPts: bent.arcPts } }); }
      : (v: number) => setPts({ [id]: setEdgeLength(pts, sd.a, closed, v) });
    const next = nk >= 0 ? { next: (v: number) => { apply(v); setTimeout(() => openSideRef.current(id, nk), 0); } } : {};
    const name = s.label || categoryOf(s.category).label;
    if (curved) { setPad({ title: `Curve, side ${k + 1} of ${n} (${name})`, value: sd.len, apply, ...next }); return; }
    setPad({ title: `Side ${k + 1} of ${n} (${name})`, value: c, apply, ...next });
  };
  const openSideRef = useRef(openSide); openSideRef.current = openSide;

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
      const sy = s ? symOf(s) : undefined;
      if (s && sy) {
        const a = (((live.rot?.[id] ?? s.rot ?? 0)) * Math.PI) / 180, c = Math.cos(a), sn = Math.sin(a);
        return q.flatMap(([x, y]) => ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as XY[]).map(([u, v]) => { const px = (u * sy.w) / 2, py = (v * sy.h) / 2; return [x + px * c - py * sn, y + px * sn + py * c] as XY; }));
      }
      if (s?.kind === "count") { const r = (live.size?.[id] ?? symbolFt(s)) / 2; return q.flatMap(([x, y]) => [[x - r, y - r], [x + r, y + r]] as XY[]); }
      if (s?.kind === "text" && q[0]) { const r = 14 / view.s; return [...q, [q[0][0] - r * 3, q[0][1] - r] as XY, [q[0][0] + r * 3, q[0][1] + r] as XY]; }
      return q;
    });
    return pts.length ? bbox(pts) : { x0: 0, y0: 0, x1: 0, y1: 0 };
  }, [selIds, shapes, ptsOf, live.size, live.rot, view.s, symOf]);
  const groupCenter = (): XY => { const b = groupBox(); return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2]; };

  // ───── actions ─────
  const cancelDraw = () => { setTool("select"); setDraft([]); setDrawAs({}); setLive({}); symbolShape.current = null; };
  const startTool = (def: ToolDef) => {
    setMenu(null); setDraft([]); setLive({});
    if (def.key === "camera") { cancelDraw(); pick([]); if (cam) setPanel("camera"); else void openCamera(); return; }
    if (def.key === "moasure") { fileInput.current?.click(); return; }
    if (def.key === "image") { cancelDraw(); pick([]); if (trace) setBgMenu("image"); else traceInput.current?.click(); return; }
    pick([], panel === "products" ? "products" : "none");
    symbolShape.current = null;
    const keep = drawAs.productId && !def.measure;
    setDrawAs(def.measure ? { measure: true } : keep ? drawAs : {});
    if (def.key === "symbol" && !keep) { setPickCount(true); setTool("select"); return; }
    setPickCount(false); setTool(def.key as Tool);
  };
  const chooseSymbol = (cat: string) => { setSymbolCat(cat); setDrawAs({ category: cat }); setTool("symbol"); setPickCount(false); symbolShape.current = null; };
  /** Delete. A filled outline only loses its product: the lines drawn before filling stay (David 2026-12-03). Delete again to remove those. */
  const removeSel = () => removeIds(selIds);
  /** `stay`: the Delete / Cut tools stay on (nothing gets picked after) */
  const removeIds = (ids: string[], stay = false, sure = false) => {
    // a pergola / kitchen / fire pit built in 3D comes off the quote too (David 2026-12-17), so it asks first
    const designs = shapes.filter((s) => s.design && ids.includes(s.id));
    if (designs.length && !sure) { setAskDel({ ids, stay }); return; }
    const picked = new Set(ids), back = shapes.filter((s) => picked.has(s.id) && s.from), gone = new Set(ids.filter((id) => !back.some((b) => b.id === id)));
    const renumber = designs.length ? dropDesigns(designs) : (s: Shape) => s;
    commit(shapes.filter((s) => !gone.has(s.id)).map(renumber).map((s) => {
      if (s.from && picked.has(s.id)) { const { from, rollTurn: _r, lock: _l, ...rest } = s; void _r; void _l; return { ...rest, category: from.category, label: from.label, items: [], color: null, dash: null }; }
      return s.subtractFrom && gone.has(s.subtractFrom) ? { ...s, subtractFrom: null } : s;
    }));
    if (typeof document !== "undefined") document.querySelectorAll("details.confirm-pop[open]").forEach((d) => d.removeAttribute("open"));
    if (back.length) { if (!stay) pick(back.map((b) => b.id)); setFlash(back.length === gone.size + back.length ? "Product removed. The outline stays; delete again to remove it." : "Removed. Filled outlines kept their lines."); }
    else if (!stay) pick([]);
  };
  /** "Delete this pergola?" (David 2026-12-17): the shapes picked for Delete, while the rep says yes */
  const [askDel, setAskDel] = useState<{ ids: string[]; stay: boolean } | null>(null);
  /** What a design footprint is called in the Delete question and its message */
  const designName = (s: Shape) => s.design === "pergola" ? (built.pergolas.length > 1 ? `Pergola ${(s.designIdx ?? 0) + 1}` : "Pergola") : s.design === "firepit" ? "Fire pit" : "Outdoor kitchen";
  /**
   * Deleting pergola / kitchen island / fire pit footprints deletes those designs too: off View in 3D, and off the
   * drawing's quote (its lines and its "pick the materials" box), not only off the drawing. The pergolas after a deleted
   * one move up a number; returns how to renumber the footprints left.
   */
  const dropDesigns = (gone: Shape[]) => {
    const islands = shapes.filter((x) => x.design === "bbq"), pits = shapes.filter((x) => x.design === "firepit");
    const down = (a: number, b: number) => b - a;
    const pIdx = [...new Set(gone.filter((x) => x.design === "pergola").map((x) => x.designIdx ?? 0))].filter((n) => n < built.pergolas.length).sort(down);
    const iIdx = gone.filter((x) => x.design === "bbq").map((x) => islands.indexOf(x)).filter((n) => n >= 0 && n < (built.bbq?.islands.length ?? 0)).sort(down);
    const fIdx = gone.filter((x) => x.design === "firepit").map((x) => pits.indexOf(x)).filter((n) => n >= 0 && n < (built.bbq?.firepits.length ?? 0)).sort(down);
    const pergolas = built.pergolas.filter((_, k) => !pIdx.includes(k));
    const cut = built.bbq && (iIdx.length || fIdx.length) ? { ...built.bbq, islands: built.bbq.islands.filter((_, k) => !iIdx.includes(k)), firepits: built.bbq.firepits.filter((_, k) => !fIdx.includes(k)) } : built.bbq;
    const bbq = cut && (cut.islands.length || cut.firepits.length) ? cut : null;
    const shift = (n: number) => n - pIdx.filter((k) => k < n).length;
    // a pending resize save of a pergola that moves up a number is saved again under its new number
    const redo: number[] = [];
    for (const [key, t] of [...designTimers.current]) {
      const n = key.startsWith("pergola") ? Number(key.slice(7)) : -1;
      if ((n >= 0 && pIdx.length && n >= Math.min(...pIdx)) || (key === "bbq" && cut !== built.bbq)) { clearTimeout(t); designTimers.current.delete(key); if (n >= 0 && !pIdx.includes(n)) redo.push(shift(n)); }
    }
    shotQueue.current = shotQueue.current.filter((j) => !(j.kind === "pergola" && pIdx.length && j.index >= Math.min(...pIdx)) && !(j.kind === "bbq" && cut !== built.bbq));
    setBuilt({ pergolas, bbq });
    setModels((m) => m.filter((x) => (x.kind === "pergola" ? pergolas.some((d) => d.width) : x.kind === "bbq" ? !!bbq?.islands.length : x.kind === "firepit" ? !!bbq?.firepits.length : true)));
    // off the quote, one at a time (highest number first, so the others keep theirs until their turn)
    const jobs: (readonly ["pergola" | "island" | "firepit", number])[] = [...pIdx.map((n) => ["pergola", n] as const), ...iIdx.map((n) => ["island", n] as const), ...fIdx.map((n) => ["firepit", n] as const)];
    void (async () => {
      for (const [kind, n] of jobs) {
        const r = await deleteDrawingDesign(p.id, kind, n).catch(() => ({ ok: false, error: "Couldn't reach the server. Check the connection and try again." }));
        if (!r.ok) { setProblem(r.error ?? "Couldn't take it off the quote."); return; }
      }
      // the kitchen left gets a fresh picture on the quote; resized pergolas that moved up a number save under it
      if (bbq && cut !== built.bbq) saveDesignSoon("bbq", "bbq", bbq);
      for (const n of redo) if (pergolas[n]) saveDesignSoon(`pergola${n}`, "pergola", pergolas[n], n);
    })();
    const names = [...new Set(gone.map(designName))];
    setFlash(`${names.join(" and ")} deleted. ${gone.length > 1 ? "They're" : "It's"} off the quote too.`);
    return (s: Shape): Shape => {
      if (s.design !== "pergola" || !s.designIdx) return s;
      const n = shift(s.designIdx), { designIdx: _d, ...rest } = s;
      void _d;
      return n ? { ...rest, designIdx: n } : rest;
    };
  };
  const applyErase = (h: EraseHit) => {
    const s = shapeById.get(h.id);
    if (!s) return;
    if (h.dot != null && s.kind === "count" && s.points.length > 1) { update(s.id, { points: s.points.filter((_, i) => i !== h.dot) }); return; }
    removeIds([s.id], true);
  };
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
    const c = groupCenter(), map: Record<string, XY[]> = {}, extra: Record<string, Partial<Shape>> = {};
    for (const s of selected) { map[s.id] = rotateAround(ftOf.get(s.id) ?? [], c, (deg * Math.PI) / 180); if (symOf(s) || s.design) extra[s.id] = { rot: (s.rot ?? 0) + deg }; }
    setPts(map, extra);
  };
  /** Fill colour or texture on the picked areas (null takes it off) */
  const fillSel = (fill: string | null) => commit(shapes.map((s) => (selIds.includes(s.id) && s.kind === "area" ? { ...s, fill } : s)));
  /** Travertine area or border line (David 2026-12-15): gets the travertine colour picker instead of the paver one */
  const isTravertineShape = (x: Shape) => (x.kind === "area" || x.kind === "line")
    && (/travertin/i.test(x.items.map((i) => productById.get(i.productId)?.name ?? "").join(" ")) || !!x.fill?.startsWith("p:trav_"));
  /** Is this a paver area or a "Pavers" border line (gets the paver colour picker)? */
  const isPaverShape = (x: Shape) => {
    const names = x.items.map((i) => productById.get(i.productId)?.name ?? "").join(" ");
    return x.kind === "area" ? x.category === "pavers" || /paver/i.test(names) || !!x.fill?.startsWith("p:pavers")
      : x.kind === "line" && (x.dash === "brick" || /paver/i.test(names));
  };
  /** Paver colour (David 2026-12-03): areas get that colour's paver pattern, border lines its brick colour */
  const setPaver = (ids: string[], key: string) => {
    const pc = SURFACE_COLORS.find((c) => c.key === key); if (!pc) return;
    commit(shapes.map((x) => !ids.includes(x.id) ? x : x.kind === "area" ? { ...x, fill: `p:${pc.key}` } : x.kind === "line" ? { ...x, color: pc.line, dash: "brick" as const } : x));
    setFlash(`${pc.name} ${pc.key.startsWith("trav_") ? "travertine" : "pavers"}`);
  };
  /** Raised areas (David 2026-12-14): how tall the block wall round this area is (inches its blocks reach), or null when
   *  no wall runs along its edge. "Top of the wall" sets the area's height to it so the pavers sit on top of the wall in 3D. */
  const wallAround = (a: Shape): number | null => {
    const pts = ftOf.get(a.id) ?? [];
    let best: number | null = null;
    for (const w of shapes) {
      if (w.kind !== "line" || w.category !== "wall") continue;
      const wp = ftOf.get(w.id) ?? [];
      const along = pts.some((q) => wp.some((_, i) => i > 0 && nearestOnSeg(q, wp[i - 1], wp[i]).d <= 1.5));
      if (along) best = Math.max(best ?? 0, wallLayers(w.wallH ?? (blockFor(w) ? WALL_H_DEFAULT : 19), BLOCK_H_IN) * BLOCK_H_IN /* same height View in 3D builds */);
    }
    return best;
  };
  /** Makes the picked areas the house */
  const patioSel = () => {
    const r = asPatio(shapes, selIds); commit(r.list); setPop(null);
    if (r.added.length) { pick(r.added, "shape"); setFlash("Covered patio added on top. What's under it stays drawn and priced. Pick its roof, then tap 3D."); }
    else setFlash("Set as a covered patio. Pick its roof, then tap 3D.");
  };
  const houseSel = () => { commit(shapes.map((s) => (selIds.includes(s.id) && s.kind === "area" ? { ...filled(s, "house"), items: [], fill: null } : s))); setPop(null); setFlash("Set as the house. Tap 3D to see it built."); };
  /** Line look: dashes and colour on the picked lines and outlines */
  const styleSel = (patch: Pick<Shape, "color"> | Pick<Shape, "dash">) =>
    commit(shapes.map((s) => (selIds.includes(s.id) && styleable(s) ? { ...s, ...patch } : s)));
  /** Layer: Bring to Front / Send to Back */
  /** Turns the rolls (blade direction) of every picked turf area together. 0 sets them back along the longest side. */
  const turnRolls = (deg: number) => {
    const next = (s: Shape) => (deg === 0 ? 0 : Math.round(((((s.rollTurn ?? 0) + deg) % 360) + 540) % 360 * 10) / 10 - 180);
    commit(shapes.map((s) => (selIds.includes(s.id) && isTurfShape(s) ? { ...s, rollTurn: next(s) || undefined } : s)));
  };
  const layerSel = (to: "front" | "back") => {
    const zs = shapes.map((s) => s.z ?? 0), z = to === "front" ? Math.max(...zs) + 1 : Math.min(...zs) - 1;
    commit(shapes.map((s) => (selIds.includes(s.id) ? { ...s, z } : s)));
    setFlash(to === "front" ? "Brought to the front." : "Sent to the back.");
  };
  // ───── the satellite picture: turned and scaled to line up (calibration) ─────
  const satFit = (next: SatFit) => { setSat(next); later(); };
  /** Find address: look the typed address up */
  const runFind = async (q: string) => {
    if (!q.trim()) return;
    setFind((f) => ({ ...f, q, busy: true, error: undefined, spots: [] }));
    const r = await findDrawingSpot(p.id, q).catch(() => ({ ok: false as const, error: "Couldn't look that up. Check the signal and try again." }));
    setFind((f) => ({ ...f, busy: false, spots: r.ok ? r.spots : [], error: r.ok ? undefined : r.error }));
  };
  /** Find address: the satellite jumps to the picked spot; the drawing (and image) can come along so it sits on the right house */
  const goToSpot = (lat: number, lng: number, bring: boolean) => {
    const q = frame.toFt([lat, lng]);
    if (bring && shapes.length) {
      const all = shapes.flatMap((s) => ftOf.get(s.id) ?? []), b = bbox(all), d = sub(q, [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2]);
      setPts(Object.fromEntries(shapes.map((s) => [s.id, (ftOf.get(s.id) ?? []).map((x) => add(x, d))])));
      if (trace) setTrace({ ...trace, x: trace.x + d[0], y: trace.y + d[1] });
    }
    setSat({ rot: 0, scale: 1, dx: 0, dy: 0 });
    setSatellite(true);
    setView({ cx: q[0], cy: q[1], s: Math.min(200, Math.max(0.3, 1 / ftPerPxAt(lat, 20))) });
    setBgMenu(null); setFind((f) => ({ ...f, spots: [] }));
    setFlash(bring && shapes.length ? "Moved to that address. Your drawing came along." : "Moved to that address.");
    later();
  };
  /** Turns the satellite picture around the middle of the screen. */
  const rotateSat = (deg: number) => {
    const c: XY = [view.cx, view.cy], a = (deg * Math.PI) / 180, [tx, ty] = [sat.dx - c[0], sat.dy - c[1]];
    satFit({ ...sat, rot: Math.round((((sat.rot + deg) % 360) + 540) % 360 * 10) / 10 - 180, dx: c[0] + tx * Math.cos(a) - ty * Math.sin(a), dy: c[1] + tx * Math.sin(a) + ty * Math.cos(a) });
  };
  /** Calibrate: the line a→b over the satellite is really `real` feet, so the picture is scaled around the line's middle. */
  const calibrate = (a: XY, b: XY, real: number) => {
    const L = dist(a, b);
    if (L < 1e-6 || real <= 0) return;
    const f = real / L, c: XY = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    satFit({ ...sat, scale: Math.min(5, Math.max(0.2, sat.scale * f)), dx: f * sat.dx + (1 - f) * c[0], dy: f * sat.dy + (1 - f) * c[1] });
    setFlash(`Satellite scaled ${f >= 1 ? "up" : "down"} ${Math.abs(Math.round((f - 1) * 1000) / 10)}% so that line is ${fmtFt(real)}.`);
  };
  // ───── Add image: a picture under the drawing to trace over (David 2026-12-09) ─────
  const traceFit = (next: TraceFit | null) => { setTrace(next); later(); };
  /** Scale image: the line a→b on the picture is really `real` feet, so it's scaled around the line's middle. */
  const scaleTrace = (a: XY, b: XY, real: number) => {
    const L = dist(a, b);
    if (!trace || L < 1e-6 || real <= 0) return;
    const f = real / L, c: XY = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    traceFit({ ...trace, ftPerPx: Math.min(100, Math.max(1e-5, trace.ftPerPx * f)), x: c[0] + f * (trace.x - c[0]), y: c[1] + f * (trace.y - c[1]) });
    setFlash(`Image scaled so that line is ${fmtFt(real)}. Check another side to be sure.`);
  };
  const turnTrace = (deg: number) => { if (trace) traceFit({ ...trace, rot: Math.round((((trace.rot + deg) % 360) + 540) % 360 * 10) / 10 - 180 }); };
  const onTraceFile = async (f: File | undefined) => {
    if (!f) return;
    setBgMenu(null); setBusy("Adding image…"); setFlash("Adding image…");
    try {
      const img = await readTraceFile(f);
      const r = await saveDrawingTrace(p.id, img.dataUrl);
      if (!r.ok) { setProblem(r.error); return; }
      // Fit it on screen, half see-through, then straight into Scale so the rep sets its real size
      const wFt = size.w / view.s, hFt = size.h / view.s, fpp = Math.min((0.8 * wFt) / img.w, (0.7 * hFt) / img.h);
      traceFit({ v: r.v, w: img.w, h: img.h, x: view.cx, y: view.cy, ftPerPx: fpp, rot: 0, opacity: trace?.opacity ?? 0.6 });
      setTool("imgcal"); setFlash(null);
    } catch (e) {
      setProblem(isNetworkError(e) ? "No signal. Add the image again once you're back online." : actionErrorText(e, "Couldn't add that image. Try a smaller PNG or JPG screenshot."));
    } finally { setBusy(null); }
  };
  const removeTrace = async () => {
    setBgMenu(null); traceFit(null);
    try { await removeDrawingTrace(p.id); } catch { /* the picture stays stored but isn't shown; harmless */ }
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
    const cat = drawCategory(x), kind = categoryOf(cat).kind;
    if (sel && sel.kind !== "text") {
      const r = putProduct(shapes, sel, x);
      if (r.list !== shapes) commit(r.list);
      setFlash(sel.category === "patio" && sel.kind === "area" ? `${x.name} added under ${sel.label}` : `${x.name} is on ${r.shape.label}`);
      return;
    }
    setDrawAs({ category: cat, productId: x.id }); setDraft([]); setMenu(null); setSelIds([]); symbolShape.current = null;
    if (typeof window !== "undefined" && window.innerWidth < 768) setPanel("none");
    const own = startToolOf(x, kind);
    if (kind === "count") { setSymbolCat(cat); setTool("symbol"); }
    else if (own) setTool(own);
    else if (kind === "line") setTool(isFreehand(x) ? "pen" : "lines");
    else setTool(tool === "rect" || tool === "lines" || tool === "pen" ? tool : "fill");
  };

  /**
   * Sides (David 2026-12-26): the camera walks one line around the yard and house, then the rep taps each side to say what's
   * there. A marked side gets its own Wall line on top of the outline, so doors, 3D and the picture treat it like any wall.
   */
  const markable = (s: Shape) => s.kind === "area" && !s.circle && !s.lock && !s.design;
  const markedSides = (s: Shape) => {
    const pts = ptsOf(s.id), same = (a: XY, b: XY) => dist(a, b) < 0.1;
    return sidesOf(pts, true, s.arcPts).map((sd) => {
      const run = [sd.a, ...sd.inner, sd.b].map((i) => pts[i]), A = run[0], B = run[run.length - 1];
      const line = shapes.find((x) => { if (x.kind !== "line" || x.category !== "structure") return false;
        const q = ptsOf(x.id), a = q[0], b = q[q.length - 1]; return q.length === run.length && ((same(a, A) && same(b, B)) || (same(a, B) && same(b, A))); }) ?? null;
      return { sd, run, line };
    });
  };
  /** Nothing → House → Yard wall → nothing */
  const markSide = ({ run, line }: ReturnType<typeof markedSides>[number]) => {
    if (!line) {
      commit([...shapes, { id: rid(), kind: "line", category: "structure", label: "House wall", houseWall: true, points: run.map(frame.toLL), items: [],
        ...(run.length > 2 ? { arcPts: run.slice(1, -1).map((_, i) => i + 1) } : {}) }]);
    } else if (line.houseWall) commit(shapes.map((x) => (x.id === line.id ? { ...x, houseWall: undefined, label: "Yard wall" } : x)));
    else commit(shapes.filter((x) => x.id !== line.id));
  };
  /** Outlines inside the one being marked (a traced pool, a planter): one tap makes it the pool, another puts it back. */
  const poolish = (yard: Shape) => shapes.filter((s) => s.id !== yard.id && s.kind === "area" && !s.design && !s.fill && (s.category === "outline" || s.category === "cutout")
    && pointInPoly(centroid(ptsOf(s.id)), ptsOf(yard.id)));
  const markPool = (s: Shape) => commit(shapes.map((x) => (x.id !== s.id ? x : x.category === "cutout" ? { ...x, category: "outline", label: baseName("outline"), subtractFrom: null } : { ...x, category: "cutout", label: "Pool" })));
  const markShape = marking && tool === "select" && !placing && !selIds.length ? shapes.find((s) => s.id === marking && markable(s)) : undefined;

  const openCamera = async () => {
    try {
      const r = await measureWithCamera(p.id);
      if (r) { setCam(r); setPanel("camera"); }
    } catch (e) { setProblem(e instanceof Error && e.message ? e.message : "Couldn't open the camera. Try again."); }
  };
  const dropCamera = () => { setCam(null); void clearMeasure().catch(() => { /* it's offered again next time */ }); };
  const placeCamera = (list: PlanShape[], note: string) => {
    setImp({ file: "camera", kind: "flat", unit: "ft", unitKnown: true, camera: note,
      rows: list.map((x) => ({ name: x.name, closed: x.closed, include: true, category: x.closed ? "outline" : "line_outline", flat: x.points, arcPts: x.arcPts })) });
    setPlacing({ deg: squareDeg(list) }); setPanel("none"); setSelIds([]);
    // Show all of it while it's being lined up.
    const xs = list.flatMap((x) => x.points.map((q) => q[0])), ys = list.flatMap((x) => x.points.map((q) => q[1]));
    const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys), v = viewRef.current;
    fitTo([[v.cx - w / 2, v.cy - h / 2], [v.cx + w / 2, v.cy + h / 2]]);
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
      return { id: rid(), kind, category: cat, label, points: geoPts[k], ...(r.arcPts?.length ? { arcPts: r.arcPts } : {}), items: isReference(cat) ? [] : (kits[cat] ?? []).filter((i) => productById.has(i.productId)), notes: imp?.camera ?? `From Moasure (${imp?.file ?? "file"})` };
    });
    commit([...shapes, ...added]);
    if (imp?.camera) { dropCamera(); setMarking(added[0]?.id ?? null); }
    setImp(null); setPlacing(null); setPanel("none");
    const pts = added.flatMap((s) => s.points.map(frame.toFt));
    if (imp?.camera && pts.length) { const b = bbox(pts); pts.push([b.x0, b.y1 + (b.y1 - b.y0) * 0.15]); } // room for the "Tap a side" bar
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

  /** Turf items a putting green's fringe can be (David 2026-12-15): every turf (rolls rule) in the price book. */
  const fringeTurfs = useMemo(() => p.products.filter((x) => isTurfItem(x)), [p.products]);
  /** A putting green: its type, its fill, or a turf area whose name or first item says putting. */
  const isGreen = (s: Shape) => s.category === "putting_green" || s.fill === "p:putting_green"
    || (s.category === "turf" && isPuttName(`${s.label} ${productById.get(s.items.find((x) => !x.fringe)?.productId ?? "")?.name ?? ""}`));
  // Turf's installation (labor) rate: the item on the area, else the price book's turf installation item
  const defaultInstall = useMemo(() => p.products.find((x) => isTurfInstall(x)) ?? null, [p.products]);
  const isTurfShape = (s: Shape) => s.kind === "area" && !isReference(s.category) && s.items.some((x) => x.basis === "measure" && isTurfItem(productById.get(x.productId)));
  const turfFor = useCallback((s: Shape) => {
    const it = s.kind === "area" ? s.items.find((x) => x.basis === "measure" && isTurfItem(productById.get(x.productId))) : undefined;
    const tr = it ? turfRolls(s, rollSpec(productById.get(it.productId)), shapes) : null;
    if (!it || !tr) return null;
    // the item's own installed price (Price book › Design tool) wins over the turf installation item
    const own = ownInstall(productById.get(it.productId));
    const inst: DrawProduct | null = own ? { id: `inst-${it.productId}`, name: "installation", unit: "SQFT", price: own.price, section: null, sku: null }
      : s.items.map((x) => productById.get(x.productId)).find((x) => isTurfInstall(x)) ?? defaultInstall;
    return { it, tr, inst, installed: itemQty(it, measured.get(s.id)!) };
  }, [productById, defaultInstall, measured, shapes]);
  /** Pavers and other "installed + overage" items on an area: the item, its labor item or own installed price, and the overage % */
  const overFor = useCallback((s: Shape) => {
    const it = s.kind === "area" ? s.items.find((x) => x.basis === "measure" && overOf(productById.get(x.productId)) !== null) : undefined;
    const pr = it ? productById.get(it.productId) : undefined;
    if (!it || !pr) return null;
    const own = ownInstall(pr);
    const inst: DrawProduct | null = own ? { id: `inst-${pr.id}`, name: "installation", unit: "SQFT", price: own.price, section: null, sku: null }
      : s.items.map((x) => productById.get(x.productId)).find((x) => isInstallFor(x, pr)) ?? bestInstallFor(p.products, pr) ?? null;
    return { it, pr, inst, pct: overOf(pr)!, pallet: palletOf(pr), installed: itemQty(it, measured.get(s.id)!) };
  }, [productById, measured, p.products]);
  /** Block walls on a line (or around an area): the block item, its labor (own price or the wall installation item) and the wall's blocks */
  const defaultWallInstall = useMemo(() => p.products.find((x) => isWallInstall(x)) ?? null, [p.products]);
  const blockFor = useCallback((s: Shape) => {
    const it = s.kind === "line" || s.kind === "area" ? s.items.find((x) => blockOf(productById.get(x.productId))) : undefined;
    const pr = it ? productById.get(it.productId) : undefined, spec = blockOf(pr);
    if (!it || !pr || !spec) return null;
    const own = ownInstall(pr), mm = measured.get(s.id)!;
    const inst: DrawProduct | null = own ? { id: `inst-${pr.id}`, name: "installation", unit: "EACH", price: own.price, section: null, sku: null }
      : s.items.map((x) => productById.get(x.productId)).find((x) => isWallInstall(x)) ?? defaultWallInstall;
    return { it, pr, spec, inst, w: wallBlocks(s.kind === "line" ? mm.measure : mm.perimeter, s.wallH, spec) };
  }, [productById, measured, defaultWallInstall]);
  const lines = useMemo(() => {
    const blocks = new Map<string, { ft: number; laid: number; inst: DrawProduct | null }>();
    const totals = new Map<string, number>(), perIds = new Map<string, ReturnType<typeof perOf>>(), turf = new Map<string, { installed: number; bought: number; inst: DrawProduct | null; over?: number; pallet?: number | null }>();
    const fringe = new Map<string, number>();
    for (const s of shapes) if (!isReference(s.category)) {
      // block walls: one line, blocks bought (+ waste) with labor per block laid and the footing per ft (the server does the same)
      const bw = blockFor(s);
      if (bw) {
        const cur = blocks.get(bw.it.productId) ?? { ft: 0, laid: 0, inst: bw.inst };
        cur.ft += bw.w.ft; cur.laid += bw.w.laid; blocks.set(bw.it.productId, cur); totals.set(bw.it.productId, cur.laid);
        for (const it of s.items) {
          if (it === bw.it || isWallInstall(productById.get(it.productId))) continue;
          const per = perOf(productById.get(it.productId), s.kind, s);
          if (per) perIds.set(it.productId, per);
          const q = itemQty(it, measured.get(s.id)!, per?.per ?? false);
          if (q > 0) totals.set(it.productId, (totals.get(it.productId) ?? 0) + q);
        }
        continue;
      }
      // pavers: one line, labor on the installed area + product on the area plus the overage (the server does the same)
      const o = overFor(s);
      if (o) {
        const cur = turf.get(o.it.productId) ?? { installed: 0, bought: 0, inst: o.inst, over: o.pct, pallet: o.pallet };
        cur.installed += o.installed; cur.bought = withOverage(cur.installed, o.pct, o.pallet); turf.set(o.it.productId, cur); totals.set(o.it.productId, cur.installed);
        for (const it of s.items) {
          if (it === o.it || isInstallFor(productById.get(it.productId), o.pr)) continue;
          const per = perOf(productById.get(it.productId), s.kind, s);
          if (per) perIds.set(it.productId, per);
          const q = itemQty(it, measured.get(s.id)!, per?.per ?? false);
          if (q > 0) totals.set(it.productId, (totals.get(it.productId) ?? 0) + q);
        }
        continue;
      }
      // turf: one line, labor on the installed area + turf on the full 15 ft rolls (the server does the same)
      const t = turfFor(s);
      if (t) {
        const cur = turf.get(t.it.productId) ?? { installed: 0, bought: 0, inst: t.inst };
        cur.installed += t.installed; cur.bought += t.tr.bought; turf.set(t.it.productId, cur); totals.set(t.it.productId, cur.installed);
      }
      for (const it of s.items) {
        if (t && (it === t.it || isTurfInstall(productById.get(it.productId)))) continue;
        // putting green fringe: its own line, the green's edge × the fringe width (the server does the same)
        if (it.fringe) { fringe.set(it.productId, (fringe.get(it.productId) ?? 0) + fringeSqFt(it, measured.get(s.id)!)); continue; }
        const per = perOf(productById.get(it.productId), s.kind, s);
        if (per) perIds.set(it.productId, per);
        const q = itemQty(it, measured.get(s.id)!, per?.per ?? false);
        if (q > 0) totals.set(it.productId, (totals.get(it.productId) ?? 0) + q);
      }
    }
    for (const [id, q] of totals) if (!turf.has(id) && !blocks.has(id)) totals.set(id, finishQty(productById.get(id), q, perIds.get(id) ?? null));
    const out: (DrawProduct & { qty: number; total: number; tons?: string; note?: string; turf?: { bought: number; inst: DrawProduct | null; rate: number; over?: number; pallet?: number | null } })[] = [...totals].flatMap(([id, qty]): (DrawProduct & { qty: number; total: number; tons?: string; note?: string; turf?: { bought: number; inst: DrawProduct | null; rate: number; over?: number; pallet?: number | null } })[] => {
      const pr = productById.get(id), t = turf.get(id), b = blocks.get(id), spec = blockOf(pr);
      if (!pr) return [];
      if (b && spec) {
        const bought = blocksBought(b.laid, spec.waste), lp = blockLinePrice({ laid: b.laid, bought, ft: b.ft }, { price: pr.price, cost: 0 }, b.inst ? { price: b.inst.price, cost: 0 } : null, spec);
        return [{ ...pr, unit: "EACH", price: lp.unitPrice, qty: bought, total: lp.total, note: `${b.ft.toLocaleString()} ft of wall · ${b.laid.toLocaleString()} laid + ${spec.waste}% waste · ${usd(lp.perFt)}/ft` }];
      }
      if (t) { const { unitPrice } = turfLinePrice(t.installed, t.bought, { price: pr.price, cost: 0 }, t.inst ? { price: t.inst.price, cost: 0 } : null); return [{ ...pr, price: unitPrice, qty, total: qty * unitPrice, turf: { bought: t.bought, inst: t.inst, rate: pr.price, over: t.over, pallet: t.pallet } }]; }
      return [{ ...pr, qty, total: qty * pr.price, tons: perIds.get(id)?.unit }];
    });
    // stacked stone on masonry walls: its own line per colour (the server does the same)
    for (const g of stoneGroups(shapes, (id) => productById.get(id), measured))
      out.push({ id: `stone-${g.color}`, name: `${STONE_LINE_NAME} (${g.color})`, unit: "SQFT", price: g.price, section: g.section, sku: null, qty: g.sqft, total: g.sqft * g.price, note: stoneNote(g.walls) });
    for (const g of capGroups(shapes, (id) => productById.get(id), measured))
      out.push({ id: `cap-${g.color}-${g.price}`, name: capLineName(g.color), unit: "LINFT", price: g.price, section: g.section, sku: null, qty: g.caps, total: g.caps * g.price, note: `${g.caps} caps (12" x 12")` });
    for (const [id, qty] of fringe) { const pr = productById.get(id); if (pr && qty > 0) out.push({ ...pr, id: `fringe-${id}`, name: `${pr.name} - putting green fringe`, qty, total: qty * pr.price }); }
    // Operations & Logistics is added to every drawing quote (the server does the same when the quote is made)
    if ((out.length || shapes.some((x) => x.design)) && !out.some((l) => OPS_ITEM.test(l.name))) {
      const ops = (p.ops ? p.products.find((x) => x.id === p.ops!.id) : undefined) ?? p.products.find((x) => OPS_ITEM.test(x.name));
      out.push(ops ? { ...ops, qty: 1, total: ops.price, note: p.ops?.id === ops.id ? p.ops.note : undefined } : { id: "ops", name: OPS_FALLBACK.name, unit: "EACH", price: OPS_FALLBACK.price, section: null, sku: null, qty: 1, total: OPS_FALLBACK.price });
    }
    return out;
  }, [shapes, measured, productById, p.products, p.ops, turfFor, overFor, blockFor]);
  const missing = shapes.filter((s) => !s.items.length && !s.design && !isReference(s.category));

  // ───── Pergola / Outdoor kitchen / Fire pit builders inside the drawing (David 2026-12-05) ─────
  /** Opens a builder. `link`: a pergola area drawn by hand that the new pergola design takes the place of (and its size). */
  const openBuilder = (tool: "pergola" | "kitchen" | "firepit", link: string | null = null, index?: number) => {
    if (!p.builder) return;
    setMenu(null); setPanel("none"); setPop(null); setPergolaMenu(false); cancelDraw();
    if (tool === "pergola") {
      // a hand-drawn pergola area becomes a new pergola once the drawing already has one
      const placed = built.pergolas.filter((x) => x.width);
      const n = Math.min(index ?? (link && placed.length ? built.pergolas.length : 0), built.pergolas.length, MAX_PERGOLAS - 1);
      let initial = built.pergolas[n] ?? EMPTY_DESIGN;
      const ls = link ? shapes.find((x) => x.id === link) : null;
      if (ls && !initial.width) {
        const pts = ftOf.get(ls.id) ?? [];
        const fp = footprintFt(ls.points) ?? { width: 12, length: 12 };
        const w = pts.length === 4 ? dist(pts[0], pts[1]) : fp.width, dd = pts.length === 4 ? dist(pts[1], pts[2]) : fp.length;
        initial = { ...initial, width: Math.max(4, Math.round(w)), depth: Math.max(4, Math.round(dd)) };
      }
      setBuilding({ kind: "pergola", start: null, initial, link: ls?.id ?? null, index: n });
      return;
    }
    const b = built.bbq;
    let initial: BbqDesign;
    if (tool === "kitchen") initial = !b ? EMPTY_BBQ : b.islands.length ? b
      : { ...b, islands: [{ ...newIsland(0), z: b.firepits.length ? Math.floor(Math.min(...b.firepits.map((f) => f.z)) - 8) : 0 }] };
    else if (!b) initial = EMPTY_FIREPIT;
    else if (b.firepits.length) initial = b;
    else { const f = frontEdge(b); initial = { ...b, firepits: [{ ...newFirepit(0, b.islands.length > 0), x: b.islands[0]?.x ?? 0, z: f === null ? 0 : Math.ceil(f + 6 + 2) }] }; }
    setBuilding({ kind: "bbq", start: tool === "kitchen" ? "island" : "firepit", initial });
  };

  /**
   * The finished design goes on the drawing as its footprint (priced by the builder's own quote lines, never by drawing
   * items). Pieces already on the drawing keep where the rep put them and how far they're turned; new ones go next to
   * them the way the builder lays them out, or in the middle of the screen.
   */
  /** A pergola, island or fire pit moved, turned or deleted in View in 3D: its footprint on the drawing follows, so 2D and 3D
   *  always match (David 2026-12-05). x/z = where its middle now sits (drawing feet). */
  const onPiece3d = (m: PieceMove) => {
    // a plant (or cup & flag) moved or deleted in 3D: "<shape id>:<spot number>" (David 2026-12-06)
    // a covered patio post deleted in 3D: "post:<patio id>:<post number>" (David 2026-12-06)
    if (m.id.startsWith("post:")) {
      const [, sid, n] = m.id.split(":"), i = Number(n);
      if (m.gone && Number.isInteger(i)) commit(shapes.map((x) => (x.id === sid ? { ...x, noPosts: [...new Set([...(x.noPosts ?? []), i])] } : x)));
      return;
    }
    if (m.id.includes(":")) {
      const [sid, n] = m.id.split(":"), i = Number(n), sp = shapes.find((x) => x.id === sid);
      if (!sp || !Number.isInteger(i) || i < 0 || i >= sp.points.length) return;
      if (m.gone) { commit(sp.points.length > 1 ? shapes.map((x) => (x.id === sid ? { ...x, points: x.points.filter((_, j) => j !== i) } : x)) : shapes.filter((x) => x.id !== sid)); return; }
      const ll = frame.toLL([m.x, m.z]);
      commit(shapes.map((x) => (x.id === sid ? { ...x, points: x.points.map((pt, j) => (j === i ? ll : pt)) } : x)));
      return;
    }
    const s0 = shapes.find((x) => x.id === m.id), pts = s0 ? ftOf.get(s0.id) ?? [] : [];
    if (!s0 || !pts.length) return;
    if (m.gone) { commit(shapes.filter((x) => x.id !== m.id)); return; }
    const from = turnedCenter([pts], s0.rot ?? 0), turn = m.rot - (s0.rot ?? 0), r = (turn * Math.PI) / 180, cos = Math.cos(r), sin = Math.sin(r);
    const moved = pts.map(([px, py]): XY => { const dx = px - from[0], dy = py - from[1]; return [m.x + dx * cos - dy * sin, m.z + dx * sin + dy * cos]; });
    const rot = ((m.rot % 360) + 360) % 360;
    commit(shapes.map((x) => (x.id === m.id ? { ...x, points: moved.map(frame.toLL), rot: rot || undefined } : x)));
  };
  const placeDesign = (kind: "pergola" | "bbq", design: PergolaDesign | BbqDesign, link: string | null, index = 0) => {
    const pieces = kind === "pergola" ? pergolaPieces(design as PergolaDesign, index) : bbqPieces(design as BbqDesign);
    const tags: DesignTag[] = kind === "pergola" ? ["pergola"] : ["bbq", "firepit"];
    /** this design's own footprints (each pergola has its number) */
    const mine = (x: Shape) => !!x.design && tags.includes(x.design) && (kind !== "pergola" || (x.designIdx ?? 0) === index);
    const linked = link ? shapes.find((x) => x.id === link) : null;
    type Fit = { at: XY; c: XY; rot: number };
    const groups = tags.map((tag) => {
      const pcs = pieces.filter((x) => x.tag === tag), old = shapes.filter((x) => x.design === tag && mine(x));
      let fit: Fit | null = null;
      if (pcs.length && old.length) fit = { at: turnedCenter(old.map((x) => ftOf.get(x.id) ?? []), old[0].rot ?? 0), c: boxCenter(pcs.map((x) => x.pts)), rot: old[0].rot ?? 0 };
      else if (pcs.length && linked && tag === "pergola") {
        const pts = ftOf.get(linked.id) ?? [];
        const a = pts.length > 1 ? (Math.atan2(pts[1][1] - pts[0][1], pts[1][0] - pts[0][0]) * 180) / Math.PI : 0;
        fit = { at: centroid(pts), c: [0, 0], rot: Math.round(((a % 180) + 180) % 180) };
      }
      return { tag, pcs, old, fit };
    });
    const v = viewRef.current, all = pieces.map((x) => x.pts), allC = boxCenter(all);
    // a brand-new design goes in the middle of the screen, or beside the other builder designs so it doesn't sit on them
    const others = shapes.filter((x) => x.design && !mine(x)).flatMap((x) => ftOf.get(x.id) ?? []);
    let start: XY = [v.cx, v.cy];
    if (others.length && all.flat().length) {
      const ob = bbox(others), nb = bbox(all.flat()), hw = (nb.x1 - nb.x0) / 2, hh = (nb.y1 - nb.y0) / 2;
      if (start[0] + hw > ob.x0 && start[0] - hw < ob.x1 && start[1] + hh > ob.y0 && start[1] - hh < ob.y1) start = [ob.x1 + 4 + hw, (ob.y0 + ob.y1) / 2];
    }
    const anchor = groups.find((g) => g.fit);
    let next = shapes.filter((x) => !mine(x) && x.id !== linked?.id);
    const added: Shape[] = [];
    for (const g of groups) {
      if (!g.pcs.length) continue;
      // a piece new to the drawing keeps its spot from the builder next to the ones already placed
      const fit: Fit = g.fit ?? (anchor?.fit ? { ...anchor.fit, c: boxCenter(anchor.pcs.map((x) => x.pts)) } : { at: start, c: allC, rot: 0 });
      const placed = placePieces(g.pcs.map((x) => x.pts), fit.c, fit.at, fit.rot);
      g.pcs.forEach((pc, i) => {
        // each island / fire pit already on the drawing keeps its own spot and turn (they can be moved one by one; David 2026-12-05)
        const was = g.old.length === g.pcs.length ? g.old[i] : undefined, wasPts = was ? ftOf.get(was.id) ?? [] : [];
        const rot = was ? was.rot ?? 0 : fit.rot;
        const pts = was && wasPts.length ? placePieces([pc.pts], boxCenter([pc.pts]), turnedCenter([wasPts], rot), rot)[0] : placed[i];
        added.push({ id: rid(), kind: "area", category: pc.tag === "pergola" ? "pergola" : "kitchen3d", label: pc.label,
          points: pts.map(frame.toLL), items: [], design: pc.tag, ...(kind === "pergola" && index ? { designIdx: index } : {}), ...(rot % 360 ? { rot: ((rot % 360) + 360) % 360 } : {}), z: 5 });
      });
    }
    next = [...next, ...added];
    commit(next);
    // and it's added to View in 3D, standing on its footprint
    // View in 3D moves the first pergola; more pergolas stand on their footprints
    if (!(kind === "pergola" && index > 0)) setModels((m) => {
      const keep = m.filter((x) => !tags.includes(x.kind));
      const on = tags.filter((t) => added.some((a) => a.design === t));
      return [...keep, ...on.map((t): ModelSpot => {
        const prev = m.find((x) => x.kind === t && !x.hidden);
        const a = added.find((x) => x.design === t)!;
        return prev && !prev.auto && groups.find((g) => g.tag === t)?.old.length ? prev : { kind: t, at: a.points[0], rot: 0, auto: true };
      })];
    });
    later();
    if (added.length) { setSelIds(added.map((x) => x.id)); setFlash(`${kind === "pergola" ? (index || built.pergolas.length > 1 ? `Pergola ${index + 1}` : "Pergola") : added.length > 1 ? "Outdoor kitchen and fire pit" : added[0].design === "firepit" ? "Fire pit" : "Outdoor kitchen"} placed on the drawing. Drag it where it goes.`); }
    else if (kind === "pergola") setFlash("Pick the pergola's size in the builder to put it on the drawing.");
  };

  /*
   * Resizing a builder footprint in 2D (David 2026-12-15): a pergola or fire pit dragged bigger or smaller on the drawing
   * changes the design itself (size, posts, quote lines, View in 3D), as if the rep had typed the size in the builder.
   * The footprint then squares up to the new size. Outdoor kitchens too: the run's length (whole feet) and an L's leg follow,
   * the depth stays 3 ft, and the counter items keep their spots where they still fit. Only a change the rep makes counts: a footprint seen for
   * the first time (drawing opened, builder saved) is just remembered, so a design changed on the quote isn't undone.
   */
  const footSeen = useRef(new Map<string, { w: number; d: number }>());
  const designTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  type ShotJob = { key: string; kind: "pergola"; design: PergolaDesign; index: number } | { key: string; kind: "bbq"; design: BbqDesign; index: 0 };
  const [shotJob, setShotJob] = useState<ShotJob | null>(null);
  const shotQueue = useRef<ShotJob[]>([]), shotBusy = useRef(false);
  const pergolaShot = useRef<Pergola3DHandle>(null), bbqShot = useRef<Bbq3DHandle>(null);
  const saveDesignSoon = useCallback((key: string, kind: "pergola" | "bbq", design: PergolaDesign | BbqDesign, index = 0) => {
    const t = designTimers.current;
    const old = t.get(key);
    if (old) clearTimeout(old);
    t.set(key, setTimeout(() => {
      t.delete(key);
      const job = (kind === "pergola" ? { key, kind, design: design as PergolaDesign, index } : { key, kind, design: design as BbqDesign, index: 0 }) as ShotJob;
      shotQueue.current = [...shotQueue.current.filter((j) => j.key !== key), job];
      if (!shotBusy.current) { shotBusy.current = true; setShotJob(shotQueue.current.shift() ?? null); }
    }, 700));
  }, []);
  // each resized design: drawn off screen, its picture taken, then saved with it (quote lines, proposal picture)
  useEffect(() => {
    if (!shotJob) return;
    let tries = 0, gone = false;
    const take = () => {
      if (gone) return;
      const h = shotJob.kind === "pergola" ? pergolaShot.current : bbqShot.current;
      if (!h && tries++ < 40) { setTimeout(take, 150); return; }
      let shot: string | null = null;
      try { shot = h?.snapshot() ?? null; } catch { shot = null; }
      saveDrawingDesign(p.id, shotJob.kind, JSON.stringify(shotJob.design), shot, shotJob.index)
        .then((r) => { if (!r.ok) setProblem(r.error ?? "Couldn't save the new size."); })
        .catch(() => setProblem("Couldn't save the new size. Check the connection and try again."))
        .finally(() => { const next = shotQueue.current.shift() ?? null; shotBusy.current = !!next; setShotJob(next); });
    };
    const t = setTimeout(take, 400);
    return () => { gone = true; clearTimeout(t); };
  }, [shotJob, p.id]);
  useEffect(() => {
    const seen = footSeen.current, fixes = new Map<string, Partial<Shape>>();
    const pits = shapes.filter((x) => x.design === "firepit"), islands = shapes.filter((x) => x.design === "bbq");
    let pergolas = built.pergolas, bbq = built.bbq, bbqChanged = false, kitchenChanged = false;
    const pergolaChanged = new Set<number>();
    const same = (a: { w: number; d: number }, b: { w: number; d: number }) => Math.abs(a.w - b.w) < 0.02 && Math.abs(a.d - b.d) < 0.02;
    for (const s of shapes) {
      if (!s.design) continue;
      const pts = ftOf.get(s.id) ?? [];
      if (pts.length < 3) continue;
      const rot = s.rot ?? 0;
      let u = turnDir(rot), idx = 0;
      if (s.design === "firepit") {
        idx = pits.indexOf(s);
        const fp = bbq?.firepits[idx];
        if (!fp) continue;
        const a = toYard(fp, { x: 1, z: 0 }), o = toYard(fp, { x: 0, z: 0 });
        u = turnDir(rot, [a.x - o.x, a.z - o.z]);
      } else if (s.design === "bbq") {
        idx = islands.indexOf(s);
        const isl = bbq?.islands[idx];
        if (!isl) continue;
        // the main run's direction (an L's leg comes forward, across it)
        const a = toYard(isl, { x: 1, z: 0 }), o = toYard(isl, { x: 0, z: 0 });
        u = turnDir(rot, [a.x - o.x, a.z - o.z]);
      }
      else { idx = s.designIdx ?? 0; if (!pergolas[idx]?.width) continue; }
      const size = sizeAlong(pts, u), prev = seen.get(s.id);
      seen.set(s.id, size);
      if (!prev || same(prev, size) || !p.canEdit || !p.builder) continue;
      // the rep resized it
      let piece: XY[] | undefined, label = s.label;
      if (s.design === "pergola") {
        const nd = resizePergola(pergolas[idx], size.w, size.d);
        if (nd !== pergolas[idx]) { pergolas = pergolas.map((x, k) => (k === idx ? nd : x)); pergolaChanged.add(idx); }
        const pc = pergolaPieces(nd, idx)[0];
        piece = pc?.pts; label = pc?.label ?? label;
      } else if (s.design === "firepit" && bbq) {
        const fp = bbq.firepits[idx], fit = (n: number) => Math.min(12, Math.max(3, Math.round(n)));
        const length = fit(size.w), width = fit(size.d);
        if (length !== fp.length || width !== (fp.style === "square" ? fp.length : fp.width)) {
          // a square pit pulled longer one way becomes a rectangle (and the other way round)
          const style = fp.style && (length === width ? "square" : "rect");
          bbq = { ...bbq, firepits: bbq.firepits.map((x, k) => (k === idx ? { ...x, length, width, style } : x)) };
          bbqChanged = true;
        }
        const pc = bbqPieces(bbq).filter((x) => x.tag === "firepit")[idx];
        piece = pc?.pts; label = pc?.label ?? label;
      } else if (bbq) {
        const isl = bbq.islands[idx], L = Math.min(BBQ_LIMITS.maxLength, Math.max(BBQ_LIMITS.minLength, Math.round(size.w)));
        const leg = Math.min(BBQ_LIMITS.maxLeg, Math.max(BBQ_LIMITS.minLeg, Math.round(size.d)));
        if (L !== isl.length || (isl.shape === "L" && leg !== isl.legLength)) {
          const next = { ...bbq, islands: bbq.islands.map((x, k) => (k === idx ? { ...x, length: L, ...(x.shape === "L" ? { legLength: leg } : {}) } : x)) };
          bbq = refitIslandItems(next, new Map(p.builder.accessories.map((a) => [a.id, a])), idx);
          bbqChanged = true; kitchenChanged = true;
        }
        const pc = bbqPieces(bbq).filter((x) => x.tag === "bbq")[idx];
        piece = pc?.pts; label = pc?.label ?? label;
      }
      if (!piece) continue;
      const fixed = placePieces([piece], boxCenter([piece]), turnedCenter([pts], rot), rot)[0];
      fixes.set(s.id, { points: fixed.map(frame.toLL), label });
      seen.set(s.id, sizeAlong(fixed, u));
    }
    if (fixes.size) { setShapes((cur) => cur.map((x) => (fixes.has(x.id) ? { ...x, ...fixes.get(x.id) } : x))); later(); }
    if (pergolaChanged.size || bbqChanged) setBuilt({ pergolas, bbq });
    for (const n of pergolaChanged) saveDesignSoon(`pergola${n}`, "pergola", pergolas[n], n);
    if (bbqChanged && bbq) saveDesignSoon("bbq", "bbq", bbq);
    if (pergolaChanged.size === 1) { const d = pergolas[[...pergolaChanged][0]]; setFlash(`Pergola is now ${d.width} × ${d.depth} ft. The price on the quote changed with it.`); }
    else if (kitchenChanged && bbq) setFlash(`Outdoor kitchen is now ${bbq.islands.map((i) => i.shape === "L" ? `${i.length} ft with a ${i.legLength} ft leg` : `${i.length} ft`).join(" and ")}. The price on the quote changed with it.`);
    else if (bbqChanged) setFlash("Fire pit size changed. The price on the quote changed with it.");
  }, [shapes, ftOf, frame, built, p.canEdit, p.builder, later, saveDesignSoon]);

  /** The builder's own quote lines, shown with the drawing's so the total matches the quote */
  const builderLines = useMemo(() => {
    const out: { key: string; name: string; total: number }[] = [];
    const b = built.bbq, pb = p.builder, pl = built.pergolas.filter((x) => x.width && x.depth);
    if (pb && pl.length) out.push({ key: "pergola3d", name: pl.length > 1 ? `${pl.length} pergolas (3D builder)` : `Pergola ${pl[0].width} × ${pl[0].depth} ft (3D builder)`,
      total: allPergolaLines(built.pergolas, pb.pergolaPrices).filter((l) => !l.isOptional).reduce((s2, l) => s2 + l.quantity * l.unitPrice, 0) });
    if (pb && b && (b.islands.length || b.firepits.length)) {
      const acc = new Map(pb.accessories.map((a) => [a.id, a]));
      const t = bbqLines(b, pb.prices, { islandPerFt: 0, stonePerSqft: 0, barPerFt: 0, pitGas: 0, gasLine: 0, delivery: 0 }, acc).filter((l) => !l.isOptional).reduce((s2, l) => s2 + l.quantity * l.unitPrice, 0) + bbqDeliveryFor(b, pb.prices);
      out.push({ key: "bbq3d", name: b.islands.length && b.firepits.length ? "Outdoor kitchen & fire pit (3D builder)" : b.islands.length ? "Outdoor kitchen (3D builder)" : "Fire pit (3D builder)", total: t });
    }
    return out;
  }, [built.bbq, built.pergolas, p.builder]);

  /** Show in design (David 2026-12-16): every shape on the drawing that makes a quote line, by the line's id (the same rules as `lines`) */
  const shapesForLine = useCallback((key: string): string[] => {
    const priced = shapes.filter((s) => !isReference(s.category) || s.design);
    if (key === "pergola3d") return priced.filter((s) => s.design === "pergola").map((s) => s.id);
    if (key === "bbq3d") return priced.filter((s) => s.design === "bbq" || s.design === "firepit").map((s) => s.id);
    const plain = priced.filter((s) => !isReference(s.category));
    if (key.startsWith("fringe-")) { const id = key.slice(7); return plain.filter((s) => s.items.some((it) => it.fringe && it.productId === id)).map((s) => s.id); }
    if (key.startsWith("stone-")) {
      const color = key.slice(6);
      return plain.filter((s) => s.stone && (s.kind === "line" || s.kind === "area") && (s.stone.color || STONE_COLORS[0].name) === color && s.items.some((it) => stoneOf(productById.get(it.productId)))).map((s) => s.id);
    }
    if (key.startsWith("cap-")) {
      return plain.filter((s) => s.cap && (s.kind === "line" || s.kind === "area") && key.startsWith(`cap-${capColor(s.capColor).name}-`) && s.items.some((it) => capOf(productById.get(it.productId)))).map((s) => s.id);
    }
    return plain.filter((s) => s.items.some((it) => !it.fringe && it.productId === key)).map((s) => s.id);
  }, [shapes, productById]);
  /** Zooms to the shapes of a quote line (all of them, or one: `at`) and lights them up */
  const showInDesign = (key: string, name: string, at = -1) => {
    const ids = shapesForLine(key);
    if (!ids.length) return;
    pick([]); setSpot({ key, name, ids, at });
    const byId = new Map(shapes.map((s) => [s.id, s]));
    fitTo((at < 0 ? ids : [ids[at]]).flatMap((id) => {
      const s = byId.get(id), q = ftOf.get(id) ?? [], r = s?.kind === "count" ? symbolFt(s) / 2 + 2 : 0;
      return r ? q.flatMap(([x, y]) => [[x - r, y - r], [x + r, y + r]] as XY[]) : q;
    }));
  };
  // the lit-up shapes keep up with the drawing (a deleted one drops out); drawing tools turn it off
  useEffect(() => {
    if (!spot) return;
    const ids = spot.ids.filter((id) => shapes.some((s) => s.id === id));
    if (!ids.length || tool !== "select") setSpot(null);
    else if (ids.length !== spot.ids.length) setSpot({ ...spot, ids, at: spot.at >= ids.length ? -1 : spot.at });
  }, [shapes, tool, spot]);

  /** View in 3D: the designs built in this drawing win over ones found on the client's other quotes */
  const yardDesigns = useMemo((): YardDesigns => {
    const pb = p.builder, fallback = p.designs ?? { pergola: null, bbq: null };
    if (!pb) return fallback;
    const pd = built.pergolas[0], bd = built.bbq;
    const more = built.pergolas.slice(1).flatMap((d, k) => (d.width && d.depth ? [{ design: d, palette: designPalette(d, pb.pergolaChoices), index: k + 1 }] : []));
    return {
      pergola: pd?.width && pd.depth ? { design: pd, palette: designPalette(pd, pb.pergolaChoices), quote: pb.quote ?? 0, more } : fallback.pergola,
      bbq: bd && (bd.islands.length || bd.firepits.length) ? { design: bd, palette: bbqPalette(bd, pb.bbqChoices), accessories: pb.accessories.map((a) => ({ ...a, price: 0, cost: 0, description: null })), quote: pb.quote ?? 0 } : fallback.bbq,
    };
  }, [built, p.builder, p.designs]);

  useEffect(() => {
    picArgs.current = { name, sub: `${p.customer.name}${p.customer.address ? ` · ${p.customer.address}` : ""} · ${new Date().toLocaleDateString("en-US")}`,
      native: p.provider === "google" ? 21 : 19, products: productById, symbols: symbolById };
  }, [name, p.customer.name, p.customer.address, p.provider, productById, symbolById]);

  const makeQuote = async () => {
    setBusy("Making the drawing picture…"); setProblem(null);
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    if (picTimer.current) { clearTimeout(picTimer.current); picTimer.current = null; }
    try {
      // the full drawing (3D models and trace image too), so making a quote never drops them from the saved drawing
      const data = currentData();
      const pic = await drawingPicture({ ...data, zoom: 20 }, name, `${p.customer.name}${p.customer.address ? ` · ${p.customer.address}` : ""} · ${new Date().toLocaleDateString("en-US")}`, p.provider === "google" ? 21 : 19, productById, symbolById).catch(() => null);
      setBusy("Filling in the quote…");
      let r;
      try { r = await makeQuoteFromDrawing(p.id, name, data, target, pic); }
      catch (e) {
        // The server turned the request down before it started (e.g. the picture was too big to send): once more without it.
        if (!pic || !isServerCrash(e)) throw e;
        r = await makeQuoteFromDrawing(p.id, name, data, target, null);
      }
      if (!r.ok) { setProblem(r.error); setBusy(null); return; }
      setSave("saved");
      router.push(`/quotes/${r.quoteId}?option=${r.optionId}`);
    } catch (e) {
      setProblem(isNetworkError(e) ? "Making a quote needs signal. Your drawing is saved on this phone; try again when you're back in signal."
        : actionErrorText(e, "Couldn't make the quote: something went wrong on the server. Your drawing is saved. Try again in a minute; if it keeps happening, tap Report a bug."));
      setBusy(null);
    }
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
    let z = Math.min(maxZ, Math.max(3, Math.ceil(Math.log2(156543.03392 * Math.cos((lat * Math.PI) / 180) * 3.280839895 * view.s * sat.scale))));
    // the screen's corners in the satellite picture's own feet (undo its turn, scale and shift)
    const a = (-sat.rot * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a);
    const back = ([x, y]: XY): XY => { const u = (x - sat.dx) / sat.scale, v = (y - sat.dy) / sat.scale; return [u * ca - v * sa, u * sa + v * ca]; };
    const cs = ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as XY[]).map(([u, v]) => back([view.cx + (u * W) / 2 / view.s, view.cy + (v * H) / 2 / view.s]));
    const bb = bbox(cs), nw = frame.toLL([bb.x0, bb.y0]), se = frame.toLL([bb.x1, bb.y1]);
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
  }, [satellite, W, H, view, frame, origin, p.provider, sat]);

  const drawing = (tool !== "select" && tool !== "multi" && tool !== "erase") || !!placing;
  const areaOrder = useMemo(() => shapes.filter((s) => s.kind === "area").sort((a, b) => polyArea(ftOf.get(b.id) ?? []) - polyArea(ftOf.get(a.id) ?? [])), [shapes, ftOf]);
  /** The areas each area goes around (shapes drawn inside or on top of it): its fill leaves them empty. */
  const coverIds = useMemo(() => new Map(shapes.filter((s) => s.kind === "area" && s.override == null).map((s) => [s.id, coversOf(s, shapes).map((c) => c.id)] as const).filter(([, l]) => l.length)), [shapes]);
  /** An area's fill: its outline minus what's drawn inside it (evenodd rings), or the plain outline. */
  const fillD = (id: string, pts: XY[]) => {
    const hs = coverIds.get(id);
    if (!hs) return pathD(pts, true);
    const net = cutOut(pts as [number, number][], hs.map((h) => ptsOf(h) as [number, number][]).filter((h) => h.length >= 3));
    return net ? net.flatMap((poly) => poly.map((r) => pathD(r as XY[], true))).join("") : pathD(pts, true);
  };
  const fills = new Map<string, Fill>();
  for (const s of areaOrder) { const f = s.fill || !isReference(s.category) || s.category === "house" || s.category === "patio" ? fillFor(s, productById) : null; if (f) fills.set(s.id, f); }
  // custom shapes' own pattern fills (a turf or paver area drawn inside the shape)
  const symbolFills = [...new Set(shapes.flatMap((s) => symOf(s)?.parts.filter((x) => x.kind === "area").map((x) => x.category) ?? []))].flatMap((c) => builtInFill(c) ?? []);
  const patternDefs = [...new Map([...fills.values(), ...symbolFills].map((f) => [f.key, f])).values()];
  const patId = (key: string) => `sdp-${key.replace(/[^a-zA-Z0-9_-]/g, "")}`;

  /** Drawing order, bottom to top: the layer (Bring to Front / Send to Back), then areas under lines under symbols, bigger areas first. */
  const drawOrder = useMemo(() => shapes.filter((s) => s.kind !== "text").map((s) => ({ s, a: s.kind === "area" ? polyArea(ftOf.get(s.id) ?? []) : 0 }))
    .sort((x, y) => (x.s.z ?? 0) - (y.s.z ?? 0) || KIND_RANK[x.s.kind] - KIND_RANK[y.s.kind]
      // a covered patio is a roof: it sits over the pavers / turf under it, whatever size they are (David 2026-12-15)
      || (x.s.category === "patio" ? 1 : 0) - (y.s.category === "patio" ? 1 : 0) || y.a - x.a).map((x) => x.s), [shapes, ftOf]);
  const hit = (s: string) => ({ "data-sid": s, style: { pointerEvents: drawing ? "none" : "stroke" } as React.CSSProperties });

  /** One custom shape (Settings › Drawing shapes) at a spot, turned, in feet. */
  const symbolEl = (sy: DrawSymbol, x: number, y: number, rot: number, key: string | number) => (
    <g key={key} transform={`translate(${x} ${y}) rotate(${rot})`}>
      <rect x={-sy.w / 2} y={-sy.h / 2} width={sy.w} height={sy.h} fill="transparent" />
      {sy.parts.map((pt, i) => {
        const c = categoryOf(pt.category), tex = pt.kind === "area" ? builtInFill(pt.category) : null;
        if (pt.kind === "text") return pt.pts[0] ? <text key={i} x={pt.pts[0][0]} y={pt.pts[0][1] + 0.35} textAnchor="middle" fontSize={1} fontWeight={600} fill={pt.color ?? "#111827"} fontFamily="system-ui,-apple-system,sans-serif">{pt.label}</text> : null;
        if (pt.kind === "count") return <g key={i}>{pt.pts.map(([px, py], j) => <circle key={j} cx={px} cy={py} r={0.6} fill={c.color} />)}</g>;
        if (pt.pts.length < 2) return null;
        const closed = pt.kind === "area", stroke = pt.color ?? (pt.category === "structure" ? "#4b5563" : closed || isReference(pt.category) || isOutline(pt.category) ? "#111827" : c.color);
        const wpx = pt.category === "structure" ? Math.max(3, 0.5 * view.s) : 1.8, da = dashArray(pt.dash, wpx);
        return <path key={i} d={pathD(pt.pts, closed)} fill={closed ? (tex ? `url(#${patId(tex.key)})` : pt.category === "cutout" ? "#bae6fd" : isOutline(pt.category) || isReference(pt.category) ? "#ffffff" : `${c.color}55`) : "none"}
          stroke={stroke} strokeWidth={wpx} strokeDasharray={da?.join(" ")} strokeLinecap={pt.dash === "dotted" ? "round" : "butt"} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />;
      })}
    </g>);

  const shapeEl = (s: Shape) => {
    const pts = ptsOf(s.id), c = categoryOf(s.category);
    if (s.kind === "area") {
      if (pts.length < 3) return null;
      const f = fills.get(s.id), out = isOutline(s.category) || s.category === "reference";
      // a closed border or curbing (lin ft items only) is just its line: no shade inside
      const lineOnly = !f && s.category === "area_other" && s.items.length > 0 && s.items.every((i) => productById.get(i.productId)?.unit === "LINFT");
      const fillAttr = f ? `url(#${patId(f.key)})` : out || lineOnly ? "transparent" : s.category === "cutout" ? "#bae6fd" : `${c.color}66`;
      const col = s.color ?? (f ? (satellite ? "#ffffff" : "#1f2937") : s.category === "cutout" ? "#0284c7" : ink);
      const wpx = s.color || s.dash ? 3 : f ? 1.6 : 2.4, da = s.dash ? dashArray(s.dash, wpx) : s.category === "reference" ? [8, 6] : null;
      return <g key={s.id}>
        <path data-sid={s.id} d={fillD(s.id, pts)} fillRule="evenodd" fill={fillAttr} fillOpacity={s.category === "patio" ? 0.55 : undefined} stroke="none" style={{ pointerEvents: drawing ? "none" : "visiblePainted" }} />
        {s.dash === "brick" ? <BrickPath d={pathD(pts, true) + "Z"} color={s.color ?? "#7c2d12"} w={wpx} />
          : <path d={pathD(pts, true)} fill="none" stroke={col} strokeWidth={wpx} strokeDasharray={da?.join(" ")} strokeLinecap={s.dash === "dotted" ? "round" : "butt"} strokeLinejoin="round" vectorEffect="non-scaling-stroke" style={{ pointerEvents: "none" }} />}
        <path {...hit(s.id)} d={pathD(pts, true)} fill="none" stroke="transparent" strokeWidth={14} vectorEffect="non-scaling-stroke" />
      </g>;
    }
    if (s.kind === "line") {
      if (pts.length < 2) return null;
      if (s.category === "structure") {
        const wpx = Math.max(6, 0.7 * view.s);
        return <g key={s.id} {...hit(s.id)}>
          <path d={pathD(pts, false)} fill="none" stroke="#111827" strokeWidth={wpx + 3} strokeLinejoin="miter" vectorEffect="non-scaling-stroke" />
          <path d={pathD(pts, false)} fill="none" stroke="#6b7280" strokeWidth={wpx} strokeLinejoin="miter" vectorEffect="non-scaling-stroke" />
        </g>;
      }
      if (s.category === "door") {
        // a gap in the wall with the door's panels (sliders) or swing (doors); garage doors dashed
        const d = doorDef(s.doorType), [a, b] = pts, L = dist(a, b) || 1, u: XY = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], nrm: XY = [-u[1], u[0]];
        const at = (t: number, o: number): XY => [a[0] + u[0] * L * t + nrm[0] * o, a[1] + u[1] * L * t + nrm[1] * o];
        const seg = (p1: XY, p2: XY) => `M${p1[0]},${p1[1]}L${p2[0]},${p2[1]}`;
        let glyph = "";
        if (d.key === "single" || d.key === "french") {
          const leaves = d.key === "french" ? [[0, 0.5], [1, 0.5]] : [[0, 1]];
          for (const [hinge, frac] of leaves) {
            const h0 = at(hinge, 0), r = L * frac, dir = hinge ? -1 : 1, tip: XY = [h0[0] + nrm[0] * r, h0[1] + nrm[1] * r], end = at(hinge + dir * frac, 0);
            glyph += `${seg(h0, tip)}M${tip[0]},${tip[1]}A${r},${r} 0 0 ${hinge ? 0 : 1} ${end[0]},${end[1]}`;
          }
        } else if (d.key !== "garage") for (let k = 0; k < d.panels; k++) glyph += seg(at(k / d.panels - (k ? 0.04 : 0), k % 2 ? 0.18 : -0.18), at((k + 1) / d.panels + (k < d.panels - 1 ? 0.04 : 0), k % 2 ? 0.18 : -0.18));
        return <g key={s.id} {...hit(s.id)} data-testid="door-shape">
          <path d={seg(a, b)} stroke="#ffffff" strokeWidth={0.9} strokeLinecap="butt" />
          <path d={seg(a, b)} stroke="#0369a1" strokeWidth={d.key === "garage" ? 2.5 : 1.2} strokeDasharray={d.key === "garage" ? "6 4" : undefined} vectorEffect="non-scaling-stroke" />
          {glyph && <path d={glyph} fill="none" stroke="#0369a1" strokeWidth={2} vectorEffect="non-scaling-stroke" />}
          <path d={seg(a, b)} stroke="transparent" strokeWidth={22} vectorEffect="non-scaling-stroke" />
        </g>;
      }
      if (s.category === "dimension") return <path key={s.id} {...hit(s.id)} d={pathD(pts, false)} fill="none" stroke="transparent" strokeWidth={18} vectorEffect="non-scaling-stroke" />;
      const priced = !isReference(s.category);
      const col = s.color ?? (priced ? c.color : ink), wpx = priced ? 4 : 2.4;
      const da = s.dash ? dashArray(s.dash, wpx) : s.category === "reference_line" ? [8, 6] : priced && /border|curb|edg/i.test(s.label) && !s.color ? [12, 5, 3, 5] : null;
      return <g key={s.id}>
        {s.dash === "brick" ? <BrickPath d={pathD(pts, false)} color={s.color ?? (priced ? c.color : "#7c2d12")} w={wpx} />
          : <path d={pathD(pts, false)} fill="none" stroke={col} strokeWidth={wpx} strokeDasharray={da?.join(" ")} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" style={{ pointerEvents: "none" }} />}
        <path {...hit(s.id)} d={pathD(pts, false)} fill="none" stroke="transparent" strokeWidth={18} vectorEffect="non-scaling-stroke" />
      </g>;
    }
    if (s.kind === "count") {
      const r = (live.size?.[s.id] ?? symbolFt(s)) / 2, sy = symOf(s), rot = live.rot?.[s.id] ?? s.rot ?? 0;
      const prod = s.items[0] ? productById.get(s.items[0].productId) : undefined;
      return <g key={s.id} data-sid={s.id} style={{ pointerEvents: drawing ? "none" : "visiblePainted" }}>{pts.map(([x, y], i) => (
        sy ? symbolEl(sy, x, y, rot, i)
          : prod?.swatch
          ? <image key={i} href={`/settings/price-book/swatch/${prod.id}?v=${prod.v ?? 0}`} x={x - r} y={y - r} width={r * 2} height={r * 2} />
          : isPuttingFlag(`${prod?.name ?? ""} ${s.label}`) ? <g key={i} transform={`translate(${x},${y}) scale(${r})`} data-flag="1">
              {flagGlyph().map((gp, k) => <path key={k} d={gp.d} fill={gp.fill ?? "none"} stroke={gp.stroke ?? "none"} strokeWidth={gp.w ?? 1} vectorEffect="non-scaling-stroke" />)}
            </g>
          : s.category === "tree" ? <g key={i} transform={`translate(${x},${y}) scale(${r})`} data-plant={plantModelOf(s, prod, s.label, r * 2)}>
              {plantGlyph(plantModelOf(s, prod, s.label, r * 2), prod?.name ?? s.label).map((gp, k) => <path key={k} d={gp.d} fill={gp.fill ?? "none"} stroke={gp.stroke ?? "none"} strokeWidth={gp.w ?? 1} vectorEffect="non-scaling-stroke" />)}
            </g>
          : s.category === "light" ? <g key={i}>
              <circle cx={x} cy={y} r={r} fill="#fef08a" stroke="#a16207" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
              <circle cx={x} cy={y} r={r * 0.4} fill="#facc15" stroke="#a16207" strokeWidth={1} vectorEffect="non-scaling-stroke" />
            </g>
          : <g key={i}>
              <circle cx={x} cy={y} r={r} fill={`${c.color}33`} stroke={c.color} strokeWidth={2} vectorEffect="non-scaling-stroke" />
              <circle cx={x} cy={y} r={r * 0.45} fill={c.color} />
            </g>))}</g>;
    }
    return null;
  };
  const shapeEls = <>{drawOrder.map(shapeEl)}</>;

  /** A dimension line in screen space: extension ticks, arrows, the length in a box (tap it to type a length when it has `h`). */
  const dimEl = (d: Dim, key: string) => {
    if (d.apex) {
      // a curve's length: the number just off the middle of the curve, turned to run along it
      const A = toS(d.a), B = toS(d.b), P = toS(d.apex), L = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, ux = (B[0] - A[0]) / L, uy = (B[1] - A[1]) / L;
      const m: XY = [P[0] - uy * d.off, P[1] + ux * d.off], tw = d.text.length * 7.6 + 10;
      let ang = (Math.atan2(uy, ux) * 180) / Math.PI;
      if (ang > 90) ang -= 180; if (ang < -90) ang += 180;
      return <g key={key} transform={`translate(${m[0]} ${m[1]}) rotate(${ang})`} data-h={d.h} style={{ cursor: d.h ? "pointer" : undefined, pointerEvents: d.h ? "all" : "none" }}>
        {d.h && <rect x={-tw / 2 - 10} y={-18} width={tw + 20} height={36} fill="transparent" />}
        <text y={4.5} textAnchor="middle" fontSize={13.5} fontWeight={500} fill={d.color} stroke={satellite ? "rgba(15,23,42,.85)" : "#fbfaf7"} strokeWidth={3.5} paintOrder="stroke" strokeLinejoin="round" fontFamily="system-ui,-apple-system,sans-serif">{d.text}</text>
      </g>;
    }
    const A = toS(d.a), B = toS(d.b), L = Math.hypot(B[0] - A[0], B[1] - A[1]);
    if (L < 4) return null;
    const ux = (B[0] - A[0]) / L, uy = (B[1] - A[1]) / L, nx = -uy * d.off, ny = ux * d.off;
    const a: XY = [A[0] + nx, A[1] + ny], b: XY = [B[0] + nx, B[1] + ny], m: XY = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    let ang = (Math.atan2(uy, ux) * 180) / Math.PI;
    if (ang > 90) ang -= 180; if (ang < -90) ang += 180;
    // ArcSite look: thin line, arrows, and the number set into a gap in the line (no box)
    const tw = d.text.length * 7.6 + 10, ar = 7, gap = L > tw + 30 ? tw / 2 : 0, halo = satellite ? "rgba(15,23,42,.85)" : "#fbfaf7";
    return <g key={key}>
      {d.off !== 0 && <path d={`M${A[0]},${A[1]}L${a[0] + nx * 0.25},${a[1] + ny * 0.25}M${B[0]},${B[1]}L${b[0] + nx * 0.25},${b[1] + ny * 0.25}`} stroke={d.color} strokeWidth={1} opacity={0.7} />}
      <path d={`M${a[0]},${a[1]}L${m[0] - ux * gap},${m[1] - uy * gap}M${m[0] + ux * gap},${m[1] + uy * gap}L${b[0]},${b[1]}`} stroke={d.color} strokeWidth={1.3} />
      {L > 24 && <path d={`M${a[0]},${a[1]}l${(ux * ar - uy * ar * 0.45).toFixed(1)},${(uy * ar + ux * ar * 0.45).toFixed(1)}M${a[0]},${a[1]}l${(ux * ar + uy * ar * 0.45).toFixed(1)},${(uy * ar - ux * ar * 0.45).toFixed(1)}M${b[0]},${b[1]}l${(-ux * ar - uy * ar * 0.45).toFixed(1)},${(-uy * ar + ux * ar * 0.45).toFixed(1)}M${b[0]},${b[1]}l${(-ux * ar + uy * ar * 0.45).toFixed(1)},${(-uy * ar - ux * ar * 0.45).toFixed(1)}`} stroke={d.color} strokeWidth={1.4} fill="none" />}
      <g transform={`translate(${m[0]} ${m[1]}) rotate(${ang})`} data-h={d.h} style={{ cursor: d.h ? "pointer" : undefined, pointerEvents: d.h ? "all" : "none" }}>
        {d.h && <rect x={-tw / 2 - 10} y={-18} width={tw + 20} height={36} fill="transparent" />}
        <text y={gap ? 4.5 : -6} textAnchor="middle" fontSize={13.5} fontWeight={500} fill={d.color} stroke={halo} strokeWidth={3.5} paintOrder="stroke" strokeLinejoin="round" fontFamily="system-ui,-apple-system,sans-serif">{d.text}</text>
      </g>
    </g>;
  };
  /** Dimensions on every side of a shape, outside it. */
  const sideDims = (s: Shape, pts: XY[], color: string, tappable: boolean): Dim[] => {
    if (s.kind !== "area" && s.kind !== "line") return [];
    if (s.circle && pts.length > 2) {
      // a circle: its size across, shown just above it (tap it to type the size)
      const b = bbox(pts), c: XY = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2], r = (b.x1 - b.x0) / 2;
      return [{ a: [c[0] - r, b.y0], b: [c[0] + r, b.y0], text: `⌀ ${fmtFt(r * 2)}`, color, off: -22, h: tappable ? `dia:${s.id}` : undefined }];
    }
    const sides = sidesFor(s, pts);
    if (sides.length > 12) return []; // freehand curves: no side lengths (ArcSite doesn't either)
    const closed = s.kind === "area", c = closed ? centroid(pts) : null, out: Dim[] = [];
    for (const sd of sides) {
      const a = pts[sd.a], b = pts[sd.b], L = dist(a, b);
      if (sd.inner.length) {
        // a curved side: its length along the curve, by the middle of the curve (tap it to type the curve's length)
        if (sd.len * view.s < 34) continue;
        out.push({ a, b, apex: sd.apex, text: `⌒ ${fmtFt(sd.len)}`, color, off: (Math.sign(sd.h) || 1) * 26, h: tappable ? `dim:${s.id}:${sd.k}` : undefined });
        continue;
      }
      if (L < 0.5 || L * view.s < 34) continue;
      let off = 20;
      if (c) { const nrm = edgeNormal(a, b), mid: XY = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; if ((c[0] - mid[0]) * nrm[0] + (c[1] - mid[1]) * nrm[1] > 0) off = -20; }
      out.push({ a, b, text: fmtFt(L), color, off, h: tappable ? `dim:${s.id}:${sd.k}` : undefined });
    }
    return out;
  };

  const overlay = (() => {
    const els: React.ReactNode[] = [];
    // area sizes inside shapes (ArcSite writes "234 sq ft" in the middle)
    for (const s of areaOrder) {
      const pts = ptsOf(s.id);
      if (pts.length < 3 || isOutline(s.category) && !selIds.includes(s.id)) continue;
      // a shape with a product stays clean: just the product, no square feet on it (the quote and the legend have the numbers)
      if (s.items.length && !live.preview?.[s.id]) continue;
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
        // text → bend (if the arrow is bent) → arrow point
        const Q = toS(pts[1]), Bd = pts[2] ? toS(pts[2]) : null, F = Bd ?? P, ang = Math.atan2(Q[1] - F[1], Q[0] - F[0]);
        els.push(<g key={`c${s.id}`} style={{ pointerEvents: "none" }}>
          <path d={`M${P[0]},${P[1]}${Bd ? `L${Bd[0]},${Bd[1]}` : ""}L${Q[0]},${Q[1]}`} stroke={col} strokeWidth={1.6} fill="none" strokeLinejoin="round" />
          <path d={`M${Q[0]},${Q[1]}L${Q[0] - 13 * Math.cos(ang - 0.38)},${Q[1] - 13 * Math.sin(ang - 0.38)}L${Q[0] - 13 * Math.cos(ang + 0.38)},${Q[1] - 13 * Math.sin(ang + 0.38)}Z`} fill={col} />
        </g>);
      }
      const linesTxt = (s.label || "Text").split("\n"), tk = s.size && s.size > 0 ? s.size : 1;
      els.push(<text key={`t${s.id}`} data-sid={s.id} data-h={on && pts[1] && tool === "select" && p.canEdit ? "v:0" : undefined} x={P[0]} y={P[1] + 6 * tk - (linesTxt.length - 1) * 9 * tk} textAnchor="middle" fontSize={17 * tk} fontWeight={500} fill={col}
        stroke={satellite ? "rgba(15,23,42,.8)" : "rgba(255,255,255,.9)"} strokeWidth={4} paintOrder="stroke" fontFamily="system-ui,-apple-system,sans-serif"
        style={{ pointerEvents: drawing ? "none" : "visiblePainted", cursor: "pointer" }}>
        {linesTxt.map((l, i) => <tspan key={i} x={P[0]} dy={i ? 18 * tk : 0}>{l}</tspan>)}</text>);
    }
    // picked shape(s): the dashed box and its handles (ArcSite), corner squares and side diamonds, blue side lengths
    // Turf: where the 15 ft rolls go (seams, on every turf area) and which way they run (arrows and sizes, on picked ones)
    for (const sel of drawing ? [] : shapes.filter(isTurfShape)) {
      const on = selIds.includes(sel.id) && tool === "select";
      const tp = sel.items.filter((x) => !x.fringe).map((x) => productById.get(x.productId)).find((x) => isTurfItem(x));
      const pts = ptsOf(sel.id), tr = turfRollsXY(pts.map(([x, y]) => [x, -y]), sel.rollTurn ?? 0, rollSpec(tp),
        sel.override == null ? coversOf(sel, shapes).map((c) => ptsOf(c.id).map(([x, y]) => [x, -y] as [number, number])) : []);
      if (tr) {
        const ca = Math.cos(tr.angle), sa = Math.sin(tr.angle), back = (u: number, v: number): XY => toS([u * ca - v * sa, -(u * sa + v * ca)]);
        tr.strips.forEach((st, k) => {
          const A = back(st.x0, st.from), B = back(st.x1, st.from), C = back(st.x1, st.to), D = back(st.x0, st.to);
          els.push(<path key={`roll${sel.id}${k}`} opacity={on ? 1 : 0.55} d={`M${A[0]},${A[1]}L${B[0]},${B[1]}L${C[0]},${C[1]}L${D[0]},${D[1]}Z`} fill="none" stroke="#fff" strokeWidth={1.6} strokeDasharray="7 5" style={{ pointerEvents: "none" }} />);
          const mid = (st.from + st.to) / 2, len = st.x1 - st.x0, P = back(st.x0 + len * 0.08, mid), Q = back(st.x0 + len * 0.36, mid), ang = Math.atan2(Q[1] - P[1], Q[0] - P[0]);
          if (on && Math.hypot(Q[0] - P[0], Q[1] - P[1]) > 24) els.push(<g key={`rolla${sel.id}${k}`} style={{ pointerEvents: "none" }}>
            <path d={`M${P[0]},${P[1]}L${Q[0]},${Q[1]}M${Q[0]},${Q[1]}l${-10 * Math.cos(ang - 0.45)},${-10 * Math.sin(ang - 0.45)}M${Q[0]},${Q[1]}l${-10 * Math.cos(ang + 0.45)},${-10 * Math.sin(ang + 0.45)}`} stroke="rgba(15,23,42,.6)" strokeWidth={4.5} strokeLinecap="round" fill="none" />
            <path d={`M${P[0]},${P[1]}L${Q[0]},${Q[1]}M${Q[0]},${Q[1]}l${-10 * Math.cos(ang - 0.45)},${-10 * Math.sin(ang - 0.45)}M${Q[0]},${Q[1]}l${-10 * Math.cos(ang + 0.45)},${-10 * Math.sin(ang + 0.45)}`} stroke="#fff" strokeWidth={2} strokeLinecap="round" fill="none" />
            <text x={(P[0] + Q[0]) / 2} y={(P[1] + Q[1]) / 2 - 8} textAnchor="middle" fontSize={11.5} fontWeight={600} fill="#fff" stroke="rgba(15,23,42,.7)" strokeWidth={3} paintOrder="stroke" fontFamily="system-ui,-apple-system,sans-serif">15&apos; × {Math.round(len)}&apos;</text>
          </g>);
        });
      }
    }
    // Show in design: the quote line's shapes glow orange (a pulsing halo + solid edge), numbered when there's more than one
    if (spot) spot.ids.forEach((id, k) => {
      const s = shapes.find((x) => x.id === id), pts = ptsOf(id);
      if (!s || !pts.length) return;
      // symbols (plants, lights…) are a dot in the data: light up the whole symbol, its real size
      const r = s.kind === "count" ? symbolFt(s) / 2 : 0;
      const sp = (r ? pts.flatMap(([x, y]) => [[x - r, y - r], [x + r, y + r]] as XY[]) : pts).map(toS), one = spot.at === k || spot.at < 0;
      const path = (s.kind === "area" || s.kind === "line") && pts.length >= 2;
      const q = bbox(sp), pad = 8;
      els.push(<g key={`find${id}`} style={{ pointerEvents: "none" }} opacity={one ? 1 : 0.45} data-testid="find-glow">
        {path ? <>
          <path d={pathD(sp, s.kind === "area")} fill="none" stroke="#f97316" strokeWidth={16} strokeOpacity={0.35} strokeLinejoin="round" strokeLinecap="round" className="find-pulse" />
          <path d={pathD(sp, s.kind === "area")} fill={s.kind === "area" ? "rgba(249,115,22,.18)" : "none"} stroke="#ea580c" strokeWidth={3.5} strokeLinejoin="round" strokeLinecap="round" />
        </> : <>
          <rect x={q.x0 - pad - 6} y={q.y0 - pad - 6} width={q.x1 - q.x0 + (pad + 6) * 2} height={q.y1 - q.y0 + (pad + 6) * 2} rx={14} fill="none" stroke="#f97316" strokeWidth={12} strokeOpacity={0.35} className="find-pulse" />
          <rect x={q.x0 - pad} y={q.y0 - pad} width={q.x1 - q.x0 + pad * 2} height={q.y1 - q.y0 + pad * 2} rx={10} fill="rgba(249,115,22,.14)" stroke="#ea580c" strokeWidth={3} />
        </>}
        {spot.ids.length > 1 && <g transform={`translate(${(q.x0 + q.x1) / 2},${q.y0 - (path ? 16 : pad + 18)})`}>
          <circle r={12} fill="#ea580c" stroke="#fff" strokeWidth={2.5} />
          <text y={4.5} textAnchor="middle" fontSize={13} fontWeight={700} fill="#fff" fontFamily="system-ui,-apple-system,sans-serif">{k + 1}</text></g>}
      </g>);
    });
    // Multi-Select: every picked shape is outlined in blue (no handles, so taps keep adding and taking out)
    if (selIds.length && tool === "multi") {
      for (const s of selected) {
        const pts = ptsOf(s.id);
        if (!pts.length) continue;
        if ((s.kind === "area" || s.kind === "line") && pts.length >= 2 && s.category !== "dimension")
          els.push(<path key={`ml${s.id}`} d={pathD(pts.map(toS), s.kind === "area")} fill={s.kind === "area" ? "rgba(37,99,235,.12)" : "none"} stroke="#2563eb" strokeWidth={3} strokeDasharray="7 4" style={{ pointerEvents: "none" }} />);
        else { const q = bbox(pts), A = toS([q.x0, q.y0]), B = toS([q.x1, q.y1]); els.push(<rect key={`ml${s.id}`} x={Math.min(A[0], B[0]) - 8} y={Math.min(A[1], B[1]) - 8} width={Math.abs(B[0] - A[0]) + 16} height={Math.abs(B[1] - A[1]) + 16} rx={6} fill="rgba(37,99,235,.08)" stroke="#2563eb" strokeWidth={2.5} strokeDasharray="7 4" style={{ pointerEvents: "none" }} />); }
      }
    }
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
          const sides = sidesFor(single, pts), corners = cornerIdx(pts.length, live.arcs?.[single.id] ?? single.arcPts);
          if (sides.length <= 12) for (const sd of sides) {
            const k = sd.a;
            // a turf roll: only its short ends move (that changes the length); the 15 ft width stays
            if (single.lock && k % 2 !== single.lock.e) continue;
            const a = toS(pts[sd.a]), c2 = toS(pts[sd.b]);
            if (sd.inner.length) {
              // a curved side: a round handle on the middle of the curve bends it more or less (drag it back to straighten)
              const P = toS(sd.apex);
              els.push(<g key={`ab${sd.k}`} data-h={`ab:${single.id}:${sd.k}`} style={{ cursor: "move" }} aria-label="Bend this curve"><circle cx={P[0]} cy={P[1]} r={18} fill="transparent" />
                <circle cx={P[0]} cy={P[1]} r={7} fill="#fff" stroke="#2563eb" strokeWidth={2.2} /><circle cx={P[0]} cy={P[1]} r={2.4} fill="#2563eb" /></g>);
              continue;
            }
            if (Math.hypot(c2[0] - a[0], c2[1] - a[1]) < 70) continue;
            const m: XY = [(a[0] + c2[0]) / 2, (a[1] + c2[1]) / 2];
            els.push(<g key={`e${k}`} data-h={`e:${k}`} style={{ cursor: "move" }}><circle cx={m[0]} cy={m[1]} r={16} fill="transparent" />
              <rect x={m[0] - 6} y={m[1] - 6} width={12} height={12} transform={`rotate(45 ${m[0]} ${m[1]})`} fill="#fff" stroke="#ef4444" strokeWidth={1.6} /></g>);
          }
          if (corners.length <= 16 && !single.lock) corners.forEach((i) => {
            const q = pts[i], P = toS(q);
            els.push(<g key={`v${i}`} data-h={`v:${i}`} style={{ cursor: "crosshair" }}><circle cx={P[0]} cy={P[1]} r={17} fill="transparent" />
              <rect x={P[0] - 5.5} y={P[1] - 5.5} width={11} height={11} fill="#fff" stroke="#ea580c" strokeWidth={2} /></g>);
          });
        }
        if (single?.kind === "count" && single.points.length > 1) ptsOf(single.id).forEach((q, i) => {
          const P = toS(q);
          els.push(<g key={`v${i}`} data-h={`v:${i}`}><circle cx={P[0]} cy={P[1]} r={17} fill="transparent" /><rect x={P[0] - 5.5} y={P[1] - 5.5} width={11} height={11} fill="#fff" stroke="#ea580c" strokeWidth={2} /></g>);
        });
        // corners stretch (not for notes); ✥ moves; ↻ turns; ⧉ copies
        // the callout's arrow point moves on its own
        if (single?.kind === "text" && single.points.length > 1) {
          const P = toS(ptsOf(single.id)[1]);
          els.push(<g key="tip" data-h="v:1" style={{ cursor: "crosshair" }} aria-label="Move the arrow"><circle cx={P[0]} cy={P[1]} r={18} fill="transparent" />
            <circle cx={P[0]} cy={P[1]} r={8} fill="#fff" stroke="#ea580c" strokeWidth={2.5} /><circle cx={P[0]} cy={P[1]} r={2.5} fill="#ea580c" /></g>);
          // the bend: drag it to bend the arrow (on a straight arrow it sits halfway)
          const cp = ptsOf(single.id), M = cp[2] ? toS(cp[2]) : toS([(cp[0][0] + cp[1][0]) / 2, (cp[0][1] + cp[1][1]) / 2]);
          els.push(<g key="bend" data-h="v:2" style={{ cursor: "move" }} aria-label="Bend the arrow"><circle cx={M[0]} cy={M[1]} r={18} fill="transparent" />
            <rect x={M[0] - 6} y={M[1] - 6} width={12} height={12} transform={`rotate(45 ${M[0]} ${M[1]})`} fill="#fff" stroke="#ea580c" strokeWidth={2} /></g>);
        }
        if (!(single?.kind === "text") && !(single?.kind === "count" && single.points.length > 1) && !(single?.category === "dimension") && !selected.some((s) => s.lock || symOf(s)))
          for (const [cx, cy] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
            const X = cx ? x1 : x0, Y = cy ? y1 : y0;
            els.push(<g key={`sc${cx}${cy}`} data-h={`sc:${cx},${cy}`} style={{ cursor: "nwse-resize" }}><circle cx={X} cy={Y} r={16} fill="transparent" /><rect x={X - 5} y={Y - 5} width={10} height={10} fill="#fff" stroke="#ef4444" strokeWidth={1.6} /></g>);
          }
        // a callout's middle is its bend handle, so its ✥ sits off the top-left corner
        const callout = single?.kind === "text" && single.points.length > 1;
        const mx = callout ? x0 - 22 : (x0 + x1) / 2, my = callout ? y0 - 22 : (y0 + y1) / 2;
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
    if (live.pen && live.pen.length > 1) {
      // the start shows as a dot; it turns green with a light fill once letting go would close the shape
      if (live.willClose) els.push(<path key="penfill" d={pathD(live.pen.map(toS), true)} fill="rgba(22,163,74,.12)" stroke="none" style={{ pointerEvents: "none" }} />);
      els.push(<path key="pen" d={pathD(live.pen.map(toS), false)} fill="none" stroke={satellite ? "#fff" : "#111827"} strokeWidth={2.4} strokeLinejoin="round" style={{ pointerEvents: "none" }} />);
      if (live.closeAt) { const P = toS(live.closeAt); els.push(<circle key="pen0" cx={P[0]} cy={P[1]} r={live.willClose ? 11 : 7} fill={live.willClose ? "#16a34a" : "#fff"} stroke={live.willClose ? "#fff" : "#16a34a"} strokeWidth={2.5} style={{ pointerEvents: "none" }} data-testid={live.willClose ? "pen-will-close" : undefined} />); }
    }
    if (live.circle && live.circle[1] > 0) {
      const C = toS(live.circle[0]), r = live.circle[1] * view.s;
      els.push(<circle key="lc" cx={C[0]} cy={C[1]} r={r} fill={drawAs.productId ? "rgba(34,197,94,.18)" : "rgba(37,99,235,.06)"} stroke={satellite ? "#fff" : "#111827"} strokeWidth={2.4} style={{ pointerEvents: "none" }} />);
      els.push(<circle key="lcc" cx={C[0]} cy={C[1]} r={3.5} fill="#2563eb" style={{ pointerEvents: "none" }} />);
      if (live.note) els.push(<text key="lcn" x={C[0]} y={C[1] + Math.max(24, r + 22)} textAnchor="middle" fontSize={14} fontWeight={600} fill="#0f172a" stroke="#fff" strokeWidth={3} paintOrder="stroke" style={{ pointerEvents: "none" }}>{live.note}</text>);
    }
    // Delete / Cut: what comes off when the finger lifts
    (live.gone ?? []).forEach((r, i) => { if (r.pts.length > 1) els.push(<path key={`gone${i}`} d={pathD(r.pts.map(toS), r.closed)} fill={r.closed ? "rgba(239,68,68,.12)" : "none"} stroke="#ef4444" strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" opacity={0.85} style={{ pointerEvents: "none" }} data-testid="gone-preview" />); });
    if (live.goneDot) { const P = toS(live.goneDot); els.push(<circle key="goned" cx={P[0]} cy={P[1]} r={18} fill="rgba(239,68,68,.15)" stroke="#ef4444" strokeWidth={3} style={{ pointerEvents: "none" }} />); }
    if (live.arcLine && dist(live.arcLine[0], live.arcLine[1]) > 0.05) {
      const A = toS(live.arcLine[0]), B = toS(live.arcLine[1]);
      els.push(<path key="arcl" d={`M${A[0]},${A[1]}L${B[0]},${B[1]}`} stroke={satellite ? "#fff" : "#111827"} strokeWidth={2.4} strokeDasharray="8 5" style={{ pointerEvents: "none" }} />);
      [A, B].forEach((P, k) => els.push(<circle key={`arce${k}`} cx={P[0]} cy={P[1]} r={4} fill="#fff" stroke="#2563eb" strokeWidth={2} style={{ pointerEvents: "none" }} />));
    }
    // Arc tool: the arc just drawn (or the shape picked when Curve was tapped) shows a dot on the middle of each side to bend it
    if (tool === "arc" && arcNew && !g.current) {
      const s = shapeById.get(arcNew), pts = s ? ptsOf(s.id) : [];
      if (s && bendable(s)) for (const sd of sidesFor(s, pts)) {
        const P = toS(sd.inner.length ? sd.apex : [(pts[sd.a][0] + pts[sd.b][0]) / 2, (pts[sd.a][1] + pts[sd.b][1]) / 2]);
        els.push(<g key={`an${sd.k}`} data-h={`ab:${s.id}:${sd.k}`} style={{ cursor: "move" }} aria-label="Bend this side" data-testid="arc-bend-dot"><circle cx={P[0]} cy={P[1]} r={20} fill="transparent" />
          <circle cx={P[0]} cy={P[1]} r={9} fill="#2563eb" stroke="#fff" strokeWidth={2.5} /></g>);
      }
    }
    if (live.rect) {
      const [a, b] = live.rect, A = toS(a), B = toS(b);
      els.push(<rect key="lr" x={Math.min(A[0], B[0])} y={Math.min(A[1], B[1])} width={Math.abs(B[0] - A[0])} height={Math.abs(B[1] - A[1])} fill={drawAs.productId ? "rgba(34,197,94,.18)" : "rgba(37,99,235,.06)"} stroke={satellite ? "#fff" : "#111827"} strokeWidth={2.4} style={{ pointerEvents: "none" }} />);
      if (live.note) els.push(<text key="ln" x={(A[0] + B[0]) / 2} y={(A[1] + B[1]) / 2 + 5} textAnchor="middle" fontSize={14} fontWeight={600} fill="#0f172a" stroke="#fff" strokeWidth={3} paintOrder="stroke" style={{ pointerEvents: "none" }}>{live.note}</text>);
    }
    if (live.cal) { const A = toS(live.cal[0]), B = toS(live.cal[1]); els.push(<path key="cal" d={`M${A[0]},${A[1]}L${B[0]},${B[1]}`} stroke="#dc2626" strokeWidth={3} strokeLinecap="round" style={{ pointerEvents: "none" }} />); }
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
    if (live.note && !live.rect && !live.circle) els.push(<text key="note" x={W / 2} y={70} textAnchor="middle" fontSize={15} fontWeight={700} fill="#0f172a" stroke="#fff" strokeWidth={4} paintOrder="stroke">{live.note}</text>);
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
        <div className="flex flex-wrap items-center gap-1.5" data-testid="text-size">
          <span className="mr-1 text-xs font-medium text-slate-500">Size</span>
          {TEXT_SIZES.map((t) => <button key={t.l} disabled={!p.canEdit} onClick={() => { update(sel.id, { size: t.k === 1 ? null : t.k }); setTextSize(t.k); }} aria-pressed={(sel.size ?? 1) === t.k} aria-label={`Text size ${t.l}`}
            className={`min-w-[2.75rem] rounded-lg px-2.5 py-2 text-sm font-bold ${(sel.size ?? 1) === t.k ? "bg-orange-500 text-white" : "bg-slate-100 text-slate-700"}`}>{t.l}</button>)}
        </div>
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
            {m.covered >= 0.5 && sel.override == null && ` The outline is ${fmtMeasure(m.mapped, sel.kind)}; ${Math.round(m.covered).toLocaleString()} sq ft under ${coversOf(sel, shapes).map((c) => isOutline(c.category) ? "other shapes" : baseName(c.category).toLowerCase()).filter((v, i, l) => l.indexOf(v) === i).join(" and ")} drawn inside it is taken out.`}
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

        {sel.lock && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
            <p className="font-semibold">🔒 Turf roll, {fmtFt(sel.lock.w)} wide</p>
            <p className="mt-0.5 text-emerald-800">The width stays at {fmtFt(sel.lock.w)}. Drag a short end, or tap a long side&apos;s length, to change how long it is.</p>
            {p.canKits && p.canEdit && <button onClick={() => update(sel.id, { lock: null })} className="mt-2 text-sm font-semibold text-emerald-800 underline">Unlock the width (managers)</button>}
          </div>)}

        {sel.category === "cutout" && (
          <label className="block text-xs font-medium text-slate-500">Take these square feet out of
            <select value={sel.subtractFrom ?? ""} disabled={!p.canEdit} onChange={(e) => update(sel.id, { subtractFrom: e.target.value || null })} className={`mt-1 ${field}`}>
              <option value="">Nothing (just shown on the drawing)</option>
              {shapes.filter((s) => s.kind === "area" && s.id !== sel.id && s.category !== "cutout").map((s) => <option key={s.id} value={s.id}>{s.label || categoryOf(s.category).label}</option>)}
            </select></label>)}

        {sel.category === "door" && (
          <div className="rounded-xl border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900" data-testid="door-panel">
            <p className="font-semibold">Door on the house</p>
            <p className="mt-0.5 text-sky-800">Shows in View in 3D. Not priced. Drag it along the wall to move it.</p>
            <label className="mt-2 block text-xs font-medium text-sky-900">Door
              <select value={sel.doorType ?? "slider6"} disabled={!p.canEdit} onChange={(e) => { const d = doorDef(e.target.value); setPts({ [sel.id]: resnapDoor(ftOf.get(sel.id) ?? [], d.width) }, { [sel.id]: { doorType: d.key, label: d.label } }); }} className={`mt-1 ${field}`} data-testid="door-type">
                {DOOR_TYPES.map((d) => <option key={d.key} value={d.key}>{d.label}</option>)}
              </select></label>
          </div>)}
        {sel.design ? (
          <div className="rounded-xl border border-violet-200 bg-violet-50 p-3 text-sm text-violet-900" data-testid="design-shape">
            <p className="font-semibold">Built in 3D</p>
            <p className="mt-0.5 text-violet-800">Priced by the {sel.design === "pergola" ? "pergola" : "outdoor kitchen & fire pit"} builder, so the quote gets the same lines as the builder. Move, turn or resize it here (drag its corners or sides) and the 3D design and price follow; change its options in the builder. Deleting it takes it off the quote too.</p>
            {p.builder && <button onClick={() => openBuilder(sel.design === "pergola" ? "pergola" : sel.design === "firepit" ? "firepit" : "kitchen", null, sel.designIdx ?? 0)} className={`${btn} mt-2 w-full bg-violet-700 text-white`}>Edit in 3D</button>}
            {p.canEdit && <button onClick={() => removeIds([sel.id])} data-testid="delete-design" className={`${btn} mt-2 w-full border border-red-200 bg-white text-red-700`}>🗑 Delete {designName(sel).toLowerCase()}</button>}
          </div>
        ) : foot && (
          <div className="rounded-xl border border-violet-200 bg-violet-50 p-3 text-sm text-violet-900">
            <p className="font-semibold">Pergola about {foot.width} × {foot.length} ft</p>
            <p className="mt-0.5 text-violet-800">{p.builder && p.canEdit ? `Build it in 3D: it opens the pergola builder at this size${built.pergolas.some((x) => x.width) ? " as another pergola" : ""}, and its own price replaces any items on this area.` : "Design it in 3D from the quote once this drawing is quoted."}</p>
            {p.builder && p.canEdit && <button onClick={() => openBuilder("pergola", sel.id)} className={`${btn} mt-2 w-full bg-violet-700 text-white`} data-testid="build-pergola-3d">Build this pergola in 3D</button>}
          </div>)}

        {isOutline(sel.category) && p.canEdit && (
          <div>
            <h3 className="mb-1 text-sm font-bold text-slate-900">{sel.kind === "area" ? "Fill this shape with" : "This line is"}</h3>
            <p className="mb-2 text-xs text-slate-500">Or pick an exact product in <button onClick={() => setPanel("products")} className="font-semibold text-violet-700">Products</button>.</p>
            <div className="grid grid-cols-2 gap-2">{CATEGORIES.filter((k) => k.kind === sel.kind && !isOutline(k.key) && k.key !== "door").map((k) => (
              <button key={k.key} onClick={() => fill(sel, k.key)} className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-3 text-left text-sm font-medium text-slate-800 hover:border-violet-400 active:bg-violet-50">
                <span className="h-4 w-4 shrink-0 rounded" style={{ background: swatch(k.key) }} />{k.label}</button>))}</div>
          </div>)}

        {p.canEdit && isTravertineShape(sel) && (
          <div data-testid="travertine-colors">
            <h3 className="mb-1 text-sm font-bold text-slate-900">Travertine colour</h3>
            <div className="flex flex-wrap gap-1">{TRAVERTINE_COLORS.map((pc) => (
              <FillChip key={pc.key} f={{ id: pc.key, name: pc.name, pattern: pc.key }} on={paverOf(sel)?.key === pc.key} onClick={() => setPaver([sel.id], pc.key)} />))}</div>
            <p className="mt-1 text-xs text-slate-500">Shows on the drawing, the quote picture and in 3D.</p>
          </div>)}

        {p.canEdit && isPaverShape(sel) && !isTravertineShape(sel) && (
          <div data-testid="paver-colors">
            <h3 className="mb-1 text-sm font-bold text-slate-900">Paver colour</h3>
            <div className="flex flex-wrap gap-1">{PAVER_COLORS.filter((pc) => sel.kind === "line" || !pc.borderOnly).map((pc) => (
              <FillChip key={pc.key} f={{ id: pc.key, name: pc.name, pattern: pc.key }} on={(paverOf(sel)?.key ?? (sel.kind === "area" && !sel.fill ? "pavers" : null)) === pc.key} onClick={() => setPaver([sel.id], pc.key)} />))}</div>
            <p className="mt-1 text-xs text-slate-500">Shows on the drawing, the quote picture and in 3D.</p>
          </div>)}

        {sel.kind === "area" && (RAISE_CATS.includes(sel.category) || hasFillItem(sel, productById) || ((sel.category === "outline" || sel.category === "reference") && !!sel.fill)) && (
          <RaiseBox raise={sel.raise ?? null} wallIn={wallAround(sel)} canEdit={p.canEdit} fill={hasFillItem(sel, productById)} onRaise={(inches) => update(sel.id, { raise: inches })} />)}

        {sel.kind === "area" && sel.category === "house" && (
          <div className="rounded-xl border border-stone-200 bg-stone-50 p-3" data-testid="house-stories">
            <h3 className="mb-1 text-sm font-bold text-slate-900">House</h3>
            <p className="mb-2 text-xs text-slate-500">How tall View in 3D builds it. Doors stay on the ground floor.</p>
            <div className="grid grid-cols-2 gap-2">{([[1, "1 story"], [2, "2 story"]] as const).map(([v, l]) => (
              <button key={v} type="button" disabled={!p.canEdit} onClick={() => update(sel.id, { stories: v === 2 ? 2 : null })} aria-pressed={(sel.stories ?? 1) === v}
                className={`rounded-xl px-3 py-3 text-sm font-semibold ${(sel.stories ?? 1) === v ? "bg-stone-800 text-white" : "bg-white text-stone-700 ring-1 ring-stone-300"}`}>{l}</button>))}</div>
          </div>)}

        {sel.kind === "area" && sel.category === "patio" && (
          <div className="rounded-xl border border-stone-200 bg-stone-50 p-3" data-testid="patio-roof">
            <h3 className="mb-1 text-sm font-bold text-slate-900">Patio roof</h3>
            <p className="mb-2 text-xs text-slate-500">Shows in View in 3D on posts, with no walls. Posts skip the side against the house.</p>
            <div className="grid grid-cols-2 gap-2">{([["flat", "Flat roof"], ["pitch", "Match the house pitch"]] as const).map(([v, l]) => (
              <button key={v} type="button" disabled={!p.canEdit} onClick={() => update(sel.id, { roof: v })} aria-pressed={(sel.roof ?? "flat") === v}
                className={`rounded-xl px-3 py-3 text-sm font-semibold ${(sel.roof ?? "flat") === v ? "bg-stone-800 text-white" : "bg-white text-stone-700 ring-1 ring-stone-300"}`}>{l}</button>))}</div>
            {(sel.noPosts?.length ?? 0) > 0 && <button type="button" disabled={!p.canEdit} onClick={() => update(sel.id, { noPosts: null })} className="mt-2 w-full rounded-xl bg-white px-3 py-2.5 text-sm font-semibold text-stone-700 ring-1 ring-stone-300" data-testid="posts-back">
              Put posts back ({sel.noPosts!.length} taken out)</button>}
            <p className="mt-2 text-xs text-slate-500">To take a post out, open 3D, tap the post and tap Delete.</p>
            {(() => {
              // what's under the roof stays drawn and priced (David 2026-12-15); tap one to pick it, since the patio sits on top
              const roof = ftOf.get(sel.id) ?? [];
              const under = roof.length >= 3 ? shapes.filter((x) => x.kind === "area" && x.id !== sel.id && x.category !== "patio" && !isOutline(x.category) && x.category !== "reference"
                && (ftOf.get(x.id)?.length ?? 0) >= 3 && pointInPoly(centroid(ftOf.get(x.id)!), roof)) : [];
              return <div className="mt-3 border-t border-stone-200 pt-2" data-testid="patio-under">
                <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">Under this patio</h4>
                {under.length ? <div className="mt-1 flex flex-wrap gap-1.5">{under.map((x) => (
                  <button key={x.id} type="button" onClick={() => pick([x.id], "shape")} className="rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 ring-1 ring-stone-300">{x.label}</button>))}</div>
                  : <p className="mt-1 text-xs text-slate-500">Nothing yet. To put pavers under the roof, keep the patio picked and tap the pavers in Products. The patio stays.</p>}
              </div>;
            })()}
          </div>)}

        {sel.kind === "count" && sel.category === "tree" && (() => {
          const pr = sel.items[0] ? productById.get(sel.items[0].productId) : undefined;
          return <details className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3" data-testid="plant-look">
            <summary className="cursor-pointer text-sm font-bold text-slate-900">🌳 Looks like: {plantModel(plantModelOf(sel, pr, sel.label, symbolFt(sel))).label}</summary>
            <p className="my-2 text-xs text-slate-500">How {sel.points.length > 1 ? "these plants show" : "this plant shows"} in View in 3D and on the drawing. Automatic uses the price book item&apos;s look.</p>
            <PlantModelPicker value={sel.plant ?? null} auto={plantModelOf({}, pr, sel.label, symbolFt(sel))} disabled={!p.canEdit} autoLabel={pr?.draw?.plant ? "Same as the price book" : "Automatic"} onPick={(k) => update(sel.id, { plant: k })} />
          </details>;
        })()}

        {sel.kind === "area" && isGreen(sel) && (() => {
          // putting green fringe (David 2026-12-15): the rep picks the customer's turf for the fringe; quoted on the green's edge × the width
          const k = sel.items.findIndex((x) => x.fringe), it = k >= 0 ? sel.items[k] : null, w = it?.factor ?? FRINGE_FT_DEFAULT;
          const setFringe = (productId: string | null, width = w) => update(sel.id, { items: productId
            ? (it ? sel.items.map((x, j) => (j === k ? { ...x, productId, factor: width } : x)) : [...sel.items, { productId, basis: "perimeter", factor: width, fringe: true }])
            : sel.items.filter((x) => !x.fringe) });
          const sq = it ? fringeSqFt(it, m) : 0, pr = it ? productById.get(it.productId) : undefined;
          return <div className="rounded-xl border border-lime-300 bg-lime-50 p-3" data-testid="green-fringe">
            <h3 className="mb-1 text-sm font-bold text-slate-900">⛳ Fringe</h3>
            <p className="mb-2 text-xs text-slate-500">The turf around the green. Pick the customer&apos;s turf. It goes on the quote and purchase order as its own line.</p>
            <div className="grid grid-cols-[1fr_6.5rem] gap-2">
              <select value={it?.productId ?? ""} disabled={!p.canEdit} onChange={(e) => setFringe(e.target.value || null)} className={field} aria-label="Fringe turf">
                <option value="">No fringe</option>
                {fringeTurfs.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select>
              <label className="relative block">
                <input type="number" inputMode="decimal" step="any" min={0.25} disabled={!p.canEdit || !it} defaultValue={w} key={`fw-${w}`}
                  onBlur={(e) => { const v = Number(e.target.value); if (it && v > 0 && v !== w) setFringe(it.productId, Math.min(10, v)); }} className={`${field} pr-9`} aria-label="Fringe width in feet" />
                <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-slate-400">ft</span>
              </label>
            </div>
            {it && <p className="mt-1.5 text-xs text-slate-600">{Math.round(m.perimeter).toLocaleString()} ft of edge × {w} ft wide = <b className="text-slate-800">{sq.toLocaleString()} sq ft</b>{pr && <> · {usd(sq * pr.price)}</>}</p>}
          </div>;
        })()}

        {!ref && <div>
          <h3 className="mb-2 text-sm font-bold text-slate-900">On the quote</h3>
          {sel.items.length ? (
            <ul className="space-y-2">{sel.items.map((it, k) => {
              const pr = productById.get(it.productId), tf = turfFor(sel), tr = tf && tf.it === it ? tf.tr : null, per = tr ? null : perOf(pr, sel.kind, sel), of = overFor(sel), ov = of && of.it === it ? of : null;
              const raw = itemQty(it, m, it.basis !== "fixed" ? per?.per ?? false : false), qty = tr || it.basis === "fixed" ? raw : finishQty(pr, raw, per), tons = it.basis !== "fixed" ? per : null;
              const set = (patch: Partial<ShapeItem>) => update(sel.id, { items: sel.items.map((x, j) => (j === k ? { ...x, ...patch } : x)) });
              const bf = blockFor(sel), bw = bf && bf.it === it ? bf : null;
              return (
                <li key={`${it.productId}-${k}`} className="rounded-xl border border-slate-200 p-3">
                  <div className="flex items-start gap-2">
                    <p className="min-w-0 flex-1 text-sm font-semibold text-slate-900">{it.fringe && <span className="text-lime-700">Fringe · </span>}{pr?.name ?? "Item no longer in the price book"}</p>
                    {p.canEdit && <button onClick={() => commit(shapes.map((x) => (x.id === sel.id ? withoutItem(sel, k) : x)))} className="-m-1 rounded-full p-1.5 text-slate-400 hover:bg-slate-100" aria-label="Remove item">✕</button>}
                  </div>
                  {stoneOf(pr) && sel.items.findIndex((x) => stoneOf(productById.get(x.productId))) === k && (sel.kind === "line" || sel.kind === "area") && pr && (
                    <StoneBox pr={pr} lengthFt={sel.kind === "line" ? m.measure : m.perimeter} stone={sel.stone ?? null} heightIn={stoneWallH(sel, pr)} block={!!bw} canEdit={p.canEdit}
                      colors={p.builder?.bbqChoices.stoneColors?.length ? p.builder.bbqChoices.stoneColors : STONE_COLORS}
                      onStone={(v) => update(sel.id, { stone: v })} onHeight={(h) => update(sel.id, { wallH: h })} cap={!!sel.cap} capKey={sel.capColor ?? null} onCap={(on) => update(sel.id, { cap: on || undefined })} onCapColor={(k) => update(sel.id, { capColor: k })} />)}
                  {bw && <BlockWallBox bw={bw} wallH={sel.wallH ?? null} color={sel.wallColor ?? null} canEdit={p.canEdit} onHeight={(h) => update(sel.id, { wallH: h })} onColor={(c) => update(sel.id, { wallColor: c })} />}
                  {!bw && <><div className="mt-2 grid grid-cols-2 gap-2">
                    <select value={it.basis} disabled={!p.canEdit} onChange={(e) => set({ basis: e.target.value as Basis, factor: e.target.value === "fixed" ? 1 : it.basis === "fixed" ? 1 : it.factor })} className={field} aria-label="Based on">
                      {Object.entries(BASIS_LABEL[sel.kind]).map(([b, l]) => <option key={b} value={b}>{l}</option>)}</select>
                    <label className="relative block">
                      <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm text-slate-400">{it.basis === "fixed" ? "Qty" : "×"}</span>
                      <input type="number" inputMode="decimal" step="any" min={0} disabled={!p.canEdit} defaultValue={it.factor} key={`${it.basis}-${it.factor}`}
                        onBlur={(e) => set({ factor: Math.max(0, Number(e.target.value) || 0) })} className={`${field} ${it.basis === "fixed" ? "pl-11" : "pl-7"}`} aria-label={it.basis === "fixed" ? "Quantity" : "Multiply by"} />
                    </label>
                  </div>
                  <p className="mt-1.5 text-xs text-slate-500">= <b className="text-slate-800">{qty.toLocaleString()} {tons ? (qty === 1 ? tons.unit : `${tons.unit}s`) : pr ? UNIT_LABEL[pr.unit] : ""}</b>{pr && <> · {usd(qty * pr.price)}</>}</p>
                  {tons?.fill && (() => {
                    const sq = itemQty(it, m), a = fillAmount(sq, tons.fill.depthIn, tons.fill.tonsPerYd);
                    return <p className="mt-1 rounded-lg bg-amber-50 px-2.5 py-2 text-xs text-amber-900" data-testid="fill-note">
                      {sq.toLocaleString()} sq ft × {wallHeightText(tons.fill.depthIn)} high = <b>{(Math.round(a.cuYd * 10) / 10).toLocaleString()} cu yd</b> × {tons.fill.tonsPerYd} tons per cu yd = {(Math.round(a.tons * 10) / 10).toLocaleString()} tons, rounded up{pr?.draw?.waste ? ` with ${pr.draw.waste}% waste` : ""}. The purchase order orders the same tons.
                      {!(sel.raise && sel.raise > 0) && <> <b>Set how high it&apos;s filled in ⬆ Fill height above</b> (using {wallHeightText(pr?.draw?.fillIn ?? FILL_IN_DEFAULT)} until you do).</>}</p>;
                  })()}
                  {tons && !tons.fill && <p className="text-xs text-slate-500">1 {tons.unit} for every {tons.per} {sel.kind === "line" ? "ft" : "sq ft"}, rounded {tons.round === "nearest" ? "to the nearest" : tons.round}{pr?.draw?.waste ? `, plus ${pr.draw.waste}% waste` : ""}.</p>}
                  {!tons && !tr && pr?.draw?.waste && it.basis !== "fixed" ? <p className="text-xs text-slate-500">Includes {pr.draw.waste}% waste.</p> : null}</>}
                  {ov && <p className="mt-1.5 rounded-lg bg-orange-50 px-2.5 py-2 text-xs text-orange-900" data-testid="overage-note">One line on the quote: {ov.inst ? <>labor on the {qty.toLocaleString()} sq ft installed ({ov.inst.name}, ${ov.inst.price.toFixed(2)}/sq ft)</> : <>no installation item or installed price, so no labor</>} + {pr?.name} on {withOverage(qty, ov.pct, ov.pallet).toLocaleString()} sq ft ({ov.pallet ? `rounded up to whole ${ov.pallet} sq ft pallets, ` : ""}${pr?.price.toFixed(2)}/sq ft).</p>}
                  {tr && <div className="mt-1.5 rounded-lg bg-emerald-50 px-2.5 py-2 text-xs text-emerald-900" data-testid="turf-rolls">
                    <p><b>🧵 {rollsText(tr.rolls, tr.width)}</b></p>
                    <p className="mt-0.5">One line on the quote: {tf?.inst ? <>labor on the {qty.toLocaleString()} sq ft installed ({tf.inst.name}, ${tf.inst.price.toFixed(2)}/sq ft)</> : <>no turf installation item in the price book, so no labor</>} + the turf on the {tr.bought.toLocaleString()} sq ft of rolls bought (${pr?.price.toFixed(2)}/sq ft). Every roll runs the same way, shown by the arrows.</p>
                    {p.canEdit && <button onClick={() => { setPop("rolls"); if (typeof window !== "undefined" && window.innerWidth < 768) setPanel("none"); }} className="mt-1.5 rounded-lg border border-emerald-300 bg-white px-2.5 py-1.5 font-semibold text-emerald-800">↻ Turn the rolls (blade direction)</button>}
                  </div>}
                </li>);
            })}</ul>
          ) : <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">No price book items yet, so this won&apos;t be on the quote.</p>}
          {p.canEdit && <div className="mt-3">
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="＋ Add a price book item (search)" className={field} />
            <ul className="mt-1 divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200">
              {found.map((x) => (
                <li key={x.id}><button onClick={() => { update(sel.id, { items: [...sel.items, { productId: x.id, basis: basisFor(sel.kind, x), factor: 1 }] }); setSearch(""); }}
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
    const pool = ptab === "recent" ? recent.map((id) => productById.get(id)).filter((x): x is DrawProduct => !!x) : p.products.filter((x) => !x.draw?.hide);
    const secOf = (x: DrawProduct) => x.draw?.section?.trim() || x.section?.trim() || "Other";
    const list = pool.filter((x) => !q || `${x.name} ${x.sku ?? ""} ${secOf(x)}`.toLowerCase().includes(q));
    const groups = new Map<string, DrawProduct[]>();
    if (ptab === "recent") groups.set("Recently used", list);
    else for (const x of list) { const k = secOf(x); groups.set(k, [...(groups.get(k) ?? []), x]); }
    const so = p.sectionOrder ?? [], rank = (n: string) => (so.includes(n) ? so.indexOf(n) : n === "Other" ? 1e6 : 1e5);
    const ordered = [...groups].sort((a, b) => rank(a[0]) - rank(b[0]) || a[0].localeCompare(b[0]));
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
                  <ProductThumb x={x} sym={x.symbol ? symbolById.get(x.symbol) : undefined} />
                  <span className="line-clamp-2 text-xs leading-tight text-slate-800">{x.name}</span>
                </button>))}</div>}
            </section>);
        })}
      </SidePanel>);
  })();

  const libraryPanel = (() => {
    if (libSize) {
      // pick the size before it goes down (typed sizes are the real outside size)
      const o = libSize.o, w = Number(libSize.w), h = o.square ? w : Number(libSize.h);
      const ok = w >= 0.5 && w <= 500 && h >= 0.5 && h <= 500;
      const sizeField = (k: "w" | "h", lbl: string) => (
        <label className="block flex-1 text-xs font-medium text-slate-500">{lbl}
          <span className="mt-1 flex items-center gap-1.5"><input value={libSize[k]} onChange={(e) => setLibSize({ ...libSize, [k]: e.target.value })} type="number" inputMode="decimal" min={0.5} max={500} step={0.5}
            className={field} aria-label={`${lbl} in feet`} data-testid={`lib-${k}`} /><span className="text-sm text-slate-600">ft</span></span></label>);
      return (
        <SidePanel title={o.name} sub="Type its size, then place it. You can still drag its sides or tap a length to change it later." onClose={() => setLibSize(null)}>
          <div className="flex justify-center"><ShapeThumb outline={ok ? libOutlinePts(o, w, h) : libOutlinePts(o, o.w, o.h)} water={o.category === "cutout"} className="h-36 w-36" /></div>
          <div className="flex gap-3">{o.circle ? sizeField("w", "Across (diameter)") : o.square ? sizeField("w", "Each side") : <>{sizeField("w", "Width")}{sizeField("h", "Length")}</>}</div>
          {ok && !o.circle && <p className="text-center text-sm text-slate-600">{Math.round(polyArea(libOutlinePts(o, w, h))).toLocaleString()} sq ft</p>}
          {ok && o.circle && <p className="text-center text-sm text-slate-600">{Math.round(Math.PI * (w / 2) ** 2).toLocaleString()} sq ft</p>}
          <div className="grid grid-cols-2 gap-2">
            <button onClick={() => setLibSize(null)} className={`${btn} border border-slate-300 text-slate-800`}>‹ Back</button>
            <button onClick={() => placeOutline(o, w, h)} disabled={!ok || !p.canEdit} className={`${btn} bg-violet-700 text-white`} data-testid="lib-place">Place it</button>
          </div>
        </SidePanel>);
    }
    const q = lsearch.trim().toLowerCase(), hidden = new Set(p.libraryHidden ?? []);
    type Item = { key: string; name: string; group: string; size: string; thumb: React.ReactNode; onPick: () => void };
    const size = (w: number, h: number) => `${fmtFt(w)} × ${fmtFt(h)}`;
    const own: Item[] = (p.symbols ?? []).filter((x) => !x.hideInLibrary).map((sy) => ({ key: sy.id, name: sy.name, group: sy.group?.trim() || "Ryze shapes", size: size(sy.w, sy.h),
      thumb: <ShapeThumb sym={sy} />, onPick: () => placeLibSymbol(sy) }));
    const builtIn: Item[] = [
      ...libThumbs.filter(({ o }) => !hidden.has(o.key)).map(({ o, pts }) => ({ key: o.key, name: o.name, group: o.group, size: o.circle ? `${fmtFt(o.w)} across` : size(o.w, o.h),
        thumb: <ShapeThumb outline={pts} water={o.category === "cutout"} />, onPick: () => setLibSize({ o, w: String(o.w), h: String(o.h) }) })),
      ...LIB_OBJECTS.filter((o) => !hidden.has(o.id)).map((o) => ({ key: o.id, name: o.name, group: o.group, size: size(o.w, o.h), thumb: <ShapeThumb sym={o} />, onPick: () => placeLibSymbol(o) })),
    ];
    const list = [...own, ...builtIn].filter((x) => !q || `${x.name} ${x.group}`.toLowerCase().includes(q));
    const groups = new Map<string, Item[]>();
    for (const x of list) groups.set(x.group, [...(groups.get(x.group) ?? []), x]);
    const rank = (g: string) => { const i = LIB_GROUPS.indexOf(g); return i < 0 ? -1 : i; };
    const ordered = [...groups].sort((a, b) => rank(a[0]) - rank(b[0]));
    return (
      <SidePanel title="Shapes library" sub="Tap a shape to put it in the middle of the screen at real size. Then drag it, turn it, or fill it with a product." onClose={() => setPanel("none")}>
        <input value={lsearch} onChange={(e) => setLsearch(e.target.value)} placeholder="Search shapes (pool, L-shape, table…)" type="search" className={field} aria-label="Search shapes" />
        {!list.length && <p className="text-sm text-slate-500">No shape matches. Managers can add Ryze&apos;s own in Settings › Drawing shapes.</p>}
        {ordered.map(([g, xs]) => {
          const shut = closedSections.includes(`lib:${g}`) && !q;
          return (
            <section key={g} className="-mx-4" data-testid="lib-group">
              <button onClick={() => setClosedSections(shut ? closedSections.filter((x) => x !== `lib:${g}`) : [...closedSections, `lib:${g}`])}
                className="flex w-full items-center bg-slate-100 px-4 py-2 text-left text-xs font-semibold text-slate-600">
                <span className="flex-1">{g} ({xs.length})</span><span className={`transition ${shut ? "-rotate-90" : ""}`}>⌄</span></button>
              {!shut && <div className="grid grid-cols-3 gap-x-1 gap-y-3 px-2 py-3">{xs.map((x) => (
                <button key={x.key} onClick={x.onPick} disabled={!p.canEdit} title={`${x.name} · ${x.size}`} data-testid="lib-shape"
                  className="flex flex-col items-center gap-1 rounded-xl px-1 py-2 text-center hover:bg-slate-50 active:bg-violet-50">
                  {x.thumb}
                  <span className="line-clamp-2 text-xs leading-tight text-slate-800">{x.name}</span>
                  <span className="text-[10.5px] leading-tight text-slate-400">{x.size}</span>
                </button>))}</div>}
            </section>);
        })}
        {p.canKits && <p className="text-xs text-slate-500">Managers: add Ryze&apos;s own shapes or take built-in ones out in <Link href="/settings/drawing-shapes" className="font-semibold text-violet-700">Settings › Drawing shapes</Link>.</p>}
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
      {p.canEdit && !symbolMode && <div className="flex gap-2 border-t border-slate-100 pt-3">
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

  /** Under an opened quote line: "Show in design" (zooms to and lights up its shapes), or why it has none */
  const lineFinder = (key: string, name: string) => {
    const n = shapesForLine(key).length;
    return <div className="bg-violet-50 px-3 pb-3">
      {n ? <button type="button" onClick={() => { setPanel("none"); showInDesign(key, name); }} data-testid="show-in-design"
        className={`${btn} w-full bg-violet-700 text-white`}><span aria-hidden>📍</span>Show in design{n > 1 ? ` (${n} places)` : ""}</button>
        : <p className="text-xs text-slate-600">{OPS_ITEM.test(name) || key === "ops" ? "Added to every quote made from a drawing, so it isn't on one spot." : "Not on one spot of the drawing."}</p>}
    </div>;
  };
  const total = lines.reduce((t, l) => t + l.total, 0) + builderLines.reduce((t, l) => t + l.total, 0);
  const quotePanel = (
    <SidePanel title="Quote from this drawing" onClose={() => setPanel("none")}>
      {lines.length ? <>
        <p className="text-xs text-slate-500">Tap a line to find it on the drawing.</p>
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 text-sm">{lines.map((l) => (
          <li key={l.id} data-testid={`qline-${l.id}`}><button type="button" onClick={() => setOpenLine(openLine === l.id ? null : l.id)} aria-expanded={openLine === l.id}
            className={`flex w-full gap-3 px-3 py-2.5 text-left active:bg-violet-50 ${openLine === l.id ? "bg-violet-50" : "hover:bg-slate-50"}`}><span className="min-w-0 flex-1"><span className="block font-medium text-slate-900">{l.name}</span>
            <span className="text-xs text-slate-500">{l.turf ? <>{l.qty.toLocaleString()} sq ft installed{l.turf.inst ? ` × $${l.turf.inst.price.toFixed(2)}` : ""} + {l.turf.bought.toLocaleString()} sq ft {l.turf.over !== undefined ? `of product${l.turf.pallet ? ` (${l.turf.bought / l.turf.pallet} × ${l.turf.pallet} sq ft pallets)` : ""}` : "of turf (full rolls)"} × ${l.turf.rate.toFixed(2)}</> : <>{l.qty.toLocaleString()} {l.tons ? (l.qty === 1 ? l.tons : `${l.tons}s`) : UNIT_LABEL[l.unit]} × ${l.price.toFixed(2)}{l.note ? ` · ${l.note}` : ""}</>}</span></span>
            <span className="shrink-0 tabular-nums text-slate-800">{usd(l.total)}</span></button>
            {openLine === l.id && lineFinder(l.id, l.name)}</li>))}
          {builderLines.map((l) => (
            <li key={l.key} data-testid={`quote-${l.key}`}><button type="button" onClick={() => setOpenLine(openLine === l.key ? null : l.key)} aria-expanded={openLine === l.key}
              className={`flex w-full gap-3 px-3 py-2.5 text-left active:bg-violet-50 ${openLine === l.key ? "bg-violet-50" : "hover:bg-slate-50"}`}><span className="min-w-0 flex-1"><span className="block font-medium text-slate-900">{l.name}</span>
              <span className="text-xs text-slate-500">Priced by the builder, the same lines as on the quote</span></span>
              <span className="shrink-0 tabular-nums text-slate-800">{usd(l.total)}</span></button>
              {openLine === l.key && lineFinder(l.key, l.name)}</li>))}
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
        {p.linked?.status === "draft" && <p className="text-xs text-slate-500">Quote #{p.linked.number} keeps up with this drawing by itself: anything you add, change or take off here changes on the quote too.</p>}
        <button onClick={makeQuote} disabled={!lines.length || !!busy} data-tour="make-quote" className={`${btn} w-full bg-violet-700 py-3.5 text-base text-white`}>{busy ?? (target === "auto" ? `Update quote #${p.linked?.number}` : "Make quote")}</button>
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
      const pr = productById.get(drawAs.productId);
      const d = (pr ? productTools(pr, p.canKits) : PRODUCT_TOOLS.area).find((x) => x.key === tool);
      return d ? { group: "product" as Group, def: d } : null;
    }
    if (tool === "wall") return { group: "draw" as Group, def: { key: "wall" as Tool, label: "Wall", icon: ICON.wall } };
    const g2 = (["draw", "fill", "measure", "annotate", "multi", "edit"] as const).find((k) => MENUS[k].some((d) => d.key === tool && !!d.measure === !!drawAs.measure));
    const d = g2 ? MENUS[g2].find((x) => x.key === tool && !!x.measure === !!drawAs.measure) : null;
    return g2 && d ? { group: g2 as Group, def: d } : null;
  })();
  const product = drawAs.productId ? productById.get(drawAs.productId) : null;
  const modeName = activeDef ? (activeDef.group === "product" ? activeDef.def.label : activeDef.def.key === "wall" ? "Wall" : `${GROUP_NAME[activeDef.group]} - ${activeDef.def.label}`) : "";
  const railBtn = (key: string, label: string, icon: string, on: boolean, onClick: () => void) => (
    <button key={key} onClick={onClick} aria-label={label} aria-pressed={on} data-tour={`rail-${key}`}
      className={`flex h-[3.6rem] w-[3.9rem] shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl text-[10.5px] font-medium leading-tight md:h-[3.9rem] md:w-[4.75rem] ${on ? "bg-orange-600 text-white" : "text-slate-600 hover:bg-slate-100"}`}>
      {svg(icon)}<span>{label}</span></button>);
  const openGroup = (g2: Group) => { setPergolaMenu(false); setDoorMenu(false); setMenu(menu === g2 ? null : g2); };
  const rail = p.canEdit && !placing && (
    <nav className="absolute inset-x-0 bottom-0 z-[1002] flex gap-0.5 overflow-x-auto border-t border-slate-200 bg-white px-1 pb-[calc(0.25rem+env(safe-area-inset-bottom))] pt-1 md:inset-x-auto md:bottom-0 md:right-0 md:top-0 md:w-[5.75rem] md:flex-col md:items-center md:overflow-y-auto md:border-l md:border-t-0 md:px-0 md:py-2"
      aria-label="Drawing tools">
      {!symbolMode && railBtn("products", "Products", ICON.products, panel === "products" || !!drawAs.productId, () => { setMenu(null); setPanel(panel === "products" ? "none" : "products"); })}
      {railBtn("library", "Library", ICON.library, panel === "library", () => { setMenu(null); setPergolaMenu(false); setDoorMenu(false); setLibSize(null); setPanel(panel === "library" ? "none" : "library"); })}
      {/* the 3D builders, right here in the drawing (David 2026-12-05) */}
      {!symbolMode && p.builder && railBtn("b-pergola", "Pergola", ICON.pergola, building?.kind === "pergola" || pergolaMenu, () => {
        if (!built.pergolas.some((x) => x.width)) openBuilder("pergola", null, 0); else { setMenu(null); setDoorMenu(false); setPergolaMenu(!pergolaMenu); } })}
      {!symbolMode && p.builder && railBtn("b-kitchen", "Kitchen", ICON.kitchen, building?.start === "island", () => openBuilder("kitchen"))}
      {!symbolMode && p.builder && railBtn("b-firepit", "Fire pit", ICON.firepit, building?.start === "firepit", () => openBuilder("firepit"))}
      {!symbolMode && railBtn("doors", "Doors", ICON.door, tool === "door" || doorMenu, () => { if (tool === "door") { setTool("select"); return; } setMenu(null); setPergolaMenu(false); setDoorMenu(!doorMenu); })}
      {railBtn("multi", "Multi-Select", ICON.multi, tool === "multi", () => { cancelDraw(); setTool(tool === "multi" ? "select" : "multi"); setMenu(null); })}
      {railBtn("draw", "Draw", ICON.draw, menu === "draw" || (activeDef?.group === "draw" && tool !== "wall"), () => openGroup("draw"))}
      {railBtn("wall", "Wall", ICON.wall, tool === "wall", () => { setMenu(null); setDraft([]); setLive({}); setDrawAs({}); pick([]); setTool(tool === "wall" ? "select" : "wall"); })}
      {railBtn("fill", "Fill", ICON.fill, menu === "fill" || activeDef?.group === "fill", () => startTool(MENUS.fill[0]))}
      {railBtn("measure", "Measure", ICON.measure, menu === "measure" || activeDef?.group === "measure", () => openGroup("measure"))}
      {railBtn("annotate", "Annotate", ICON.annotate, menu === "annotate" || activeDef?.group === "annotate", () => openGroup("annotate"))}
      {railBtn("edit", "Erase", ICON.erase, menu === "edit" || activeDef?.group === "edit", () => openGroup("edit"))}
    </nav>);
  const menuDefs = (menu === "product" ? (product ? productTools(product, p.canKits) : []) : menu ? MENUS[menu] : []).filter((d) => !(symbolMode && d.key === "moasure") && (d.key !== "camera" || canCamera));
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
    <div className="fixed inset-0 z-[55] flex flex-col bg-slate-900" data-testid="site-drawing" data-tour="drawing"
      /* For the hands-on sales training (src/lib/tutorials.ts): what's on the drawing so far, so its steps know when to move on. */
      data-priced={lines.length ? 1 : 0} data-pergola={!building && built.pergolas.some((x) => x.width) && built.pergolas.every((x) => !x.width || designComplete(x)) ? 1 : 0}
      data-island={!building && built.bbq?.islands.length ? 1 : 0} data-firepit={!building && built.bbq?.firepits.length ? 1 : 0}>
      {/* Top bar */}
      <header className="flex items-center gap-1.5 bg-white px-2 pb-2 pt-[calc(0.5rem+env(safe-area-inset-top))] shadow-sm sm:gap-2 sm:px-3">
        <Link href={p.backHref ?? `/customers/${p.customer.id}#drawings`} onClick={(e) => {
          // wait for the save, so the quote it goes back to already shows the change (David 2026-12-16)
          if (save === "saved" || save === "phone") return;
          e.preventDefault(); const to = e.currentTarget.getAttribute("href") ?? "/";
          void flush().finally(() => router.push(to));
        }} className="rounded-xl px-2.5 py-2 text-sm font-semibold text-violet-700 hover:bg-violet-50" aria-label={`Back to ${p.customer.name}`}>‹<span className="hidden sm:inline"> {p.customer.name}</span></Link>
        {p.canEdit && <button onClick={undo} disabled={!history.length && !draft.length} className="rounded-xl p-2 text-violet-700 hover:bg-violet-50 disabled:text-slate-300" aria-label="Undo">{svg(ICON.undo)}</button>}
        {p.canEdit && <button onClick={redo} disabled={!future.length} className="rounded-xl p-2 text-violet-700 hover:bg-violet-50 disabled:text-slate-300" aria-label="Redo">{svg(ICON.redo)}</button>}
        <input value={name} disabled={!p.canEdit} onChange={(e) => { setName(e.target.value); later(); }} aria-label="Drawing name"
          className="min-w-0 flex-1 rounded-lg border border-transparent px-2 py-1.5 text-center text-base font-bold text-slate-900 hover:border-slate-200 focus:border-violet-400 focus:outline-none" />
        <span className={`${save === "phone" ? "inline" : "hidden lg:inline"} text-xs text-slate-500`} aria-live="polite">{save === "saved" ? (synced !== null ? `Saved · Quote #${synced} updated` : "Saved") : save === "phone" ? <span className="font-medium text-amber-700">⬆ Saved on phone</span> : save === "error" ? <span className="text-red-600">Not saved, retrying…</span> : "Saving…"}</span>
        {!symbolMode && <button onClick={() => { setSelIds([]); setShow3d(true); }} aria-label="View in 3D" className={`${btn} border border-slate-300 text-slate-800`} data-testid="view-3d">3D<span className="hidden sm:inline"> View</span></button>}
        <button onClick={() => setPanel(panel === "list" ? "none" : "list")} aria-label="Shapes" className={`${btn} border border-slate-300 text-slate-800`}>☰<span className="hidden sm:inline"> Shapes</span></button>
        {!symbolMode && <button onClick={() => { const open = panel === "quote" ? "none" : "quote"; pick([], open); }} aria-label="Quote" data-tour="drawing-quote" className={`${btn} bg-violet-700 text-white`}>$<span className="hidden sm:inline"> Quote</span></button>}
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
                <pattern key={f.key} id={patId(f.key)} width={f.ft} height={f.h ?? f.ft} patternUnits="userSpaceOnUse">
                  <image href={f.url} width={f.ft} height={f.h ?? f.ft} preserveAspectRatio={f.h ? "none" : "xMidYMid slice"} />
                </pattern>))}
            </defs>
            <g id="sd-scene">
              <rect width={W} height={H} fill={satellite ? "#1e293b" : "#fbfaf7"} style={{ pointerEvents: "none" }} />
              <g transform={T} style={{ pointerEvents: "none" }}>
                <g transform={`translate(${sat.dx} ${sat.dy}) rotate(${sat.rot}) scale(${sat.scale})`}>
                  {tiles.map((t) => <image key={t.k} href={`/api/map-tile/${t.k}`} x={t.x} y={t.y} width={t.w} height={t.h} preserveAspectRatio="none" />)}
                </g>
              </g>
              {!satellite || view.s > 2 ? <><rect width={W} height={H} fill="url(#sd-g1)" style={{ pointerEvents: "none" }} /><rect width={W} height={H} fill="url(#sd-g4)" style={{ pointerEvents: "none" }} /></> : null}
              {trace && !trace.hidden && !symbolMode && (
                <g transform={T} style={{ pointerEvents: "none" }}>
                  <g transform={`translate(${trace.x} ${trace.y}) rotate(${trace.rot}) scale(${trace.ftPerPx})`}>
                    <image href={`/drawings/${p.id}/trace?v=${trace.v}`} x={-trace.w / 2} y={-trace.h / 2} width={trace.w} height={trace.h} opacity={trace.opacity} preserveAspectRatio="none" style={satellite ? undefined : { mixBlendMode: "multiply" }} data-testid="trace-image" />
                    {(bgMenu === "image" || tool === "imgmove") && <rect x={-trace.w / 2} y={-trace.h / 2} width={trace.w} height={trace.h} fill="none" stroke="#ea580c" strokeWidth={2 / (trace.ftPerPx * view.s)} strokeDasharray={`${8 / (trace.ftPerPx * view.s)} ${5 / (trace.ftPerPx * view.s)}`} />}
                  </g>
                </g>)}
              <g transform={T}>{shapeEls}</g>
              <g>{overlay}</g>
            </g>
            {rulers}
            {loupe}
          </svg>}
        </div>
        <input ref={fileInput} type="file" accept=".dxf,.csv,.kml,.txt,text/csv,application/dxf,application/vnd.google-earth.kml+xml" className="hidden" onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ""; }} data-testid="moasure-file" />

        <input ref={traceInput} type="file" accept="image/*,application/pdf,.pdf,.heic" className="hidden" onChange={(e) => { void onTraceFile(e.target.files?.[0]); e.target.value = ""; }} data-testid="trace-file" />

        {rail}
        {flyout}
        {pergolaMenu && p.builder && (
          <div className="absolute inset-x-2 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-[1004] rounded-2xl bg-white p-2 shadow-2xl md:inset-x-auto md:bottom-auto md:right-[6.25rem] md:top-3 md:min-w-[17rem]" role="menu" aria-label="Pergolas" data-testid="pergola-menu">
            {built.pergolas.map((d, n) => (
              <button key={n} role="menuitem" onClick={() => openBuilder("pergola", null, n)} className="flex w-full items-center justify-between gap-3 rounded-xl px-4 py-3 text-left text-[15px] text-slate-700 hover:bg-slate-50">
                <span className="font-medium">Pergola {n + 1}</span><span className="text-sm text-slate-500">{d.width && d.depth ? `${d.width} × ${d.depth} ft` : "size not set"}</span></button>))}
            {built.pergolas.length < MAX_PERGOLAS && (
              <button role="menuitem" onClick={() => openBuilder("pergola", null, built.pergolas.length)} className="mt-1 w-full rounded-xl border border-dashed border-violet-300 px-4 py-3 text-left text-[15px] font-semibold text-violet-700 hover:bg-violet-50" data-testid="another-pergola">＋ Another pergola</button>)}
          </div>)}

        {doorMenu && (
          <div className="absolute inset-x-2 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-[1004] rounded-2xl bg-white p-2 shadow-2xl md:inset-x-auto md:bottom-auto md:right-[6.25rem] md:top-3 md:min-w-[17rem]" role="menu" aria-label="Doors" data-testid="door-menu">
            <p className="px-4 pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Put a door on the house</p>
            {DOOR_TYPES.map((d) => (
              <button key={d.key} role="menuitem" onClick={() => pickDoor(d.key)} className="flex w-full items-center justify-between gap-3 rounded-xl px-4 py-2.5 text-left text-[15px] text-slate-700 hover:bg-slate-50">
                <span className="font-medium">{d.label.replace(/ \d+ ft.*$/, "")}</span><span className="text-sm text-slate-500">{d.width} ft wide</span></button>))}
          </div>)}

        {/* Grid or satellite, show everything, zoom (top left, like ArcSite's Layer button) */}
        {!placing && !live.loupe && <div className="absolute left-7 top-7 z-[999] flex flex-col items-start gap-2">
          {!symbolMode && <button onClick={() => setBgMenu(bgMenu ? null : "menu")} className="flex items-center gap-1.5 rounded-xl bg-white/95 px-3 py-2 text-xs font-semibold text-slate-800 shadow-lg" aria-label="Background" aria-expanded={bgMenu === "menu"}>{svg(ICON.layers, "h-4 w-4")}{satellite ? "Satellite" : "Grid"}{trace ? " + image" : ""} ⌄</button>}
          {bgMenu === "menu" && (
            <div className="w-64 rounded-2xl bg-white p-2 text-sm shadow-2xl" role="menu" data-testid="bg-menu">
              {([[false, "Grid"], [true, "Satellite"]] as const).map(([on, l]) => (
                <button key={l} role="menuitemradio" aria-checked={satellite === on} onClick={() => { setSatellite(on); later(); if (!on) setBgMenu(null); }} className={`flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left font-medium ${satellite === on ? "bg-orange-50 text-orange-700" : "text-slate-700 hover:bg-slate-50"}`}>
                  <span className="w-4">{satellite === on ? "✓" : ""}</span>{l}</button>))}
              {satellite && <>
                <div className="my-1 border-t border-slate-100" />
                <button role="menuitem" onClick={() => { cancelDraw(); pick([]); setFind((f) => ({ ...f, q: f.q || p.customer.address, spots: [], error: undefined })); setBgMenu("find"); }} className="flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left font-medium text-slate-700 hover:bg-slate-50" data-testid="find-address">{svg(ICON.search, "h-4 w-4")}Find address</button>
                <button role="menuitem" onClick={() => { cancelDraw(); pick([]); setTool("calibrate"); setBgMenu(null); }} className="flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left font-medium text-slate-700 hover:bg-slate-50">{svg(ICON.calibrate, "h-4 w-4")}Calibrate scale</button>
                <button role="menuitem" onClick={() => { cancelDraw(); pick([]); setBgMenu("rotate"); }} className="flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left font-medium text-slate-700 hover:bg-slate-50">{svg(ICON.rotate, "h-4 w-4")}Rotate satellite{sat.rot ? ` (${Math.round(sat.rot)}°)` : ""}</button>
                {(sat.rot !== 0 || sat.scale !== 1 || sat.dx !== 0 || sat.dy !== 0) && <button role="menuitem" onClick={() => { satFit({ rot: 0, scale: 1, dx: 0, dy: 0 }); setBgMenu(null); }} className="flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left font-medium text-slate-500 hover:bg-slate-50">↺ Reset satellite{sat.scale !== 1 ? ` (scaled ${Math.round(sat.scale * 1000) / 10}%)` : ""}</button>}
              </>}
              {p.canEdit && <>
                <div className="my-1 border-t border-slate-100" />
                {trace
                  ? <button role="menuitem" onClick={() => { cancelDraw(); pick([]); setBgMenu("image"); }} className="flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left font-medium text-slate-700 hover:bg-slate-50" data-testid="image-settings">{svg(ICON.image, "h-4 w-4")}Image: scale, move, turn…</button>
                  : <button role="menuitem" onClick={() => { cancelDraw(); pick([]); setBgMenu(null); traceInput.current?.click(); }} className="flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left font-medium text-slate-700 hover:bg-slate-50" data-testid="add-image">{svg(ICON.image, "h-4 w-4")}Add image (Moasure layout)</button>}
              </>}
            </div>)}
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
        {spot && !activeDef && !sel && (
          <div className="absolute inset-x-2 bottom-[calc(4.8rem+env(safe-area-inset-bottom))] z-[1002] mx-auto flex max-w-md md:inset-x-3 md:bottom-[calc(0.75rem+env(safe-area-inset-bottom))] items-center gap-1 rounded-2xl bg-white p-1.5 pl-3 shadow-2xl ring-2 ring-orange-500 md:right-[6.25rem]" data-testid="find-bar" role="status">
            <span className="h-3 w-3 shrink-0 rounded-full bg-orange-500" aria-hidden />
            <span className="min-w-0 flex-1 pl-1"><span className="block truncate text-sm font-semibold text-slate-900">{spot.name}</span>
              <span className="block text-[11px] text-slate-500">{spot.ids.length === 1 ? "On the drawing" : spot.at < 0 ? `${spot.ids.length} places` : `Place ${spot.at + 1} of ${spot.ids.length}`}</span></span>
            {spot.ids.length > 1 && <>
              <button onClick={() => showInDesign(spot.key, spot.name, spot.at <= 0 ? spot.ids.length - 1 : spot.at - 1)} className="h-11 w-9 shrink-0 rounded-xl text-xl font-bold text-slate-700 active:bg-slate-100" aria-label="Previous place">‹</button>
              <button onClick={() => showInDesign(spot.key, spot.name, spot.at < 0 || spot.at >= spot.ids.length - 1 ? 0 : spot.at + 1)} className="h-11 w-9 shrink-0 rounded-xl text-xl font-bold text-slate-700 active:bg-slate-100" aria-label="Next place">›</button>
              {spot.at >= 0 && <button onClick={() => showInDesign(spot.key, spot.name)} className="h-11 shrink-0 rounded-xl px-2 text-xs font-semibold text-slate-700 active:bg-slate-100">All</button>}
            </>}
            <button onClick={() => { const k = spot.key; setSpot(null); setOpenLine(k); pick([], "quote"); }} className="h-11 shrink-0 rounded-xl bg-violet-700 px-3 text-xs font-semibold text-white" data-testid="find-back">$ Quote</button>
            <button onClick={() => setSpot(null)} className="h-11 w-9 shrink-0 rounded-xl text-slate-500 active:bg-slate-100" aria-label="Stop showing">✕</button>
          </div>)}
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
            {tool === "fill" && !drawAs.productId && !drawAs.measure && (
              <div className="mb-1.5 flex gap-1 overflow-x-auto border-b border-slate-100 pb-1.5" data-testid="fill-choices">
                <FillChip f={null} on={!fillWith} onClick={() => setFillWith(null)} />
                <HouseChip on={fillWith === HOUSE_FILL} onClick={() => setFillWith(HOUSE_FILL)} />
                <PatioChip on={fillWith === PATIO_FILL} onClick={() => setFillWith(PATIO_FILL)} />
                {(p.fills ?? []).map((f) => <FillChip key={f.id} f={f} on={fillWith === fillKey(f)} onClick={() => setFillWith(fillKey(f))} />)}
                {SURFACE_COLORS.filter((pc) => !pc.borderOnly && !(p.fills ?? []).some((f) => f.pattern === pc.key)).map((pc) => (
                  <FillChip key={pc.key} f={{ id: pc.key, name: `${pc.name} ${pc.key.startsWith("trav_") ? "travertine" : "pavers"}`, pattern: pc.key }} on={fillWith === `p:${pc.key}`} onClick={() => setFillWith(`p:${pc.key}`)} />))}
              </div>)}
            {(tool === "text" || tool === "callout") && (
              <div className="mb-1.5 flex items-center gap-1 border-b border-slate-100 pb-1.5" data-testid="text-size-choices">
                <span className="px-1 text-xs text-slate-600">Text size</span>
                {TEXT_SIZES.map((t) => <button key={t.l} onClick={() => setTextSize(t.k)} aria-pressed={textSize === t.k} aria-label={`Text size ${t.l}`} className={`rounded-lg px-2.5 py-1.5 text-xs font-bold ${textSize === t.k ? "bg-orange-500 text-white" : "bg-slate-100 text-slate-700"}`}>{t.l}</button>)}
              </div>)}
            <div className="flex items-center gap-1.5">
              <p className="min-w-0 flex-1 px-2 text-xs text-slate-600">{flash ? <b className="text-emerald-700" aria-live="polite">✓ {flash}</b> : <>{HINT[tool]}{(tool === "lines" || tool === "wall") && draft.length >= 2 ? " Tap the blue length to type it exactly." : ""}</>}</p>
              {(tool === "lines" || tool === "wall" || tool === "distance") && draft.length > 0 && <button onClick={() => setDraft(draft.slice(0, -1))} className={`${btn} shrink-0 border border-slate-200 text-slate-700`} aria-label="Undo point">↶</button>}
              {tool === "multi"
                ? <button onClick={() => cancelDraw()} className={`${btn} shrink-0 bg-orange-600 text-white`} data-testid="multi-done">Done{selIds.length ? ` (${selIds.length})` : ""}</button>
                : <button onClick={() => { if (draft.length >= 2 && (tool === "lines" || tool === "wall")) finishLines(); if (tool === "imgmove" || tool === "imgcal") setBgMenu("image"); cancelDraw(); }} className={`${btn} shrink-0 border border-slate-200 text-slate-700`} aria-label="Put the tool down">✕</button>}
            </div>
          </div>)}

        {/* Turning the satellite picture so the house sits square on the grid */}
        {bgMenu === "find" && (
          <div className="absolute inset-x-2 top-3 z-[1004] rounded-2xl bg-white p-3 shadow-2xl md:left-7 md:right-auto md:w-[26rem]" data-testid="find-panel">
            <div className="flex items-center gap-2">
              <p className="flex-1 text-sm font-bold text-slate-900">Find address</p>
              <button onClick={() => setBgMenu(null)} className="-mr-1 rounded-full p-2 text-slate-500 hover:bg-slate-100" aria-label="Close">✕</button>
            </div>
            <p className="text-xs text-slate-500">Satellite on the wrong house? Type the right address and pick it.</p>
            <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); void runFind(find.q); }}>
              <input value={find.q} onChange={(e) => setFind({ ...find, q: e.target.value })} placeholder="123 E Main St, Mesa" autoFocus enterKeyHint="search" className={field} aria-label="Address" data-testid="find-input" />
              <button type="submit" disabled={find.busy || !find.q.trim()} className={`${btn} shrink-0 bg-orange-600 text-white`}>{find.busy ? "…" : "Search"}</button>
            </form>
            {shapes.length > 0 && <label className="mt-2 flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={find.bring} onChange={(e) => setFind({ ...find, bring: e.target.checked })} className="h-5 w-5 accent-orange-600" />Move my drawing there too</label>}
            {find.error && <p className="mt-2 text-sm text-red-600">{find.error}</p>}
            {find.spots.length > 0 && <ul className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200" data-testid="find-results">
              {find.spots.map((x, i) => <li key={i}><button onClick={() => goToSpot(x.lat, x.lng, find.bring)} className="flex w-full items-center gap-2 px-3 py-3 text-left text-sm text-slate-800 hover:bg-slate-50">📍 <span className="min-w-0 flex-1">{x.label}</span></button></li>)}
            </ul>}
          </div>)}
        {bgMenu === "rotate" && (
          <div className={`${bottomSpot} w-[min(30rem,calc(100%-1.5rem))] rounded-2xl bg-white p-3 shadow-2xl`} data-testid="sat-rotate">
            <p className="text-xs text-slate-600">Turn the satellite picture until the house lines up with the grid. Your lines stay where they are.</p>
            <input type="range" min={-180} max={180} step={0.5} value={sat.rot} onChange={(e) => rotateSat(Number(e.target.value) - sat.rot)} className="mt-2 w-full accent-orange-600" aria-label="Satellite turn" />
            <div className="mt-1 flex items-center gap-1">
              {[-15, -1, -0.5].map((d) => <button key={d} onClick={() => rotateSat(d)} className="rounded-lg px-2 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-100">↺ {Math.abs(d)}°</button>)}
              <span className="flex-1 text-center text-sm font-semibold tabular-nums text-slate-900">{Math.round(sat.rot * 10) / 10}°</span>
              {[0.5, 1, 15].map((d) => <button key={d} onClick={() => rotateSat(d)} className="rounded-lg px-2 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-100">↻ {d}°</button>)}
              <button onClick={() => setBgMenu(null)} className={`${btn} ml-1 bg-orange-600 text-white`}>✓</button>
            </div>
          </div>)}

        {/* Add image: scale, move, turn, see-through, lock (David 2026-12-09) */}
        {bgMenu === "image" && trace && tool === "select" && (
          <div className={`${bottomSpot} w-[min(30rem,calc(100%-1.5rem))] rounded-2xl bg-white p-3 shadow-2xl`} data-testid="image-panel">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-semibold text-slate-900">Image <span className="font-normal text-slate-500">· {Math.round(trace.w * trace.ftPerPx)} × {Math.round(trace.h * trace.ftPerPx)} ft</span></p>
              <button onClick={() => traceFit({ ...trace, locked: !trace.locked || undefined })} aria-pressed={!!trace.locked} className={`rounded-lg px-2.5 py-1.5 text-xs font-bold ${trace.locked ? "bg-orange-600 text-white" : "bg-slate-100 text-slate-700"}`} data-testid="image-lock">{trace.locked ? "🔒 Locked" : "🔓 Lock"}</button>
            </div>
            {trace.locked
              ? <p className="mt-1 text-xs text-slate-600">Locked, so it can&apos;t be moved by accident. Unlock to scale, move or turn it.</p>
              : <>
                <div className="mt-2 grid grid-cols-2 gap-1.5">
                  <button onClick={() => { setBgMenu(null); setTool("imgcal"); }} className={`${btn} bg-orange-600 text-white`} data-testid="image-scale">📏 Scale</button>
                  <button onClick={() => { setBgMenu(null); setTool("imgmove"); }} className={`${btn} border border-slate-300 text-slate-800`} data-testid="image-move">✋ Move</button>
                </div>
                <label className="mt-2 block text-xs font-medium text-slate-600">Turn <span className="tabular-nums">{Math.round(trace.rot * 10) / 10}°</span>
                  <input type="range" min={-180} max={180} step={0.5} value={trace.rot} onChange={(e) => turnTrace(Number(e.target.value) - trace.rot)} className="mt-1 w-full accent-orange-600" aria-label="Image turn" /></label>
                <div className="flex items-center justify-between gap-1">
                  {[-90, -1, -0.5].map((d) => <button key={d} onClick={() => turnTrace(d)} className="rounded-lg px-2 py-1.5 text-sm font-semibold text-slate-800 hover:bg-slate-100">↺ {Math.abs(d)}°</button>)}
                  {[0.5, 1, 90].map((d) => <button key={d} onClick={() => turnTrace(d)} className="rounded-lg px-2 py-1.5 text-sm font-semibold text-slate-800 hover:bg-slate-100">↻ {d}°</button>)}
                </div>
              </>}
            <label className="mt-1 block text-xs font-medium text-slate-600">See-through <span className="tabular-nums">{Math.round(trace.opacity * 100)}%</span>
              <input type="range" min={10} max={100} step={5} value={Math.round(trace.opacity * 100)} onChange={(e) => traceFit({ ...trace, opacity: Number(e.target.value) / 100 })} className="mt-1 w-full accent-orange-600" aria-label="Image see-through" data-testid="image-opacity" /></label>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <button onClick={() => traceFit({ ...trace, hidden: !trace.hidden || undefined })} className={`${btn} border border-slate-300 text-slate-800`}>{trace.hidden ? "Show" : "Hide"}</button>
              <button onClick={() => traceInput.current?.click()} className={`${btn} border border-slate-300 text-slate-800`}>Replace</button>
              <button onClick={() => void removeTrace()} className={`${btn} border border-red-200 text-red-700`} data-testid="image-remove">Remove</button>
              <button onClick={() => setBgMenu(null)} className={`${btn} ml-auto bg-orange-600 text-white`}>✓ Done</button>
            </div>
          </div>)}

        {/* Something is picked: ArcSite's bottom bar */}
        {selIds.length > 0 && tool === "select" && !placing && p.canEdit && (
          <div className={`${bottomSpot} flex max-w-[calc(100%-1rem)] items-stretch gap-1.5 md:max-w-[calc(100%-7rem)] ${panelOpen ? "max-md:hidden md:left-3 md:ml-0 md:max-w-[calc(100%-32.5rem)] md:translate-x-0" : ""}`} data-testid="selection-bar">
            {pop === "turn" && (
              <div className="absolute bottom-full left-1/2 mb-2 flex -translate-x-1/2 items-center gap-1 rounded-xl bg-white p-1 shadow-xl">
                {[-90, -15, -1, 1, 15, 90].map((d) => <button key={d} onClick={() => rotateSel(d)} className="rounded-lg px-2.5 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-100 active:bg-violet-50" aria-label={`Turn ${d} degrees`}>{d < 0 ? "↺" : "↻"} {Math.abs(d)}°</button>)}
              </div>)}
            {pop === "style" && (() => {
              const st = selected.filter(styleable), dashNow = st.every((s) => (s.dash ?? null) === (st[0]?.dash ?? null)) ? st[0]?.dash ?? null : undefined;
              const colNow = st.every((s) => (s.color ?? null) === (st[0]?.color ?? null)) ? st[0]?.color ?? null : undefined;
              return (
                <div className="absolute bottom-full left-1/2 mb-2 w-max max-w-[calc(100vw-1rem)] -translate-x-1/2 rounded-2xl bg-white p-2 shadow-xl" data-testid="line-style">
                  <div className="flex gap-1">{([[null, "Solid"], ["dashed", "Dashed"], ["dotted", "Dotted"], ["brick", "Pavers"]] as const).map(([d, l]) => (
                    <button key={l} onClick={() => styleSel({ dash: d })} aria-pressed={dashNow === d} data-testid={`dash-${d ?? "solid"}`} className={`flex flex-1 flex-col items-center gap-1 rounded-xl px-3 py-2 text-xs font-medium ${dashNow === d ? "bg-orange-50 text-orange-700 ring-2 ring-orange-500" : "text-slate-700 hover:bg-slate-100"}`}>
                      {d === "brick" ? <span className="my-px block h-2 w-12" style={brickCss("#9a3412")} aria-hidden />
                        : <svg width="48" height="10" aria-hidden><line x1="3" y1="5" x2="45" y2="5" stroke="currentColor" strokeWidth="3.5" strokeLinecap={d === "dotted" ? "round" : "butt"} strokeDasharray={dashArray(d, 3.5)?.join(" ")} /></svg>}{l}</button>))}</div>
                  <div className="mt-2 flex flex-wrap items-center justify-center gap-2 px-1 pb-1">
                    {LINE_COLORS.map((c) => <button key={c.key} onClick={() => styleSel({ color: c.color })} aria-label={c.label} aria-pressed={colNow === c.color} title={c.label}
                      className={`h-9 w-9 rounded-full ring-offset-2 ${colNow === c.color ? "ring-[3px] ring-slate-900" : "ring-1 ring-slate-300"}`} style={{ background: c.color }} />)}
                    <button onClick={() => styleSel({ color: null })} aria-pressed={colNow === null} className={`h-9 rounded-full px-3 text-xs font-semibold ${colNow === null ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-700"}`}>Auto</button>
                  </div>
                  {p.canKits && sel && styleable(sel) && sel.items[0] && productById.get(sel.items[0].productId) && (() => {
                    const pr = productById.get(sel.items[0].productId)!, cur = looks[pr.id];
                    const same = (cur?.color ?? null) === (sel.color ?? null) && (cur?.dash ?? null) === (sel.dash ?? null);
                    return <button onClick={async () => { const look = sel.color || sel.dash ? { color: sel.color ?? null, dash: sel.dash ?? null } : null; setLooks({ ...looks, [pr.id]: look }); await saveLineLook(pr.id, look); setFlash(look ? `New ${pr.name} lines will start like this.` : `${pr.name} lines start plain again.`); }}
                      disabled={same} className="mt-1 w-full rounded-xl border-t border-slate-100 px-3 py-2 text-sm font-semibold text-violet-700 disabled:text-slate-400">
                      {same ? (cur ? `✓ Every new ${pr.name} line starts like this` : "") || `✓ ${pr.name} lines start plain` : `Make this the look for every new ${pr.name}`}</button>;
                  })()}
                </div>);
            })()}
            {pop === "fillpick" && (() => {
              const areas = selected.filter((s) => s.kind === "area"), now = areas.every((s) => (s.fill ?? null) === (areas[0]?.fill ?? null)) ? areas[0]?.fill ?? null : undefined;
              return (
                <div className="absolute bottom-full left-1/2 mb-2 w-[min(26rem,calc(100vw-1rem))] -translate-x-1/2 rounded-2xl bg-white p-2 shadow-xl" data-testid="fill-pop">
                  <p className="px-1 pb-1 text-xs text-slate-600">Fill colour or texture{areas.some((s) => s.items.length) ? " (shows instead of the product's look)" : ""}</p>
                  <div className="flex flex-wrap gap-1">
                    <FillChip f={null} on={now === null} onClick={() => fillSel(null)} />
                    <HouseChip on={areas.length > 0 && areas.every((s) => s.category === "house")} onClick={houseSel} />
                    <PatioChip on={areas.length > 0 && areas.every((s) => s.category === "patio")} onClick={patioSel} />
                    {(p.fills ?? []).map((f) => <FillChip key={f.id} f={f} on={now === fillKey(f)} onClick={() => fillSel(fillKey(f))} />)}
                  </div>
                  <p className="px-1 pb-1 pt-2 text-xs text-slate-600">Paver colour</p>
                  <div className="flex flex-wrap gap-1" data-testid="fill-pop-pavers">
                    {PAVER_COLORS.filter((pc) => !pc.borderOnly).map((pc) => <FillChip key={pc.key} f={{ id: pc.key, name: pc.name, pattern: pc.key }} on={now === `p:${pc.key}`} onClick={() => fillSel(`p:${pc.key}`)} />)}
                  </div>
                  <p className="px-1 pb-1 pt-2 text-xs text-slate-600">Travertine colour</p>
                  <div className="flex flex-wrap gap-1" data-testid="fill-pop-travertine">
                    {TRAVERTINE_COLORS.map((pc) => <FillChip key={pc.key} f={{ id: pc.key, name: pc.name, pattern: pc.key }} on={now === `p:${pc.key}`} onClick={() => fillSel(`p:${pc.key}`)} />)}
                  </div>
                </div>);
            })()}
            {pop === "rolls" && (
              <div className="absolute bottom-full left-1/2 mb-2 w-max max-w-[calc(100vw-1rem)] -translate-x-1/2 rounded-2xl bg-white p-2 shadow-xl" data-testid="rolls-pop">
                <p className="px-1 pb-1 text-xs text-slate-600">Turn the turf rolls (blade direction){selected.filter(isTurfShape).length > 1 ? ` on all ${selected.filter(isTurfShape).length} turf areas` : ""}</p>
                <div className="flex flex-wrap items-center gap-1">
                  {[90, 15, 1].map((d) => <button key={`l${d}`} onClick={() => turnRolls(d)} className="rounded-lg px-2.5 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-100" aria-label={`Turn rolls ${d} degrees left`}>↺ {d}°</button>)}
                  {[1, 15, 90].map((d) => <button key={`r${d}`} onClick={() => turnRolls(-d)} className="rounded-lg px-2.5 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-100" aria-label={`Turn rolls ${d} degrees right`}>↻ {d}°</button>)}
                  <button onClick={() => turnRolls(0)} className="rounded-lg px-2.5 py-2 text-sm font-semibold text-violet-700 hover:bg-violet-50">Along longest side</button>
                </div>
              </div>)}
            {pop === "layer" && (
              <div className="absolute bottom-full left-1/2 mb-2 flex -translate-x-1/2 items-center gap-1 rounded-xl bg-white p-1 shadow-xl" data-testid="layer-pop">
                <button onClick={() => layerSel("front")} className="whitespace-nowrap rounded-lg px-3 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-100">⬆ Bring to Front</button>
                <button onClick={() => layerSel("back")} className="whitespace-nowrap rounded-lg px-3 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-100">⬇ Send to Back</button>
              </div>)}
            <div className="flex shrink-0 rounded-2xl bg-white p-1 shadow-2xl">{barAction("deselect", selIds.length > 1 ? `Deselect (${selIds.length})` : "Deselect", ICON.deselect, () => pick([]), "text-slate-500")}</div>
            <div className="flex min-w-0 items-stretch overflow-x-auto rounded-2xl bg-white p-1 shadow-2xl">
              {barAction("more", "Select More", ICON.multi, () => { setPop(null); setTool("multi"); })}
              {barAction("move", "Move", ICON.move, () => setFlash("Drag the shape, or the ✥ in its middle, to move it."))}
              {!(sel?.kind === "text") && barAction("rotate", "Rotate", ICON.rotate, () => setPop(pop === "turn" ? null : "turn"), pop === "turn" ? "text-orange-600" : "text-slate-700")}
              {selected.some((s) => s.kind === "area") && barAction("fillpick", "Fill", ICON.fill, () => setPop(pop === "fillpick" ? null : "fillpick"), pop === "fillpick" ? "text-orange-600" : "text-slate-700")}
              {sel && markable(sel) && !symbolMode && barAction("sides", "House / Walls", ICON.areaPoly, () => { setMarking(sel.id); pick([]); })}
              {sel && bendable(sel) && barAction("curve", "Curve", ICON.arc, () => { setArcNew(sel.id); pick([]); setDrawAs({}); setDraft([]); setLive({}); setTool("arc"); setFlash("Drag the blue dot on any side to curve it."); })}
              {selected.some(styleable) && barAction("line", "Line", ICON.lineStyle, () => setPop(pop === "style" ? null : "style"), pop === "style" ? "text-orange-600" : "text-slate-700")}
              {selected.some(isTurfShape) && barAction("rolls", "Rolls", ICON.roll, () => setPop(pop === "rolls" ? null : "rolls"), pop === "rolls" ? "text-orange-600" : "text-slate-700")}
              {!(sel?.kind === "text") && barAction("layer", "Layer", ICON.front, () => setPop(pop === "layer" ? null : "layer"), pop === "layer" ? "text-orange-600" : "text-slate-700")}
              {barAction("duplicate", "Duplicate", ICON.duplicate, duplicateSel)}
              {!(sel?.kind === "text") && barAction("mirror", "Mirror", ICON.mirror, mirrorSel)}
              {barAction("fit", "Zoom to Fit", ICON.fit, () => fitTo(selIds.flatMap((id) => ftOf.get(id) ?? [])))}
              {sel && sel.kind !== "text" && !symbolMode && barAction("products", "Products", ICON.products, () => setPanel(panel === "products" ? "none" : "products"), panel === "products" ? "text-orange-600" : "text-slate-700")}
              {sel?.design && p.builder && barAction("edit3d", "Edit in 3D", ICON.cube, () => openBuilder(sel.design === "pergola" ? "pergola" : sel.design === "firepit" ? "firepit" : "kitchen", null, sel.designIdx ?? 0), "text-violet-700")}
              {sel && barAction("attributes", "Attributes", ICON.attributes, () => setPanel(panel === "shape" ? "none" : "shape"), panel === "shape" ? "text-orange-600" : "text-slate-700")}
              {selected.some((s) => s.kind === "area" || s.kind === "line") && barAction("dims", selected.every((s) => s.dims || !(s.kind === "area" || s.kind === "line")) ? "Hide Dimensions" : "Add Dimensions", ICON.dims, toggleDims)}
              <details className="confirm-pop flex">
                <summary className="flex min-w-[3.9rem] cursor-pointer list-none flex-col items-center gap-0.5 rounded-xl px-1.5 py-1.5 text-[11px] font-medium text-red-600 hover:bg-red-50">{svg(ICON.trash)}<span>Delete</span></summary>
                <div className="confirm-pop-panel rounded-2xl border border-slate-200 bg-white p-5 text-sm shadow-xl">
                  <p className="font-medium text-slate-900">{selIds.length === 1 && sel?.from ? `Remove ${sel.label || "the product"}?` : `Delete ${selIds.length > 1 ? `${selIds.length} shapes` : sel?.label || "this"}?`}</p>
                  <p className="mt-1 text-slate-500">{selected.some((s) => s.from) ? "Filled outlines keep their lines. " : ""}You can bring it back with Undo.</p>
                  <button onClick={removeSel} className={`${btn} mt-3 w-full bg-red-600 text-white`}>Yes, delete</button>
                </div>
              </details>
            </div>
          </div>)}
        {flash && panel !== "products" && <div className="absolute left-1/2 top-[4.6rem] z-[1002] max-w-[calc(100%-2rem)] -translate-x-1/2 rounded-xl bg-slate-900/90 px-4 py-2 text-sm text-white shadow-xl md:-ml-[2.9rem]" aria-live="polite">{flash}</div>}

        {markShape && <>
          <div className="pointer-events-none absolute inset-0 z-[5] overflow-hidden md:right-[5.75rem]">
            {markedSides(markShape).filter((m) => m.sd.len * view.s > 26).map((m) => {
              const [x, y] = toS(m.sd.apex), what = !m.line ? "" : m.line.houseWall ? "House" : "Yard wall";
              return <button key={m.sd.k} onClick={() => markSide(m)} style={{ left: x, top: y }} data-testid="side-mark" aria-label={`Side ${m.sd.k + 1}: ${what || "not marked"}`}
                className="pointer-events-auto absolute flex h-11 min-w-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center">
                <span className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-bold shadow-md ring-1 ${m.line?.houseWall ? "bg-orange-600 text-white ring-orange-700" : m.line ? "bg-slate-700 text-white ring-slate-800" : "bg-white text-slate-700 ring-slate-300"}`}>{what || "＋"}</span></button>;
            })}
            {poolish(markShape).map((s) => {
              const [x, y] = toS(centroid(ptsOf(s.id))), on = s.category === "cutout";
              return <button key={s.id} onClick={() => markPool(s)} style={{ left: x, top: y }} data-testid="pool-mark" aria-pressed={on}
                className="pointer-events-auto absolute flex h-11 min-w-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center">
                <span className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-bold shadow-md ring-1 ${on ? "bg-sky-600 text-white ring-sky-700" : "bg-white text-slate-700 ring-slate-300"}`}>{on ? "Pool" : "Pool?"}</span></button>;
            })}
          </div>
          <div className={`${bottomSpot} flex w-max max-w-[calc(100%-1rem)] items-center gap-3 rounded-2xl bg-white p-3 shadow-2xl`} data-testid="side-bar">
            <p className="text-sm text-slate-700"><b>Tap a side:</b> once for house, twice for yard wall.</p>
            <button onClick={() => setMarking(null)} className={`${btn} shrink-0 bg-violet-700 text-white`}>✓ Done</button>
          </div>
        </>}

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
              <button onClick={() => { setPlacing(null); if (imp?.camera) { setImp(null); setPanel("camera"); } else setPanel("import"); }} className={`${btn} flex-1 border border-slate-300`}>Back</button>
              <button onClick={() => placed && addImported(placed.pts, placed.rows)} className={`${btn} flex-[2] bg-violet-700 text-white`}>Place it here</button>
            </div>
          </div>)}

        {panel === "shape" && shapePanel}
        {panel === "products" && productsPanel}
        {panel === "library" && libraryPanel}
        {panel === "list" && listPanel}
        {panel === "quote" && quotePanel}
        {panel === "import" && importPanel}
        {panel === "camera" && cam && (
          <SidePanel title="Measured with camera" sub="Test version. Check it against Moasure before you quote from it." onClose={() => setPanel("none")}>
            <CameraPanel key={cam.at} result={cam} onPlace={placeCamera} onAgain={() => void openCamera()} onDiscard={() => { dropCamera(); setPanel("none"); }} />
          </SidePanel>)}
        {pad && <LengthPad key={pad.title} pad={pad} onClose={() => setPad(null)} />}

        {problem && (
          <div className="absolute inset-x-3 top-16 z-[1004] mx-auto max-w-md rounded-xl bg-red-600 px-4 py-3 text-sm text-white shadow-xl">
            {problem} <button onClick={() => setProblem(null)} className="ml-2 font-semibold underline">OK</button></div>)}
        {!p.canEdit && <p className="absolute bottom-3 left-3 z-[1000] rounded-xl bg-white/95 px-3 py-2 text-xs text-slate-600 shadow">View only</p>}
      </div>
      {show3d && <Yard3DView data={{ center: p.data.center, zoom: p.data.zoom, shapes, origin, models }} products={productById} symbols={symbolById}
        stoneColors={p.builder?.bbqChoices.stoneColors?.length ? p.builder.bbqChoices.stoneColors : STONE_COLORS}
        designs={yardDesigns} canEdit={p.canEdit} onClose={() => setShow3d(false)} drawing={{ id: p.id, name: `${p.customer.name} - ${name}` }}
        onModels={(m) => { setModels(m); later(); }} onPiece={onPiece3d} />}
      {shotJob && p.builder && (
        <div aria-hidden className="pointer-events-none fixed" style={{ left: -10000, top: 0, width: 800, height: 500 }}>
          {shotJob.kind === "pergola"
            ? <Pergola3DShot ref={pergolaShot} design={shotJob.design} palette={designPalette(shotJob.design, p.builder.pergolaChoices)} className="h-full w-full" />
            : <Bbq3DShot ref={bbqShot} design={shotJob.design} palette={bbqPalette(shotJob.design, p.builder.bbqChoices)} className="h-full w-full"
                accessories={p.builder.accessories.map((a) => ({ ...a, price: 0, cost: 0, description: null }))} />}
        </div>
      )}
      {askDel && (() => {
        const ds = shapes.filter((x) => x.design && askDel.ids.includes(x.id));
        const what = [...new Set(ds.map((x) => (/^Pergola \d/.test(designName(x)) ? designName(x) : `the ${designName(x)}`).toLowerCase()))].join(" and ") || "it";
        return (
          <details open className="confirm-pop relative z-[1400]" data-testid="delete-design-confirm" onToggle={(e) => { if (!e.currentTarget.open) setAskDel(null); }}>
            <summary className="h-0" aria-label="Cancel" />
            <div className="confirm-pop-panel rounded-2xl border border-slate-200 bg-white p-5 text-sm shadow-xl">
              <p className="font-medium text-slate-900">Delete {what}?</p>
              <p className="mt-1 text-slate-500">It comes off the drawing and off the quote: its price lines go, and the quote stops asking you to pick its materials. To have it again, build it again with the tools on the right.</p>
              <button onClick={() => { const a = askDel; setAskDel(null); removeIds(a.ids, a.stay, true); }} data-testid="delete-design-yes" className={`${btn} mt-3 w-full bg-red-600 text-white`}>Yes, delete {ds.length > 1 ? "them" : "it"}</button>
              <button onClick={() => setAskDel(null)} className={`${btn} mt-2 w-full border border-slate-300 text-slate-800`}>Keep {ds.length > 1 ? "them" : "it"}</button>
            </div>
          </details>);
      })()}
      {building && p.builder && (
        <div className="fixed inset-0 z-[1300] overflow-y-auto overscroll-contain bg-slate-50 text-slate-800" data-testid="drawing-builder" role="dialog" aria-label={building.kind === "pergola" ? "Pergola builder" : "Outdoor kitchen and fire pit builder"}>
          <div className="sticky top-0 z-20 flex h-[calc(3rem+max(0.625rem,env(safe-area-inset-top)))] items-end bg-white/95 px-4 pb-2.5 shadow-sm backdrop-blur">
            <p className="min-w-0 truncate text-sm text-slate-600">📐 <b className="text-slate-900">{name}</b> · {p.customer.name}</p>
          </div>
          <div className="mx-auto max-w-7xl px-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-3">
            {building.kind === "pergola"
              ? <PergolaDesigner initial={building.initial as PergolaDesign} choices={p.builder.pergolaChoices} readOnly={!p.canEdit} backHref="#" title="Back to the drawing" doneLabel="Save & put on the drawing"
                  key={building.index ?? 0} heading={(building.index ?? 0) > 0 || built.pergolas.length > 1 ? `Pergola ${(building.index ?? 0) + 1}` : undefined}
                  save={(json, shot) => saveDrawingDesign(p.id, "pergola", json, shot, building.index ?? 0)}
                  onDone={(d) => { const n = building.index ?? 0; setBuilt((b) => { const l = [...b.pergolas]; l[n] = d; return { ...b, pergolas: l }; }); setBuilding(null); if (p.canEdit) placeDesign("pergola", d, building.link ?? null, n); }} />
              : <BbqDesigner initial={building.initial as BbqDesign} choices={p.builder.bbqChoices} accessories={p.builder.accessories} prices={p.builder.prices} readOnly={!p.canEdit}
                  backHref="#" title="Back to the drawing" doneLabel="Save & put on the drawing"
                  save={(json, shot) => saveDrawingDesign(p.id, "bbq", json, shot)}
                  onDone={(d) => { setBuilt((b) => ({ ...b, bbq: d })); setBuilding(null); if (p.canEdit) placeDesign("bbq", d, null); }} />}
          </div>
        </div>)}
    </div>
  );
}

/**
 * Stacked stone facing on a masonry (CMU) wall (David 2026-12-15): on/off, one side or both, the wall's height and the colour.
 * Priced per sq ft of facing (length × height × sides) as its own quote line.
 */
function StoneBox({ pr, lengthFt, stone, heightIn, block, canEdit, colors, onStone, onHeight, cap, onCap, capKey, onCapColor }: {
  cap: boolean; onCap: (on: boolean) => void; capKey: string | null; onCapColor: (key: string) => void;
  pr: DrawProduct; lengthFt: number; stone: { face: StoneFace; color: string } | null; heightIn: number; block: boolean; canEdit: boolean;
  colors: { name: string; hex: string; img?: string }[]; onStone: (v: { face: StoneFace; color: string } | null) => void; onHeight: (inches: number) => void;
}) {
  const st = stoneOf(pr)!, color = stone ? (colors.find((c) => c.name === stone.color) ?? colors[0]) : null;
  const sqft = stone ? Math.ceil(stoneSqft(lengthFt, heightIn, stone.face) - 1e-6) : 0;
  return (
    <div className="mt-2 space-y-2 rounded-lg bg-amber-50/70 p-2.5 text-xs text-stone-800 ring-1 ring-amber-200" data-testid="stone-box">
      <label className="flex items-center gap-2 text-sm font-semibold text-stone-900">
        <input type="checkbox" className="h-5 w-5 accent-stone-800" disabled={!canEdit} checked={!!stone} data-testid="stone-on"
          onChange={(e) => onStone(e.target.checked ? { face: "front", color: colors[0]?.name ?? STONE_COLORS[0].name } : null)} />
        Stacked stone facing <span className="font-normal text-stone-500">+${st.price.toFixed(2)}/sq ft</span>
      </label>
      {stone && <>
        <div className="flex flex-wrap gap-1" role="group" aria-label="Which sides">{STONE_FACES.map((f) => (
          <button type="button" key={f} disabled={!canEdit} onClick={() => onStone({ ...stone, face: f })} aria-pressed={stone.face === f} data-testid={`stone-face-${f}`}
            className={`rounded-full px-3 py-2 font-semibold ${stone.face === f ? "bg-stone-800 text-white" : "bg-white text-stone-700 ring-1 ring-stone-300"}`}>{STONE_FACE_LABEL[f]}</button>))}
        </div>
        {stone.face !== "both" && <p className="text-stone-500">Check the side in View in 3D. Tap the other button to flip it.</p>}
        {!block && <>
          <p className="pt-1 font-semibold text-stone-900">Wall height</p>
          <div className="flex flex-wrap gap-1">{[24, 36, 48, 72].map((h) => (
            <button type="button" key={h} disabled={!canEdit} onClick={() => onHeight(h)} aria-pressed={heightIn === h}
              className={`rounded-full px-3 py-2 font-semibold ${heightIn === h ? "bg-stone-800 text-white" : "bg-white text-stone-700 ring-1 ring-stone-300"}`}>{wallHeightText(h)}</button>))}
            <label className="flex items-center gap-1 rounded-full bg-white px-2 ring-1 ring-stone-300">
              <input type="number" inputMode="decimal" min={1} max={240} step="any" disabled={!canEdit} key={heightIn} defaultValue={heightIn} onBlur={(e) => { const v = Number(e.target.value); if (v > 0) onHeight(Math.min(240, v)); }}
                className="w-12 bg-transparent py-1.5 text-right outline-none" aria-label="Wall height in inches" data-testid="stone-height" /> in</label>
          </div>
        </>}
        <p data-testid="stone-sqft"><b>{Math.round(lengthFt * 10) / 10} ft × {wallHeightText(heightIn)}{stone.face === "both" ? " × 2 sides" : ""} = {sqft.toLocaleString()} sq ft</b> × ${st.price.toFixed(2)} = <b className="text-stone-900">{usd(sqft * st.price)}</b></p>
        <p className="pt-1 font-semibold text-stone-900">Stone colour</p>
        <div className="flex flex-wrap gap-1.5" data-testid="stone-colors">{colors.map((c) => {
          const on = color?.name === c.name;
          return <button type="button" key={c.name} disabled={!canEdit} onClick={() => onStone({ ...stone, color: c.name })} aria-pressed={on}
            className={`flex w-[4.5rem] flex-col items-center gap-0.5 rounded-lg p-1 ${on ? "bg-white ring-2 ring-stone-800" : "ring-1 ring-stone-200"}`}>
            <span className="h-9 w-14 rounded bg-cover bg-center" style={c.img ? { backgroundImage: `url(${c.img})` } : { background: c.hex }} aria-hidden />
            <span className="text-center text-[11px] font-semibold leading-tight">{c.name}</span></button>;
        })}</div>
      </>}
      {(() => {
        const cp = capOf(pr)!, n = capsFor(lengthFt);
        return <div className="space-y-1 border-t border-amber-200 pt-2" data-testid="cap-box">
          <label className="flex items-center gap-2 text-sm font-semibold text-stone-900">
            <input type="checkbox" className="h-5 w-5 accent-stone-800" disabled={!canEdit} checked={cap} onChange={(e) => onCap(e.target.checked)} data-testid="cap-on" />
            Travertine cap <span className="font-normal text-stone-500">12&quot; × 12&quot;, ${cp.price.toFixed(2)}/ft</span></label>
          {cap && <p data-testid="cap-count"><b>{n.toLocaleString()} ft</b> ({n.toLocaleString()} caps) × ${cp.price.toFixed(2)} = <b>{usd(n * cp.price)}</b></p>}
          {cap && !cp.price && <p className="text-amber-700">No cap price set yet (Price book › this item › Design tool).</p>}
          {cap && <>
            <p className="pt-1 font-semibold text-stone-900">Travertine colour</p>
            <div className="flex flex-wrap gap-1.5" data-testid="cap-colors">{TRAVERTINE_COLORS.map((c) => {
              const on = capColor(capKey).key === c.key;
              return <button type="button" key={c.key} disabled={!canEdit} onClick={() => onCapColor(c.key)} aria-pressed={on}
                className={`flex w-[4.5rem] flex-col items-center gap-0.5 rounded-lg p-1 ${on ? "bg-white ring-2 ring-stone-800" : "ring-1 ring-stone-200"}`}>
                <span className="h-9 w-14 rounded bg-cover bg-center" style={{ backgroundImage: `url(${c.photo})`, backgroundColor: c.line }} aria-hidden />
                <span className="text-center text-[11px] font-semibold leading-tight">{c.name}</span></button>;
            })}</div>
          </>}
        </div>;
      })()}
    </div>);
}

/**
 * Raised area (David 2026-12-14): build a filled area up (pavers on top of a block wall) so View in 3D shows it raised.
 * The wall is its own quote line; the area's own items are priced the same at any height.
 */
function RaiseBox({ raise, wallIn, canEdit, onRaise, fill }: { raise: number | null; wallIn: number | null; canEdit: boolean; onRaise: (inches: number | null) => void; fill?: boolean }) {
  const cur = raise ?? 0;
  const chip = (on: boolean) => `rounded-full px-3 py-2 text-sm font-semibold ${on ? "bg-stone-800 text-white" : "bg-white text-stone-700 ring-1 ring-stone-300"}`;
  return (
    <div className="rounded-xl border border-stone-200 bg-stone-50 p-3" data-testid="raise-box">
      <h3 className="mb-1 text-sm font-bold text-slate-900">{fill ? "⬆ Fill height" : "⬆ Raised area"}</h3>
      <p className="mb-2 text-xs text-slate-500">{fill
        ? "How high the fill dirt goes (e.g. to the top of the planter wall). Sq ft × this height gives the cubic yards and tons on the quote and the purchase order. View in 3D shows it raised too."
        : <>Builds this area up so View in 3D shows it raised. Draw the wall round it first (the wall is its own line on the quote); this area&apos;s price stays the same.</>}</p>
      {wallIn != null && <button type="button" disabled={!canEdit} onClick={() => onRaise(wallIn)} aria-pressed={cur === wallIn} data-testid="raise-match"
        className={`mb-2 w-full rounded-xl px-3 py-3 text-sm font-semibold ${cur === wallIn ? "bg-stone-800 text-white" : "bg-white text-stone-800 ring-1 ring-stone-300"}`}>
        {cur === wallIn ? "✓ " : ""}Top of the wall ({wallHeightText(wallIn)})</button>}
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" disabled={!canEdit} onClick={() => onRaise(null)} aria-pressed={!cur} className={chip(!cur)}>Ground</button>
        {[6, 12, 18, 24, 36].map((h) => <button type="button" key={h} disabled={!canEdit} onClick={() => onRaise(h)} aria-pressed={cur === h} className={chip(cur === h)}>{wallHeightText(h)}</button>)}
        <label className="flex items-center gap-1 rounded-full bg-white px-3 ring-1 ring-stone-300">
          <input type="number" inputMode="decimal" min={0} max={120} step="any" disabled={!canEdit} key={cur} defaultValue={cur || ""} placeholder="0"
            onBlur={(e) => { const v = Number(e.target.value); onRaise(v > 0 ? Math.min(120, v) : null); }}
            className="w-12 bg-transparent py-2 text-right text-sm outline-none" aria-label="Raised height in inches" data-testid="raise-height" /> in</label>
      </div>
    </div>);
}

/**
 * Block wall on a wall line (David 2026-12-03): pick the height and see the layers, blocks and price per ft.
 * Blocks are 12" × 4" (Easton / Weston), so a foot of height is 3 layers and each layer is 1 block per ft.
 */
function BlockWallBox({ bw, wallH, color, canEdit, onHeight, onColor }: {
  color: string | null; onColor: (key: string) => void;
  bw: { pr: DrawProduct; spec: NonNullable<ReturnType<typeof blockOf>>; inst: DrawProduct | null; w: ReturnType<typeof wallBlocks> };
  wallH: number | null; canEdit: boolean; onHeight: (inches: number) => void;
}) {
  const { spec, w, inst, pr } = bw;
  const bought = blocksBought(w.laid, spec.waste);
  const lp = blockLinePrice({ laid: w.laid, bought, ft: w.ft }, { price: pr.price, cost: 0 }, inst ? { price: inst.price, cost: 0 } : null, spec);
  const cur = wallH ?? WALL_H_DEFAULT;
  const setLayers = (n: number) => onHeight(Math.max(1, Math.min(60, n)) * spec.h);
  const quick = [12, 18, 24, 30, 36].filter((h) => h % spec.h === 0);
  return (
    <div className="mt-2 space-y-2 rounded-lg bg-stone-50 p-2.5 text-xs text-stone-800" data-testid="block-wall">
      <p className="font-semibold text-stone-900">Wall height</p>
      <div className="flex items-center gap-2">
        <button type="button" disabled={!canEdit || w.layers <= 1} onClick={() => setLayers(w.layers - 1)} className="h-10 w-10 rounded-lg border border-stone-300 bg-white text-lg font-bold disabled:opacity-40" aria-label="One layer less">−</button>
        <div className="min-w-0 flex-1 text-center"><p className="text-base font-bold" data-testid="wall-layers">{w.layers} layers</p><p className="text-stone-500">{wallHeightText(w.heightIn)} tall ({spec.h}&quot; a layer)</p></div>
        <button type="button" disabled={!canEdit} onClick={() => setLayers(w.layers + 1)} className="h-10 w-10 rounded-lg border border-stone-300 bg-white text-lg font-bold disabled:opacity-40" aria-label="One layer more">＋</button>
      </div>
      <div className="flex flex-wrap gap-1">{quick.map((h) => (
        <button type="button" key={h} disabled={!canEdit} onClick={() => onHeight(h)} aria-pressed={cur === h}
          className={`rounded-full px-2.5 py-1.5 font-semibold ${w.heightIn === h ? "bg-stone-800 text-white" : "bg-white text-stone-700 ring-1 ring-stone-300"}`}>{wallHeightText(h)}</button>))}
        <label className="flex items-center gap-1 rounded-full bg-white px-2 ring-1 ring-stone-300">
          <input type="number" inputMode="decimal" min={1} max={240} step="any" disabled={!canEdit} key={cur} defaultValue={cur} onBlur={(e) => { const v = Number(e.target.value); if (v > 0) onHeight(Math.min(240, v)); }}
            className="w-12 bg-transparent py-1.5 text-right outline-none" aria-label="Wall height in inches" data-testid="wall-height" /> in</label>
      </div>
      <p data-testid="block-count"><b>{w.ft.toLocaleString()} ft × {w.layers} layers = {w.laid.toLocaleString()} blocks laid</b>{spec.waste ? <> + {spec.waste}% waste = <b>{bought.toLocaleString()} blocks</b></> : null}</p>
      <p className="text-stone-600">{bought.toLocaleString()} blocks × ${pr.price.toFixed(2)} + {inst ? <>labor {w.laid.toLocaleString()} × ${inst.price.toFixed(2)} ({inst.name === "installation" ? "this item's installed price" : inst.name.trim()})</> : <>no wall installation item, so no labor</>}{spec.footPrice ? <> + footing {w.ft} ft × ${spec.footPrice.toFixed(2)}</> : null} = <b className="text-stone-900">{usd(lp.total)}</b> · <b className="text-stone-900">{usd(lp.perFt)}/ft</b></p>
      {!isCmuWall(pr) && <><p className="pt-1 font-semibold text-stone-900">Block colour</p>
      <div className="flex flex-wrap gap-1.5" data-testid="wall-colors">{WALL_COLORS.map((c) => {
        const on = wallColor(color).key === c.key;
        return <button type="button" key={c.key} disabled={!canEdit} onClick={() => onColor(c.key)} aria-pressed={on}
          className={`flex flex-col items-center gap-0.5 rounded-lg p-1 ${on ? "bg-white ring-2 ring-stone-800" : "ring-1 ring-stone-200"}`}>
          <span className="h-9 w-14 rounded" style={{ backgroundImage: `url(${c.photo})`, backgroundSize: "84px 56px" }} aria-hidden />
          <span className="text-[11px] font-semibold">{c.name}</span></button>;
      })}</div></>}
      {!spec.footPrice && <p className="text-amber-700">No footing price set yet (Price book › this item › Design tool).</p>}
    </div>);
}
