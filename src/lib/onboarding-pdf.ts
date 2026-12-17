/**
 * The signed copy of someone's onboarding paperwork: the packet's original PDF with every answer and signature
 * drawn where it belongs, the fillable boxes removed (so nothing can be changed afterwards), and a signing
 * certificate page at the end (who, when, from where, and fingerprints of the files).
 */
import "server-only";
import { PDFDocument, PDFName, PDFArray, PDFDict, StandardFonts, rgb, type PDFFont, type PDFImage } from "pdf-lib";
import { isFile, isSign, okFile, targetText, type Answers, type Layout } from "./onboarding-layout";

const clean = (s: string) => s.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, "-").replace(/[^\x20-\x7E]/g, "");
const stamp = (d: Date) => d.toLocaleString("en-US", { timeZone: "America/Phoenix", dateStyle: "medium", timeStyle: "medium" }) + " Arizona time";

export type SignedInfo = {
  packetName: string;
  signer: { name: string; email: string; id: string };
  consentAt: Date;
  completedAt: Date;
  signedFields: Record<string, string>;
  ip: string | null;
  userAgent: string | null;
  originalSha256: string;
};

export async function buildSignedPdf(original: Uint8Array, layout: Layout, values: Answers, signature: string | null, info: SignedInfo) {
  const pdf = await PDFDocument.load(original, { updateMetadata: false, ignoreEncryption: true });
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(0.05, 0.1, 0.35);
  const pages = pdf.getPages();
  let sigImg: PDFImage | null = null;
  if (signature?.startsWith("data:image/png;base64,")) sigImg = await pdf.embedPng(Buffer.from(signature.split(",")[1], "base64"));

  for (const f of layout.fields) {
    const v = values[f.id] ?? "";
    for (const t of f.targets) {
      const page = pages[t.page - 1];
      if (!page) continue;
      const [x0, y0, x1, y1] = t.rect;
      const w = x1 - x0, h = y1 - y0;
      if (isSign(f)) {
        if (!sigImg || !info.signedFields[f.id]) continue;
        // Some forms give a signature only a thin line: let it rise above the box like ink would.
        // part "fit": stay inside the box (lines packed close together, like the Subcontractor Agreement's signature block).
        const fit = t.part === "fit";
        const boxH = fit ? h : Math.max(h, 26), boxW = fit ? w : Math.max(w, 90);
        const s = Math.min(boxW / sigImg.width, boxH / sigImg.height);
        page.drawImage(sigImg, { x: x0 + 2, y: y0 + (h < 20 && !fit ? 1 : (h - sigImg.height * s) / 2), width: sigImg.width * s, height: sigImg.height * s });
        continue;
      }
      const text = clean(targetText(f, v, t));
      if (!text) continue;
      if (text === "X" && (t.part?.startsWith("eq:") || f.type === "check")) {
        const size = Math.min(12, Math.max(7, Math.min(w, h) * 0.9));
        page.drawText("X", { x: x0 + (w - bold.widthOfTextAtSize("X", size)) / 2, y: y0 + (h - size * 0.72) / 2, size, font: bold, color: ink });
        continue;
      }
      drawFitted(page, text, font, ink, x0, y0, w, h, t.comb);
    }
  }

  // Remove the fillable boxes so the signed copy can't be edited, keeping links and other notes.
  for (const page of pages) {
    const annots = page.node.lookup(PDFName.of("Annots"));
    if (!(annots instanceof PDFArray)) continue;
    const keep = PDFArray.withContext(pdf.context);
    for (let i = 0; i < annots.size(); i++) {
      const a = annots.lookup(i);
      if (a instanceof PDFDict && a.get(PDFName.of("Subtype"))?.toString() === "/Widget") continue;
      keep.push(annots.get(i));
    }
    if (keep.size()) page.node.set(PDFName.of("Annots"), keep); else page.node.delete(PDFName.of("Annots"));
  }
  pdf.catalog.delete(PDFName.of("AcroForm"));

  // Uploads (voided check, insurance certificate): each photo gets its own page; a PDF's pages are added as they are.
  const attached: string[] = [];
  for (const f of layout.fields.filter(isFile)) {
    const v = values[f.id] ?? "";
    if (!okFile(v)) continue;
    const title = clean(f.label.replace(/\s*\((optional|photo or PDF)\)/gi, ""));
    const bytes = Buffer.from(v.split(",")[1], "base64");
    try {
      if (v.startsWith("data:application/pdf")) {
        const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
        const copied = await pdf.copyPages(src, src.getPageIndices().slice(0, 10));
        for (const pg of copied) {
          pdf.addPage(pg);
          pg.drawText(clean(`Attachment: ${title}`).slice(0, 90), { x: 18, y: 8, size: 7, font, color: rgb(0.4, 0.45, 0.55) });
        }
      } else {
        const img = v.startsWith("data:image/png") ? await pdf.embedPng(bytes) : await pdf.embedJpg(bytes);
        const pg = pdf.addPage([612, 792]);
        pg.drawText(clean(`Attachment: ${title}`).slice(0, 80), { x: 54, y: 792 - 54, size: 14, font: bold, color: rgb(0.06, 0.09, 0.16) });
        const s = Math.min((612 - 108) / img.width, (792 - 140) / img.height, 1.5);
        pg.drawImage(img, { x: (612 - img.width * s) / 2, y: 792 - 80 - img.height * s, width: img.width * s, height: img.height * s });
      }
      attached.push(title);
    } catch (e) {
      console.error("onboarding attachment failed", f.id, e);
      const pg = pdf.addPage([612, 792]);
      pg.drawText(clean(`Attachment: ${title}`).slice(0, 80), { x: 54, y: 792 - 54, size: 14, font: bold, color: rgb(0.06, 0.09, 0.16) });
      pg.drawText("This file couldn't be added. Ask them to send it to the office.", { x: 54, y: 792 - 80, size: 10, font, color: rgb(0.6, 0.1, 0.1) });
    }
  }

  // Signing certificate.
  const [W, H] = [612, 792], M = 54;
  const cert = pdf.addPage([W, H]);
  let y = H - M;
  const line = (label: string, value: string) => {
    cert.drawText(clean(label), { x: M, y, size: 9, font: bold, color: rgb(0.4, 0.45, 0.55) });
    for (const part of wrap(clean(value), font, 10, W - 2 * M - 150)) { cert.drawText(part, { x: M + 150, y, size: 10, font, color: rgb(0.06, 0.09, 0.16) }); y -= 14; }
    y -= 4;
  };
  cert.drawText("Signing certificate", { x: M, y, size: 18, font: bold, color: rgb(0.06, 0.09, 0.16) }); y -= 22;
  cert.drawText("Signed electronically in RyzeOS, Ryze Outdoor Creations' team app.", { x: M, y, size: 10, font, color: rgb(0.4, 0.45, 0.55) }); y -= 28;
  line("Document", info.packetName);
  line("Signed by", `${info.signer.name} <${info.signer.email}>`);
  line("Signed in as", `RyzeOS login ${info.signer.id} (password chosen by the signer)`);
  line("Agreed to sign electronically", stamp(info.consentAt));
  line("Finished", stamp(info.completedAt));
  line("IP address", info.ip ?? "unknown");
  line("Device", info.userAgent ?? "unknown");
  line("Original document SHA-256", info.originalSha256);
  if (attached.length) line("Attached by the signer", attached.join("; "));
  y -= 6;
  cert.drawText("Signatures", { x: M, y, size: 12, font: bold, color: rgb(0.06, 0.09, 0.16) }); y -= 18;
  for (const f of layout.fields.filter((x) => isSign(x) && info.signedFields[x.id])) {
    if (y < M + 30) break;
    const pagesOf = [...new Set(f.targets.map((t) => t.page))].join(", ");
    cert.drawText(clean(f.label.replace(/^Sign:\s*/, "")).slice(0, 90), { x: M, y, size: 10, font: bold, color: rgb(0.06, 0.09, 0.16) }); y -= 13;
    cert.drawText(clean(`Signed ${stamp(new Date(info.signedFields[f.id]))}${pagesOf ? `, page ${pagesOf}` : ""}`), { x: M + 12, y, size: 9, font, color: rgb(0.3, 0.35, 0.45) }); y -= 17;
  }
  if (sigImg && y > M + 70) {
    const s = Math.min(200 / sigImg.width, 50 / sigImg.height);
    y -= 8;
    cert.drawText("Adopted signature", { x: M, y, size: 9, font: bold, color: rgb(0.4, 0.45, 0.55) });
    cert.drawImage(sigImg, { x: M + 150, y: y - 40, width: sigImg.width * s, height: sigImg.height * s });
  }

  pdf.setTitle(`${info.packetName} - ${info.signer.name} (signed)`);
  pdf.setAuthor(info.signer.name);
  pdf.setProducer("RyzeOS");
  pdf.setModificationDate(info.completedAt);
  return pdf.save();
}

/** Text in a box: shrink to fit the box's height; if it's wider than the box (small DocHub boxes), let it run on toward the page edge, shrinking if needed. */
function drawFitted(page: ReturnType<PDFDocument["getPages"]>[number], text: string, font: PDFFont, color: ReturnType<typeof rgb>, x0: number, y0: number, w: number, h: number, comb?: number) {
  const pageW = page.getWidth();
  if (comb && comb > 1) {
    const cell = w / comb, sz = Math.max(6, Math.min(11, h * 0.65, cell * 1.1));
    [...text.toUpperCase().slice(0, comb)].forEach((c, i) => page.drawText(c, { x: x0 + i * cell + (cell - font.widthOfTextAtSize(c, sz)) / 2, y: y0 + (h - sz * 0.72) / 2, size: sz, font, color }));
    return;
  }
  let size = Math.max(6, Math.min(10, h * 0.72));
  const room = Math.max(w - 4, pageW - 24 - x0);
  while (size > 6 && font.widthOfTextAtSize(text, size) > room) size -= 0.5;
  let t = text;
  while (t.length > 1 && font.widthOfTextAtSize(t, size) > room) t = t.slice(0, -1);
  page.drawText(t, { x: x0 + 2, y: y0 + Math.max(1.5, (h - size * 0.72) / 2), size, font, color });
}

function wrap(text: string, font: PDFFont, size: number, width: number) {
  const out: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    let wd = word;
    while (font.widthOfTextAtSize(wd, size) > width) { // long hashes / user agents
      let cut = wd.length;
      while (cut > 1 && font.widthOfTextAtSize(wd.slice(0, cut), size) > width) cut--;
      if (line) { out.push(line); line = ""; }
      out.push(wd.slice(0, cut)); wd = wd.slice(cut);
    }
    const next = line ? `${line} ${wd}` : wd;
    if (font.widthOfTextAtSize(next, size) > width && line) { out.push(line); line = wd; } else line = next;
  }
  if (line) out.push(line);
  return out;
}
