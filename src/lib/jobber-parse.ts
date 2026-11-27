/**
 * Reading Jobber export files. No database code here, so the browser can use it too: the import page
 * parses files on the person's computer and sends the records in small pieces.
 */
import Papa from "papaparse";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = Record<string, any>;

export const EXPORT_ENTITIES = ["clients", "properties", "requests", "quotes", "jobs", "visits", "invoices", "products_services"] as const;
export type ExportEntity = (typeof EXPORT_ENTITIES)[number];
export type ExportData = Partial<Record<ExportEntity, Any[]>>;
export type Cursor = { step: number; offset: number };
export type Stats = Record<string, number>;

const clean = (s?: string | null) => (s ?? "").replace(/\s+/g, " ").trim() || null;

/** Checks an uploaded file and returns the export it holds, or throws a message a person can act on. */
export function parseExport(json: unknown): ExportData {
  if (!json || typeof json !== "object" || Array.isArray(json)) throw new Error("This file isn't a Jobber export. Use jobber-data.json.");
  const out: ExportData = {};
  for (const k of EXPORT_ENTITIES) {
    const v = (json as Any)[k];
    if (v === undefined) continue;
    if (!Array.isArray(v)) throw new Error(`"${k}" in this file should be a list.`);
    out[k] = v;
  }
  if (!Object.keys(out).length) throw new Error("This file has none of the Jobber lists (clients, quotes, jobs, …).");
  return out;
}

/** Jobber's API ids are base64 of "gid://Jobber/<Type>/<number>"; its CSV export uses the bare numbers. */
const gid = (type: string, n: string) => btoa(`gid://Jobber/${type}/${n}`);
const first = (list?: string) => clean((list ?? "").split(/[,;]/)[0]);
const DATE = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/;
/** Jobber writes CSV dates in the account's locale (this account uses day/month/year), so the order is detected per file. */
function dateReader(values: string[]) {
  const parts = values.map((v) => DATE.exec(clean(v) ?? "")).filter(Boolean) as RegExpExecArray[];
  const monthFirst = !parts.some((m) => Number(m[1]) > 12) && parts.some((m) => Number(m[2]) > 12);
  return (v?: string) => {
    const m = DATE.exec(clean(v) ?? "");
    if (!m) return null;
    const [day, month] = monthFirst ? [m[2], m[1]] : [m[1], m[2]];
    if (Number(month) > 12 || Number(day) > 31) return null;
    return `${m[3]}-${month.padStart(2, "0")}-${day.padStart(2, "0")}T12:00:00Z`;
  };
}

/**
 * Reads one file of Jobber's client export (Clients > More actions > Export to CSV; large accounts get
 * several "Jobber Clients N of M.csv" files). Returns client records in the same shape as the API export,
 * plus tags, lead source and the service property, so both sources merge on the same Jobber ids.
 */
export function parseClientsCsv(text: string): ExportData {
  const { data, errors } = Papa.parse<Record<string, string>>(text.replace(/^\uFEFF/, ""), { header: true, skipEmptyLines: true });
  if (errors.length && !data.length) throw new Error("This CSV couldn't be read.");
  if (!data.length || !("J-ID" in data[0]) || !("Display Name" in data[0])) throw new Error("This CSV isn't a Jobber client export (it needs the J-ID and Display Name columns).");
  const createdDate = dateReader(data.map((r) => r["Created Date"]));
  const clients = data.filter((r) => clean(r["J-ID"])).map((r) => {
    const [clientNo, propertyNo] = r["J-ID"].trim().split("_");
    const id = gid("Client", clientNo);
    const service = clean(r["Service Street 1"]) ? {
      id: gid("Property", propertyNo ?? clientNo), name: clean(r["Service Property Name"]),
      address: { street1: r["Service Street 1"], street2: r["Service Street 2"], city: r["Service City"], province: r["Service State"], postalCode: r["Service Zip code"] },
    } : null;
    return {
      id, name: clean(r["Display Name"]), firstName: clean(r["First Name"]), lastName: clean(r["Last Name"]), companyName: clean(r["Company Name"]),
      email: first(r["E-mails"]), phone: first(r["Main Phone #s"]) ?? first(r["Mobile Phone #s"]) ?? first(r["Home Phone #s"]) ?? first(r["Work Phone #s"]),
      isArchived: r["Archived"] === "true", createdAt: createdDate(r["Created Date"]),
      billingAddress: { street1: r["Billing Street 1"], street2: r["Billing Street 2"], city: r["Billing City"], province: r["Billing State"], postalCode: r["Billing Zip code"] },
      tags: (r["Tags"] ?? "").split(",").map((t) => clean(t)).filter(Boolean),
      leadSource: clean(r["CFS[Lead Source]"]) ?? clean(r["Lead Source"]),
      serviceProperty: service,
    };
  });
  return { clients };
}

