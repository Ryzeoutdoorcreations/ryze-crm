/** The purchase order as a PDF file, for the PM to save, share to Mail, or for the vendor's link. */
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { db } from "./db";
import { vendorNote } from "./purchasing";

const fmtQty = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });
const day = (d: Date | null) => (d ? d.toLocaleDateString("en-US", { timeZone: "America/Phoenix", weekday: "short", month: "short", day: "numeric", year: "numeric" }) : "");
const usd = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });
// The standard PDF fonts only have basic Latin characters; swap the common others so nothing breaks.
const clean = (s: string) => s.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, "-").replace(/×/g, "x").replace(/·/g, "-").replace(/[^\x20-\x7E\n]/g, "");

function wrap(text: string, font: PDFFont, size: number, width: number) {
  const out: string[] = [];
  for (const para of clean(text).split("\n")) {
    let line = "";
    for (const word of para.split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(next, size) > width && line) { out.push(line); line = word; } else line = next;
    }
    out.push(line);
  }
  return out;
}

export async function poPdf(id: string, opts: { showCost: boolean; logoUrl?: string }) {
  const po = await db.purchaseOrder.findUnique({ where: { id }, include: { vendor: true, lines: { orderBy: { order: "asc" } }, job: { select: { number: true } } } });
  if (!po) return null;
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Ryze purchase order ${po.number}`);
  pdf.setAuthor("Ryze Outdoor Creations");
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(0.06, 0.09, 0.16), grey = rgb(0.39, 0.45, 0.55), line = rgb(0.89, 0.91, 0.94);
  const W = 612, H = 792, M = 48;
  let page: PDFPage = pdf.addPage([W, H]);
  let y = H - M;
  const text = (s: string, x: number, yy: number, o: { size?: number; f?: PDFFont; color?: ReturnType<typeof rgb> } = {}) =>
    page.drawText(clean(s), { x, y: yy, size: o.size ?? 10, font: o.f ?? font, color: o.color ?? ink });
  const right = (s: string, xr: number, yy: number, o: { size?: number; f?: PDFFont; color?: ReturnType<typeof rgb> } = {}) =>
    text(s, xr - (o.f ?? font).widthOfTextAtSize(clean(s), o.size ?? 10), yy, o);

  // Header: logo, company, PO number.
  if (opts.logoUrl) {
    try {
      const r = await fetch(opts.logoUrl);
      if (r.ok) { const img = await pdf.embedPng(new Uint8Array(await r.arrayBuffer())); page.drawImage(img, { x: M, y: y - 44, width: 44, height: 44 }); }
    } catch { /* no logo is fine */ }
  }
  text("Ryze Outdoor Creations", M + 56, y - 18, { size: 16, f: bold });
  text("Purchase order", M + 56, y - 34, { size: 10, color: grey });
  right(`PO #${po.number}`, W - M, y - 18, { size: 20, f: bold });
  right(`${po.job ? `Job #${po.job.number}  -  ` : ""}${day(po.sentAt ?? po.createdAt)}`, W - M, y - 34, { color: grey });
  y -= 70;
  page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, color: line, thickness: 1 });
  y -= 20;

  // Vendor / needed by / deliver to.
  const colW = (W - 2 * M) / 3;
  const blocks: [string, string[]][] = [
    ["VENDOR", po.vendor ? [po.vendor.name, ...[po.vendor.contactName, po.vendor.phone, po.vendor.email].filter((x): x is string => !!x)] : ["Not picked yet"]],
    ["NEEDED BY", [po.neededBy ? day(po.neededBy) : "As soon as possible"]],
    ["DELIVER TO", [po.deliverTo ?? "Ask Ryze"]],
  ];
  let lowest = y;
  blocks.forEach(([label, rows], i) => {
    const x = M + i * colW;
    let yy = y;
    text(label, x, yy, { size: 8, f: bold, color: grey }); yy -= 14;
    rows.forEach((r, j) => wrap(r, j === 0 ? bold : font, 10, colW - 12).forEach((l) => { text(l, x, yy, { f: j === 0 ? bold : font }); yy -= 13; }));
    lowest = Math.min(lowest, yy);
  });
  y = lowest - 14;

  // Items table.
  const costs = opts.showCost && po.lines.some((l) => Number(l.unitCost) > 0);
  const qtyX = M, itemX = M + 90, eachR = W - M - 80, totalR = W - M;
  const itemW = (costs ? eachR - 70 : W - M) - itemX;
  const head = () => {
    page.drawRectangle({ x: M, y: y - 6, width: W - 2 * M, height: 20, color: rgb(0.97, 0.98, 0.99) });
    text("QTY", qtyX + 4, y, { size: 8, f: bold, color: grey }); text("ITEM", itemX, y, { size: 8, f: bold, color: grey });
    if (costs) { right("EACH", eachR, y, { size: 8, f: bold, color: grey }); right("TOTAL", totalR - 4, y, { size: 8, f: bold, color: grey }); }
    y -= 24;
  };
  head();
  let total = 0;
  for (const l of po.lines) {
    const nameRows = wrap(l.name, bold, 10, itemW);
    // The vendor doesn't need Ryze's working-out ("For 452 sq ft …: 1 bag per 25 sq ft"), only notes like colors.
    const note = vendorNote(l.note);
    const noteRows = note ? wrap(note, font, 9, itemW) : [];
    const h = nameRows.length * 13 + noteRows.length * 12 + 8;
    if (y - h < M + 40) { page = pdf.addPage([W, H]); y = H - M; head(); }
    text(`${fmtQty(Number(l.quantity))} ${l.unit}`, qtyX + 4, y, { f: bold });
    let yy = y;
    nameRows.forEach((r) => { text(r, itemX, yy, { f: bold }); yy -= 13; });
    noteRows.forEach((r) => { text(r, itemX, yy, { size: 9, color: grey }); yy -= 12; });
    if (costs && Number(l.unitCost)) {
      const t = Number(l.quantity) * Number(l.unitCost); total += t;
      right(usd(Number(l.unitCost)), eachR, y); right(usd(t), totalR - 4, y);
    }
    y = yy - 6;
    page.drawLine({ start: { x: M, y: y + 4 }, end: { x: W - M, y: y + 4 }, color: line, thickness: 0.5 });
    y -= 8;
  }
  if (!po.lines.length) { text("No items yet.", itemX, y, { color: grey }); y -= 20; }
  if (costs) { right(`Estimated total  ${usd(total)}`, totalR - 4, y, { f: bold }); y -= 22; }

  if (po.notes) {
    y -= 6;
    text("NOTES", M, y, { size: 8, f: bold, color: grey }); y -= 14;
    for (const r of wrap(po.notes, font, 10, W - 2 * M)) {
      if (y < M + 30) { page = pdf.addPage([W, H]); y = H - M; }
      text(r, M, y); y -= 13;
    }
  }
  // Footer on every page.
  for (const p of pdf.getPages()) {
    p.drawText(clean("Please confirm this order and the delivery date by replying to the email it came with. Thank you!"),
      { x: M, y: M - 16, size: 8, font, color: grey });
  }
  return { bytes: await pdf.save(), filename: `Ryze-PO-${po.number}${po.vendor ? `-${po.vendor.name.replace(/[^A-Za-z0-9]+/g, "-")}` : ""}.pdf` };
}
