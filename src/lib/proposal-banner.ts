import { db } from "./db";
import { getSetting } from "./settings";

/** The fixed banner at the top of every customer proposal (Settings > Presentation). The photo lives in its own Setting row
 *  ("proposal.bannerImage", base64) so ordinary setting reads never load it; "proposal.bannerVersion" says whether one is set. */
export const BANNER_KEY = "proposal.bannerImage";
export const BANNER_GRADIENT = "bg-[linear-gradient(120deg,#0b0b14,#3b0f7a_45%,#c2187a_80%,#22d3ee)]";
const POSITIONS = { top: "object-top", center: "object-center", bottom: "object-bottom" } as const;

export async function proposalBanner(): Promise<{ url: string | null; position: string }> {
  const [v, pos] = await Promise.all([getSetting("proposal.bannerVersion"), getSetting("proposal.bannerPosition")]);
  return { url: v ? `/api/public/proposal-banner?v=${v}` : null, position: POSITIONS[pos as keyof typeof POSITIONS] ?? POSITIONS.center };
}

export async function bannerImage(): Promise<{ mime: string; data: Buffer } | null> {
  const row = await db.setting.findUnique({ where: { key: BANNER_KEY } });
  const v = row?.value as { mime?: string; data?: string } | null;
  return v?.mime && v.data ? { mime: v.mime, data: Buffer.from(v.data, "base64") } : null;
}

export async function saveBannerImage(mime: string, data: Buffer, userId: string) {
  const value = { mime, data: data.toString("base64") };
  await db.setting.upsert({ where: { key: BANNER_KEY }, update: { value, updatedById: userId }, create: { key: BANNER_KEY, value, updatedById: userId } });
}

export async function removeBannerImage() {
  await db.setting.deleteMany({ where: { key: BANNER_KEY } });
}
