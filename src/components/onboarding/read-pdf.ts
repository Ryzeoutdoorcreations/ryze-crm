"use client";
/**
 * Reads an uploaded onboarding PDF in the browser (pdf.js): a picture of each page, the page text for phones, and
 * every fill-in box, checkbox and signature line, turned into a first-draft layout the owner then tidies up.
 */
import { fieldId, type Field, type FieldType, type Layout, type Section, type Target } from "@/lib/onboarding-layout";

type TextItem = { str: string; x: number; y: number; w: number; h: number };
type Widget = { fieldName: string; fieldType?: string; rect: number[]; checkBox?: boolean; radioButton?: boolean; buttonValue?: string; exportValue?: string;
  multiLine?: boolean; comb?: boolean; maxLen?: number; fieldValue?: unknown; options?: { exportValue?: string; displayValue?: string }[]; readOnly?: boolean; hidden?: boolean };

export type ReadPdf = { sizes: [number, number][]; pages: Blob[]; layout: Layout };

export async function readPdf(data: ArrayBuffer, onProgress?: (done: number, total: number) => void): Promise<ReadPdf> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  const doc = await pdfjs.getDocument({ data: new Uint8Array(data) }).promise;
  const sizes: [number, number][] = [], pages: Blob[] = [];
  const perPage: { texts: TextItem[]; widgets: Widget[] }[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const base = page.getViewport({ scale: 1 });
    sizes.push([Math.round(base.width * 100) / 100, Math.round(base.height * 100) / 100]);
    const vp = page.getViewport({ scale: Math.min(2.5, 1200 / base.width) });
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(vp.width); canvas.height = Math.ceil(vp.height);
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
    // Draw the form boxes empty (not whatever was typed in the template).
    await page.render({ canvas, canvasContext: ctx, viewport: vp, annotationMode: pdfjs.AnnotationMode.DISABLE }).promise;
    pages.push(await new Promise<Blob>((res) => canvas.toBlob((b) => res(b!), "image/jpeg", 0.72)));
    const tc = await page.getTextContent();
    const texts: TextItem[] = [];
    for (const it of tc.items as { str?: string; transform?: number[]; width?: number; height?: number }[]) {
      if (!it.str?.trim() || !it.transform) continue;
      texts.push({ str: it.str, x: it.transform[4], y: it.transform[5], w: it.width ?? 0, h: it.height || Math.abs(it.transform[3]) || 10 });
    }
    const widgets = ((await page.getAnnotations()) as (Widget & { subtype?: string })[]).filter((a) => a.subtype === "Widget" && !a.hidden && a.rect);
    perPage.push({ texts, widgets });
    onProgress?.(i, doc.numPages);
  }
  return { sizes, pages, layout: draftLayout(perPage) };
}

/** Text on the same line just left of a box, or just above it. */
function labelFor(texts: TextItem[], r: number[]) {
  const [x0, y0, x1, y1] = r, mid = (y0 + y1) / 2;
  const left = texts.filter((t) => t.x + t.w <= x0 + 3 && Math.abs(t.y + t.h * 0.35 - mid) < 8).sort((a, b) => a.x - b.x);
  let s = left.map((t) => t.str).join(" ").replace(/_{2,}/g, " ").replace(/\s+/g, " ").trim();
  if (!s) {
    const above = texts.filter((t) => t.y >= y1 - 2 && t.y < y1 + 18 && t.x < x1 && t.x + t.w > x0 - 30).sort((a, b) => a.y - b.y || a.x - b.x);
    s = above.map((t) => t.str).join(" ").replace(/_{2,}/g, " ").replace(/\s+/g, " ").trim();
  }
  // The words closest to the box are the label ("...Date:" → "Date").
  const parts = s.split(/(?<=[:?])\s+/);
  s = (parts[parts.length - 1] || s).replace(/[:\s]+$/, "").trim();
  return s.length > 80 ? s.slice(s.length - 80).replace(/^\S*\s/, "") : s;
}

function guessType(label: string, w: Widget): FieldType {
  const l = label.toLowerCase();
  if (w.fieldType === "Sig" || /signature/.test(l) && w.fieldType !== "Btn") return "signature";
  if (/initial/.test(l) && (w.rect[2] - w.rect[0]) < 80) return "initials";
  if (/social security|\bssn\b/.test(l)) return "ssn";
  if (/routing/.test(l)) return "routing";
  if (/account (number|#)/.test(l)) return "account";
  if (/\bein\b|employer identification/.test(l)) return "ein";
  if (/e-?mail/.test(l)) return "email";
  if (/phone|cell|mobile/.test(l)) return "phone";
  if (/\bdate\b|birth|dob/.test(l)) return "date";
  if (w.multiLine) return "long";
  return "text";
}

function draftLayout(perPage: { texts: TextItem[]; widgets: Widget[] }[]): Layout {
  const taken = new Set<string>();
  const fields: Field[] = [];
  const sections: Section[] = [];
  let pending: number[] = [];
  const radios = new Map<string, Field>();
  perPage.forEach(({ texts, widgets }, idx) => {
    const page = idx + 1;
    pending.push(page);
    const pageFields: Field[] = [];
    let lastSign = false;
    // Top to bottom, left to right, like reading.
    const sorted = [...widgets].sort((a, b) => b.rect[3] - a.rect[3] || a.rect[0] - b.rect[0]);
    for (const w of sorted) {
      const rect = w.rect.map((n) => Math.round(n * 10) / 10) as Target["rect"];
      const t: Target = { page, rect, pdfName: w.fieldName, ...(w.comb && w.maxLen && w.maxLen > 1 ? { comb: w.maxLen } : {}) };
      const label = labelFor(texts, rect) || w.fieldName.replace(/[_\-.\[\]0-9]+/g, " ").trim() || "Field";
      if (w.radioButton) {
        const opt = String(w.buttonValue ?? "Option");
        let f = radios.get(w.fieldName);
        if (!f) { f = { id: fieldId(label, taken), label, type: "choice", options: [], fill: "hire", required: true, section: "", targets: [] }; radios.set(w.fieldName, f); pageFields.push(f); }
        f.options!.push(opt); f.targets.push({ ...t, part: `eq:${opt}` });
        continue;
      }
      if (w.checkBox) { pageFields.push({ id: fieldId(label, taken), label, type: "check", fill: "hire", section: "", targets: [{ ...t, part: "eq:yes" }] }); continue; }
      if (w.fieldType === "Ch" && w.options?.length) {
        const options = w.options.map((o) => String(o.displayValue ?? o.exportValue ?? "")).filter(Boolean);
        pageFields.push({ id: fieldId(label, taken), label, type: "choice", options, fill: "hire", section: "", targets: [t] });
        continue;
      }
      const type = guessType(label, w);
      const preset = typeof w.fieldValue === "string" && w.fieldValue.trim() ? w.fieldValue.trim() : "";
      const f: Field = { id: fieldId(label, taken), label: type === "signature" ? `Sign: ${label.replace(/signature/i, "").trim() || `page ${page}`}` : label, type, fill: "hire", section: "", targets: [t] };
      if (type === "signature") f.required = true;
      // A date next to a signature is the signing date.
      else if (type === "date" && (lastSign || /^date$/i.test(label))) { f.fill = "auto"; f.auto = "today"; }
      if (preset && type !== "signature") { f.fill = "fixed"; f.fixed = preset; }
      if (w.readOnly && !preset) f.fill = "blank";
      if (["ssn", "routing", "account", "ein"].includes(type)) f.sensitive = true;
      lastSign = type === "signature";
      pageFields.push(f);
    }
    const isLast = idx === perPage.length - 1;
    // A step ends at each page with something to fill in (the pages before it are read along with it).
    if (pageFields.length || isLast) {
      const id = `s${sections.length + 1}`;
      const title = titleOf(perPage[pending[0] - 1].texts) || `Pages ${pending[0]}${pending.length > 1 ? `–${pending[pending.length - 1]}` : ""}`;
      const text = pending.map((p) => pageText(perPage[p - 1].texts)).filter(Boolean).join("\n\n");
      sections.push({ id, title, pages: pending, ...(text ? { text } : {}) });
      for (const f of pageFields) f.section = id;
      fields.push(...pageFields);
      pending = [];
    }
  });
  return { sections, fields };
}

/** The biggest text near the top of the page. */
function titleOf(texts: TextItem[]) {
  if (!texts.length) return "";
  const top = [...texts].sort((a, b) => b.y - a.y).slice(0, 12);
  const big = top.reduce((m, t) => (t.h > m.h ? t : m), top[0]);
  return big.str.trim().slice(0, 80);
}

/** Page text as lines and paragraphs, for reading on a phone. */
function pageText(texts: TextItem[]) {
  const lines: { y: number; h: number; items: TextItem[] }[] = [];
  for (const t of [...texts].sort((a, b) => b.y - a.y || a.x - b.x)) {
    const l = lines.find((x) => Math.abs(x.y - t.y) < Math.max(3, t.h * 0.4));
    if (l) l.items.push(t); else lines.push({ y: t.y, h: t.h, items: [t] });
  }
  const out: string[] = [];
  let prev: { y: number; h: number } | null = null;
  for (const l of lines) {
    const s = l.items.sort((a, b) => a.x - b.x).map((t) => t.str).join(" ").replace(/_{3,}/g, "____").replace(/\s+/g, " ").trim();
    if (!s || /^_+$/.test(s)) continue;
    if (prev && prev.y - l.y > Math.max(prev.h, l.h) * 1.8) out.push("");
    out.push(/^[•●▪■◆]\s*/.test(s) ? `- ${s.replace(/^[•●▪■◆]\s*/, "")}` : s);
    prev = l;
  }
  return out.join("\n").trim();
}
