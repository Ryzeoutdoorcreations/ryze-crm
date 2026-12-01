/**
 * Address suggestions for the public booking page (/book). Same as /api/address, but instead of a login it needs the
 * signed ticket the booking form was shown with, so the Google key can't be used by anyone outside that page.
 */
import { addressDetails, suggestAddresses } from "@/lib/places";
import { ticketValid } from "@/lib/booking";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const u = new URL(req.url);
  if (!ticketValid(u.searchParams.get("t") ?? "")) return Response.json({ suggestions: [] }, { status: 401 });
  const session = (u.searchParams.get("session") ?? "").slice(0, 64);
  try {
    const id = u.searchParams.get("id");
    if (id) return Response.json({ address: await addressDetails(id, session) });
    return Response.json({ suggestions: await suggestAddresses((u.searchParams.get("q") ?? "").slice(0, 200), session) }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[public address]", e);
    return Response.json({ suggestions: [] });
  }
}
