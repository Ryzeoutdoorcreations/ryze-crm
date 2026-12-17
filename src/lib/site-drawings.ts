/**
 * Site drawings on the server: turning a drawing into quote lines (the same quote/option/picture pattern ArcSite
 * designs use, see src/lib/arcsite.ts), and the satellite map tiles the drawing screen shows.
 */
import { pushDrawingDesigns } from "@/lib/drawing-design-store";
import "server-only";
import type { PricingUnit } from "@prisma/client";
import { db } from "./db";
import { audit } from "./audit";
import { getSetting } from "./settings";
import { salesStage } from "./sales-flow";
import { optionTotals, applyDiscount } from "./quote-math";
import { withAlternatives } from "./arcsite";
import { opsFor } from "./ops-logistics";
import { applyTownPricing } from "./out-of-town";
import { ensureBbqDelivery } from "./bbq-delivery";
import { applyRaise } from "./price-raise";
import { cleanDrawing, cleanFills, DEFAULT_FILLS, type DrawFill, cleanLook, measureAll, itemQty, fringeSqFt, perOf, finishQty, rollSpec, ownInstall, overOf, palletOf, withOverage, isInstallFor, bestInstallFor, categoryForProduct, isTurfItem, isTurfInstall, turfLinePrice, turfRolls, categoryOf, isReference, blockOf, wallBlocks, blocksBought, blockLinePrice, blockNote, isWallInstall, wallColor, isCmuWall, stoneGroups, stoneNote, STONE_LINE_NAME, capGroups, capLineName, fillAmount, fillNote, OPS_ITEM, OPS_FALLBACK, type LineLook, type DrawingData, type DrawSymbol, type ShapeItem } from "./site-drawing";
import { symbolOf } from "@/components/site-drawing/geometry";
import { PROPERTY_ORDER } from "@/lib/properties";

export type QuoteLineDraft = { productId: string | null; name: string; description: string | null; quantity: number; unit: PricingUnit; unitPrice: number; unitCost: number;
  order: number; section: string | null; choiceGroup: string | null; qtyNote?: string | null; turfRolls?: number[] };

/** The drawing's quote lines: one per price book item, its quantity summed over every shape that uses it. */
export async function drawingLines(raw: unknown, ops?: { id: string; name: string; description: string | null; unit: "EACH" | "SQFT" | "LINFT" | "HOUR"; price: unknown; materialCost: unknown; laborCost: unknown; section: string | null } | null, force = false) {
  const data = cleanDrawing(raw);
  const m = measureAll(data.shapes);
  const ids = [...new Set(data.shapes.flatMap((s) => s.items.map((it) => it.productId)))];
  const products = await db.product.findMany({ where: { id: { in: ids } } });
  const totals = new Map<string, number>(), perIds = new Map<string, ReturnType<typeof perOf>>(), rolls = new Map<string, number[]>();
  // Turf (David 2026-12-03): one line per turf item. Labor on the installed area + turf on the full 15 ft rolls bought.
  const turf = new Map<string, { installed: number; bought: number; installId: string | null }>();
  let defaultInstall: (typeof products)[number] | null | undefined;
  // Pavers and other "installed + overage" items (David 2026-12-03): labor on the installed area + product on area + overage %
  const over = new Map<string, { installed: number; pct: number; pallet: number | null; installId: string | null }>();
  let installItems: typeof products | undefined;
  // Block walls (David 2026-12-03): blocks laid from length × layers, + waste; labor per block laid; footing per ft
  const blocks = new Map<string, { ft: number; laid: number; walls: { ft: number; layers: number; heightIn: number }[]; colors: string[]; installId: string | null }>();
  let wallInstall: (typeof products)[number] | null | undefined;
  const fringe = new Map<string, { sqft: number; edge: number; widths: Set<number> }>();
  // Fill dirt (David 2026-12-15): sq ft × each area's height → cu yd → tons, for the line's note
  const fills = new Map<string, { sqft: number; cuYd: number; tons: number; depths: number[]; tonsPerYd: number }>();
  const addFill = (productId: string, sqft: number, per: ReturnType<typeof perOf>) => {
    if (!per?.fill || sqft <= 0) return;
    const f = fills.get(productId) ?? { sqft: 0, cuYd: 0, tons: 0, depths: [], tonsPerYd: per.fill.tonsPerYd }, a = fillAmount(sqft, per.fill.depthIn, per.fill.tonsPerYd);
    f.sqft += sqft; f.cuYd += a.cuYd; f.tons += a.tons; f.depths.push(per.fill.depthIn); fills.set(productId, f);
  };
  for (const s of data.shapes) {
    if (isReference(s.category)) continue;
    const blockIt = s.kind === "line" || s.kind === "area" ? s.items.find((it) => blockOf(products.find((x) => x.id === it.productId))) : undefined;
    if (blockIt) {
      const bp = products.find((x) => x.id === blockIt.productId)!, spec = blockOf(bp)!, mm = m.get(s.id)!;
      let installId = s.items.map((x) => products.find((p) => p.id === x.productId)).find((x) => isWallInstall(x))?.id ?? null;
      if (!installId && !ownInstall(bp)) {
        if (wallInstall === undefined) wallInstall = (await db.product.findMany({ where: { active: true, name: { contains: "wall", mode: "insensitive" } }, orderBy: { updatedAt: "desc" } })).find((p) => isWallInstall(p)) ?? null;
        if (wallInstall) { installId = wallInstall.id; if (!products.some((x) => x.id === wallInstall!.id)) products.push(wallInstall); }
      }
      const w = wallBlocks(s.kind === "line" ? mm.measure : mm.perimeter, s.wallH, spec);
      const b = blocks.get(bp.id) ?? { ft: 0, laid: 0, walls: [], colors: [], installId };
      b.ft += w.ft; b.laid += w.laid; b.walls.push(w); if (!isCmuWall(bp)) b.colors.push(wallColor(s.wallColor).key); blocks.set(bp.id, b); totals.set(bp.id, b.laid);
      for (const it of s.items) {
        if (it === blockIt || isWallInstall(products.find((x) => x.id === it.productId))) continue;
        const pr = products.find((x) => x.id === it.productId), per = perOf(pr, s.kind, s);
        if (per) perIds.set(it.productId, per);
        const q = itemQty(it, mm, per?.per ?? false);
        if (it.basis !== "fixed") addFill(it.productId, itemQty(it, mm), per);
        if (q > 0) totals.set(it.productId, (totals.get(it.productId) ?? 0) + q);
      }
      continue;
    }
    const turfIt = s.items.find((it) => it.basis === "measure" && isTurfItem(products.find((x) => x.id === it.productId)));
    const tr = turfIt ? turfRolls(s, rollSpec(products.find((x) => x.id === turfIt.productId)), data.shapes) : null;
    const ovIt = s.kind === "area" ? s.items.find((it) => it.basis === "measure" && overOf(products.find((x) => x.id === it.productId)) !== null) : undefined;
    const ovPr = ovIt ? products.find((x) => x.id === ovIt.productId) : undefined;
    for (const it of s.items) {
      const pr = products.find((x) => x.id === it.productId), per = perOf(pr, s.kind, s);
      // putting green fringe (David 2026-12-15): its own line, the green's edge × the fringe width
      if (it.fringe) {
        const f = fringe.get(it.productId) ?? { sqft: 0, edge: 0, widths: new Set<number>() }, mm = m.get(s.id)!;
        f.sqft += fringeSqFt(it, mm); f.edge += mm.perimeter; f.widths.add(it.factor); fringe.set(it.productId, f);
        continue;
      }
      if (ovIt && ovPr && it === ovIt) {
        // its installation item: on this shape, else the price book's (Paver installation for pavers)
        let installId = s.items.map((x) => products.find((p) => p.id === x.productId)).find((x) => isInstallFor(x, ovPr))?.id ?? null;
        if (!installId) {
          installItems ??= await db.product.findMany({ where: { active: true, unit: "SQFT", OR: [{ name: { contains: "install", mode: "insensitive" } }, { name: { contains: "labor", mode: "insensitive" } }] }, orderBy: { updatedAt: "desc" } });
          const found = bestInstallFor(installItems, ovPr);
          if (found) { installId = found.id; if (!products.some((x) => x.id === found.id)) products.push(found); }
        }
        const o = over.get(it.productId) ?? { installed: 0, pct: overOf(ovPr)!, pallet: palletOf(ovPr), installId };
        o.installed += itemQty(it, m.get(s.id)!); over.set(it.productId, o); totals.set(it.productId, o.installed);
        continue;
      }
      // the installation item on a paver area is folded into the pavers' line
      if (ovPr && isInstallFor(pr, ovPr)) continue;
      if (tr && it === turfIt) {
        const installIt = s.items.find((x) => isTurfInstall(products.find((p) => p.id === x.productId)));
        if (!installIt && defaultInstall === undefined)
          defaultInstall = (await db.product.findMany({ where: { active: true, unit: "SQFT", name: { contains: "install", mode: "insensitive" } }, orderBy: { updatedAt: "desc" } })).find((p) => isTurfInstall(p)) ?? null;
        const t = turf.get(it.productId) ?? { installed: 0, bought: 0, installId: installIt?.productId ?? defaultInstall?.id ?? null };
        t.installed += itemQty(it, m.get(s.id)!); t.bought += tr.bought; turf.set(it.productId, t);
        rolls.set(it.productId, [...(rolls.get(it.productId) ?? []), ...tr.rolls]);
        totals.set(it.productId, t.installed);
        continue;
      }
      // the installation item on a turf area is folded into the turf's line
      if (tr && isTurfInstall(pr)) continue;
      if (per) perIds.set(it.productId, per);
      const q = itemQty(it, m.get(s.id)!, per?.per ?? false);
      if (it.basis !== "fixed") addFill(it.productId, itemQty(it, m.get(s.id)!), per);
      if (q > 0) totals.set(it.productId, (totals.get(it.productId) ?? 0) + q);
    }
  }
  if (defaultInstall) products.push(defaultInstall);
  // gravel tons and other "1 per X" items round once the shapes are added up; then the price book's waste % and minimum
  for (const [id, q] of totals) if (!turf.has(id) && !over.has(id) && !blocks.has(id)) totals.set(id, finishQty(products.find((x) => x.id === id), q, perIds.get(id) ?? null));
  type Draft = QuoteLineDraft & { turfMeta?: { installed: number; bought: number; install: { price: number; cost: number } | null; note?: string } };
  const lines: Draft[] = [];
  for (const [productId, qty] of totals) {
    const p = products.find((x) => x.id === productId);
    if (!p) continue;
    const bw = blocks.get(p.id);
    if (bw) {
      const spec = blockOf(p)!, bi = bw.installId ? products.find((x) => x.id === bw.installId) : null;
      const labor = ownInstall(p) ?? (bi ? { price: Number(bi.price), cost: Number(bi.materialCost) + Number(bi.laborCost) } : null);
      const bought = blocksBought(bw.laid, spec.waste);
      const pr = blockLinePrice({ laid: bw.laid, bought, ft: bw.ft }, { price: Number(p.price), cost: Number(p.materialCost) + Number(p.laborCost) }, labor, spec);
      lines.push({ productId: p.id, name: p.name, description: p.description, quantity: bought, unit: "EACH", unitPrice: pr.unitPrice, unitCost: pr.unitCost,
        order: lines.length, section: p.section, choiceGroup: p.choiceGroup, qtyNote: blockNote({ ...bw, bought }) });
      continue;
    }
    const o = over.get(p.id), oi = o?.installId ? products.find((x) => x.id === o.installId) : null;
    if (o) {
      const bought = withOverage(o.installed, o.pct, o.pallet), noun = categoryOf(categoryForProduct(p)).label.replace(/ \(.*\)$/, "").toLowerCase();
      lines.push({ productId: p.id, name: p.name, description: p.description, quantity: Math.round(qty * 100) / 100, unit: p.unit, unitPrice: Number(p.price),
        unitCost: Number(p.materialCost) + Number(p.laborCost), order: lines.length, section: p.section, choiceGroup: p.choiceGroup,
        turfMeta: { installed: o.installed, bought, install: ownInstall(p) ?? (oi ? { price: Number(oi.price), cost: Number(oi.materialCost) + Number(oi.laborCost) } : null),
          note: `${Math.round(o.installed).toLocaleString("en-US")} sq ft installed · ${bought.toLocaleString("en-US")} sq ft of ${noun}${o.pallet ? ` (${bought / o.pallet} pallet${bought / o.pallet === 1 ? "" : "s"} of ${o.pallet} sq ft)` : ""}` } });
      continue;
    }
    const t = turf.get(p.id), inst = t?.installId ? products.find((x) => x.id === t.installId) : null, fl = fills.get(p.id);
    lines.push({ productId: p.id, name: p.name, description: p.description, quantity: Math.round(qty * 100) / 100, unit: p.unit, unitPrice: Number(p.price),
      unitCost: Number(p.materialCost) + Number(p.laborCost), order: lines.length, section: p.section, choiceGroup: p.choiceGroup,
      ...(fl ? { qtyNote: fillNote(fl, Math.round(qty * 100) / 100) } : {}),
      ...(t ? { turfRolls: rolls.get(p.id), turfMeta: { installed: t.installed, bought: t.bought, install: ownInstall(p) ?? (inst ? { price: Number(inst.price), cost: Number(inst.materialCost) + Number(inst.laborCost) } : null) } } : {}) });
  }
  // Stacked stone on masonry walls (David 2026-12-15): its own line per colour, per sq ft of facing
  for (const g of stoneGroups(data.shapes, (id) => products.find((x) => x.id === id), m))
    lines.push({ productId: null, name: `${STONE_LINE_NAME} (${g.color})`, description: "Stacked stone veneer on the block wall", quantity: g.sqft, unit: "SQFT", unitPrice: g.price, unitCost: g.cost,
      order: lines.length, section: g.section, choiceGroup: null, qtyNote: `${g.sqft.toLocaleString("en-US")} sq ft · ${stoneNote(g.walls)}` });
  // Travertine caps on masonry walls (David 2026-12-15): 12" x 12", one per foot of wall
  for (const g of capGroups(data.shapes, (id) => products.find((x) => x.id === id), m))
    lines.push({ productId: null, name: capLineName(g.color), description: `12" x 12" ${g.color} travertine caps on top of the block wall`, quantity: g.caps, unit: "LINFT", unitPrice: g.price, unitCost: g.cost,
      order: lines.length, section: g.section, choiceGroup: null, qtyNote: `${g.caps.toLocaleString("en-US")} ft of wall · ${g.caps.toLocaleString("en-US")} caps (12" x 12")` });
  for (const [productId, f] of fringe) {
    const p = products.find((x) => x.id === productId);
    if (!p || f.sqft <= 0) continue;
    const w = f.widths.size === 1 ? [...f.widths][0] : null;
    lines.push({ productId: p.id, name: `${p.name} - putting green fringe`, description: p.description, quantity: f.sqft, unit: p.unit, unitPrice: Number(p.price),
      unitCost: Number(p.materialCost) + Number(p.laborCost), order: lines.length, section: p.section, choiceGroup: null,
      qtyNote: `${Math.round(f.edge).toLocaleString("en-US")} ft of putting green edge${w ? ` × ${w} ft wide` : ""}` });
  }
  // Operations & Logistics goes on every drawing quote, once
  // `force`: the drawing only has 3D builder designs (their lines come from the builder), but still carries Operations & Logistics
  if ((lines.length || force) && !lines.some((l) => OPS_ITEM.test(l.name))) {
    // the standard or the outskirts one, by how far the client is from the office (ops-logistics.ts)
    if (ops === undefined) ops = (await db.product.findMany({ where: { active: true, name: { contains: "logistics", mode: "insensitive" } }, orderBy: { updatedAt: "desc" } })).find((p) => OPS_ITEM.test(p.name));
    lines.push(ops
      ? { productId: ops.id, name: ops.name, description: ops.description, quantity: 1, unit: ops.unit, unitPrice: Number(ops.price), unitCost: Number(ops.materialCost) + Number(ops.laborCost), order: lines.length, section: ops.section, choiceGroup: null }
      : { productId: null, name: OPS_FALLBACK.name, description: OPS_FALLBACK.description, quantity: 1, unit: "EACH", unitPrice: OPS_FALLBACK.price, unitCost: 0, order: lines.length, section: null, choiceGroup: null });
  }
  // Turf lines (and the other turf types offered as choices) get their two-rate price once the alternatives are in
  const out = (await withAlternatives(lines as Parameters<typeof withAlternatives>[0])) as Draft[];
  // e.g. "400 sq ft installed · 600 sq ft of turf" (David's example: a 20 × 20 area takes two 15' × 20' rolls)
  return out.map(({ turfMeta, ...l }) => (turfMeta ? { ...l, ...turfLinePrice(turfMeta.installed, turfMeta.bought, { price: l.unitPrice, cost: l.unitCost }, turfMeta.install),
    qtyNote: turfMeta.note ?? `${Math.round(turfMeta.installed).toLocaleString("en-US")} sq ft installed · ${Math.round(turfMeta.bought).toLocaleString("en-US")} sq ft of turf` } : l)) as QuoteLineDraft[];
}

/** Shapes with no price book item yet, so the rep is told before the quote is made. */
export function shapesWithoutItems(raw: unknown) {
  return cleanDrawing(raw).shapes.filter((s) => !s.items.length && !s.design && !isReference(s.category)).map((s) => s.label || categoryOf(s.category).label);
}

/**
 * Fills in a quote from the drawing. `target`:
 *  - "auto": the quote this drawing filled in before, while it's still a draft; otherwise a new quote
 *  - "new": always a new quote
 *  - a quote id: that draft quote, as its own option (or the option it filled in before)
 * Returns the quote and option ids.
 */
export async function quoteFromDrawing(drawingId: string, userId: string, target: string, image: { mime: string; data: Buffer } | null) {
  const d = await db.siteDrawing.findUniqueOrThrow({ where: { id: drawingId }, include: { customer: { include: { properties: { orderBy: PROPERTY_ORDER } } } } });
  const ops = await drawingOps(d);
  const lines = await drawingLines(d.data, ops.product, cleanDrawing(d.data).shapes.some((s) => s.design));
  if (!lines.length) throw new Error("Nothing to quote yet. Tap a shape and add price book items to it first.");

  const prior = d.optionId ? await db.quoteOption.findUnique({ where: { id: d.optionId }, include: { quote: { select: { id: true, status: true, customerId: true } } } }) : null;
  let quoteId: string | null = null, optionId: string | null = null;
  if (target === "auto" && prior?.quote.status === "draft") { quoteId = prior.quote.id; optionId = prior.id; }
  else if (target !== "auto" && target !== "new") {
    const q = await db.quote.findFirst({ where: { id: target, customerId: d.customerId, status: "draft" }, select: { id: true } });
    if (!q) throw new Error("That quote can't be changed any more (it was already sent). Pick New quote instead.");
    quoteId = q.id;
    optionId = prior?.quote.id === q.id ? prior.id : null;
  }

  if (!quoteId) {
    // A new quote on the customer's open deal (or a new deal at Appointment Ran), the same as "Create quote".
    let opp = d.opportunityId ? await db.opportunity.findFirst({ where: { id: d.opportunityId, stage: { isWon: false, isLost: false } } }) : null;
    opp ??= await db.opportunity.findFirst({ where: { customerId: d.customerId, stage: { isWon: false, isLost: false } }, orderBy: { updatedAt: "desc" } });
    const propertyId = d.propertyId ?? d.customer.properties[0]?.id ?? null;
    const title = `${d.customer.displayName} project`;
    if (!opp) {
      const stage = await salesStage("appt_ran");
      opp = await db.opportunity.create({ data: { title, customerId: d.customerId, propertyId, stageId: stage.id, ownerId: userId, leadSourceId: d.customer.leadSourceId } });
      await db.activity.create({ data: { type: "stage_change", body: `New deal at ${stage.name} (site drawing quoted)`, customerId: d.customerId, opportunityId: opp.id, userId } });
    }
    const expiryDays = await getSetting("quotes.expiryDays");
    for (let attempt = 0; !quoteId; attempt++) {
      const last = await db.quote.aggregate({ _max: { number: true } });
      try {
        const q = await db.quote.create({ data: { number: (last._max.number ?? 0) + 1 + attempt, title, status: "draft", customerId: d.customerId, propertyId: propertyId ?? opp.propertyId,
          opportunityId: opp.id, createdById: userId, expiresAt: new Date(Date.now() + expiryDays * 86_400_000) } });
        quoteId = q.id;
        await audit(userId, "quote", q.id, "create_from_drawing", { drawingId });
        await import("./leads").then((m) => m.markRanFromQuote(q, userId));
        await db.activity.create({ data: { type: "note", body: `Quote #${q.number} created from the site drawing "${d.name}"`, customerId: d.customerId, opportunityId: opp.id, userId } });
      } catch (e) { if (attempt > 4) throw e; }
    }
  }
  if (!optionId) {
    const count = await db.quoteOption.count({ where: { quoteId } });
    optionId = (await db.quoteOption.create({ data: { quoteId, name: d.name, order: count } })).id;
  }
  await db.$transaction([
    // lines from the 3D pergola / BBQ builders stay (they're rebuilt from the design, not the drawing)
    db.quoteLineItem.deleteMany({ where: { optionId, designKey: null } }),
    db.quoteOption.update({ where: { id: optionId }, data: { name: d.name } }),
    db.quoteLineItem.createMany({ data: lines.map((l) => ({ ...l, optionId: optionId! })) }),
    db.siteDrawing.update({ where: { id: d.id }, data: { quoteId, optionId, updatedById: userId, ...(image ? { imageMime: image.mime, imageData: image.data } : {}) } }),
  ]);
  if (image) await db.$transaction([
    db.quoteImage.deleteMany({ where: { quoteId, source: `sitemap:${d.id}` } }),
    db.quoteImage.create({ data: { quoteId, optionId, source: `sitemap:${d.id}`, mime: image.mime, data: image.data } }),
  ]);
  // designs built with the drawing's Pergola / Outdoor kitchen / Fire pit tools before it had a quote
  await pushDrawingDesigns(d.id, quoteId, optionId);
  const { q, total } = await finishDrawingQuote(quoteId, ops.far);
  await audit(userId, "site_drawing", d.id, "quote", { quoteId, optionId, lines: lines.length, total });
  return { quoteId, optionId, number: q.number };
}

type DrawingWithCustomer = { data: unknown; propertyId: string | null; customer: { billingStreet1: string | null; billingCity: string | null; billingState: string | null; billingZip: string | null;
  properties: { id: string; street1: string | null; city: string | null; state: string | null; zip: string | null }[] } };

/** Which Operations & Logistics item: by the client's distance from the office (David 2026-12-03) */
async function drawingOps(d: DrawingWithCustomer) {
  const prop = d.customer.properties.find((x) => x.id === d.propertyId) ?? d.customer.properties[0];
  const addr = prop?.street1 ? { street: prop.street1, city: prop.city, state: prop.state, zip: prop.zip } : { street: d.customer.billingStreet1, city: d.customer.billingCity, state: d.customer.billingState, zip: d.customer.billingZip };
  return opsFor(addr, cleanDrawing(d.data).center);
}

/** After the drawing's lines change on a quote: out-of-town pricing, BBQ delivery, price raise, then the quote and deal totals. */
async function finishDrawingQuote(quoteId: string, far: boolean) {
  // out-of-town jobs: every price book line goes up (David 2026-12-09). The quote's own choice wins once a rep set it.
  const saved = (await db.quote.findUniqueOrThrow({ where: { id: quoteId }, select: { outOfTown: true } })).outOfTown;
  await applyTownPricing(quoteId, saved ?? far);
  // BBQ island delivery fee once per option with an island (David 2026-12-09)
  await ensureBbqDelivery(quoteId).catch((e) => console.error("bbq delivery line", e));
  // the rep's price raise covers the drawing's lines too (src/lib/price-raise.ts)
  await applyRaise(quoteId);
  const q = await db.quote.findUniqueOrThrow({ where: { id: quoteId }, include: { options: { include: { lineItems: true } } } });
  const best = Math.max(0, ...q.options.map((o) => optionTotals(o.lineItems).price));
  const { total } = applyDiscount(best, Number(q.discount));
  await db.quote.update({ where: { id: q.id }, data: { total } });
  if (q.opportunityId) await db.opportunity.update({ where: { id: q.opportunityId }, data: { value: total } });
  return { q, total };
}

const lineKey = (l: { productId: string | null; name: string }) => `${l.productId ?? ""}|${l.name}`;
const lineSig = (ls: QuoteLineDraft[]) => JSON.stringify(ls.map((l) => [lineKey(l), l.quantity, l.unitPrice, l.unitCost, l.qtyNote ?? null, l.turfRolls ?? [], l.choiceGroup]));

/**
 * Keeps the drawing's quote in step while the drawing is edited (David 2026-12-16: a paver border taken off the drawing
 * stayed on the quote at the same price). Runs on every drawing save, but only does anything when the drawing already
 * filled in a quote option that is still a draft and the drawing's quote lines actually changed (panning or renaming
 * leaves the quote alone). The lines the drawing made before are swapped for the new ones; lines the rep added by
 * hand on the quote, and the 3D builders' lines, stay. Returns the quote number when it changed.
 */
export async function syncDrawingQuote(drawingId: string, before: unknown, userId: string): Promise<number | null> {
  const d = await db.siteDrawing.findUnique({ where: { id: drawingId }, include: { customer: { include: { properties: { orderBy: PROPERTY_ORDER } } } } });
  if (!d?.quoteId || !d.optionId) return null;
  const opt = await db.quoteOption.findUnique({ where: { id: d.optionId }, select: { id: true, quote: { select: { id: true, number: true, status: true } } } });
  if (!opt || opt.quote.id !== d.quoteId || opt.quote.status !== "draft") return null;
  const designedNow = cleanDrawing(d.data).shapes.some((s) => s.design), designedBefore = cleanDrawing(before).shapes.some((s) => s.design);
  // cheap check first (no address lookup): did the drawing's lines change at all?
  const was = await drawingLines(before, null, designedBefore);
  if (lineSig(await drawingLines(d.data, null, designedNow)) === lineSig(was)) return null;
  const ops = await drawingOps(d);
  const now = await drawingLines(d.data, ops.product, designedNow);
  // the drawing's own lines: what it made last time and what it makes now (so a line never ends up on the quote twice)
  const ours = new Set([...was, ...now].map(lineKey)), opsBefore = was.some((l) => OPS_ITEM.test(l.name));
  const have = await db.quoteLineItem.findMany({ where: { optionId: opt.id, designKey: null }, select: { id: true, productId: true, name: true, order: true } });
  const gone = have.filter((l) => ours.has(lineKey(l)) || (opsBefore && OPS_ITEM.test(l.name)));
  const kept = have.filter((l) => !gone.includes(l));
  // hand-added lines keep their place after the drawing's lines
  await db.$transaction([
    db.quoteLineItem.deleteMany({ where: { id: { in: gone.map((l) => l.id) } } }),
    db.quoteLineItem.createMany({ data: now.map((l) => ({ ...l, optionId: opt.id })) }),
    ...kept.sort((a, b) => a.order - b.order).map((l, i) => db.quoteLineItem.update({ where: { id: l.id }, data: { order: now.length + i } })),
    db.siteDrawing.update({ where: { id: d.id }, data: { updatedById: userId } }),
  ]);
  const { total } = await finishDrawingQuote(opt.quote.id, ops.far);
  await audit(userId, "site_drawing", d.id, "quote_sync", { quoteId: opt.quote.id, optionId: opt.id, lines: now.length, total });
  return opt.quote.number;
}

/** The new drawing picture on its quote (sent by the drawing screen after the quote lines followed an edit). */
export async function storeDrawingPicture(drawingId: string, image: { mime: string; data: Buffer }) {
  const d = await db.siteDrawing.findUnique({ where: { id: drawingId }, select: { id: true, quoteId: true, optionId: true } });
  if (!d?.quoteId) return false;
  const q = await db.quote.findUnique({ where: { id: d.quoteId }, select: { status: true } });
  if (q?.status !== "draft") return false;
  await db.$transaction([
    db.siteDrawing.update({ where: { id: d.id }, data: { imageMime: image.mime, imageData: image.data } }),
    db.quoteImage.deleteMany({ where: { quoteId: d.quoteId, source: `sitemap:${d.id}` } }),
    db.quoteImage.create({ data: { quoteId: d.quoteId, optionId: d.optionId, source: `sitemap:${d.id}`, mime: image.mime, data: image.data } }),
  ]);
  return true;
}

/** Default price book items per shape type ("Save as the default for Turf"), Setting drawings.kits. */
export async function drawingKits(): Promise<Record<string, ShapeItem[]>> {
  try { const v = JSON.parse(String(await getSetting("drawings.kits")) || "{}"); return v && typeof v === "object" ? v : {}; } catch { return {}; }
}

/** Sections of the design tool's product list, in order (made with "Add a section"; items' own sections follow). */
export async function drawingSections(): Promise<string[]> {
  try {
    const v = JSON.parse(String(await getSetting("drawings.sections")) || "[]");
    return Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string" && !!x.trim()).map((x) => x.trim().slice(0, 60)))].slice(0, 100) : [];
  } catch { return []; }
}
/** Orders section names: the saved order first, then the rest A to Z, "Other" last. */
export function orderSections(names: string[], saved: string[]) {
  const rank = (n: string) => (saved.includes(n) ? saved.indexOf(n) : n === "Other" ? 1e6 : 1e5);
  return [...new Set(names)].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
}

/** Fill colours & textures the Fill tool offers (Settings › Drawing shapes); the built-in set until someone changes it. */
export async function drawingFills(): Promise<DrawFill[]> {
  const raw = String(await getSetting("drawings.fills") || "");
  if (!raw) return DEFAULT_FILLS;
  try { return cleanFills(JSON.parse(raw)); } catch { return DEFAULT_FILLS; }
}

/** Line looks per price book item: new lines drawn with that item start in that colour and dash. */
export async function drawingLineLooks(): Promise<Record<string, LineLook>> {
  try {
    const v = JSON.parse(String(await getSetting("drawings.lineLooks")) || "{}");
    const out: Record<string, LineLook> = {};
    if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) { const l = cleanLook(x); if (l) out[k] = l; }
    return out;
  } catch { return {}; }
}

// ───────────── Custom drawing shapes (Settings › Drawing shapes) ─────────────
/** A custom shape: drawn on the grid like a site drawing, then attached to price book items so they show as that shape. */
export type StoredSymbol = { id: string; name: string; data: DrawingData; productIds: string[]; updatedAt: number;
  /** Shapes library (David 2026-12-10): the group it's listed under (blank = "Ryze shapes"), left out of the library, or placed as
   *  loose outlines the rep fills (a standard patio layout) instead of one piece */
  group?: string | null; hideInLibrary?: boolean; asOutlines?: boolean };

export async function drawingSymbols(): Promise<StoredSymbol[]> {
  try {
    const v = JSON.parse(String(await getSetting("drawings.symbols")) || "[]");
    return Array.isArray(v) ? v.filter((x) => x && typeof x.id === "string").map((x) => ({ id: x.id, name: String(x.name ?? "Shape").slice(0, 80), data: cleanDrawing(x.data),
      productIds: Array.isArray(x.productIds) ? x.productIds.filter((p: unknown) => typeof p === "string") : [], updatedAt: Number(x.updatedAt) || 0,
      ...(typeof x.group === "string" && x.group.trim() ? { group: x.group.trim().slice(0, 40) } : {}), ...(x.hideInLibrary === true ? { hideInLibrary: true } : {}),
      ...(x.asOutlines === true ? { asOutlines: true } : {}) })) : [];
  } catch { return []; }
}

/** The shapes ready to draw (in feet around their middle), and which product uses which shape. */
export async function symbolsForDrawing(): Promise<{ symbols: DrawSymbol[]; byProduct: Map<string, string> }> {
  const list = await drawingSymbols(), byProduct = new Map<string, string>();
  const symbols = list.flatMap((s): DrawSymbol[] => {
    const r = symbolOf(s.data);
    if (!r.parts.length) return [];
    for (const p of s.productIds) byProduct.set(p, s.id);
    return [{ id: s.id, name: s.name, ...r, group: s.group ?? null, ...(s.hideInLibrary ? { hideInLibrary: true } : {}), ...(s.asOutlines ? { asOutlines: true } : {}) }];
  });
  return { symbols, byProduct };
}

/** Built-in library shapes a manager took out of the Shapes library (their keys). */
export async function libraryHidden(): Promise<string[]> {
  try { const v = JSON.parse(String(await getSetting("drawings.libraryHidden")) || "[]"); return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, 500) : []; }
  catch { return []; }
}

// ───────────── Satellite tiles ─────────────
// Google's satellite imagery (Map Tiles API, on the same GOOGLE_MAPS_API_KEY) when it's switched on for the key,
// otherwise Esri World Imagery. Tiles come through RyzeOS so the key stays private and the drawing picture can be made.

const mapsKey = () => (process.env.GOOGLE_MAPS_API_KEY ?? "").trim();
type GSession = { session: string; expires: number };
const g = globalThis as unknown as { __tileSession?: GSession | null; __tileFailUntil?: number };

async function googleSession(): Promise<string | null> {
  if (!mapsKey() || process.env.MAP_TILES_PROVIDER === "esri") return null;
  if (g.__tileSession && g.__tileSession.expires > Date.now() + 3600_000) return g.__tileSession.session;
  if ((g.__tileFailUntil ?? 0) > Date.now()) return null;
  try {
    const r = await fetch(`https://tile.googleapis.com/v1/createSession?key=${encodeURIComponent(mapsKey())}`, { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mapType: "satellite", language: "en-US", region: "US" }), signal: AbortSignal.timeout(5000) });
    if (!r.ok) { console.error("Google Map Tiles session", r.status, (await r.text()).slice(0, 300)); g.__tileFailUntil = Date.now() + 10 * 60_000; return null; }
    const j = (await r.json()) as { session: string; expiry: string };
    g.__tileSession = { session: j.session, expires: Number(j.expiry) * 1000 || Date.now() + 86_400_000 };
    return j.session;
  } catch (e) { console.error("Google Map Tiles session", (e as Error).message); g.__tileFailUntil = Date.now() + 60_000; return null; }
}

export async function satelliteTile(z: number, x: number, y: number): Promise<{ body: ArrayBuffer; mime: string; source: "google" | "esri" } | null> {
  const session = await googleSession();
  if (session) {
    try {
      const r = await fetch(`https://tile.googleapis.com/v1/2dtiles/${z}/${x}/${y}?session=${session}&key=${encodeURIComponent(mapsKey())}`, { signal: AbortSignal.timeout(6000) });
      if (r.ok) return { body: await r.arrayBuffer(), mime: r.headers.get("content-type") ?? "image/jpeg", source: "google" };
      if (r.status === 401 || r.status === 403) g.__tileSession = null;
    } catch { /* falls back to Esri */ }
  }
  try {
    const r = await fetch(`https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`, { signal: AbortSignal.timeout(6000) });
    if (r.ok) return { body: await r.arrayBuffer(), mime: r.headers.get("content-type") ?? "image/jpeg", source: "esri" };
  } catch { /* no imagery */ }
  return null;
}
/** Which imagery the map will show right now (Google once its Map Tiles API answers, else Esri). */
export const tileProvider = async (): Promise<"google" | "esri"> => ((await googleSession()) ? "google" : "esri");
