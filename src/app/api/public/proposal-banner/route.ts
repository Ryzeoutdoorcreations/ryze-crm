/** The proposal banner photo (Settings > Presentation). Public: it's company branding shown on every customer proposal.
 *  The ?v= version changes on each upload, so it can be cached for good. */
import { bannerImage } from "@/lib/proposal-banner";

export async function GET() {
  const img = await bannerImage();
  if (!img) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(img.data), { headers: { "Content-Type": img.mime, "Cache-Control": "public, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" } });
}
