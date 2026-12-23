/**
 * The home page's "Go to" tiles in a person's own order (David 2026-12-23).
 * `saved` is the list of screen addresses they arranged. A screen they never placed (new in RyzeOS, or newly opened to
 * them) sits right after the tile it normally follows, so it shows up where they'd expect instead of at the very bottom.
 * Saved screens they can no longer open are skipped.
 */
export function orderTiles<T extends { href: string }>(tiles: T[], saved: string[]): T[] {
  const out = [...new Set(saved)].map((href) => tiles.find((t) => t.href === href)).filter((t): t is T => !!t);
  if (!out.length) return tiles;
  tiles.forEach((t, i) => {
    if (out.includes(t)) return;
    out.splice(i === 0 ? 0 : out.indexOf(tiles[i - 1]) + 1, 0, t);
  });
  return out;
}

/** The list with one tile moved to another spot. */
export function moveTile(order: string[], href: string, to: number): string[] {
  const rest = order.filter((h) => h !== href);
  rest.splice(Math.max(0, Math.min(to, rest.length)), 0, href);
  return rest;
}
