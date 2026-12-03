"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { audit } from "@/lib/audit";
import { setSetting } from "@/lib/settings";
import { DEFAULT_CHOICES, DEFAULT_COSTS, DEFAULT_PRICES } from "@/lib/pergola-design";
import { requirePriceBookAdmin } from "../price-book/actions";

const KEYS = { postColors: "pergola.postColors", rafterColors: "pergola.rafterColors", coverColors: "pergola.coverColors", ceilingColors: "pergola.ceilingColors", fans: "pergola.fans", lights: "pergola.lights" } as const;

/** Saves the pergola designer's lists (Settings > Pergola designer). An emptied box goes back to the starter list. */
export async function savePergolaChoicesAction(f: FormData) {
  const { user } = await requirePriceBookAdmin();
  for (const [field, key] of Object.entries(KEYS) as [keyof typeof KEYS, (typeof KEYS)[keyof typeof KEYS]][]) {
    const text = String(f.get(field) ?? "").split("\n").map((l) => l.trim()).filter(Boolean).join("\n").slice(0, 4000);
    await setSetting(key, text || DEFAULT_CHOICES[field], user.id);
  }
  for (const k of Object.keys(DEFAULT_PRICES) as (keyof typeof DEFAULT_PRICES)[]) {
    const raw = String(f.get(`price.${k}`) ?? "").replace(/[$,\s]/g, "");
    const n = raw === "" ? DEFAULT_PRICES[k] : Number(raw);
    if (Number.isFinite(n) && n >= 0) await setSetting(`pergola.price.${k}`, Math.round(n * 100) / 100, user.id);
  }
  for (const k of Object.keys(DEFAULT_COSTS) as (keyof typeof DEFAULT_COSTS)[]) {
    const raw = String(f.get(`cost.${k}`) ?? "").replace(/[$,\s]/g, "");
    const n = raw === "" ? DEFAULT_COSTS[k] : Number(raw);
    if (Number.isFinite(n) && n >= 0) await setSetting(`pergola.cost.${k}`, Math.round(n * 100) / 100, user.id);
  }
  await audit(user.id, "setting", "pergola", "update");
  revalidatePath("/settings/pergola");
  redirect(`/settings/pergola?ok=${encodeURIComponent("Saved. Reps see the new lists the next time they open the pergola designer.")}`);
}
