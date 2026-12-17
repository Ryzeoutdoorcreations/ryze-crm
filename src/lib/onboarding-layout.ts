/**
 * Onboarding paperwork: how a packet's PDF turns into a phone-friendly form. Shared by the server (signed PDF,
 * checks) and the browser (the form and the Settings editor), so nothing here may touch the database.
 *
 * A packet is the original PDF plus a layout:
 * - sections: the steps the new teammate goes through, each covering some pages, with optional easy-to-read text
 * - fields: the questions. Each field writes its answer onto one or more spots ("targets") on the PDF, so one
 *   answer (their name, their SSN) can fill every place the paperwork asks for it.
 */

export type FieldType =
  | "text" | "long" | "date" | "phone" | "email" | "number"
  | "ssn" | "ein" | "routing" | "account"
  | "choice" | "check"
  | "signature" | "initials"
  /** A photo or PDF they add (voided check, insurance certificate). It's added to the signed copy as extra pages. */
  | "file";

/** Filled in by RyzeOS rather than typed: the hire's details, today's date, or the company's. */
export type Auto = "name" | "firstName" | "lastName" | "email" | "phone" | "today" | "company" | "companyAddress";

export type Target = {
  /** 1-based page number */
  page: number;
  /** [x0, y0, x1, y1] in PDF points, origin bottom-left (as the PDF stores it) */
  rect: [number, number, number, number];
  /**
   * Which part of the answer goes here:
   * digits:0-3 (that slice of the digits, e.g. SSN boxes) · eq:<option> (an X when the answer is that option;
   * "eq:yes" for a checkbox) · fit (a signature that must stay inside its box) · month / day / year / year2 (of a date) · first / last / middle (of a name)
   */
  part?: string;
  /** Original PDF field name, when it came from a fillable PDF */
  pdfName?: string;
  /** A row of letter boxes (one character per box): how many boxes */
  comb?: number;
};

/** hire = the new teammate answers it; auto = RyzeOS fills it (see Auto); fixed = always the same text; blank = left empty. */
export type Fill = "hire" | "auto" | "fixed" | "blank";

export type Field = {
  id: string;
  label: string;
  help?: string;
  type: FieldType;
  options?: string[];
  fill: Fill;
  /** fill "auto": what to put. fill "hire": what to suggest before they type. fill "fixed" uses `fixed`, which may include other answers as {fieldId}. */
  auto?: Auto;
  fixed?: string;
  required?: boolean;
  /** Never saved while they work, and only in the encrypted signed copy afterwards (SSN, bank numbers). */
  sensitive?: boolean;
  section: string;
  /** Only ask when another answer matches, e.g. "where did you sell?" only after "Yes" */
  showIf?: { field: string; equals: string };
  targets: Target[];
};

export type Section = {
  id: string;
  title: string;
  pages: number[];
  /** Easy-to-read copy of the page text for phones. Lines: "## Heading", "- bullet", "| a | b |" table rows, blank line = new paragraph. */
  text?: string;
  /** Short note above the questions */
  intro?: string;
  /** Show the original page pictures open (otherwise behind "See the original pages") */
  showPages?: boolean;
};

export type Layout = { sections: Section[]; fields: Field[] };

export type Answers = Record<string, string>;

export const SENSITIVE_TYPES: FieldType[] = ["ssn", "ein", "routing", "account"];
export const isSensitive = (f: Field) => !!f.sensitive || SENSITIVE_TYPES.includes(f.type);
export const isSign = (f: Field) => f.type === "signature" || f.type === "initials";
export const isFile = (f: Field) => f.type === "file";

/** Uploads travel as data URLs: JPEG/PNG photos (shrunk on the phone first) or a PDF. */
export const FILE_MAX_CHARS = 2_800_000; // about 2 MB of file
export const okFile = (v: string) => /^data:(image\/(jpeg|png)|application\/pdf);base64,[A-Za-z0-9+/=]+$/.test(v) && v.length <= FILE_MAX_CHARS;

export const TYPE_LABELS: Record<FieldType, string> = {
  text: "Short answer", long: "Long answer", date: "Date", phone: "Phone", email: "Email", number: "Number",
  ssn: "Social Security number", ein: "EIN", routing: "Bank routing number", account: "Bank account number",
  choice: "Pick one", check: "Checkbox", signature: "Signature", initials: "Initials", file: "Photo or PDF upload",
};
export const AUTO_LABELS: Record<Auto, string> = {
  name: "Their full name", firstName: "Their first name", lastName: "Their last name", email: "Their email", phone: "Their phone",
  today: "Date they sign", company: "Company name", companyAddress: "Company address",
};

/** Is this field asked right now (its showIf, if any, matches)? */
export function shown(f: Field, a: Answers) {
  if (!f.showIf) return true;
  return (a[f.showIf.field] ?? "").trim().toLowerCase() === f.showIf.equals.trim().toLowerCase();
}

const digits = (s: string) => s.replace(/\D/g, "");

/** A problem with one answer, or null. Only for fields the hire fills. */
export function checkAnswer(f: Field, raw: string | undefined, signed: boolean): string | null {
  const v = (raw ?? "").trim();
  if (isSign(f)) return f.required !== false && !signed ? "Tap to sign" : null;
  if (!v) return f.required ? (isFile(f) ? "Add a photo or PDF" : "Required") : null;
  if (isFile(f)) return okFile(v) ? null : "That file didn't work. Try a photo, or a PDF under 2 MB.";
  switch (f.type) {
    case "email": return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v) ? null : "Check the email";
    case "phone": return digits(v).length >= 10 ? null : "Enter a 10-digit phone number";
    case "ssn": return digits(v).length === 9 ? null : "Enter all 9 digits";
    case "ein": return digits(v).length === 9 ? null : "Enter all 9 digits";
    case "routing": {
      const d = digits(v);
      if (d.length !== 9) return "Routing numbers are 9 digits";
      // ABA checksum: catches most typos.
      const n = d.split("").map(Number);
      const sum = 3 * (n[0] + n[3] + n[6]) + 7 * (n[1] + n[4] + n[7]) + (n[2] + n[5] + n[8]);
      return sum % 10 === 0 ? null : "That routing number doesn't look right. Check it against a check or your bank app.";
    }
    case "account": return digits(v).length >= 4 ? null : "Check the account number";
    case "date": return /^\d{4}-\d{2}-\d{2}$/.test(v) ? null : "Pick a date";
    case "choice": return !f.options?.length || f.options.includes(v) ? null : "Pick one";
    default: return null;
  }
}

/** All the problems on a set of fields, by field id. */
export function problems(fields: Field[], a: Answers, signed: Record<string, string>) {
  const out: Record<string, string> = {};
  for (const f of fields) {
    if (f.fill !== "hire" || !shown(f, a)) continue;
    const p = checkAnswer(f, a[f.id], !!signed[f.id]);
    if (p) out[f.id] = p;
  }
  return out;
}

const pad = (n: number) => String(n).padStart(2, "0");
/** YYYY-MM-DD → MM/DD/YYYY */
export function usDate(iso: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[2]}/${m[3]}/${m[1]}` : iso;
}
export function isoDate(d: Date, timeZone = "America/Phoenix") {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  return p;
}
export { pad };

/** The text one target gets from an answer. "" = draw nothing. Signatures are drawn separately. */
export function targetText(f: Field, value: string, t: Target): string {
  const v = (value ?? "").trim();
  if (!v || f.type === "file") return "";
  const part = t.part ?? "";
  if (part.startsWith("eq:")) return v.toLowerCase() === part.slice(3).toLowerCase() ? "X" : "";
  if (part.startsWith("digits:")) {
    const [a, b] = part.slice(7).split("-").map(Number);
    return digits(v).slice(a, Number.isFinite(b) ? b : undefined);
  }
  const date = /^(\d{4})-(\d{2})-(\d{2})/.exec(v);
  if (part === "month") return date ? date[2] : "";
  if (part === "day") return date ? date[3] : "";
  if (part === "year") return date ? date[1] : "";
  if (part === "year2") return date ? date[1].slice(2) : "";
  const words = v.split(/\s+/);
  if (part === "first") return words[0] ?? "";
  if (part === "last") return words.length > 1 ? words[words.length - 1] : "";
  if (part === "middle") return words.length > 2 ? words[1][0]?.toUpperCase() ?? "" : "";
  if (f.type === "check") return /^(yes|true|on|x)$/i.test(v) ? "X" : "";
  if (f.type === "date") return usDate(v);
  if (f.type === "ssn") { const d = digits(v); return d.length === 9 ? `${d.slice(0, 3)}-${d.slice(3, 5)}-${d.slice(5)}` : v; }
  if (f.type === "ein") { const d = digits(v); return d.length === 9 ? `${d.slice(0, 2)}-${d.slice(2)}` : v; }
  if (f.type === "phone") { const d = digits(v).slice(-10); return d.length === 10 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : v; }
  return v.replace(/\s+/g, " ");
}

/** Values RyzeOS can fill in for a person. */
export type AutoValues = Record<Auto, string>;

export function autoValues(u: { name: string; email: string; phone: string | null }, company: { name: string; address: string }, today: Date): AutoValues {
  const words = u.name.trim().split(/\s+/);
  return {
    name: u.name.trim(), firstName: words[0] ?? "", lastName: words.length > 1 ? words[words.length - 1] : "",
    email: u.email, phone: u.phone ?? "", today: isoDate(today), company: company.name, companyAddress: company.address,
  };
}

/** Fixed text can repeat other answers: "{street}, {city_state_zip}". Empty pieces and their commas drop out. */
export function fillIn(template: string, a: Answers) {
  if (!template.includes("{")) return template;
  return template.replace(/\{([a-z0-9_]+)\}/g, (_, id) => (a[id] ?? "").trim()).replace(/^[\s,]+|[\s,]+$/g, "").replace(/,\s*,/g, ",");
}

/** Every field's final value: what they typed, or what RyzeOS fills in. */
export function finalValues(layout: Layout, a: Answers, auto: AutoValues): Answers {
  const out: Answers = {};
  for (const f of layout.fields) {
    if (f.fill === "hire") out[f.id] = shown(f, a) ? a[f.id] ?? "" : "";
    else if (f.fill === "auto" && f.auto) out[f.id] = auto[f.auto] ?? "";
    else if (f.fill === "fixed") out[f.id] = fillIn(f.fixed ?? "", a);
    else out[f.id] = "";
  }
  return out;
}

/** Turns the simple text format of Section.text into blocks the screen can show. */
export type TextBlock = { kind: "h"; text: string } | { kind: "p"; text: string } | { kind: "ul"; items: string[] } | { kind: "table"; rows: string[][] };
export function parseText(src: string): TextBlock[] {
  const out: TextBlock[] = [];
  let para: string[] = [];
  const flush = () => { if (para.length) { out.push({ kind: "p", text: para.join(" ") }); para = []; } };
  for (const raw of src.split("\n")) {
    const line = raw.trim();
    if (!line) { flush(); continue; }
    if (line.startsWith("## ")) { flush(); out.push({ kind: "h", text: line.slice(3) }); continue; }
    if (/^[-•]\s+/.test(line)) {
      flush();
      const item = line.replace(/^[-•]\s+/, "");
      const last = out[out.length - 1];
      if (last?.kind === "ul") last.items.push(item); else out.push({ kind: "ul", items: [item] });
      continue;
    }
    if (line.startsWith("|")) {
      flush();
      const cells = line.replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
      const last = out[out.length - 1];
      if (last?.kind === "table") last.rows.push(cells); else out.push({ kind: "table", rows: [cells] });
      continue;
    }
    para.push(line);
  }
  flush();
  return out;
}

/** A tidy id from a label, unique within the layout. */
export function fieldId(label: string, taken: Set<string>) {
  const base = label.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 32) || "field";
  let id = base, i = 2;
  while (taken.has(id)) id = `${base}_${i++}`;
  taken.add(id);
  return id;
}

/** Light sanity check of a layout coming from the editor or the database. */
export function cleanLayout(raw: unknown, pageCount: number): Layout {
  const l = (raw ?? {}) as Partial<Layout>;
  const sections = (Array.isArray(l.sections) ? l.sections : []).filter((s) => s && typeof s.id === "string" && typeof s.title === "string")
    .map((s) => ({ id: s.id, title: s.title.slice(0, 120), pages: (Array.isArray(s.pages) ? s.pages : []).map(Number).filter((p) => p >= 1 && p <= pageCount),
      text: typeof s.text === "string" && s.text.trim() ? s.text.slice(0, 40000) : undefined, intro: typeof s.intro === "string" && s.intro.trim() ? s.intro.slice(0, 2000) : undefined, showPages: !!s.showPages }));
  const ids = new Set(sections.map((s) => s.id));
  const fields = (Array.isArray(l.fields) ? l.fields : []).filter((f) => f && typeof f.id === "string" && typeof f.label === "string" && f.type in TYPE_LABELS)
    .map((f) => ({ ...f, label: f.label.slice(0, 200), section: ids.has(f.section) ? f.section : sections[0]?.id ?? "main",
      targets: (Array.isArray(f.targets) ? f.targets : []).filter((t) => t && t.page >= 1 && t.page <= pageCount && Array.isArray(t.rect) && t.rect.length === 4) }));
  return { sections, fields };
}
