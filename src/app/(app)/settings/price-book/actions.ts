"use server";
import { guessOnPo, guessOrderAs } from "@/lib/purchasing-defaults";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { Prisma, PricingUnit } from "@prisma/client";
import { getSession } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { importArcsiteProducts } from "@/lib/arcsite";
import { readProductFile } from "@/lib/product-import";
import { Prisma as P } from "@prisma/client";
import { cleanLook, cleanProductDraw } from "@/lib/site-drawing";
import { drawingLineLooks, drawingSections, orderSections } from "@/lib/site-drawings";
import { setSetting } from "@/lib/settings";
import { parseZones } from "@/lib/ops-logistics";

/** The price book is edited by anyone with Settings access or who can approve quotes (managers). */
export async function requirePriceBookAdmin() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!can(session.perms, "settings") && !can(session.perms, "quotes", "approve")) redirect("/");
  return session;
}

const s = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const n = (f: FormData, k: string) => Number(s(f, k).replace(/[$,]/g, "")) || 0;
const UNITS = ["EACH", "SQFT", "LINFT", "HOUR"];
const back = (msg: string, kind: "ok" | "error" = "ok", q = ""): never => redirect(`/settings/price-book?${kind}=${encodeURIComponent(msg)}${q}`);
/** Where the page was (search, tab, category, open item), from the form's "ret" field, with changes. Returns "&…" or "". */
const RET_KEYS = ["q", "show", "view", "cat", "edit"];
function retOf(f: FormData, change: Record<string, string> = {}) {
  const was = new URLSearchParams(s(f, "ret")), out = new URLSearchParams();
  for (const k of RET_KEYS) { const v = was.get(k); if (v) out.set(k, v.slice(0, 200)); }
  for (const [k, v] of Object.entries(change)) if (v) out.set(k, v); else out.delete(k);
  const t = out.toString();
  return t ? `&${t}` : "";
}

async function photo(f: FormData) {
  const file = f.get("photo");
  if (!(file instanceof File) || !file.size) return null;
  if (!file.type.startsWith("image/")) throw new Error("The photo must be an image (JPG or PNG).");
  if (file.size > 5_000_000) throw new Error("The photo is over 5 MB. Use a smaller one.");
  return { imageMime: file.type, imageData: Buffer.from(await file.arrayBuffer()) };
}

/** Drawing swatch: the pattern this item fills shapes with on site drawings, and how many feet one copy covers. */
async function swatch(f: FormData) {
  if (!f.get("hasSwatch")) return {};
  const ft = Number(s(f, "swatchFt"));
  const size = { swatchFt: ft > 0 && ft <= 200 ? ft : null };
  if (f.get("removeSwatch") === "on") return { swatchMime: null, swatchData: null, swatchFt: null };
  const file = f.get("swatch");
  if (!(file instanceof File) || !file.size) return size;
  if (!file.type.startsWith("image/")) throw new Error("The swatch must be an image (JPG or PNG).");
  if (file.size > 3_000_000) throw new Error("The swatch is over 3 MB. Use a smaller one.");
  return { ...size, swatchMime: file.type, swatchData: Buffer.from(await file.arrayBuffer()) };
}

/** "Order as": 1 poUnit per poPer of the quote's unit (blank = order the quote's quantity). */
function orderAs(f: FormData) {
  const per = Number(s(f, "poPer").replace(/,/g, ""));
  const unit = s(f, "poUnit");
  if (!unit || !(per > 0)) return { poUnit: null, poPer: null, poOp: "divide", poRounding: "up" };
  return { poUnit: unit.slice(0, 20), poPer: per, poOp: s(f, "poOp") === "multiply" ? "multiply" : "divide",
    poRounding: ["up", "down", "nearest"].includes(s(f, "poRounding")) ? s(f, "poRounding") : "up" };
}

function fields(f: FormData) {
  const unit = UNITS.includes(s(f, "unit")) ? (s(f, "unit") as PricingUnit) : "EACH";
  return { name: s(f, "name").slice(0, 200), description: s(f, "description").slice(0, 2000) || null, category: s(f, "category") === "service" ? "service" : "product", unit,
    price: n(f, "price"), materialCost: n(f, "materialCost"), laborCost: n(f, "laborCost"), sku: s(f, "sku") || null,
    section: s(f, "section").slice(0, 60) || null, choiceGroup: s(f, "choiceGroup").slice(0, 60) || null, // an unticked box sends nothing, so the form says it has the box (hasActive); without it (older forms) the item stays active
    active: f.get("hasActive") !== null || f.get("active") !== null ? f.get("active") === "on" : true,
    // Purchase orders: "Order on PO" switch and the vendor it's bought from (only when the form has the PO fields).
    ...(f.get("hasPo") ? { onPo: f.get("onPo") === "on", ...orderAs(f), vendor: s(f, "vendorId") ? { connect: { id: s(f, "vendorId") } } : s(f, "id") ? { disconnect: true } : undefined } : {}) };
}

export async function saveProductAction(f: FormData) {
  const { user } = await requirePriceBookAdmin();
  const id = s(f, "id");
  let msg = "", savedId = id;
  try {
    const data = fields(f);
    if (!data.name) throw new Error("Give the item a name.");
    // Turf pricing in the Design tool box edits the same price: whichever box was changed wins
    const rollP = s(f, "drawRollPrice"), was = s(f, "priceWas");
    if (rollP && Number.isFinite(Number(rollP)) && Number(rollP) !== Number(was) && n(f, "price") === Number(was)) data.price = Number(rollP);
    const img = f.get("removePhoto") === "on" ? { imageMime: null, imageData: null } : await photo(f);
    const sw = await swatch(f);
    const dr = drawFields(f);
    const looks = f.get("hasLooks") ? { selectionGroups: { [id ? "set" : "connect"]: f.getAll("look").map((g) => ({ id: String(g) })) } } : {};
    const p = id ? await db.product.update({ where: { id }, data: { ...data, ...(img ?? {}), ...sw, ...looks, ...dr } }) : await db.product.create({ data: { ...data, ...(img ?? {}), ...sw, ...looks, ...dr } });
    // Line/outline colour and dashes on the drawing: the same line looks the drawing tool uses (drawings.lineLooks)
    if (f.get("hasDraw")) {
      const all = await drawingLineLooks(), look = cleanLook({ color: s(f, "lookColor") || null, dash: s(f, "lookDash") || null });
      if (JSON.stringify(all[p.id] ?? null) !== JSON.stringify(look)) {
        if (look) all[p.id] = look; else delete all[p.id];
        await setSetting("drawings.lineLooks", JSON.stringify(all), user.id);
      }
      revalidatePath("/drawings", "layout");
    }
    await audit(user.id, "product", p.id, id ? "update" : "create", { name: p.name, price: data.price });
    // Install labor: which service on the sub rate sheets this item is paid at (same link as Settings > Crews > rates > links).
    if (f.get("hasLabor")) {
      const service = s(f, "laborService");
      const link = await db.serviceLink.findUnique({ where: { productId: p.id } });
      if (!service && link) await db.serviceLink.delete({ where: { productId: p.id } });
      else if (service && link?.service !== service) await db.serviceLink.upsert({ where: { productId: p.id }, update: { service }, create: { productId: p.id, service } });
      revalidatePath("/payouts");
    }
    msg = `Saved ${p.name}.`; savedId = p.id;
  } catch (e) { back((e as Error).message, "error", retOf(f)); }
  revalidatePath("/settings/price-book");
  back(msg, "ok", f.get("ret") !== null ? retOf(f, { edit: savedId }) : `${f.get("q") ? `&q=${encodeURIComponent(s(f, "q"))}` : ""}${s(f, "view") === "design" ? "&view=design" : ""}`);
}

/** Design tool fields on the price book form → Product.drawing (see ProductDraw in src/lib/site-drawing.ts). */
function drawFields(f: FormData) {
  if (!f.get("hasDraw")) return {};
  const num = (k: string) => { const v = Number(s(f, k)); return s(f, k) && Number.isFinite(v) ? v : undefined; };
  const draw = cleanProductDraw({ section: s(f, "drawSection"), hide: f.get("drawShow") !== "on", as: s(f, "drawAs") || null, tool: s(f, "drawTool") || undefined,
    pattern: s(f, "drawPattern") || null, fill: s(f, "drawPattern") === "none" ? s(f, "drawFill") : null, rule: s(f, "drawRule"),
    rollW: num("drawRollW"), rollMax: num("drawRollMax"), per: num("drawPer"), perUnit: s(f, "drawPerUnit"), perRound: s(f, "drawPerRound"),
    waste: num("drawWaste"), min: num("drawMin"), installPrice: num("drawInstallPrice"), installCost: num("drawInstallCost"), pallet: num("drawPallet"),
    townUp: num("drawTownUp"), blockL: num("drawBlockL"), blockH: num("drawBlockH"), footPrice: num("drawFootPrice"), footCost: num("drawFootCost"), plant: s(f, "drawPlant") || undefined,
    // stacked stone (David 2026-12-15): on = offered; off on a CMU / masonry item = never; otherwise left unset (the name decides)
    stone: f.get("drawStone") === "on" ? true : /\bcmu\b|masonry/i.test(s(f, "name")) ? false : undefined, stonePrice: num("drawStonePrice"), stoneCost: num("drawStoneCost"), capPrice: num("drawCapPrice"), capCost: num("drawCapCost"),
    tonsPerYd: num("drawTonsPerYd"), fillIn: num("drawFillIn") });
  return { drawing: draw ?? P.DbNull };
}

/** Design tool: renames a section of the drawing's product list (every active item in it moves to the new name). */
export async function renameDrawSectionAction(f: FormData) {
  const { user } = await requirePriceBookAdmin();
  const from = s(f, "from"), to = s(f, "to").slice(0, 60);
  if (!from || !to) back("Pick a section and type its new name.", "error", "&view=design");
  const items = await db.product.findMany({ where: { active: true }, select: { id: true, section: true, drawing: true } });
  let n = 0;
  for (const p of items) {
    const d = cleanProductDraw(p.drawing);
    if ((d?.section || p.section || "Other") !== from) continue;
    await db.product.update({ where: { id: p.id }, data: { drawing: { ...(d ?? {}), section: to } } });
    n++;
  }
  const saved = await drawingSections();
  if (saved.includes(from)) await setSetting("drawings.sections", JSON.stringify([...new Set(saved.map((x) => (x === from ? to : x)))]), user.id);
  await audit(user.id, "product", "draw-section", "rename", { from, to, count: n });
  revalidatePath("/settings/price-book");
  back(`Renamed ${from} to ${to} (${n} item${n === 1 ? "" : "s"}).`, "ok", retOf(f, { view: "design", cat: new URLSearchParams(s(f, "ret")).get("cat") === from ? to : new URLSearchParams(s(f, "ret")).get("cat") ?? "" }));
}

const designBack = (msg: string, kind: "ok" | "error" = "ok", ret = "&view=design"): never => back(msg, kind, ret);
/** Every section name the design tool's list has now: saved ones plus the items' own, in order */
async function allDrawSections() {
  const [saved, items] = await Promise.all([drawingSections(), db.product.findMany({ where: { active: true }, select: { section: true, drawing: true } })]);
  return { saved, all: orderSections([...saved, ...items.map((p) => cleanProductDraw(p.drawing)?.section || p.section || "Other")], saved) };
}

/** Design tool: a new, empty section in the drawing's product list, named anything (David 2026-12-03). */
export async function addDrawSectionAction(f: FormData) {
  const { user } = await requirePriceBookAdmin();
  const name = s(f, "name").slice(0, 60);
  const ret = retOf(f, { view: "design", cat: name, edit: "" });
  if (!name) designBack("Type a name for the section.", "error", ret);
  const { all } = await allDrawSections();
  if (all.some((x) => x.toLowerCase() === name.toLowerCase())) designBack(`There's already a section called ${name}.`, "error", ret);
  await setSetting("drawings.sections", JSON.stringify([...all, name]), user.id);
  await audit(user.id, "product", "draw-section", "add", { name });
  revalidatePath("/settings/price-book");
  designBack(`Added the section ${name}. Move items into it below.`, "ok", ret);
}

/** Design tool: moves an item into a section of the drawing's product list. */
export async function moveToDrawSectionAction(f: FormData) {
  await requirePriceBookAdmin();
  const id = s(f, "productId"), section = s(f, "section").slice(0, 60);
  const ret = retOf(f, { view: "design" });
  const p = id ? await db.product.findUnique({ where: { id }, select: { name: true, drawing: true } }) : null;
  if (!p || !section) designBack("Pick an item to move.", "error", ret);
  await db.product.update({ where: { id }, data: { drawing: { ...(cleanProductDraw(p!.drawing) ?? {}), section } } });
  revalidatePath("/settings/price-book");
  designBack(`Moved ${p!.name} to ${section}.`, "ok", ret);
}

/** Design tool: moves a section up or down the list, or removes an empty one. */
export async function arrangeDrawSectionAction(f: FormData) {
  const { user } = await requirePriceBookAdmin();
  const name = s(f, "name"), op = s(f, "op");
  const ret = retOf(f, { view: "design", ...(op === "remove" ? { cat: "" } : {}) });
  const { all } = await allDrawSections();
  const i = all.indexOf(name);
  if (i < 0) designBack("That section is gone already.", "error", ret);
  let next = [...all];
  if (op === "up" && i > 0) [next[i - 1], next[i]] = [next[i], next[i - 1]];
  else if (op === "down" && i < next.length - 1) [next[i + 1], next[i]] = [next[i], next[i + 1]];
  else if (op === "remove") next = next.filter((x) => x !== name);
  await setSetting("drawings.sections", JSON.stringify(next), user.id);
  revalidatePath("/settings/price-book");
  designBack(op === "remove" ? `Removed ${name}.` : `Moved ${name} ${op}.`, "ok", ret);
}

/**
 * Copies an item (David 2026-12-03): everything (price, costs, photo, swatch, picks, PO settings, install labor, design
 * tool settings, line look) under a new name, in the proposal and design tool sections picked. Not its SKU or ArcSite/Jobber link.
 */
export async function duplicateProductAction(f: FormData) {
  const { user } = await requirePriceBookAdmin();
  const id = s(f, "id"), name = s(f, "name").slice(0, 200), section = s(f, "section").slice(0, 60) || null, drawSection = s(f, "drawSection").slice(0, 60);
  const view = s(f, "view") === "design" ? "&view=design" : "";
  if (!name) back("Give the copy a name.", "error", view);
  const src = await db.product.findUnique({ where: { id }, include: { selectionGroups: { select: { id: true } } } });
  if (!src) back("That item is gone.", "error", view);
  const { id: _id, jobberId: _j, sku: _s, arcsiteProductId: _a, updatedAt: _u, selectionGroups, drawing, ...rest } = src!;
  void _id; void _j; void _s; void _a; void _u;
  const d = cleanProductDraw(drawing);
  const nd = drawSection ? { ...(d ?? {}), section: drawSection } : d;
  const copy = await db.product.create({ data: { ...rest, name, section, drawing: nd ?? P.DbNull, selectionGroups: { connect: selectionGroups } } });
  const link = await db.serviceLink.findUnique({ where: { productId: id } });
  if (link) await db.serviceLink.create({ data: { productId: copy.id, service: link.service } });
  const looks = await drawingLineLooks();
  if (looks[id]) { looks[copy.id] = looks[id]; await setSetting("drawings.lineLooks", JSON.stringify(looks), user.id); }
  await audit(user.id, "product", copy.id, "duplicate", { from: id, name });
  revalidatePath("/settings/price-book");
  redirect(`/settings/price-book?ok=${encodeURIComponent(`Made ${name}, a copy of ${src!.name}.`)}${f.get("ret") !== null ? retOf(f, { edit: copy.id }) : `${view}&edit=${copy.id}`}`);
}

export async function importArcsiteAction() {
  const { user } = await requirePriceBookAdmin();
  let msg = "";
  try {
    const r = await importArcsiteProducts();
    await audit(user.id, "product", "arcsite", "import", r);
    msg = `ArcSite: ${r.matched} matched to existing items, ${r.created} added${r.skipped ? `, ${r.skipped} with no name skipped` : ""}. Check prices and costs on the new items.`;
  } catch (e) { back((e as Error).message, "error"); }
  back(msg);
}

/** Deletes a price book item. Quotes that used it keep their lines (name, price, description); only the link to the item is cleared. */
export async function deleteProductAction(f: FormData) {
  const { user } = await requireDelete();
  const id = s(f, "id");
  const p = await db.product.findUnique({ where: { id }, select: { name: true } });
  if (!p) back("That item was already deleted.", "error");
  await db.$transaction([db.quoteLineItem.updateMany({ where: { productId: id }, data: { productId: null } }), db.product.delete({ where: { id } })]);
  await audit(user.id, "product", id, "delete", { name: p!.name });
  revalidatePath("/settings/price-book");
  back(`Deleted ${p!.name}.`, "ok", f.get("ret") !== null ? retOf(f, { edit: "" }) : f.get("q") ? `&q=${encodeURIComponent(s(f, "q"))}` : "");
}

async function requireDelete() {
  const session = await requirePriceBookAdmin();
  if (!can(session.perms, "settings", "delete") && !can(session.perms, "quotes", "delete")) back("Your role can't delete price book items.", "error");
  return session;
}

/** Clears the whole price book. Quotes keep their lines; only their link to an item is cleared. */
export async function deleteAllProductsAction(f: FormData) {
  const { user } = await requireDelete();
  if (s(f, "confirm").toUpperCase() !== "DELETE") back("Type DELETE in the box to confirm deleting every item.", "error");
  const [, del] = await db.$transaction([db.quoteLineItem.updateMany({ where: { productId: { not: null } }, data: { productId: null } }), db.product.deleteMany({})]);
  await audit(user.id, "product", "all", "delete_all", { count: del.count });
  revalidatePath("/settings/price-book");
  back(`Deleted all ${del.count} items. The price book is empty.`);
}

/** Imports a CSV or Excel product list. Rows match existing items by SKU, then by name; the rest are added. */
export async function importProductFileAction(f: FormData) {
  const { user } = await requirePriceBookAdmin();
  const file = f.get("file");
  let msg = "";
  try {
    if (!(file instanceof File) || !file.size) throw new Error("Choose a CSV or Excel file to import.");
    if (file.size > 10_000_000) throw new Error("That file is over 10 MB.");
    const { items, recognized, ignored } = await readProductFile(file);
    if (!items.length) throw new Error("No products found in that file (rows need a name).");
    const existing = await db.product.findMany({ select: { id: true, sku: true, name: true } });
    const bySku = new Map(existing.filter((p) => p.sku).map((p) => [p.sku!.toLowerCase(), p.id]));
    const byName = new Map(existing.map((p) => [p.name.toLowerCase(), p.id]));
    let created = 0, updated = 0;
    for (const it of items) {
      const id = (it.sku && bySku.get(it.sku.toLowerCase())) || byName.get(it.name.toLowerCase());
      // Only columns present in the file overwrite; blanks leave what's there.
      const data = Object.fromEntries(Object.entries({ ...it, active: true }).filter(([, v]) => v !== null)) as Prisma.ProductUpdateInput;
      if (id) { await db.product.update({ where: { id }, data }); updated++; }
      else {
        const p = await db.product.create({ data: { ...(data as Prisma.ProductCreateInput), name: it.name, category: it.category ?? "product", unit: it.unit ?? "EACH", price: it.price ?? 0,
          materialCost: it.materialCost ?? 0, laborCost: it.laborCost ?? 0, onPo: guessOnPo(it.name, it.category), ...guessOrderAs(it.name) } });
        if (it.sku) bySku.set(it.sku.toLowerCase(), p.id);
        byName.set(it.name.toLowerCase(), p.id);
        created++;
      }
    }
    await audit(user.id, "product", "file", "import", { file: file.name, created, updated });
    msg = `Imported ${file.name}: ${created} added, ${updated} updated. Columns used: ${recognized.join(", ")}.${ignored.length ? ` Ignored: ${ignored.join(", ")}.` : ""}`;
  } catch (e) { back((e as Error).message, "error"); }
  revalidatePath("/settings/price-book");
  back(msg);
}

/** Turns every item in a section (proposal or design tool section) off or back on (David 2026-12-03). */
export async function setSectionActiveAction(f: FormData) {
  const { user } = await requirePriceBookAdmin();
  const cat = s(f, "cat"), design = s(f, "view") === "design", on = s(f, "active") === "1";
  const all = await db.product.findMany({ where: { active: !on }, select: { id: true, section: true, drawing: true } });
  const ids = all.filter((p) => (design ? cleanProductDraw(p.drawing)?.section || p.section || "Other" : p.section ?? "No section") === cat).map((p) => p.id);
  if (ids.length) await db.product.updateMany({ where: { id: { in: ids } }, data: { active: on } });
  await audit(user.id, "product", "section", on ? "activate" : "deactivate", { section: cat, count: ids.length });
  revalidatePath("/settings/price-book");
  back(`${on ? "Turned on" : "Made inactive"} ${ids.length} item${ids.length === 1 ? "" : "s"} in ${cat}.`, "ok", retOf(f, { show: on ? "" : "inactive", edit: "" }));
}

/** Operations & Logistics by distance (David 2026-12-03): the standard item, the outskirts item and the cutoff in miles */
export async function saveOpsAction(f: FormData) {
  const { user } = await requirePriceBookAdmin();
  const toOps = s(f, "back") === "ops";
  const done = (msg: string, kind: "ok" | "error" = "ok"): never => toOps ? redirect(`/settings/price-book/ops?${kind}=${encodeURIComponent(msg)}`) : back(msg, kind, retOf(f));
  const mi = Number(s(f, "farMiles") || 30);
  if (!Number.isFinite(mi) || mi <= 0 || mi > 1000) done("Type the miles as a number, e.g. 30.", "error");
  const zone = parseZones(s(f, "zone"));
  await Promise.all([setSetting("ops.farMiles", mi, user.id), setSetting("ops.nearId", s(f, "nearId"), user.id), setSetting("ops.farId", s(f, "farId"), user.id),
    ...(f.get("zone") !== null ? [setSetting("ops.zone", zone ? JSON.stringify(zone) : "", user.id)] : [])]);
  await audit(user.id, "product", "ops", "settings", { farMiles: mi, nearId: s(f, "nearId"), farId: s(f, "farId"), areas: zone?.areas.length ?? 0 });
  revalidatePath("/settings/price-book");
  done(zone ? `Saved ${zone.areas.filter((a) => a.kind === "near").length} in-town and ${zone.areas.filter((a) => a.kind === "far").length} out-of-town area(s). Everywhere else is ${zone.outside === "far" ? "out of town" : "in town"}.` : `Saved. No area drawn, so clients more than ${mi} miles from the office get the out-of-town one.`);
}

/** Out-of-town prices (David 2026-12-09): how much price book items go up on out-of-town jobs */
export async function saveTownAction(f: FormData) {
  const { user } = await requirePriceBookAdmin();
  const done = (msg: string, kind: "ok" | "error" = "ok"): never => redirect(`/settings/price-book/ops?${kind}=${encodeURIComponent(msg)}#town`);
  const sq = Number(s(f, "townSqft") || 0), lf = Number(s(f, "townLinft") || 0), on = f.get("townOn") === "on";
  if (![sq, lf].every((x) => Number.isFinite(x) && x >= 0 && x <= 1000)) done("Type the amounts as dollars, e.g. 1.", "error");
  await Promise.all([setSetting("town.on", on ? 1 : 0, user.id), setSetting("town.sqft", sq, user.id), setSetting("town.linft", lf, user.id)]);
  await audit(user.id, "product", "town", "settings", { on, sqft: sq, linft: lf });
  revalidatePath("/settings/price-book");
  done(on ? `Saved. Out-of-town jobs go up $${sq.toFixed(2)} per sq ft and $${lf.toFixed(2)} per linear ft on new quotes.` : "Saved. Out-of-town prices are off.");
}
