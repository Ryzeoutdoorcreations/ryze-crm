"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { setSetting } from "@/lib/settings";
import { removeBannerImage, saveBannerImage } from "@/lib/proposal-banner";
import { requirePriceBookAdmin } from "../price-book/actions";

const s = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const back = (msg: string, kind: "ok" | "error" = "ok", slide = ""): never =>
  redirect(`/settings/presentation?${kind}=${encodeURIComponent(msg)}${slide ? `&s=${slide}#s-${slide}` : ""}`);

async function image(file: FormDataEntryValue | null) {
  if (!(file instanceof File) || !file.size) return null;
  if (!file.type.startsWith("image/")) throw new Error("The photo must be an image (JPG or PNG).");
  if (file.size > 5_000_000) throw new Error("The photo is over 5 MB.");
  return { imageMime: file.type, imageData: Buffer.from(await file.arrayBuffer()) };
}

export async function saveSlideAction(f: FormData) {
  const { user } = await requirePriceBookAdmin();
  const id = s(f, "id");
  let slideId = id;
  try {
    const title = s(f, "title").slice(0, 120);
    if (!title) throw new Error("Give the slide a title.");
    const img = f.get("removePhoto") === "on" ? { imageMime: null, imageData: null } : await image(f.get("photo"));
    const data = { title, body: s(f, "body").slice(0, 2000) || null, active: id ? f.get("active") === "on" : true, ...(img ?? {}) };
    const slide = id ? await db.presentationSlide.update({ where: { id }, data })
      : await db.presentationSlide.create({ data: { ...data, order: ((await db.presentationSlide.aggregate({ _max: { order: true } }))._max.order ?? -1) + 1 } });
    slideId = slide.id;
    await audit(user.id, "presentation_slide", slide.id, id ? "update" : "create", { title });
  } catch (e) { back((e as Error).message, "error", id); }
  revalidatePath("/settings/presentation");
  back("Saved.", "ok", slideId);
}

export async function moveSlideAction(f: FormData) {
  await requirePriceBookAdmin();
  const slides = await db.presentationSlide.findMany({ orderBy: [{ order: "asc" }, { updatedAt: "asc" }], select: { id: true } });
  const i = slides.findIndex((x) => x.id === s(f, "id"));
  const j = i + (s(f, "dir") === "up" ? -1 : 1);
  if (i >= 0 && j >= 0 && j < slides.length) {
    [slides[i], slides[j]] = [slides[j], slides[i]];
    await db.$transaction(slides.map((x, k) => db.presentationSlide.update({ where: { id: x.id }, data: { order: k } })));
  }
  revalidatePath("/settings/presentation");
  back("Moved.", "ok", s(f, "id"));
}

export async function deleteSlideAction(f: FormData) {
  const { user } = await requirePriceBookAdmin();
  const slide = await db.presentationSlide.delete({ where: { id: s(f, "id") } });
  await audit(user.id, "presentation_slide", slide.id, "delete", { title: slide.title });
  revalidatePath("/settings/presentation");
  back(`Deleted "${slide.title}".`);
}

export async function saveTimelineAction(f: FormData) {
  const { user } = await requirePriceBookAdmin();
  const text = s(f, "timeline").slice(0, 4000);
  await setSetting("proposal.timeline", text, user.id);
  await audit(user.id, "setting", "proposal.timeline", "update", { length: text.length });
  revalidatePath("/settings/presentation");
  back("Timeline saved.");
}

/** Home page quotes of the day: one per line, "quote | who said it". Empty goes back to the built-in list. */
export async function saveHomeQuotesAction(f: FormData) {
  const { user } = await requirePriceBookAdmin();
  const text = s(f, "quotes").slice(0, 20000);
  await setSetting("home.quotes", text, user.id);
  await audit(user.id, "setting", "home.quotes", "update", { lines: text.split("\n").filter(Boolean).length });
  revalidatePath("/settings/presentation");
  revalidatePath("/");
  back(text ? "Quotes of the day saved." : "Back to the built-in quotes of the day.");
}

/** The banner at the top of every customer proposal: upload a photo, pick which part stays in view, or go back to the Ryze gradient. */
export async function saveBannerAction(f: FormData) {
  const { user } = await requirePriceBookAdmin();
  try {
    const pos = s(f, "position");
    if (["top", "center", "bottom"].includes(pos)) await setSetting("proposal.bannerPosition", pos, user.id);
    if (f.get("remove") === "on") {
      await removeBannerImage();
      await setSetting("proposal.bannerVersion", 0, user.id);
      await audit(user.id, "setting", "proposal.banner", "remove", {});
    } else {
      const file = f.get("photo");
      if (file instanceof File && file.size) {
        if (!file.type.startsWith("image/")) throw new Error("The banner must be an image (JPG or PNG).");
        if (file.size > 4_000_000) throw new Error("The banner photo is over 4 MB. Try a smaller copy (about 2000 pixels wide is plenty).");
        await saveBannerImage(file.type, Buffer.from(await file.arrayBuffer()), user.id);
        await setSetting("proposal.bannerVersion", Date.now(), user.id);
        await audit(user.id, "setting", "proposal.banner", "update", { size: file.size, mime: file.type });
      }
    }
  } catch (e) { redirect(`/settings/presentation?error=${encodeURIComponent((e as Error).message)}#banner`); }
  revalidatePath("/settings/presentation");
  redirect(`/settings/presentation?ok=${encodeURIComponent("Proposal banner saved.")}#banner`);
}
