import { createHmac, timingSafeEqual } from "node:crypto";

/** Key for the Website lead link (/api/public/leads). Made from AUTH_SECRET, so no Netlify setup is needed. */
export const websiteLeadKey = () => createHmac("sha256", process.env.AUTH_SECRET ?? "").update("ryze-website-leads").digest("hex").slice(0, 32);
export function websiteLeadKeyOk(given: string | null) {
  if (!given || !process.env.AUTH_SECRET) return false;
  const a = Buffer.from(given), b = Buffer.from(websiteLeadKey());
  return a.length === b.length && timingSafeEqual(a, b);
}
/** Setting row holding the last lead the link received, shown on Settings > Integrations so a test can be checked. */
export const WEBSITE_LEAD_LAST = "leads.websiteLast";
export type WebsiteLeadLast = { at: number; name: string; source: string };
