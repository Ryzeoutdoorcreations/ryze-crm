import { opsFor } from "@/lib/ops-logistics";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { assertCustomer } from "@/lib/scope";
import { can } from "@/lib/permissions";
import { cleanDrawing, cleanProductDraw } from "@/lib/site-drawing";
import { drawingKits, drawingFills, drawingLineLooks, drawingSections, libraryHidden, symbolsForDrawing, tileProvider } from "@/lib/site-drawings";
import { SiteDrawingEditor } from "@/components/site-drawing/editor";
import { PROPERTY_ORDER } from "@/lib/properties";
import { pergolaChoices, pergolaPrices } from "@/lib/pergola";
import { cleanDesign, designPalette } from "@/lib/pergola-design";
import { bbqChoices, bbqPrices, kitchenProducts } from "@/lib/bbq";
import { drawingDesigns } from "@/lib/drawing-design-store";
import { bbqPalette, cleanBbq } from "@/lib/bbq-design";
import type { YardDesigns } from "@/components/site-drawing/yard-3d";
import { StartGate } from "@/components/start-gate";

/**
 * The client's 3D pergola and BBQ designs for View in 3D: from the drawing's own option first, then the rest of its quote,
 * else their latest quote with one (each option has its own designs, David 2026-12-15).
 */
async function yardDesigns(customerId: string, quoteId: string | null, optionId: string | null): Promise<YardDesigns> {
  const qs = await db.quote.findMany({ where: { customerId }, orderBy: { number: "desc" }, take: 40,
    select: { id: true, number: true, options: { orderBy: { order: "asc" }, select: { id: true, pergolaDesign: true, bbqDesign: true } } } });
  const ordered = [...qs.filter((q) => q.id === quoteId), ...qs.filter((q) => q.id !== quoteId)]
    .flatMap((q) => [...q.options.filter((o) => o.id === optionId), ...q.options.filter((o) => o.id !== optionId)].map((o) => ({ ...o, number: q.number })));
  const pq = ordered.find((q) => q.pergolaDesign && cleanDesign(q.pergolaDesign).width), bq = ordered.find((q) => q.bbqDesign && (cleanBbq(q.bbqDesign).islands.length || cleanBbq(q.bbqDesign).firepits.length));
  const pergola = pq ? (() => { const design = cleanDesign(pq.pergolaDesign); return pergolaChoices().then((c) => ({ design, palette: designPalette(design, c), quote: pq.number })); })() : null;
  // item prices and costs stay on the server
  const bbq = bq ? (async () => { const design = cleanBbq(bq.bbqDesign); const [c, k] = await Promise.all([bbqChoices(), kitchenProducts(false)]);
    return { design, palette: bbqPalette(design, c), accessories: k.accessories.map((a) => ({ ...a, price: 0, cost: 0, description: null })), quote: bq.number }; })() : null;
  return { pergola: await pergola, bbq: await bbq };
}

export const metadata = { title: "Site drawing" };

export default async function DrawingPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireAccess("quotes");
  const { id } = await params;
  const d = await db.siteDrawing.findUnique({ where: { id }, select: { id: true, name: true, data: true, customerId: true, propertyId: true, quoteId: true, optionId: true,
    customer: { select: { id: true, displayName: true, billingStreet1: true, billingCity: true, billingState: true, billingZip: true, properties: { select: { id: true, street1: true, city: true, state: true, zip: true }, orderBy: PROPERTY_ORDER } } } } });
  if (!d) notFound();
  await assertCustomer(session, d.customerId);
  const [products, kits, quotes, linked, provider, sym, looks, fills, sectionOrder, designs, own, pChoices, bChoices, bPrices, kp, pPrices, libHidden] = await Promise.all([
    db.product.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true, unit: true, price: true, section: true, sku: true, imageMime: true, swatchMime: true, swatchFt: true, updatedAt: true, drawing: true } }),
    drawingKits(),
    db.quote.findMany({ where: { customerId: d.customerId, status: "draft" }, orderBy: { number: "desc" }, select: { id: true, number: true, title: true } }),
    d.quoteId ? db.quote.findUnique({ where: { id: d.quoteId }, select: { id: true, number: true, status: true, options: { where: { id: d.optionId ?? "" }, select: { name: true } } } }) : null,
    tileProvider(),
    symbolsForDrawing(),
    drawingLineLooks(),
    drawingFills(),
    drawingSections(),
    yardDesigns(d.customerId, d.quoteId, d.optionId).catch(() => ({ pergola: null, bbq: null })),
    // the Pergola / Outdoor kitchen / Fire pit builders inside the drawing (David 2026-12-05)
    drawingDesigns(d.id).catch(() => ({ pergolas: [], bbq: null, quote: null })),
    pergolaChoices(), bbqChoices(), bbqPrices(), kitchenProducts(false), pergolaPrices(),
    libraryHidden(),
  ]);
  const prop = d.customer.properties.find((x) => x.id === d.propertyId) ?? d.customer.properties[0];
  const address = [prop?.street1 ?? d.customer.billingStreet1, prop?.city ?? d.customer.billingCity].filter(Boolean).join(", ");
  // standard or outskirts Operations & Logistics, by how far the client is from the office (David 2026-12-03)
  const op = await opsFor(prop?.street1 ? { street: prop.street1, city: prop.city, state: prop.state, zip: prop.zip } : { street: d.customer.billingStreet1, city: d.customer.billingCity, state: d.customer.billingState, zip: d.customer.billingZip }, cleanDrawing(d.data).center);
  const opsProp = op.product ? { id: op.product.id, note: op.miles !== null ? `${op.byZone ? (op.far ? "out of town" : "in town") : op.far ? "outskirts" : "standard"}, ${Math.round(op.miles)} mi from the office` : "" } : null;
  return (
    <>
    <StartGate customerId={d.customerId} userId={session.user.id} tool="drawing" />
    <SiteDrawingEditor id={d.id} name={d.name} data={cleanDrawing(d.data)} canEdit={can(session.perms, "quotes", "create")} canKits={can(session.perms, "quotes", "approve")}
      customer={{ id: d.customer.id, name: d.customer.displayName, address }}
      products={products.map(({ imageMime, swatchMime, swatchFt, updatedAt, drawing, ...x }) => ({ ...x, draw: cleanProductDraw(drawing), price: Number(x.price), photo: !!imageMime, swatch: !!swatchMime, swatchFt: swatchFt != null ? Number(swatchFt) : null, v: updatedAt.getTime(), symbol: sym.byProduct.get(x.id) ?? null, look: looks[x.id] ?? null }))} kits={kits} quotes={quotes} symbols={sym.symbols} libraryHidden={libHidden}
      linked={linked ? { id: linked.id, number: linked.number, status: linked.status, option: linked.options[0]?.name ?? null } : null} provider={provider} fills={fills} sectionOrder={sectionOrder} ops={opsProp} designs={designs}
      builder={{ pergolas: own.pergolas, bbq: own.bbq, quote: own.quote, pergolaChoices: pChoices, bbqChoices: bChoices, prices: bPrices, pergolaPrices: pPrices, accessories: kp.accessories }} />
    </>
  );
}
