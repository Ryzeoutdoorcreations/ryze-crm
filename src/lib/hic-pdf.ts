/**
 * The signed Home Improvement Contract (HIC) as a PDF, for uploading to GoodLeap when a job is financed.
 * GoodLeap needs: customer name, project address, contract price, deposit, amount financed, and the signed agreement.
 */
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { db } from "./db";
import { getSetting } from "./settings";
import type { Scope } from "./contracts";
import { PROPERTY_ORDER } from "@/lib/properties";

const usd = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });
const day = (d: Date | null | undefined) => (d ? d.toLocaleDateString("en-US", { timeZone: "America/Phoenix", month: "long", day: "numeric", year: "numeric" }) : "");
const stamp = (d: Date) => d.toLocaleString("en-US", { timeZone: "America/Phoenix", dateStyle: "medium", timeStyle: "short" }) + " (Arizona time)";
const UNIT: Record<string, string> = { EACH: "", SQFT: " sq ft", LINFT: " lin ft", HOUR: " hr" };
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

export async function hicPdf(contractId: string, opts: { logoUrl?: string } = {}) {
  const c = await db.contract.findUnique({ where: { id: contractId }, include: {
    customer: { select: { displayName: true, phone: true, email: true, properties: { select: { street1: true, street2: true, city: true, state: true, zip: true }, take: 1, orderBy: PROPERTY_ORDER } } },
    quote: { select: { property: { select: { street1: true, street2: true, city: true, state: true, zip: true } } } },
    invoices: { where: { status: { not: "void" } }, select: { payments: { select: { amount: true, method: true, receivedAt: true } } } } } });
  if (!c) return null;
  const [coAddress, coPhone, coRoc] = await Promise.all([getSetting("company.address"), getSetting("company.phone"), getSetting("company.roc")]);
  const scope = c.scope as Scope;
  const total = Number(c.total), deposit = Number(c.depositAmount);
  const financed = Math.max(0, Math.round((total - deposit) * 100) / 100);
  // Money already in toward the deposit (anything but GoodLeap's own funding).
  const paid = c.invoices.flatMap((i) => i.payments).filter((p) => p.method !== "goodleap").reduce((a, p) => a + Number(p.amount), 0);
  const prop = c.quote.property ?? c.customer.properties[0] ?? null;
  const addr = prop ? [prop.street1, prop.street2, [prop.city, [prop.state, prop.zip].filter(Boolean).join(" ")].filter(Boolean).join(", ")].filter(Boolean).join(", ") : "";

  const pdf = await PDFDocument.create();
  pdf.setTitle(`Home Improvement Contract ${c.number} - ${c.customer.displayName}`);
  pdf.setAuthor("Ryze Outdoor Creations");
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(0.06, 0.09, 0.16), grey = rgb(0.39, 0.45, 0.55), rule = rgb(0.85, 0.87, 0.9), tint = rgb(0.96, 0.95, 0.99);
  const W = 612, H = 792, M = 48, CW = W - 2 * M;
  let page: PDFPage = pdf.addPage([W, H]);
  let y = H - M;
  type O = { size?: number; f?: PDFFont; color?: ReturnType<typeof rgb> };
  const text = (s: string, x: number, yy: number, o: O = {}) => page.drawText(clean(s), { x, y: yy, size: o.size ?? 10, font: o.f ?? font, color: o.color ?? ink });
  const right = (s: string, xr: number, yy: number, o: O = {}) => text(s, xr - (o.f ?? font).widthOfTextAtSize(clean(s), o.size ?? 10), yy, o);
  const room = (h: number) => { if (y - h < M + 24) { page = pdf.addPage([W, H]); y = H - M; } };
  const heading = (s: string) => { room(40); y -= 8; text(s.toUpperCase(), M, y, { size: 9, f: bold, color: grey }); y -= 6; page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, color: rule, thickness: 1 }); y -= 16; };
  const para = (s: string, o: O = {}, indent = 0) => { for (const l of wrap(s, o.f ?? font, o.size ?? 10, CW - indent)) { room(14); text(l, M + indent, y, o); y -= (o.size ?? 10) + 3.5; } };

  // Header
  if (opts.logoUrl) {
    try { const r = await fetch(opts.logoUrl); if (r.ok) { const img = await pdf.embedPng(new Uint8Array(await r.arrayBuffer())); page.drawImage(img, { x: M, y: y - 52, width: 52, height: 52 }); } } catch { /* no logo is fine */ }
  }
  const hx = opts.logoUrl ? M + 64 : M;
  text("Ryze Outdoor Creations", hx, y - 16, { size: 16, f: bold });
  [coAddress, [coPhone, coRoc && `ROC #${coRoc.replace(/^#/, "")}`].filter(Boolean).join("   ")].filter(Boolean).forEach((l, i) => text(l, hx, y - 31 - i * 12, { size: 9, color: grey }));
  right("HOME IMPROVEMENT CONTRACT", W - M, y - 16, { size: 12, f: bold });
  right(`Contract #${c.number}`, W - M, y - 31, { size: 9, color: grey });
  right(c.signedAt ? `Signed ${day(c.signedAt)}` : "NOT SIGNED YET", W - M, y - 43, { size: 9, f: c.signedAt ? font : bold, color: c.signedAt ? grey : rgb(0.75, 0.1, 0.1) });
  y -= 72;

  // Customer / project
  heading("Customer and project");
  const half = CW / 2;
  const left: [string, string][] = [["Customer", c.customer.displayName], ["Phone", c.customer.phone ?? ""], ["Email", c.customer.email ?? ""]];
  const rightCol: [string, string][] = [["Project address", addr || "Not on file"], ["Project", c.title], ["Install date", c.installAt ? day(c.installAt) : "To be scheduled"]];
  const top = y;
  let yl = top, yr = top;
  for (const [k, v] of left) { if (!v) continue; text(k, M, yl, { size: 8, color: grey }); yl -= 11; for (const l of wrap(v, bold, 10, half - 16)) { text(l, M, yl, { f: bold }); yl -= 13; } yl -= 4; }
  for (const [k, v] of rightCol) { text(k, M + half, yr, { size: 8, color: grey }); yr -= 11; for (const l of wrap(v, bold, 10, half)) { text(l, M + half, yr, { f: bold }); yr -= 13; } yr -= 4; }
  y = Math.min(yl, yr) - 4;

  // Price, deposit, amount financed
  heading("Price and payment");
  const rows: [string, string, boolean][] = [
    ...(scope.discount > 0 ? [["Subtotal", usd(scope.subtotal), false], ["Discount", `-${usd(scope.discount)}`, false]] as [string, string, boolean][] : []),
    ["Contract price", usd(total), true],
    ["Deposit (down payment)", usd(deposit), false],
    [c.paymentMethod === "financing" ? `Amount financed through ${c.financingLender || "GoodLeap"}` : "Balance due", usd(financed), true],
  ];
  const boxH = rows.length * 18 + 34;
  room(boxH);
  page.drawRectangle({ x: M, y: y - boxH + 12, width: CW, height: boxH, color: tint });
  y -= 6;
  for (const [k, v, strong] of rows) { text(k, M + 12, y, { f: strong ? bold : font, size: strong ? 11 : 10 }); right(v, W - M - 12, y, { f: strong ? bold : font, size: strong ? 11 : 10 }); y -= 18; }
  text(`Payment method: ${c.paymentMethod === "financing" ? `Financing through ${c.financingLender || "GoodLeap"}` : "Card, check or bank transfer"}`, M + 12, y, { size: 9, color: grey });
  if (paid > 0) right(`Deposit received so far: ${usd(paid)}`, W - M - 12, y, { size: 9, color: grey });
  y -= 26;

  // Scope of work
  heading(`Scope of work${scope.option ? `: ${scope.option}` : ""}`);
  if (scope.notes) { for (const d of wrap(scope.notes.replace(/[•●▪]/g, "-"), font, 9.5, CW).slice(0, 30)) { room(13); text(d, M, y, { size: 9.5 }); y -= 13; } y -= 6; }
  for (const l of scope.items) {
    const name = wrap(l.name, bold, 10, CW - 110);
    const qty = l.qtyNote ?? `${l.quantity.toLocaleString("en-US", { maximumFractionDigits: 2 })}${UNIT[l.unit] ?? ""}`;
    room(name.length * 13 + 16);
    name.forEach((n, i) => { text(n, M, y, { f: bold }); if (i === 0) right(usd(l.total), W - M, y); y -= 13; });
    for (const d of wrap(qty, font, 9, CW - 110)) { text(d, M, y, { size: 9, color: grey }); y -= 12; }
    if (l.description) for (const d of wrap(l.description, font, 9, CW - 110).slice(0, 6)) { room(12); text(d, M, y, { size: 9, color: grey }); y -= 12; }
    y -= 5;
  }

  // Terms
  heading("Terms and conditions");
  para(c.terms, { size: 8.5 });
  y -= 8;

  // Signature
  heading("Signed agreement");
  room(120);
  if (c.signedAt && c.signature?.startsWith("data:image/png;base64,")) {
    try {
      const img = await pdf.embedPng(Buffer.from(c.signature.split(",")[1], "base64"));
      const w = Math.min(220, img.width), h = (img.height / img.width) * w;
      page.drawImage(img, { x: M, y: y - Math.min(h, 70), width: w, height: Math.min(h, 70) });
      y -= Math.min(h, 70) + 4;
    } catch { /* signature image unreadable; the typed name and timestamp still stand */ }
    page.drawLine({ start: { x: M, y }, end: { x: M + 240, y }, color: ink, thickness: 0.75 }); y -= 12;
    text(`${c.signerName ?? c.customer.displayName}, customer`, M, y, { f: bold }); y -= 13;
    text(`Signed electronically ${stamp(c.signedAt)}${c.signerIp ? `  -  IP ${c.signerIp}` : ""}`, M, y, { size: 8.5, color: grey }); y -= 12;
    text("The customer typed their name, drew their signature and agreed to the terms above.", M, y, { size: 8.5, color: grey });
  } else {
    para("This contract has not been signed yet.", { f: bold, color: rgb(0.75, 0.1, 0.1) });
  }

  const pages = pdf.getPages();
  pages.forEach((p, i) => p.drawText(clean(`Ryze Outdoor Creations - Home Improvement Contract #${c.number} - ${c.customer.displayName} - Page ${i + 1} of ${pages.length}`),
    { x: M, y: M - 20, size: 7.5, font, color: grey }));
  const safe = c.customer.displayName.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return { bytes: await pdf.save(), filename: `Ryze-HIC-${c.number}-${safe}.pdf` };
}
