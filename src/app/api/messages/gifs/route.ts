/** GIF search for Messages (GIPHY; Google shut down Tenor's API in 2026). Needs GIPHY_API_KEY in Netlify. */
import { chatSession, noStore } from "../_session";

export const dynamic = "force-dynamic";

type Img = { url?: string; width?: string; height?: string };
type Gif = { id: string; title: string; images: Record<string, Img> };

export async function GET(req: Request) {
  const r = await chatSession();
  if ("error" in r) return r.error;
  const key = process.env.GIPHY_API_KEY;
  if (!key) return Response.json({ setup: true, gifs: [] }, { headers: noStore });
  const q = new URL(req.url).searchParams.get("q")?.trim().slice(0, 50) ?? "";
  const params = new URLSearchParams({ api_key: key, limit: "24", rating: "pg-13", bundle: "messaging_non_clips", ...(q ? { q, lang: "en" } : {}) });
  try {
    const res = await fetch(`https://api.giphy.com/v1/gifs/${q ? "search" : "trending"}?${params}`, { cache: "no-store", signal: AbortSignal.timeout(6000) });
    if (!res.ok) return Response.json({ error: res.status === 429 ? "Too many GIF searches this hour. Try again soon." : "GIF search isn't working right now.", gifs: [] }, { headers: noStore });
    const data = ((await res.json()).data ?? []) as Gif[];
    const gifs = data.map((g) => {
      const small = g.images.fixed_width_downsampled ?? g.images.fixed_width ?? g.images.downsized;
      const full = g.images.downsized_medium ?? g.images.downsized ?? g.images.original;
      return { id: g.id, title: g.title, preview: small?.url, url: full?.url?.split("?")[0], w: Number(small?.width) || 200, h: Number(small?.height) || 150 };
    }).filter((g) => g.preview && g.url);
    return Response.json({ gifs }, { headers: { "Cache-Control": "private, max-age=300" } });
  } catch {
    return Response.json({ error: "GIF search isn't working right now.", gifs: [] }, { headers: noStore });
  }
}
