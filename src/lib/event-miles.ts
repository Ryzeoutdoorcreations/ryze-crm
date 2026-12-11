/**
 * Brand ambassador mileage, worked out for them (David 2026-12-10: "make it so that brand ambassadors cannot add
 * mileage on their own ... add their home address ... and it auto populates the mileage to the event").
 *
 * A manager saves each ambassador's home address on Events › Team › person (only managers see it). For each day
 * they clock in, the round trip home → event → home is the driving distance there, twice. Pay is unchanged: the
 * first miles of each day (Settings › Events, 12) are taken off and the rest is paid at the mileage rate.
 *
 * Driving distance: Google Routes API (same GOOGLE_MAPS_API_KEY, needs "Routes API" switched on), then the free
 * OSRM router, then straight line × 1.3 (marked "estimate" so the manager can check it).
 * Miles a manager typed (milesSource "manager") and miles typed before this change (milesSource null) are never touched.
 */
import "server-only";
import { db } from "./db";
import { findPlace } from "./places";
import { locate, miles as straightMiles, type Addr } from "./geo";

type Pt = { lat: number; lng: number };
const DAY_MS = 86_400_000;
const azDay = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "America/Phoenix" });
const round1 = (n: number) => Math.round(n * 10) / 10;

/** Where a home address is on the map: Google first, then the Census (city centre as a last resort). */
export async function geocodeHome(a: Addr): Promise<Pt | null> {
  const one = [a.street, a.city, a.state || "AZ", a.zip].filter(Boolean).join(", ");
  if (!a.street && !a.city && !a.zip) return null;
  const g = await findPlace(one);
  if (g) return g;
  const spot = [...(await locate([{ ...a, state: a.state || "AZ" }], 1)).values()][0];
  return spot ? { lat: spot.lat, lng: spot.lng } : null;
}

async function google(from: Pt, to: Pt): Promise<number | null> {
  const key = (process.env.GOOGLE_MAPS_API_KEY ?? "").trim();
  if (!key) return null;
  try {
    const r = await fetch("https://routes.googleapis.com/directions/v2:computeRoutes", {
      method: "POST", signal: AbortSignal.timeout(6000), cache: "no-store",
      headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key, "X-Goog-FieldMask": "routes.distanceMeters" },
      body: JSON.stringify({ origin: { location: { latLng: { latitude: from.lat, longitude: from.lng } } },
        destination: { location: { latLng: { latitude: to.lat, longitude: to.lng } } }, travelMode: "DRIVE", units: "IMPERIAL" }),
    });
    if (!r.ok) { console.error("Google driving distance", r.status, (await r.text()).slice(0, 200)); return null; }
    const m = ((await r.json()) as { routes?: { distanceMeters?: number }[] }).routes?.[0]?.distanceMeters;
    return typeof m === "number" && m >= 0 ? m / 1609.344 : null;
  } catch { return null; }
}

async function osrm(from: Pt, to: Pt): Promise<number | null> {
  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=false`;
    const r = await fetch(url, { signal: AbortSignal.timeout(6000), cache: "no-store", headers: { "User-Agent": "RyzeOS mileage" } });
    if (!r.ok) return null;
    const m = ((await r.json()) as { routes?: { distance?: number }[] }).routes?.[0]?.distance;
    return typeof m === "number" && m >= 0 ? m / 1609.344 : null;
  } catch { return null; }
}

/** Round-trip driving miles home → event → home, and whether it's only an estimate. */
export async function roundTrip(home: Pt, event: Pt): Promise<{ miles: number; source: "auto" | "estimate" }> {
  const oneWay = (await google(home, event)) ?? (await osrm(home, event));
  if (oneWay != null) return { miles: round1(oneWay * 2), source: "auto" };
  return { miles: round1(straightMiles(home, event) * 1.3 * 2), source: "estimate" };
}

/**
 * Fills in miles for days worked in the last `days` days (current + last pay period by default).
 * One round trip per day, on that day's first clock-in at an event with a map spot (a second clock-in the same day,
 * after a break, doesn't pay the drive twice). Days with miles typed by a manager (or before this change) are left alone.
 * `redo` recalculates days already filled automatically (after a home address changes or an entry moves events).
 */
export async function fillMiles(opts: { userId?: string; days?: number; redo?: boolean } = {}) {
  const since = new Date(Date.now() - (opts.days ?? 35) * DAY_MS);
  const staff = await db.eventStaff.findMany({ where: { ...(opts.userId ? { userId: opts.userId } : {}), homeLat: { not: null }, homeLng: { not: null } },
    select: { userId: true, homeLat: true, homeLng: true } });
  if (!staff.length) return 0;
  const entries = await db.timeEntry.findMany({ where: { userId: { in: staff.map((s) => s.userId) }, clockInAt: { gte: since } }, orderBy: { clockInAt: "asc" },
    select: { id: true, userId: true, clockInAt: true, miles: true, milesSource: true, event: { select: { id: true, latitude: true, longitude: true } } } });
  const days = new Map<string, typeof entries>();
  for (const e of entries) { const k = `${e.userId}|${azDay(e.clockInAt)}`; days.set(k, [...(days.get(k) ?? []), e]); }
  const trips = new Map<string, { miles: number; source: "auto" | "estimate" }>();
  let n = 0;
  for (const [k, list] of days) {
    // Typed by a manager, or by the ambassador before this change: theirs stands.
    if (list.some((e) => e.milesSource === "manager" || (e.miles != null && e.milesSource == null))) continue;
    const target = list.find((e) => e.event?.latitude != null && e.event.longitude != null);
    if (!target) continue;
    if (!opts.redo && target.miles != null && list.every((e) => e.id === target.id || e.miles == null)) continue;
    const s = staff.find((x) => x.userId === k.split("|")[0])!;
    const tk = `${s.userId}|${target.event!.id}`;
    if (!trips.has(tk)) trips.set(tk, await roundTrip({ lat: s.homeLat!, lng: s.homeLng! }, { lat: target.event!.latitude!, lng: target.event!.longitude! }));
    const t = trips.get(tk)!;
    if (target.miles !== t.miles || target.milesSource !== t.source) {
      await db.timeEntry.update({ where: { id: target.id }, data: { miles: t.miles, milesSource: t.source } });
      n++;
    }
    const extra = list.filter((e) => e.id !== target.id && e.miles != null).map((e) => e.id);
    if (extra.length) await db.timeEntry.updateMany({ where: { id: { in: extra } }, data: { miles: null, milesSource: null } });
  }
  return n;
}
