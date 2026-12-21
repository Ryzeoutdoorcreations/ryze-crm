import "server-only";
/**
 * Vendor bills (David, 2026-12-01): the bills Ryze gets from Moon Valley, Ewing, TurfHub and the rest, kept on the job.
 *
 *  1. Someone snaps a photo of the bill (or uploads the PDF) on the job page.
 *  2. The CRM reads it with Claude: vendor, bill number, date, every line, tax, fees and total.
 *  3. The project manager checks the numbers against the photo (and against the job's purchase order), fixes anything, and approves it.
 *  4. Approved bills are the job's real material cost in Profit per job (Reports) and the job's own profit card.
 *     Until a PO has an approved bill, the PO's own numbers stand in (amber, "not final").
 *
 * Who sees it: anyone who can see costs (canSeeCosts). Reps and field crew never do.
 */
import Anthropic from "@anthropic-ai/sdk";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { getSetting } from "./settings";
import { monthSpend } from "./ai/assistant";
import { can, canSeeCosts, type PermissionMap } from "./permissions";

export const BILL_STATUS = { reading: "Reading…", review: "Check it", approved: "Approved", failed: "Type it in" } as const;
export const BILL_STYLE: Record<string, string> = {
  reading: "bg-blue-100 text-blue-900", review: "bg-amber-100 text-amber-900", approved: "bg-green-100 text-green-900", failed: "bg-red-100 text-red-800",
};
export const BILL_MIMES = ["image/jpeg", "image/png", "image/webp", "image/gif", "application/pdf"] as const;
/** An emailed bill with no attachment is saved as the email's text. */
export const EMAIL_TEXT_MIME = "text/plain";
/** Netlify takes up to 6 MB per request; photos are shrunk in the browser first, so this mostly limits PDFs. */
export const MAX_BILL_BYTES = 5_500_000;

const r2 = (n: number) => Math.round(n * 100) / 100;
const num = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));

// ───────────── Storage ─────────────

async function store() {
  if (!process.env.NETLIFY && !process.env.NETLIFY_BLOBS_CONTEXT) return null;
  try {
    const { getStore } = await import("@netlify/blobs");
    return getStore({ name: "bills", consistency: "strong" });
  } catch (e) { console.error("bills: blobs unavailable", e); return null; }
}

/** Saves the file; returns where it went so the row can say. */
export async function saveBillFile(id: string, buf: Buffer): Promise<{ blob: boolean; data: Buffer | null }> {
  const s = await store();
  if (s) {
    try {
      await s.set(id, buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer);
      return { blob: true, data: null };
    } catch (e) { console.error("bills: blob save failed, keeping in database", e); }
  }
  return { blob: false, data: buf };
}

export async function billFile(b: { id: string; blob: boolean }): Promise<Buffer | null> {
  if (!b.blob) {
    const row = await db.vendorBill.findUnique({ where: { id: b.id }, select: { data: true } });
    return row?.data ? Buffer.from(row.data) : null;
  }
  const s = await store();
  const ab = s ? await s.get(b.id, { type: "arrayBuffer" }).catch(() => null) : null;
  return ab ? Buffer.from(ab) : null;
}

export async function deleteBillFile(b: { id: string; blob: boolean }) {
  if (!b.blob) return;
  const s = await store();
  await s?.delete(b.id).catch(() => {});
}

// ───────────── Matching ─────────────

const GENERIC = new Set(["the", "and", "inc", "llc", "co", "corp", "company", "nursery", "nurseries", "landscape", "landscaping", "products", "supply", "supplies", "materials", "of", "az", "arizona"]);
const tokens = (s: string | null | undefined) => (s ?? "").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter((w) => w.length >= 3 && !GENERIC.has(w));

/** The vendor in Settings > Vendors whose name best matches what's printed on the bill. */
export async function matchVendor(printed: string | null) {
  const want = new Set(tokens(printed));
  const squashed = (printed ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "");
  if (!want.size && !squashed) return null;
  const vendors = await db.vendor.findMany({ where: { active: true }, select: { id: true, name: true } });
  let best: { id: string; score: number } | null = null;
  for (const v of vendors) {
    const vt = tokens(v.name);
    let score = vt.filter((w) => want.has(w) || squashed.includes(w)).length;
    if (!score && squashed.includes(v.name.toLowerCase().replace(/[^a-z0-9]+/g, ""))) score = 1;
    if (score && (!best || score > best.score)) best = { id: v.id, score };
  }
  return best?.id ?? null;
}

/** The job's PO from this vendor that this bill is most likely for: one without an approved bill yet, closest in total. */
export async function matchPo(jobId: string, vendorId: string | null, total: number, billId?: string) {
  if (!vendorId) return null;
  const pos = await db.purchaseOrder.findMany({ where: { jobId, vendorId, status: { not: "cancelled" } },
    select: { id: true, lines: { select: { quantity: true, unitCost: true } }, bills: { where: { status: "approved", NOT: billId ? { id: billId } : undefined }, select: { id: true } } } });
  const open = pos.filter((p) => !p.bills.length);
  const pick = (open.length ? open : pos).map((p) => ({ id: p.id, gap: Math.abs(p.lines.reduce((a, l) => a + num(l.quantity) * num(l.unitCost), 0) - total) }))
    .sort((a, b) => a.gap - b.gap)[0];
  return pick?.id ?? null;
}

/** PO lines side by side with what the vendor billed, matched by name. */
export function compareToPo(poLines: { name: string; quantity: unknown; unit: string; unitCost: unknown }[], billLines: { description: string; quantity: unknown; unit: string | null; amount: unknown }[]) {
  const used = new Set<number>();
  const rows = poLines.map((p) => {
    const pt = new Set(tokens(p.name));
    let bestI = -1, bestScore = 0;
    billLines.forEach((b, i) => {
      if (used.has(i)) return;
      const score = tokens(b.description).filter((w) => pt.has(w)).length;
      if (score > bestScore) { bestScore = score; bestI = i; }
    });
    if (bestI >= 0) used.add(bestI);
    const b = bestI >= 0 ? billLines[bestI] : null;
    const poQty = num(p.quantity), poAmount = r2(poQty * num(p.unitCost));
    return { name: p.name, poQty, poUnit: p.unit, poAmount, billed: b ? { description: b.description, qty: num(b.quantity), unit: b.unit, amount: num(b.amount) } : null };
  });
  const extra = billLines.filter((_, i) => !used.has(i)).map((b) => ({ description: b.description, qty: num(b.quantity), unit: b.unit, amount: num(b.amount) }));
  return { rows, extra };
}

// ───────────── Reading the bill ─────────────

export const READ_MODEL = "claude-opus-5-5";
/** Dollars per million tokens for the bill reader (Anthropic list prices). */
const PRICE = { in: 4, out: 20 };

const nullable = (type: string) => ({ anyOf: [{ type }, { type: "null" }] });
const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["is_bill", "vendor_name", "bill_number", "bill_date", "po_number", "job_name", "job_address", "lines", "subtotal", "tax", "fees", "total", "unsure"],
  properties: {
    is_bill: { type: "boolean", description: "True if this is an invoice, bill, receipt or delivery ticket with prices" },
    vendor_name: { ...nullable("string"), description: "The company that sent the bill (the seller), not Ryze" },
    bill_number: { ...nullable("string"), description: "Invoice / bill / ticket number" },
    bill_date: { ...nullable("string"), description: "Invoice date as YYYY-MM-DD" },
    po_number: { ...nullable("string"), description: "The customer's PO / purchase order number printed on the bill (Ryze's PO), exactly as printed" },
    job_name: { ...nullable("string"), description: "The job, project, customer or ship-to name on the bill (not Ryze itself), e.g. 'Lopez' or 'Maria Lopez backyard'" },
    job_address: { ...nullable("string"), description: "The ship-to, delivery or job site address (not Ryze's office or the vendor's address)" },
    lines: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["description", "quantity", "unit", "unit_price", "amount"],
        properties: {
          description: { type: "string" },
          quantity: { type: "number" },
          unit: { ...nullable("string"), description: "e.g. ea, sq ft, ton, bag, pallet, roll" },
          unit_price: { type: "number" },
          amount: { type: "number", description: "Line total in dollars" },
        },
      },
    },
    subtotal: nullable("number"),
    tax: nullable("number"),
    fees: { ...nullable("number"), description: "Delivery, fuel, pallet deposit and other charges that aren't product lines, added together" },
    total: { ...nullable("number"), description: "The amount due for this bill" },
    unsure: { type: "string", description: "Anything hard to read or that doesn't add up, in one short plain sentence. Empty if all clear." },
  },
} as const;

export type Read = { is_bill: boolean; vendor_name: string | null; bill_number: string | null; bill_date: string | null;
  po_number?: string | null; job_name?: string | null; job_address?: string | null;
  lines: { description: string; quantity: number; unit: string | null; unit_price: number; amount: number }[];
  subtotal: number | null; tax: number | null; fees: number | null; total: number | null; unsure: string };

const PROMPT = `This is a bill that Ryze Outdoor Creations (an Arizona landscaping, artificial turf and paver company) received from a vendor, for one customer job.
Read it exactly as printed and fill in the fields. Rules:
- The vendor is the seller at the top of the bill. Ryze is the customer, so never put Ryze as the vendor.
- One entry in lines for each product or service line, with its quantity, unit, unit price and line total as printed. Use the line total printed on the bill.
- Delivery, fuel surcharge, pallet charges and similar extra charges go in fees (added together), not in lines.
- Sales tax goes in tax. total is the full amount of this bill (what Ryze owes for it), including tax and fees.
- Credits or returns are negative amounts.
- Don't guess numbers you can't read: use null for a missing total field, and say what was unclear in unsure.
- po_number, job_name and job_address tell Ryze which customer job the bill is for: copy them as printed (PO #, job/project name, ship-to or delivery address). Ryze's own office (190 E Corporate Pl, Chandler) is never the job address.
- If it isn't a bill or receipt at all (a statement of account, an ad, a newsletter, a shipping notice with no prices), set is_bill to false and leave lines empty.`;

/** Netlify stops a function after ~26 seconds. */
const DEADLINE_MS = 23_000;

/** Reads the bill's file and fills in the bill. Leaves it in review (or failed, with a reason) for the PM. Never throws. */
export async function readBill(billId: string, userId: string | null): Promise<{ ok: boolean; message?: string }> {
  const bill = await db.vendorBill.findUnique({ where: { id: billId }, select: { id: true, jobId: true, blob: true, mime: true, status: true } });
  if (!bill) return { ok: false, message: "Bill not found." };
  const fail = async (message: string) => {
    await db.vendorBill.update({ where: { id: billId }, data: { status: "failed", readNote: message } });
    return { ok: false, message };
  };
  if (!process.env.ANTHROPIC_API_KEY) return fail("Automatic reading isn't set up (no Anthropic API key in Netlify). Type the numbers in below.");
  const budget = Number(await getSetting("ai.monthlyBudget")) || 0;
  if ((await monthSpend()) >= budget) return fail("This month's AI spending limit is used up (Settings > AI assistant), so the bill wasn't read. Type the numbers in below.");
  const file = await billFile(bill);
  if (!file) return fail("The file couldn't be found. Upload it again.");

  const b64 = file.toString("base64");
  const source: Anthropic.Beta.BetaContentBlockParam = bill.mime === "application/pdf"
    ? { type: "document", source: { type: "base64", media_type: "application/pdf", data: b64 } }
    : bill.mime === "text/plain"
    // An emailed bill with no attachment: the email itself (subject, sender and text).
    ? { type: "document", source: { type: "text", media_type: "text/plain", data: file.toString("utf8") } }
    : { type: "image", source: { type: "base64", media_type: bill.mime as "image/jpeg" | "image/png" | "image/webp" | "image/gif", data: b64 } };

  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), DEADLINE_MS);
  let msg: Anthropic.Beta.BetaMessage;
  try {
    const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, maxRetries: 1 });
    msg = await client.beta.messages.create({
      model: READ_MODEL,
      max_tokens: 16000,
      output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA as unknown as Record<string, unknown> } },
      // If the model declines on a safety check, the API retries on a fallback model in the same call.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      messages: [{ role: "user", content: [source, { type: "text", text: PROMPT }] }],
    }, { signal: abort.signal });
  } catch (e) {
    if (abort.signal.aborted) return fail("Reading took too long. Tap Read again, or type the numbers in below.");
    if (e instanceof Anthropic.AuthenticationError) return fail("The Anthropic API key isn't working (Settings > AI assistant has the steps). Type the numbers in below.");
    if (e instanceof Anthropic.RateLimitError) return fail("Too many requests right now. Tap Read again in a minute.");
    if (e instanceof Anthropic.BadRequestError && /credit|billing/i.test(e.message)) return fail("The Anthropic account is out of credit. An owner can add credit at console.anthropic.com. Type the numbers in below.");
    if (e instanceof Anthropic.BadRequestError) return fail("That file couldn't be read (it may be too big or damaged). Try a clearer photo, or type the numbers in below.");
    console.error("bill read failed", e);
    return fail("Something went wrong reading it. Tap Read again, or type the numbers in below.");
  } finally {
    clearTimeout(timer);
  }

  const u = msg.usage;
  const micros = Math.ceil(u.input_tokens * PRICE.in + (u.cache_creation_input_tokens ?? 0) * PRICE.in * 1.25 + (u.cache_read_input_tokens ?? 0) * PRICE.in * 0.1 + u.output_tokens * PRICE.out);
  await db.aiUsage.create({ data: { userId, model: `bill:${msg.model}`, inputTokens: u.input_tokens, outputTokens: u.output_tokens, costMicros: micros } }).catch(() => {});

  if (msg.stop_reason === "refusal") return fail("The bill couldn't be read automatically. Type the numbers in below.");
  if (msg.stop_reason === "max_tokens") return fail("The bill was too long to read in one go. Type the numbers in below.");
  const text = msg.content.filter((c): c is Anthropic.Beta.BetaTextBlock => c.type === "text").map((c) => c.text).join("");
  let r: Read;
  try { r = JSON.parse(text) as Read; } catch { return fail("The reader's answer didn't make sense. Tap Read again, or type the numbers in below."); }
  return applyRead(billId, r, msg.model);
}

/** Saves what was read off the bill, matches the vendor, the job (emailed bills) and the PO, and leaves it for the PM to check
 * (or approves it, for an emailed bill that's a sure match: David, 2026-12-01). */
export async function applyRead(billId: string, r: Read, model: string): Promise<{ ok: boolean; message?: string }> {
  const bill = await db.vendorBill.findUnique({ where: { id: billId }, select: { jobId: true, source: true, emailSubject: true, emailFrom: true } });
  if (!bill) return { ok: false, message: "Bill not found." };
  if (!r.is_bill) {
    // An email that isn't a bill (newsletter, statement, shipping notice) just goes away.
    if (bill.source === "email") { await db.vendorBill.delete({ where: { id: billId } }).catch(() => {}); return { ok: false, message: "Not a bill." }; }
    const message = "This doesn't look like a bill or receipt. Check the photo, or type the numbers in below.";
    await db.vendorBill.update({ where: { id: billId }, data: { status: "failed", readNote: message } });
    return { ok: false, message };
  }
  const lines = (r.lines ?? []).filter((l) => l.description?.trim()).slice(0, 200);
  const lineSum = r2(lines.reduce((a, l) => a + (Number(l.amount) || 0), 0));
  const total = r.total ?? r2((r.subtotal ?? lineSum) + (r.tax ?? 0) + (r.fees ?? 0));
  const notes = [r.unsure?.trim()].filter(Boolean) as string[];
  const addsUp = !(r.subtotal !== null && Math.abs(r.subtotal - lineSum) > 1) && r.total !== null
    && (r.subtotal === null || Math.abs(r.subtotal + (r.tax ?? 0) + (r.fees ?? 0) - r.total) <= 1);
  if (r.subtotal !== null && Math.abs(r.subtotal - lineSum) > 1) notes.push(`The lines add up to $${lineSum.toFixed(2)} but the subtotal says $${r.subtotal.toFixed(2)}.`);
  if (r.total === null) notes.push("No total was found, so it was added up from the lines.");
  const date = r.bill_date && /^\d{4}-\d{2}-\d{2}$/.test(r.bill_date) ? new Date(`${r.bill_date}T12:00:00-07:00`) : null;
  const vendorId = await matchVendor(r.vendor_name);

  let jobId = bill.jobId, purchaseOrderId: string | null = null, matchNote: string | null = null, sure = false;
  if (!jobId) {
    const m = await matchJob({ poRef: r.po_number ?? null, jobName: r.job_name ?? null, address: r.job_address ?? null, vendorId, text: [bill.emailSubject].filter(Boolean).join(" ") });
    if (m) { jobId = m.jobId; purchaseOrderId = m.poId; matchNote = m.how; sure = m.sure; }
    else matchNote = "Couldn't tell which job this is for. Pick the job.";
  }
  if (jobId && !purchaseOrderId) purchaseOrderId = await matchPo(jobId, vendorId, total, billId);

  // David (2026-12-01): an emailed bill counts right away when it matched by PO number and the numbers add up.
  const auto = bill.source === "email" && !!jobId && sure && addsUp && !r.unsure?.trim() && lines.length > 0;

  await db.$transaction([
    db.vendorBillLine.deleteMany({ where: { billId } }),
    db.vendorBill.update({ where: { id: billId }, data: {
      status: auto ? "approved" : "review", ...(auto ? { approvedAt: new Date(), approvedById: null } : {}),
      vendorName: r.vendor_name?.slice(0, 200) ?? null, vendorId, purchaseOrderId, jobId,
      ...(bill.jobId ? {} : { matchNote }),
      poRef: r.po_number?.slice(0, 100) ?? null, jobRef: [r.job_name, r.job_address].filter(Boolean).join(" · ").slice(0, 300) || null,
      billNumber: r.bill_number?.slice(0, 100) ?? null, billDate: date && !Number.isNaN(+date) ? date : null,
      subtotal: r.subtotal, tax: r.tax, fees: r.fees, total, readNote: notes.join(" ") || null, readModel: model, readAt: new Date(),
      lines: { create: lines.map((l, i) => ({ description: l.description.slice(0, 500), quantity: Number(l.quantity) || 0, unit: l.unit?.slice(0, 30) ?? null,
        unitPrice: Number(l.unit_price) || 0, amount: Number(l.amount) || 0, order: i })) },
    } }),
  ]);
  return { ok: true };
}

// ───────────── Which job an emailed bill is for ─────────────

/** Jobs a bill can still be for: made in RyzeOS, not cancelled, and not finished more than 4 months ago (bills often come after the install). */
const openJob = (): Prisma.JobWhereInput => ({ jobberId: null, NOT: { stage: { is: { key: "cancelled" } } },
  OR: [{ completedAt: null }, { completedAt: { gte: new Date(Date.now() - 120 * 86_400_000) } }] });
const streetKey = (s: string | null | undefined) => {
  const m = (s ?? "").toLowerCase().match(/(\d{2,6})\s+(?:(?:n|s|e|w|north|south|east|west)\.?\s+)?([a-z0-9]+)/);
  return m ? `${m[1]} ${m[2]}` : null;
};

/**
 * Best guess at the job, strongest clue first:
 *  1. Ryze's PO number on the bill (or in the email subject): a sure match.
 *  2. The job site / ship-to address: house number + street name of an open job's property.
 *  3. The customer's name on the bill, when exactly one open job has it.
 *  4. Only one open job has an unbilled PO from this vendor.
 * Only 1 counts as sure (approved without the PM, David 2026-12-01); 2 to 4 wait for the PM to check.
 */
export async function matchJob(c: { poRef: string | null; jobName: string | null; address: string | null; vendorId: string | null; text?: string }) {
  const poNums = [...new Set([c.poRef, c.text].flatMap((t) => [...(t ?? "").matchAll(/\bP\.?\s?O\.?\s*(?:#|no\.?|number)?\s*:?\s*#?\s*(\d{1,7})\b/gi)].map((m) => Number(m[1]))))]
    .filter((n) => n > 0);
  if (c.poRef && /^\s*#?\d{1,7}\s*$/.test(c.poRef)) poNums.unshift(Number(c.poRef.replace(/\D/g, "")));
  for (const n of poNums) {
    const po = await db.purchaseOrder.findUnique({ where: { number: n }, select: { id: true, jobId: true, vendorId: true } });
    if (po && (!c.vendorId || !po.vendorId || po.vendorId === c.vendorId)) return { jobId: po.jobId, poId: po.id, how: `Matched by PO #${n} on the bill`, sure: !!c.vendorId && po.vendorId === c.vendorId };
  }
  const key = streetKey(c.address);
  if (key) {
    const [num] = key.split(" ");
    const jobs = await db.job.findMany({ where: { ...openJob(), property: { street1: { contains: num } } }, select: { id: true, property: { select: { street1: true } } }, take: 50 });
    const hit = jobs.filter((j) => streetKey(j.property?.street1) === key);
    if (hit.length === 1) return { jobId: hit[0].id, poId: null, how: `Matched by the job address (${c.address})`, sure: false };
  }
  const name = tokens(c.jobName).filter((w) => !/^(job|project|backyard|front|yard|turf|pavers?|residence|home)$/.test(w));
  if (name.length) {
    const jobs = await db.job.findMany({ where: { AND: [openJob(), { OR: name.map((w) => ({ customer: { displayName: { contains: w, mode: "insensitive" as const } } })) }] },
      select: { id: true, customer: { select: { displayName: true } } }, take: 50 });
    const scored = jobs.map((j) => ({ id: j.id, score: name.filter((w) => j.customer.displayName.toLowerCase().includes(w)).length })).sort((a, b) => b.score - a.score);
    if (scored.length && (scored.length === 1 || scored[0].score > scored[1].score)) return { jobId: scored[0].id, poId: null, how: `Matched by the customer name on the bill (${c.jobName})`, sure: false };
  }
  if (c.vendorId) {
    const pos = await db.purchaseOrder.findMany({ where: { vendorId: c.vendorId, status: { in: ["sent", "received", "will_call", "issue"] }, job: openJob(), bills: { none: { status: "approved" } } }, select: { id: true, jobId: true } });
    const jobs = [...new Set(pos.map((p) => p.jobId))];
    if (jobs.length === 1) return { jobId: jobs[0], poId: pos.length === 1 ? pos[0].id : null, how: "Only open job with an unbilled PO from this vendor", sure: false };
  }
  return null;
}

// ───────────── Job cost ─────────────

/**
 * Materials for profit: each PO counts at its approved bill(s) once there is one, otherwise at the PO's own numbers (estimate).
 * Approved bills that aren't for a PO (dump fees, a run to the store) are added on top.
 */
export async function jobMaterials(jobIds: string[]) {
  const [pos, bills] = await Promise.all([
    db.purchaseOrder.findMany({ where: { jobId: { in: jobIds }, status: { not: "cancelled" } }, select: { id: true, jobId: true, lines: { select: { quantity: true, unitCost: true } } } }),
    db.vendorBill.findMany({ where: { jobId: { in: jobIds }, status: { not: "failed" } }, select: { id: true, jobId: true, status: true, total: true, purchaseOrderId: true } }),
  ]);
  const out = new Map<string, { materials: number; poCount: number; billed: number; billCount: number; estimatedPos: number; zeroCostPos: number; waiting: number }>();
  for (const id of jobIds) {
    const myPos = pos.filter((p) => p.jobId === id);
    const approved = bills.filter((b) => b.jobId === id && b.status === "approved");
    const livePo = new Set(myPos.map((p) => p.id));
    let materials = 0, estimatedPos = 0, zeroCostPos = 0;
    for (const p of myPos) {
      const pb = approved.filter((b) => b.purchaseOrderId === p.id);
      if (pb.length) materials += pb.reduce((a, b) => a + num(b.total), 0);
      else {
        estimatedPos++;
        const t = p.lines.reduce((a, l) => a + num(l.quantity) * num(l.unitCost), 0);
        if (p.lines.some((l) => num(l.unitCost) === 0)) zeroCostPos++;
        materials += t;
      }
    }
    const loose = approved.filter((b) => !b.purchaseOrderId || !livePo.has(b.purchaseOrderId));
    materials += loose.reduce((a, b) => a + num(b.total), 0);
    out.set(id, { materials: r2(materials), poCount: myPos.length, billed: r2(approved.reduce((a, b) => a + num(b.total), 0)), billCount: approved.length, estimatedPos, zeroCostPos,
      waiting: bills.filter((b) => b.jobId === id && b.status !== "approved").length });
  }
  return out;
}

// ───────────── Who can do what ─────────────

/** Bills show costs, so only people who can see costs (never reps or field crew), on screens with production access. */
export const canSeeBills = (p: PermissionMap) => canSeeCosts(p) && can(p, "production");
/** Upload, fix and approve: the project manager, office, owners. */
export const canManageBills = (p: PermissionMap) => canSeeBills(p) && (can(p, "purchasing", "edit") || can(p, "production", "edit"));
/** Change the job page's Profit card (dealer fee, other expenses): sees the profit report and costs, and runs bills or commissions. */
export const canEditProfit = (p: PermissionMap) => can(p, "reports_profit") && canSeeCosts(p) && (canManageBills(p) || can(p, "commissions", "edit"));
