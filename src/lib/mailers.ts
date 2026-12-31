import "server-only";
import Papa from "papaparse";
import { db } from "./db";

/**
 * Mailer lists (David 2026-12-12): find homes with bare new-build yards and mail them.
 *
 * Free source: the Maricopa County Assessor's public parcel map service (the same data as the assessor's parcel viewer).
 * Every parcel has its construction year, property use code (01xx = single family), legal class (3.1 = owner lives
 * there), full cash value, lot size, owner + mailing address and deed date. "New build" = built this year or last.
 * Tucson/Pima's public parcel layer has no year built, so Tucson lists come in as a CSV from a list seller.
 */
const MARICOPA_PARCELS = "https://gis.mcassessor.maricopa.gov/arcgis/rest/services/MaricopaDynamicQueryService/MapServer/3/query";
const FIELDS = ["APN_DASH", "OWNER_NAME", "PHYSICAL_ADDRESS", "PHYSICAL_STREET_NUM", "PHYSICAL_STREET_DIR", "PHYSICAL_STREET_NAME",
  "PHYSICAL_STREET_TYPE", "PHYSICAL_STREET_POSTDIR", "PHYSICAL_SUITE", "PHYSICAL_CITY", "PHYSICAL_ZIP", "MAIL_ADDR1", "MAIL_ADDR2",
  "MAIL_CITY", "MAIL_STATE", "MAIL_ZIP", "CONST_YEAR", "PUC", "LC_CUR", "FCV_CUR", "LAND_SIZE", "LIVING_SPACE", "DEED_DATE",
  "SALE_DATE", "SALE_PRICE", "SUBNAME", "LATITUDE", "LONGITUDE"];
const PAGE = 1000; // the service's max per request
export const MAX_PULL = 3000; // homes looked at per pull (3 requests), keeps a pull well inside a page load

/** Cities in the Phoenix metro the assessor writes in PHYSICAL_CITY, for the picker. */
export const MARICOPA_CITIES = ["Chandler", "Gilbert", "Mesa", "Queen Creek", "Scottsdale", "Tempe", "Phoenix", "Glendale", "Peoria",
  "Surprise", "Goodyear", "Buckeye", "Avondale", "Litchfield Park", "Laveen", "Waddell", "Tolleson", "Fountain Hills", "Paradise Valley",
  "Cave Creek", "Sun City", "Sun City West", "El Mirage", "Wickenburg", "Gold Canyon", "Apache Junction", "San Tan Valley", "Tonopah"];

export type MaricopaFilters = {
  builtFrom: number; // construction year >= this
  cities: string[]; // empty = whole county
  minValue?: number; // full cash value
  minLot?: number; // lot sq ft
  boughtWithinMonths?: number; // deed recorded within N months
  ownerOccupiedOnly: boolean;
};

export type HomeRow = {
  apn?: string | null; ownerName?: string | null; street: string; city?: string | null; state?: string | null; zip?: string | null;
  mailStreet?: string | null; mailCity?: string | null; mailState?: string | null; mailZip?: string | null;
  yearBuilt?: number | null; homeValue?: number | null; lotSqft?: number | null; livingSqft?: number | null; boughtAt?: Date | null;
  salePrice?: number | null; ownerOccupied?: boolean | null; builderOwned?: boolean; subdivision?: string | null;
  latitude?: number | null; longitude?: number | null;
};

const num = (v: unknown): number | null => {
  if (v == null) return null;
  const n = Number(String(v).replace(/[$,\s]/g, ""));
  return Number.isFinite(n) && String(v).trim() !== "" ? n : null;
};
const str = (v: unknown) => (v == null ? "" : String(v).trim());
const sqlQuote = (s: string) => `'${s.replace(/'/g, "''")}'`;

// Builders and companies that own the house before it's sold (or investors): left off by default.
const BUILDER = /\b(LLC|L L C|INC|CORP|CORPORATION|COMPANY|CO|LP|LTD|HOMES?|HOMEBUILDERS?|BUILDERS?|BUILDING|COMMUNITIES|DEVELOPMENT|DEVELOPERS?|PROPERTIES|HOLDINGS|INVESTMENTS?|LENNAR|PULTE|DEL WEBB|TAYLOR MORRISON|MERITAGE|KB HOME|D R HORTON|DR HORTON|SHEA|TOLL|ASHTON WOODS|WOODSIDE|RICHMOND AMERICAN|CENTURY COMMUNITIES|BEAZER|TRI POINTE|DAVID WEEKLEY|MATTAMY|STARLIGHT|LGI|CAPITAL WEST|BLANDFORD|FULTON|CAMELOT|DREAM FINDERS|AMERICAN HOMES 4 RENT|INVITATION HOMES|PROGRESS RESIDENTIAL|TRICON|CITY OF|STATE OF|COUNTY|ASSOCIATION|HOA)\b/;
export const looksLikeBuilder = (owner: string | null | undefined) => !!owner && BUILDER.test(owner.toUpperCase()) && !/\bTRUST\b/.test(owner.toUpperCase());

const ABBR: Record<string, string> = { STREET: "ST", AVENUE: "AVE", AV: "AVE", DRIVE: "DR", ROAD: "RD", LANE: "LN", COURT: "CT", PLACE: "PL",
  BOULEVARD: "BLVD", CIRCLE: "CIR", TRAIL: "TRL", PARKWAY: "PKWY", TERRACE: "TER", HIGHWAY: "HWY", LOOP: "LOOP", WAY: "WAY",
  NORTH: "N", SOUTH: "S", EAST: "E", WEST: "W" };
/** "1234 West Main Street, Apt 2" + "85225-1234" → "1234 W MAIN ST|85225" (unit dropped) for matching customers and other lists. */
export function addressKey(street: string, zip?: string | null, city?: string | null) {
  const s = street.toUpperCase().replace(/[.,#]/g, " ").replace(/\b(APT|UNIT|STE|SUITE|SPC|LOT)\b.*$/, "").split(/\s+/).filter(Boolean)
    .map((w) => ABBR[w] ?? w).join(" ");
  const z = (zip ?? "").match(/\d{5}/)?.[0];
  return `${s}|${z ?? (city ?? "").toUpperCase().trim()}`;
}

/**
 * 0–100: bigger, pricier homes on bigger lots that the owner just moved into score highest. Weights: home value 35
 * ($300k → 0, $900k+ → full), lot size 30 (4,000 → 0, 12,000+ sq ft → full), move-in 25 (this month full, 18 months → 0),
 * owner lives there 10. Unknown values count as half.
 */
export function scoreHome(h: HomeRow, now = new Date()) {
  const part = (v: number | null | undefined, lo: number, hi: number) => (v == null ? 0.5 : Math.min(1, Math.max(0, (v - lo) / (hi - lo))));
  const months = h.boughtAt ? (now.getTime() - h.boughtAt.getTime()) / (30.44 * 864e5) : null;
  const recency = months == null ? 0.5 : Math.min(1, Math.max(0, 1 - months / 18));
  const occ = h.ownerOccupied == null ? 0.5 : h.ownerOccupied ? 1 : 0;
  return Math.round(35 * part(h.homeValue, 300_000, 900_000) + 30 * part(h.lotSqft, 4000, 12000) + 25 * recency + 10 * occ);
}

function parcelToHome(a: Record<string, unknown>): HomeRow | null {
  const street = [a.PHYSICAL_STREET_NUM, a.PHYSICAL_STREET_DIR, a.PHYSICAL_STREET_NAME, a.PHYSICAL_STREET_TYPE, a.PHYSICAL_STREET_POSTDIR]
    .map(str).filter(Boolean).join(" ");
  if (!street || !str(a.PHYSICAL_STREET_NUM)) return null; // no house number = not mailable
  const suite = str(a.PHYSICAL_SUITE);
  const owner = str(a.OWNER_NAME) || null;
  const deed = typeof a.DEED_DATE === "number" ? new Date(a.DEED_DATE) : null;
  const lc = str(a.LC_CUR);
  return {
    apn: str(a.APN_DASH) || null, ownerName: owner, street: suite ? `${street} #${suite}` : street, city: titleCase(str(a.PHYSICAL_CITY)) || null,
    state: "AZ", zip: str(a.PHYSICAL_ZIP) || null,
    mailStreet: [str(a.MAIL_ADDR1), str(a.MAIL_ADDR2)].filter(Boolean).join(" ") || null, mailCity: titleCase(str(a.MAIL_CITY)) || null,
    mailState: str(a.MAIL_STATE) || null, mailZip: str(a.MAIL_ZIP) || null,
    yearBuilt: num(a.CONST_YEAR), homeValue: num(a.FCV_CUR), lotSqft: num(a.LAND_SIZE), livingSqft: num(a.LIVING_SPACE),
    boughtAt: deed && !Number.isNaN(deed.getTime()) ? deed : null, salePrice: num(a.SALE_PRICE),
    ownerOccupied: lc ? lc === "3.1" : null, builderOwned: looksLikeBuilder(owner), subdivision: titleCase(str(a.SUBNAME)) || null,
    latitude: num(a.LATITUDE), longitude: num(a.LONGITUDE),
  };
}

const titleCase = (s: string) => s.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());

/**
 * The SQL where clause sent to the assessor. CONST_YEAR is a 4-digit text field, so text comparison works. A home with no
 * recorded deed has never been sold (the builder still has it), so it's skipped. Home value is text with commas ("  318,600"),
 * so it's checked here after the pull.
 */
export function maricopaWhere(f: MaricopaFilters, now = new Date()) {
  const parts = [`CONST_YEAR >= ${sqlQuote(String(f.builtFrom))}`, `CONST_YEAR <= ${sqlQuote(String(now.getFullYear() + 1))}`, `PUC LIKE '01%'`,
    "DEED_DATE IS NOT NULL"];
  if (f.boughtWithinMonths) {
    const since = new Date(now.getTime() - f.boughtWithinMonths * 30.44 * 864e5).toISOString().slice(0, 10);
    parts.push(`DEED_DATE >= DATE '${since}'`);
  }
  if (f.cities.length) parts.push(`PHYSICAL_CITY IN (${f.cities.map((c) => sqlQuote(c.toUpperCase())).join(",")})`);
  if (f.ownerOccupiedOnly) parts.push(`LC_CUR = '3.1'`);
  if (f.minLot) parts.push(`LAND_SIZE >= ${Math.round(f.minLot)}`);
  return parts.join(" AND ");
}

async function arcgis(params: Record<string, string>) {
  const body = new URLSearchParams({ ...params, f: "json" });
  const res = await fetch(MARICOPA_PARCELS, { method: "POST", body, headers: { "content-type": "application/x-www-form-urlencoded" }, cache: "no-store",
    signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`County map service answered ${res.status}`);
  const j = await res.json() as { error?: { message?: string }; count?: number; features?: { attributes: Record<string, unknown> }[] };
  if (j.error) throw new Error(`County map service: ${j.error.message ?? "error"}`);
  return j;
}

/** How many homes match before the home value check (shown before pulling). */
export async function countMaricopa(f: MaricopaFilters) {
  const j = await arcgis({ where: maricopaWhere(f), returnCountOnly: "true" });
  return j.count ?? 0;
}

/** Pulls up to MAX_PULL matching homes, newest move-ins first, then applies the home value check. */
export async function pullMaricopa(f: MaricopaFilters): Promise<{ homes: HomeRow[]; matched: number; looked: number }> {
  const where = maricopaWhere(f);
  const matched = await countMaricopa(f);
  const pages = Math.min(Math.ceil(Math.min(matched, MAX_PULL) / PAGE), MAX_PULL / PAGE);
  const results = await Promise.all(Array.from({ length: pages }, (_, i) => arcgis({
    where, outFields: FIELDS.join(","), returnGeometry: "false", orderByFields: "DEED_DATE DESC, OBJECTID",
    resultOffset: String(i * PAGE), resultRecordCount: String(PAGE),
  })));
  const cutoff = f.boughtWithinMonths ? Date.now() - f.boughtWithinMonths * 30.44 * 864e5 : null;
  const seen = new Set<string>();
  const homes: HomeRow[] = [];
  let looked = 0;
  for (const r of results) for (const feat of r.features ?? []) {
    looked++;
    const h = parcelToHome(feat.attributes);
    if (!h) continue;
    if (f.minValue && (h.homeValue ?? 0) < f.minValue) continue;
    if (cutoff && (!h.boughtAt || h.boughtAt.getTime() < cutoff)) continue;
    const key = h.apn ?? addressKey(h.street, h.zip, h.city);
    if (seen.has(key)) continue;
    seen.add(key);
    homes.push(h);
  }
  return { homes, matched, looked };
}

/** Column names list sellers use, for CSV uploads (any order, case and spacing ignored). */
const COLS: Record<keyof HomeRow, string[]> = {
  apn: ["apn", "parcel", "parcelnumber", "parcelid"],
  ownerName: ["owner", "ownername", "name", "fullname", "owner1", "ownerfullname"],
  street: ["address", "street", "propertyaddress", "siteaddress", "situsaddress", "address1", "streetaddress", "propertystreet"],
  city: ["city", "propertycity", "sitecity", "situscity"],
  state: ["state", "propertystate", "sitestate", "st"],
  zip: ["zip", "zipcode", "postalcode", "propertyzip", "sitezip", "zip5"],
  mailStreet: ["mailingaddress", "mailaddress", "mailstreet", "mailingstreet", "mailaddress1"],
  mailCity: ["mailingcity", "mailcity"], mailState: ["mailingstate", "mailstate"], mailZip: ["mailingzip", "mailzip", "mailingzipcode"],
  yearBuilt: ["yearbuilt", "builtyear", "constructionyear", "yrbuilt"],
  homeValue: ["value", "homevalue", "fullcashvalue", "fcv", "marketvalue", "assessedvalue", "estimatedvalue", "avm"],
  lotSqft: ["lotsize", "lotsqft", "lotsquarefeet", "landsize", "lotarea"],
  livingSqft: ["sqft", "livingsqft", "livingarea", "buildingsqft", "squarefeet", "livingspace"],
  boughtAt: ["saledate", "solddate", "recordingdate", "deeddate", "purchasedate", "movedate", "lastsaledate"],
  salePrice: ["saleprice", "soldprice", "purchaseprice", "lastsaleprice"],
  ownerOccupied: ["owneroccupied", "ownerocc"], builderOwned: [], subdivision: ["subdivision", "community", "neighborhood"],
  latitude: ["lat", "latitude"], longitude: ["lng", "lon", "long", "longitude"],
};

/** Reads a list seller's CSV (address + city/zip required; everything else optional). */
export function parseHomesCsv(text: string): { homes: HomeRow[]; skipped: number; error?: string } {
  const parsed = Papa.parse<Record<string, string>>(text.replace(/^﻿/, ""), { header: true, skipEmptyLines: true,
    transformHeader: (h) => h.toLowerCase().replace(/[^a-z0-9]/g, "") });
  const headers = parsed.meta.fields ?? [];
  const pick = (k: keyof HomeRow) => COLS[k].find((c) => headers.includes(c));
  const map = Object.fromEntries((Object.keys(COLS) as (keyof HomeRow)[]).map((k) => [k, pick(k)])) as Record<keyof HomeRow, string | undefined>;
  if (!map.street) return { homes: [], skipped: 0, error: "Couldn't find an address column. Name it Address (plus City, State, Zip)." };
  let skipped = 0;
  const homes: HomeRow[] = [];
  for (const r of parsed.data) {
    const g = (k: keyof HomeRow) => (map[k] ? str(r[map[k]!]) : "");
    const street = g("street");
    if (!street || (!g("zip") && !g("city"))) { skipped++; continue; }
    const d = g("boughtAt") ? new Date(g("boughtAt")) : null;
    const occ = g("ownerOccupied").toLowerCase();
    const owner = g("ownerName") || null;
    homes.push({
      apn: g("apn") || null, ownerName: owner, street, city: g("city") || null, state: g("state") || "AZ", zip: g("zip") || null,
      mailStreet: g("mailStreet") || null, mailCity: g("mailCity") || null, mailState: g("mailState") || null, mailZip: g("mailZip") || null,
      yearBuilt: num(g("yearBuilt")), homeValue: num(g("homeValue")), lotSqft: num(g("lotSqft")), livingSqft: num(g("livingSqft")),
      boughtAt: d && !Number.isNaN(d.getTime()) ? d : null, salePrice: num(g("salePrice")),
      ownerOccupied: occ ? ["y", "yes", "true", "1", "owner"].includes(occ) : null, builderOwned: looksLikeBuilder(owner),
      subdivision: g("subdivision") || null, latitude: num(g("latitude")), longitude: num(g("longitude")),
    });
  }
  return { homes, skipped };
}

/** Every customer's address keys (billing + properties) → customer id, for "already a customer" and response matching. */
export async function customerAddressKeys() {
  const [customers, props] = await Promise.all([
    db.customer.findMany({ where: { mergedIntoId: null, billingStreet1: { not: null } }, select: { id: true, billingStreet1: true, billingZip: true, billingCity: true } }),
    db.property.findMany({ where: { street1: { not: null } }, select: { customerId: true, street1: true, zip: true, city: true } }),
  ]);
  const map = new Map<string, string>();
  for (const c of customers) map.set(addressKey(c.billingStreet1!, c.billingZip, c.billingCity), c.id);
  for (const p of props) if (!map.has(addressKey(p.street1!, p.zip, p.city))) map.set(addressKey(p.street1!, p.zip, p.city), p.customerId);
  return map;
}

/** Saves a new list: scores each home, flags existing customers and builder-owned homes (both left off the print file). */
export async function saveList(input: { name: string; source: "maricopa" | "csv"; filters?: object; notes?: string | null; userId: string; homes: HomeRow[] }) {
  const keys = await customerAddressKeys();
  const code = await nextCode();
  const list = await db.mailerList.create({ data: { name: input.name, source: input.source, filters: input.filters ?? undefined, notes: input.notes ?? null,
    code, createdById: input.userId } });
  const now = new Date();
  const rows = input.homes.map((h) => {
    const key = addressKey(h.street, h.zip, h.city);
    const customerId = keys.get(key) ?? null;
    const builderOwned = h.builderOwned ?? false;
    return { ...h, builderOwned, listId: list.id, addressKey: key, customerId, score: scoreHome(h, now), excluded: !!customerId || builderOwned,
      yearBuilt: int(h.yearBuilt), homeValue: int(h.homeValue), lotSqft: int(h.lotSqft), livingSqft: int(h.livingSqft), salePrice: int(h.salePrice) };
  });
  for (let i = 0; i < rows.length; i += 1000) await db.mailerHome.createMany({ data: rows.slice(i, i + 1000) });
  return list;
}
const int = (n: number | null | undefined) => (n == null || !Number.isFinite(n) ? null : Math.round(n));

/** NB + 3 digits, counting up ("Mention code NB104 for $250 off"). */
async function nextCode() {
  const n = await db.mailerList.count();
  return `NB${101 + n}`;
}

/** Customers created after the list went out (or any time, for "Tied by code") whose address is on the list. */
export async function listResponses(listId: string) {
  const list = await db.mailerList.findUnique({ where: { id: listId }, select: { mailedAt: true, code: true } });
  if (!list?.mailedAt) return [];
  const homes = await db.mailerHome.findMany({ where: { listId, excluded: false }, select: { addressKey: true, street: true } });
  const onList = new Map(homes.map((h) => [h.addressKey, h.street]));
  const since = list.mailedAt;
  const fresh = await db.customer.findMany({ where: { createdAt: { gte: since }, mergedIntoId: null, isTest: false },
    select: { id: true, displayName: true, createdAt: true, billingStreet1: true, billingZip: true, billingCity: true, notes: true,
      properties: { select: { street1: true, zip: true, city: true } }, opportunities: { select: { value: true, stage: { select: { isWon: true } } } } } });
  const out: { id: string; name: string; street: string; createdAt: Date; byCode: boolean; won: boolean; amount: number }[] = [];
  for (const c of fresh) {
    const addrs = [[c.billingStreet1, c.billingZip, c.billingCity], ...c.properties.map((p) => [p.street1, p.zip, p.city])]
      .filter((a): a is [string, string | null, string | null] => !!a[0]);
    const hit = addrs.map((a) => addressKey(a[0], a[1], a[2])).find((k) => onList.has(k));
    const byCode = !!list.code && !!c.notes?.toUpperCase().includes(list.code);
    if (!hit && !byCode) continue;
    const won = c.opportunities.filter((o) => o.stage.isWon);
    out.push({ id: c.id, name: c.displayName, street: hit ? onList.get(hit)! : c.billingStreet1 ?? "", createdAt: c.createdAt, byCode,
      won: won.length > 0, amount: won.reduce((s, o) => s + Number(o.value), 0) });
  }
  return out;
}

/** Print file: one row per home left on the list, best score first. Addressed to the owner "or Current Resident". */
export function printCsv(homes: { ownerName: string | null; street: string; city: string | null; state: string | null; zip: string | null; score: number }[], code: string | null) {
  const rows = homes.map((h) => ({
    name: h.ownerName ? `${ownerDisplay(h.ownerName)} or Current Resident` : "Current Resident",
    address_line1: h.street, address_city: h.city ?? "", address_state: h.state ?? "AZ", address_zip: h.zip ?? "", offer_code: code ?? "", score: h.score,
  }));
  return Papa.unparse(rows);
}

/** "SMITH JOHN A/JANE B" → "John & Jane Smith"; trusts and anything odd stay as written (title case). */
export function ownerDisplay(owner: string) {
  const o = owner.trim();
  if (/\b(TRUST|TR|LLC|INC|ESTATE)\b/i.test(o) || !/^[A-Z' -]+(\/[A-Z' -]+)?$/i.test(o)) return titleCase(o.replace(/\s+/g, " "));
  const [first, second] = o.split("/").map((s) => s.trim().split(/\s+/));
  const last = first[0];
  const a = first[1];
  const b = second?.length ? (second[0] === last ? second[1] : second[0]) ?? null : null;
  if (!a) return titleCase(o);
  return titleCase(b ? `${a} & ${b} ${last}` : `${a} ${last}`);
}
