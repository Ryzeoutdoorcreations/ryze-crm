/**
 * Doors on the client's house (David 2026-12-05): the rep picks a door from the Doors tool and taps a house wall on the
 * site drawing; View in 3D puts that door into the wall. Doors are drawn as a short line (category "door") on the wall,
 * never priced. Client-safe: no server code in here.
 */
type XY = [number, number];

export type DoorType = "single" | "french" | "slider6" | "slider8" | "slider12" | "multi16" | "garage";
export type DoorDef = { key: DoorType; label: string; short: string; width: number; height: number; panels: number; glass: boolean };

/** Widths and heights in feet (doors 6'8", multi-slides 8', garage 7'). */
export const DOOR_TYPES: DoorDef[] = [
  { key: "slider6", label: "Double slider 6 ft", short: "6' slider", width: 6, height: 6.67, panels: 2, glass: true },
  { key: "slider8", label: "Double slider 8 ft", short: "8' slider", width: 8, height: 6.67, panels: 2, glass: true },
  { key: "slider12", label: "3-panel slider 12 ft", short: "12' slider", width: 12, height: 6.67, panels: 3, glass: true },
  { key: "multi16", label: "Multi-slide 16 ft (4 panel)", short: "16' multi-slide", width: 16, height: 8, panels: 4, glass: true },
  { key: "french", label: "French doors 6 ft", short: "French doors", width: 6, height: 6.67, panels: 2, glass: true },
  { key: "single", label: "Single door 3 ft", short: "Door", width: 3, height: 6.67, panels: 1, glass: false },
  { key: "garage", label: "Garage door 16 ft", short: "Garage door", width: 16, height: 7, panels: 1, glass: false },
];
export const isDoorType = (v: unknown): v is DoorType => DOOR_TYPES.some((d) => d.key === v);
export const doorDef = (k?: string | null) => DOOR_TYPES.find((d) => d.key === k) ?? DOOR_TYPES[0];

export type WallHit = { wall: number; edge: number; a: XY; b: XY; len: number; along: number; dist: number };

/** The house wall nearest to `p` (house outlines are closed, wall lines open), within `maxD` feet. */
export function nearestWall(p: XY, walls: { pts: XY[]; closed: boolean }[], maxD: number): WallHit | null {
  let best: WallHit | null = null;
  walls.forEach((w, wi) => {
    const n = w.pts.length, segs = w.closed ? n : n - 1;
    for (let i = 0; i < segs; i++) {
      const a = w.pts[i], b = w.pts[(i + 1) % n], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 0.5) continue;
      const ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len;
      const along = Math.max(0, Math.min(len, (p[0] - a[0]) * ux + (p[1] - a[1]) * uy));
      const d = Math.hypot(p[0] - (a[0] + ux * along), p[1] - (a[1] + uy * along));
      if (d <= maxD && (!best || d < best.dist)) best = { wall: wi, edge: i, a, b, len, along, dist: d };
    }
  });
  return best;
}

/** A door `width` ft wide centred as near `along` as fits on the wall (kept 0.5 ft from the corners). Null when the wall is too short. */
export function doorOnWall(hit: WallHit, width: number): [XY, XY] | null {
  const m = 0.5;
  if (hit.len < width + m * 2 - 0.01) return null;
  const c = Math.max(m + width / 2, Math.min(hit.len - m - width / 2, hit.along));
  const ux = (hit.b[0] - hit.a[0]) / hit.len, uy = (hit.b[1] - hit.a[1]) / hit.len;
  return [[hit.a[0] + ux * (c - width / 2), hit.a[1] + uy * (c - width / 2)], [hit.a[0] + ux * (c + width / 2), hit.a[1] + uy * (c + width / 2)]];
}
