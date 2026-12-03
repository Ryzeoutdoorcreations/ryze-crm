/** Satellite map tiles for the site drawing screen (signed-in staff only). See satelliteTile in src/lib/site-drawings.ts. */
import { getSession } from "@/lib/auth";
import { satelliteTile } from "@/lib/site-drawings";

export async function GET(_req: Request, { params }: { params: Promise<{ z: string; x: string; y: string }> }) {
  if (!(await getSession())) return new Response("Sign in", { status: 401 });
  const p = await params;
  const [z, x, y] = [p.z, p.x, p.y].map((v) => Number(v.replace(/\.\w+$/, "")));
  if (![z, x, y].every(Number.isInteger) || z < 0 || z > 22 || x < 0 || y < 0 || x >= 2 ** z || y >= 2 ** z) return new Response("Bad tile", { status: 400 });
  const t = await satelliteTile(z, x, y);
  if (!t) return new Response("No imagery", { status: 404, headers: { "Cache-Control": "no-store" } });
  return new Response(t.body, { headers: { "Content-Type": t.mime, "Cache-Control": "private, max-age=604800", "X-Imagery": t.source, "X-Content-Type-Options": "nosniff" } });
}
