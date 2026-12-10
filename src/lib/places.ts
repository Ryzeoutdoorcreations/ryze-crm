/**
 * Address suggestions while typing, from Google Places (New). Needs GOOGLE_MAPS_API_KEY with "Places API (New)" enabled.
 * Without a key the address fields are plain text boxes, exactly as before.
 * Suggestions are limited to Arizona and use a session token, so Google bills one lookup per address picked, not per keystroke.
 */
const BASE = process.env.GOOGLE_PLACES_BASE_URL || "https://places.googleapis.com/v1";
const key = () => process.env.GOOGLE_MAPS_API_KEY || "";
export const placesReady = () => !!key();

export type Suggestion = { id: string; main: string; rest: string };
export type PickedAddress = { street: string; city: string; state: string; zip: string };

export async function suggestAddresses(input: string, session: string): Promise<Suggestion[]> {
  if (!key() || input.trim().length < 3) return [];
  const r = await fetch(`${BASE}/places:autocomplete`, {
    method: "POST", headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key() },
    body: JSON.stringify({ input, sessionToken: session, includedRegionCodes: ["us"],
      // Arizona, roughly. Ryze only works in-state, so out-of-state matches are just noise.
      locationRestriction: { rectangle: { low: { latitude: 31.3, longitude: -114.9 }, high: { latitude: 37.0, longitude: -109.0 } } } }),
  });
  if (!r.ok) throw new Error(`Google Places ${r.status}: ${(await r.text()).slice(0, 300)}`);
  const j = (await r.json()) as { suggestions?: { placePrediction?: { placeId: string; text?: { text: string }; structuredFormat?: { mainText?: { text: string }; secondaryText?: { text: string } } } }[] };
  return (j.suggestions ?? []).flatMap((s) => {
    const p = s.placePrediction;
    if (!p) return [];
    return [{ id: p.placeId, main: p.structuredFormat?.mainText?.text ?? p.text?.text ?? "", rest: (p.structuredFormat?.secondaryText?.text ?? "").replace(/, USA$/, "") }];
  });
}

export async function addressDetails(placeId: string, session: string): Promise<PickedAddress> {
  if (!/^[\w-]+$/.test(placeId)) throw new Error("Bad place id");
  const r = await fetch(`${BASE}/places/${placeId}?sessionToken=${encodeURIComponent(session)}`, {
    headers: { "X-Goog-Api-Key": key(), "X-Goog-FieldMask": "addressComponents" },
  });
  if (!r.ok) throw new Error(`Google Places ${r.status}: ${(await r.text()).slice(0, 300)}`);
  const j = (await r.json()) as { addressComponents?: { longText: string; shortText: string; types: string[] }[] };
  const part = (t: string, short = false) => { const c = j.addressComponents?.find((x) => x.types.includes(t)); return (short ? c?.shortText : c?.longText) ?? ""; };
  return {
    street: [part("street_number"), part("route")].filter(Boolean).join(" ") + (part("subpremise") ? ` #${part("subpremise")}` : ""),
    city: part("locality") || part("sublocality") || part("postal_town") || part("administrative_area_level_3"),
    state: part("administrative_area_level_1", true), zip: part("postal_code"),
  };
}

/** Map spot for an address or venue name, from Google (Places API (New) Text Search). Null without a key or a match. */
export async function findPlace(text: string): Promise<{ lat: number; lng: number } | null> {
  if (!key() || text.trim().length < 5) return null;
  try {
    const r = await fetch(`${BASE}/places:searchText`, {
      method: "POST", signal: AbortSignal.timeout(6000),
      headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key(), "X-Goog-FieldMask": "places.location" },
      body: JSON.stringify({ textQuery: text, pageSize: 1, regionCode: "us",
        locationBias: { rectangle: { low: { latitude: 31.3, longitude: -114.9 }, high: { latitude: 37.0, longitude: -109.0 } } } }),
    });
    if (!r.ok) { console.error("Google place lookup", r.status, (await r.text()).slice(0, 200)); return null; }
    const loc = ((await r.json()) as { places?: { location?: { latitude: number; longitude: number } }[] }).places?.[0]?.location;
    return loc && Number.isFinite(loc.latitude) ? { lat: loc.latitude, lng: loc.longitude } : null;
  } catch { return null; }
}

/** Up to `n` map spots with their full addresses for a search (the drawing's satellite address search). [] without a key. */
export async function searchPlaces(text: string, n = 5): Promise<{ label: string; lat: number; lng: number }[]> {
  if (!key() || text.trim().length < 3) return [];
  try {
    const r = await fetch(`${BASE}/places:searchText`, {
      method: "POST", signal: AbortSignal.timeout(6000),
      headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key(), "X-Goog-FieldMask": "places.location,places.formattedAddress,places.displayName" },
      body: JSON.stringify({ textQuery: text, pageSize: n, regionCode: "us",
        locationBias: { rectangle: { low: { latitude: 31.3, longitude: -114.9 }, high: { latitude: 37.0, longitude: -109.0 } } } }),
    });
    if (!r.ok) { console.error("Google place search", r.status, (await r.text()).slice(0, 200)); return []; }
    const j = (await r.json()) as { places?: { location?: { latitude: number; longitude: number }; formattedAddress?: string; displayName?: { text?: string } }[] };
    return (j.places ?? []).flatMap((x) => x.location && Number.isFinite(x.location.latitude)
      ? [{ label: (x.formattedAddress ?? x.displayName?.text ?? text).replace(/, USA$/, ""), lat: x.location.latitude, lng: x.location.longitude }] : []);
  } catch { return []; }
}
