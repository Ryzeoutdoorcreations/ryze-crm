/** Reads a product list (CSV or Excel, e.g. exported from ArcSite) into price book rows. Column names are matched loosely. */
import Papa from "papaparse";
import { readSheet } from "read-excel-file/node";
import type { PricingUnit } from "@prisma/client";

export type ImportRow = {
  name: string; sku: string | null; price: number | null; materialCost: number | null; laborCost: number | null;
  unit: PricingUnit | null; description: string | null; section: string | null; choiceGroup: string | null;
  category: "product" | "service" | null; arcsiteProductId: string | null;
};

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
// First alias that matches a header wins; order matters ("labor cost" before "cost").
const COLUMNS: [keyof ImportRow, string[]][] = [
  ["name", ["name", "product name", "item name", "product", "item", "title"]],
  ["sku", ["sku", "product sku", "item sku", "item code", "product code", "code", "part number", "part"]],
  ["laborCost", ["labor cost", "labor", "install cost", "labour cost"]],
  ["materialCost", ["material cost", "materials cost", "cost", "unit cost", "product cost"]],
  ["price", ["price", "unit price", "sale price", "sell price", "selling price", "retail price", "rate"]],
  ["unit", ["unit", "units", "uom", "unit of measure", "measure"]],
  ["description", ["description", "customer description", "desc", "details", "notes"]],
  ["section", ["section", "proposal section", "category", "folder", "group"]],
  ["choiceGroup", ["choice group", "choice", "option group"]],
  ["category", ["type", "item type", "product type"]],
  ["arcsiteProductId", ["arcsite id", "product id", "id"]],
];

const money = (v: unknown) => {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(/[$,\s]/g, ""));
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
};
export function unitFrom(v: unknown): PricingUnit | null {
  const u = norm(String(v ?? ""));
  if (!u) return null;
  if (/^(sq ?ft|sqft|sf|ft2|square f(oo|ee)t|sq feet|sq foot|sqf)$/.test(u) || u.includes("square")) return "SQFT";
  if (/^(lf|lin ?ft|linear f(oo|ee)t|lnft|ft|feet|foot|linft)$/.test(u) || u.includes("linear")) return "LINFT";
  if (/^(hr|hrs|hour|hours)$/.test(u)) return "HOUR";
  return "EACH";
}
const text = (v: unknown, max: number) => { const s = String(v ?? "").trim(); return s ? s.slice(0, max) : null; };

async function sheetRows(file: File): Promise<string[][]> {
  const buf = Buffer.from(await file.arrayBuffer());
  if (/\.xlsx$/i.test(file.name) || buf.subarray(0, 2).toString() === "PK") {
    const data = await readSheet(buf);
    return data.map((r) => r.map((c) => (c === null || c === undefined ? "" : c instanceof Date ? c.toISOString() : String(c))));
  }
  if (/\.xls$/i.test(file.name)) throw new Error("That's an old .xls file. Open it in Excel and save it as .xlsx or .csv, then upload it again.");
  const parsed = Papa.parse<string[]>(buf.toString("utf8").replace(/^﻿/, ""), { skipEmptyLines: true });
  return parsed.data;
}

export async function readProductFile(file: File) {
  const rows = await sheetRows(file);
  // The header is the first row (of the first 10) that has a name-like column.
  const headerAt = rows.slice(0, 10).findIndex((r) => r.some((c) => COLUMNS[0][1].includes(norm(c))));
  if (headerAt < 0) throw new Error("Couldn't find a header row with a Name (or Product) column. Check the first row of the file.");
  const header = rows[headerAt].map(norm);
  const map = new Map<keyof ImportRow, number>();
  const used = new Set<number>();
  for (const [key, aliases] of COLUMNS) {
    for (const a of aliases) {
      const i = header.findIndex((h, idx) => h === a && !used.has(idx));
      if (i >= 0) { map.set(key, i); used.add(i); break; }
    }
  }
  const get = (r: string[], k: keyof ImportRow) => (map.has(k) ? r[map.get(k)!] : undefined);
  const items: ImportRow[] = [];
  for (const r of rows.slice(headerAt + 1)) {
    const name = text(get(r, "name"), 200);
    if (!name) continue;
    const type = norm(String(get(r, "category") ?? ""));
    items.push({
      name, sku: text(get(r, "sku"), 100), price: money(get(r, "price")), materialCost: money(get(r, "materialCost")), laborCost: money(get(r, "laborCost")),
      unit: map.has("unit") ? unitFrom(get(r, "unit")) : null, description: text(get(r, "description"), 2000), section: text(get(r, "section"), 60),
      choiceGroup: text(get(r, "choiceGroup"), 60), category: type.includes("service") || type.includes("labor") ? "service" : type ? "product" : null,
      arcsiteProductId: text(get(r, "arcsiteProductId"), 100),
    });
  }
  const recognized = [...map.entries()].map(([k, i]) => `${rows[headerAt][i]} → ${k}`);
  const ignored = rows[headerAt].filter((h, i) => h.trim() && !used.has(i));
  return { items, recognized, ignored };
}
