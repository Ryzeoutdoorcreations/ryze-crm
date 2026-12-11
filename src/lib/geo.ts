/**
 * Where an address is on the map, and which region it is in.
 * Street addresses are looked up with the free US Census geocoder (no account or key) and cached in GeoCache.
 * If that fails, the city centre is used, which is still good enough to plan a rep's day by area.
 */
import { db } from "./db";

export type Addr = { street?: string | null; city?: string | null; state?: string | null; zip?: string | null };
export type Spot = { lat: number; lng: number; approx: boolean };

// Approximate city centres for the areas Ryze works in.
const CITY: Record<string, [number, number]> = {
  phoenix: [33.4484, -112.074], mesa: [33.4152, -111.8315], gilbert: [33.3528, -111.789], chandler: [33.3062, -111.8413],
  tempe: [33.4255, -111.94], scottsdale: [33.4942, -111.9261], glendale: [33.5387, -112.186], peoria: [33.5806, -112.2374],
  surprise: [33.6292, -112.368], goodyear: [33.4353, -112.3577], avondale: [33.4356, -112.3496], buckeye: [33.3703, -112.5838],
  "sun city": [33.5975, -112.2718], "sun city west": [33.662, -112.341], "sun city grand": [33.6446, -112.4024], laveen: [33.3628, -112.1693],
  "litchfield park": [33.4934, -112.358], "el mirage": [33.6131, -112.3246], tolleson: [33.45, -112.2593], waddell: [33.5617, -112.4285],
  youngtown: [33.5939, -112.303], wittmann: [33.777, -112.529], "queen creek": [33.2487, -111.6343], "san tan valley": [33.1911, -111.528],
  "apache junction": [33.4151, -111.5496], "gold canyon": [33.3717, -111.437], "fountain hills": [33.6117, -111.7174],
  "cave creek": [33.8333, -111.9507], anthem: [33.8673, -112.146], "paradise valley": [33.531, -111.9426], "new river": [33.9159, -112.136],
  maricopa: [33.0581, -112.0476], "casa grande": [32.8795, -111.7574], coolidge: [32.9778, -111.5176], "arizona city": [32.7559, -111.6709],
  florence: [33.0314, -111.3873], eloy: [32.7559, -111.5548], tucson: [32.2226, -110.9747], marana: [32.4367, -111.2254],
  "oro valley": [32.3909, -110.9665], sahuarita: [31.9576, -110.9556], vail: [32.0479, -110.712], "show low": [34.2542, -110.0298],
  snowflake: [34.5134, -110.0784], taylor: [34.465, -110.091], pinetop: [34.1175, -109.919], "pinetop country club": [34.1175, -109.919],
  "pinetop-lakeside": [34.1425, -109.9604], lakeside: [34.1548, -109.9715], springerville: [34.1334, -109.2856], heber: [34.4314, -110.5926],
  prescott: [34.54, -112.4685], "prescott valley": [34.61, -112.3157], "chino valley": [34.7575, -112.4538], flagstaff: [35.1983, -111.6513],
  cottonwood: [34.7392, -112.0099], sedona: [34.8697, -111.7609], wickenburg: [33.9686, -112.7296], payson: [34.2309, -111.3251],
  "green valley": [31.8543, -110.9937], "catalina foothills": [32.2979, -110.9187], catalina: [32.5056, -110.9212], oracle: [32.6109, -110.7709],
  saddlebrooke: [32.5323, -110.8807], "picture rocks": [32.3459, -111.2462], "corona de tucson": [31.9634, -110.7737], "drexel heights": [32.1412, -111.028],
  "tanque verde": [32.2515, -110.7376], "casas adobes": [32.3234, -110.9951], "flowing wells": [32.2937, -111.0098], "south tucson": [32.1995, -110.9684],
  "three points": [32.0773, -111.2868], "avra valley": [32.4146, -111.3176], rillito: [32.4148, -111.1559], "red rock": [32.5626, -111.3592], amado: [31.7087, -111.0582],
};

export const REGIONS: Record<string, string[]> = {
  "West Valley": ["surprise", "peoria", "glendale", "buckeye", "goodyear", "avondale", "sun city", "sun city west", "sun city grand", "laveen",
    "litchfield park", "el mirage", "tolleson", "waddell", "youngtown", "wittmann", "wickenburg"],
  "Phoenix / North": ["phoenix", "scottsdale", "paradise valley", "cave creek", "anthem", "new river"],
  "East Valley": ["mesa", "gilbert", "chandler", "tempe", "queen creek", "san tan valley", "apache junction", "gold canyon", "fountain hills"],
  "Pinal / South": ["maricopa", "casa grande", "coolidge", "arizona city", "florence", "eloy"],
  Tucson: ["tucson", "marana", "oro valley", "sahuarita", "vail", "green valley", "catalina foothills", "catalina", "oracle", "saddlebrooke",
    "picture rocks", "corona de tucson", "drexel heights", "tanque verde", "casas adobes", "flowing wells", "south tucson", "three points", "avra valley",
    "rillito", "red rock", "amado"],
  "White Mountains": ["show low", "snowflake", "taylor", "pinetop", "pinetop country club", "pinetop-lakeside", "lakeside", "springerville", "heber"],
  "Northern AZ": ["prescott", "prescott valley", "chino valley", "flagstaff", "cottonwood", "sedona", "payson"],
};
const REGION_OF = Object.fromEntries(Object.entries(REGIONS).flatMap(([r, cities]) => cities.map((c) => [c, r])));
export const REGION_NAMES = Object.keys(REGIONS);

const norm = (s?: string | null) => (s ?? "").toLowerCase().replace(/\s+/g, " ").trim();
/** "Tucson, AZ" / "Oro Valley AZ 85737" → "tucson" / "oro valley". */
const cityKey = (s?: string | null) => norm(s).replace(/[.,]/g, " ").replace(/\s+(az|arizona)(\s+\d{5}(-\d{4})?)?$/, "").replace(/\s+/g, " ").trim();
// Zip codes that are the Tucson area even when the city is typed some other way (857xx is all Tucson metro; these 856xx are its edges).
const TUCSON_ZIP = /^(857\d\d|85614|85619|85622|85623|85629|85641|85645|85653|85654|85658)/;
/** The region a city (and, as a fallback, a zip) is in: "Other" for an unknown city, null when there's no city or zip. */
export const regionOf = (city?: string | null, zip?: string | null) =>
  REGION_OF[cityKey(city)] ?? (TUCSON_ZIP.test(norm(zip)) ? "Tucson" : city || zip ? "Other" : null);

const keyOf = (a: Addr) => [norm(a.street), norm(a.city), norm(a.state) || "az", norm(a.zip).slice(0, 5)].join("|");

/** Distance in miles, as the crow flies. Driving is usually about 1.3× this in the Valley. */
export function miles(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const r = (d: number) => (d * Math.PI) / 180, R = 3958.8;
  const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Coordinates, "nomatch" when the Census has no such address, or null when the lookup itself failed. */
async function census(a: Addr): Promise<[number, number] | "nomatch" | null> {
  const one = [a.street, a.city, a.state || "AZ", a.zip].filter(Boolean).join(", ");
  const url = `https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?benchmark=Public_AR_Current&format=json&address=${encodeURIComponent(one)}`;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(4000), cache: "no-store" });
    if (!res.ok) return null;
    const m = (await res.json())?.result?.addressMatches?.[0]?.coordinates;
    return m && typeof m.y === "number" ? [m.y, m.x] : "nomatch";
  } catch { return null; }
}

/** Census matches for a typed one-line address (the drawing's satellite address search). [] when none or the lookup fails. */
export async function censusSearch(text: string): Promise<{ label: string; lat: number; lng: number }[]> {
  const one = /\b(az|arizona)\b/i.test(text) ? text : `${text}, AZ`;
  const url = `https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?benchmark=Public_AR_Current&format=json&address=${encodeURIComponent(one)}`;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(5000), cache: "no-store" });
    if (!res.ok) return [];
    const ms = ((await res.json())?.result?.addressMatches ?? []) as { matchedAddress?: string; coordinates?: { x: number; y: number } }[];
    return ms.slice(0, 5).flatMap((m) => m.coordinates && typeof m.coordinates.y === "number" ? [{ label: m.matchedAddress ?? text, lat: m.coordinates.y, lng: m.coordinates.x }] : []);
  } catch { return []; }
}

/**
 * Locates many addresses at once. Cached ones are instant; up to `lookups` new street addresses are looked up
 * (5 at a time) and the rest fall back to the city centre for now and are looked up on a later visit.
 */
export async function locate(addrs: Addr[], lookups = 15): Promise<Map<string, Spot>> {
  const out = new Map<string, Spot>();
  const keys = [...new Set(addrs.map(keyOf))];
  const cached = await db.geoCache.findMany({ where: { address: { in: keys } } });
  for (const c of cached) out.set(c.address, { lat: c.latitude, lng: c.longitude, approx: c.source !== "census" });
  const byKey = new Map(addrs.map((a) => [keyOf(a), a]));
  const todo = keys.filter((k) => !out.has(k) && byKey.get(k)!.street && (byKey.get(k)!.city || byKey.get(k)!.zip));
  const now = todo.slice(0, lookups);
  const deadline = Date.now() + 5000; // never hold a page more than ~5s for lookups; the rest wait for the next visit
  for (let i = 0; i < now.length && Date.now() < deadline; i += 5) {
    await Promise.all(now.slice(i, i + 5).map(async (k) => {
      const hit = await census(byKey.get(k)!);
      if (hit === "nomatch") {
        // Remember the city centre so the same unmatched address isn't looked up on every visit.
        const c = CITY[norm(byKey.get(k)!.city)];
        if (c) await db.geoCache.upsert({ where: { address: k }, update: {}, create: { address: k, latitude: c[0], longitude: c[1], source: "city" } }).catch(() => {});
        return;
      }
      if (!hit) return;
      out.set(k, { lat: hit[0], lng: hit[1], approx: false });
      await db.geoCache.upsert({ where: { address: k }, update: {}, create: { address: k, latitude: hit[0], longitude: hit[1], source: "census" } }).catch(() => {});
    }));
  }
  for (const k of keys) {
    if (out.has(k)) continue;
    const c = CITY[norm(byKey.get(k)!.city)];
    if (c) out.set(k, { lat: c[0], lng: c[1], approx: true });
  }
  return out;
}

export const spotFor = (spots: Map<string, Spot>, a: Addr) => spots.get(keyOf(a)) ?? null;
