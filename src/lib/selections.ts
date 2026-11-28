/**
 * Color and material selections (e.g. "Paver color"): a quote line offers the groups linked to its price book item,
 * plus any a rep added by hand. A pick can carry a per-unit price difference, which is folded into the line's unitPrice
 * (tracked in appliedDiff) so every existing total, contract and invoice stays correct.
 */
import { db } from "./db";

export type SelectionChoice = { id: string; name: string; description: string | null; imageUrl: string | null; unitDiff: number };
export type LineSelectionView = { groupId: string; groupName: string; pickedId: string | null; applied: number; options: SelectionChoice[] };

export const swatchUrl = (o: { id: string; imageMime: string | null; updatedAt: Date }) => (o.imageMime ? `/api/public/swatch/${o.id}?v=${o.updatedAt.getTime()}` : null);

/** Selections offered on each line (by line id), in group order. */
export async function selectionsForLines(lines: { id: string; productId: string | null }[]) {
  const out = new Map<string, LineSelectionView[]>();
  if (!lines.length) return out;
  const productIds = [...new Set(lines.map((l) => l.productId).filter(Boolean))] as string[];
  const [products, rows] = await Promise.all([
    productIds.length ? db.product.findMany({ where: { id: { in: productIds } }, select: { id: true, selectionGroups: { select: { id: true } } } }) : [],
    db.lineSelection.findMany({ where: { lineItemId: { in: lines.map((l) => l.id) } } }),
  ]);
  const groupIds = new Set([...products.flatMap((p) => p.selectionGroups.map((g) => g.id)), ...rows.map((r) => r.groupId)]);
  if (!groupIds.size) return out;
  const groups = await db.selectionGroup.findMany({ where: { id: { in: [...groupIds] } }, orderBy: [{ order: "asc" }, { name: "asc" }],
    include: { options: { orderBy: [{ order: "asc" }, { name: "asc" }], select: { id: true, name: true, description: true, unitPriceDiff: true, imageMime: true, updatedAt: true, active: true } } } });
  const byProduct = new Map(products.map((p) => [p.id, new Set(p.selectionGroups.map((g) => g.id))]));
  for (const l of lines) {
    const mine = rows.filter((r) => r.lineItemId === l.id);
    const offered = groups.filter((g) => byProduct.get(l.productId ?? "")?.has(g.id) || mine.some((r) => r.groupId === g.id));
    const views = offered.map((g) => {
      const r = mine.find((x) => x.groupId === g.id);
      return { groupId: g.id, groupName: g.name, pickedId: r?.optionId ?? null, applied: Number(r?.appliedDiff ?? 0),
        options: g.options.filter((o) => o.active || o.id === r?.optionId).map((o) => ({ id: o.id, name: o.name, description: o.description, imageUrl: swatchUrl(o), unitDiff: Number(o.unitPriceDiff) })) };
    }).filter((v) => v.options.length);
    if (views.length) out.set(l.id, views);
  }
  return out;
}

/** "Paver color: Toscana · Pattern: not chosen yet" for a line, or null if it offers none. */
export const selectionText = (v: LineSelectionView[] | undefined) =>
  v?.length ? v.map((s) => `${s.groupName}: ${s.options.find((o) => o.id === s.pickedId)?.name ?? "not chosen yet"}`).join(" · ") : null;

/** Saves a pick (optionId null clears it) and moves the line's unitPrice by the change in price difference. */
export async function applyPick(lineItemId: string, groupId: string, optionId: string | null, pickedBy: string) {
  const line = await db.quoteLineItem.findUnique({ where: { id: lineItemId }, select: { id: true, productId: true, unitPrice: true } });
  if (!line) throw new Error("Line not found");
  const offered = (await selectionsForLines([line])).get(line.id)?.find((s) => s.groupId === groupId);
  if (!offered) throw new Error("That selection isn't offered on this item");
  const opt = optionId ? offered.options.find((o) => o.id === optionId) : null;
  if (optionId && !opt) throw new Error("That option isn't in this group");
  const diff = opt?.unitDiff ?? 0;
  const unitPrice = Math.round((Number(line.unitPrice) - offered.applied + diff) * 100) / 100;
  await db.$transaction([
    db.lineSelection.upsert({ where: { lineItemId_groupId: { lineItemId, groupId } }, update: { optionId: opt?.id ?? null, appliedDiff: diff, pickedBy },
      create: { lineItemId, groupId, optionId: opt?.id ?? null, appliedDiff: diff, pickedBy } }),
    ...(unitPrice !== Number(line.unitPrice) ? [db.quoteLineItem.update({ where: { id: lineItemId }, data: { unitPrice } })] : []),
  ]);
}

/** Adds a group to a line by hand (for items not linked to the price book). */
export async function offerGroup(lineItemId: string, groupId: string) {
  await db.lineSelection.upsert({ where: { lineItemId_groupId: { lineItemId, groupId } }, update: {}, create: { lineItemId, groupId } });
}

/** Removes a group from a line, taking any price difference back off. */
export async function removeGroup(lineItemId: string, groupId: string) {
  const r = await db.lineSelection.findUnique({ where: { lineItemId_groupId: { lineItemId, groupId } } });
  if (!r) return;
  const line = await db.quoteLineItem.findUniqueOrThrow({ where: { id: lineItemId }, select: { unitPrice: true } });
  await db.$transaction([
    db.lineSelection.delete({ where: { id: r.id } }),
    ...(Number(r.appliedDiff) ? [db.quoteLineItem.update({ where: { id: lineItemId }, data: { unitPrice: Math.round((Number(line.unitPrice) - Number(r.appliedDiff)) * 100) / 100 } })] : []),
  ]);
}
