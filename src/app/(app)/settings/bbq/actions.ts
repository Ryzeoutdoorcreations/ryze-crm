"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { audit } from "@/lib/audit";
import { setSetting } from "@/lib/settings";
import { DEFAULT_BBQ_CHOICES, DEFAULT_BBQ_COSTS, DEFAULT_BBQ_PRICES } from "@/lib/bbq-design";
import { requirePriceBookAdmin } from "../price-book/actions";

const KEYS = { counterStyles: "bbq.counterStyles", counterColors: "bbq.counterColors", stuccoColors: "bbq.stuccoColors", stoneColors: "bbq.stoneColors" } as const;

/** Saves the BBQ island builder's lists and prices (Settings > BBQ island designer). An emptied box goes back to the starter list. */
export async function saveBbqSettingsAction(f: FormData) {
  const { user } = await requirePriceBookAdmin();
  for (const [field, key] of Object.entries(KEYS) as [keyof typeof KEYS, (typeof KEYS)[keyof typeof KEYS]][]) {
    const text = String(f.get(field) ?? "").split("\n").map((l) => l.trim()).filter(Boolean).join("\n").slice(0, 4000);
    await setSetting(key, text || DEFAULT_BBQ_CHOICES[field], user.id);
  }
  for (const k of Object.keys(DEFAULT_BBQ_PRICES) as (keyof typeof DEFAULT_BBQ_PRICES)[]) {
    const raw = String(f.get(`price.${k}`) ?? "").replace(/[$,\s]/g, "");
    const n = raw === "" ? DEFAULT_BBQ_PRICES[k] : Number(raw);
    if (Number.isFinite(n) && n >= 0) await setSetting(`bbq.price.${k}`, Math.round(n * 100) / 100, user.id);
  }
  for (const k of Object.keys(DEFAULT_BBQ_COSTS) as (keyof typeof DEFAULT_BBQ_COSTS)[]) {
    const raw = String(f.get(`cost.${k}`) ?? "").replace(/[$,\s]/g, "");
    const n = raw === "" ? DEFAULT_BBQ_COSTS[k] : Number(raw);
    if (Number.isFinite(n) && n >= 0) await setSetting(`bbq.cost.${k}`, Math.round(n * 100) / 100, user.id);
  }
  await audit(user.id, "setting", "bbq", "update");
  revalidatePath("/settings/bbq");
  redirect(`/settings/bbq?ok=${encodeURIComponent("Saved. Reps see the changes the next time they open the BBQ island builder.")}`);
}
