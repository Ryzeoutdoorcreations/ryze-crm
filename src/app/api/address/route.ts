/** Address suggestions for the lead forms: ?q=text for suggestions, ?id=placeId to fill in the street, city and zip. Staff only. */
import { getSession } from "@/lib/auth";
import { addressDetails, suggestAddresses } from "@/lib/places";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!(await getSession())) return Response.json({ error: "Sign in first." }, { status: 401 });
  const u = new URL(req.url);
  const session = (u.searchParams.get("session") ?? "").slice(0, 64);
  try {
    const id = u.searchParams.get("id");
    if (id) return Response.json({ address: await addressDetails(id, session) });
    return Response.json({ suggestions: await suggestAddresses((u.searchParams.get("q") ?? "").slice(0, 200), session) }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[address]", e);
    // The form still works as plain text boxes, so a lookup problem never blocks adding a lead.
    return Response.json({ suggestions: [], error: "Address lookup isn't working right now." });
  }
}
