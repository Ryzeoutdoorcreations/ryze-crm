/** Intuit sends the Owner back here after they approve RyzeOS (must match the Redirect URI in the Intuit developer app). */
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { qboFinishConnect } from "@/lib/quickbooks";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const back = (q: string) => NextResponse.redirect(new URL(`/settings/integrations?${q}#quickbooks`, req.url));
  const s = await getSession();
  if (!s) return NextResponse.redirect(new URL("/login", req.url));
  if (s.user.role.key !== "owner") return back(`error=${encodeURIComponent("Only the Owner can connect QuickBooks.")}`);
  const jar = await cookies();
  const expected = jar.get("qbo_state")?.value;
  jar.delete("qbo_state");
  if (url.searchParams.get("error")) return back(`error=${encodeURIComponent(url.searchParams.get("error") === "access_denied" ? "QuickBooks wasn't connected (you pressed Cancel)." : `Intuit said: ${url.searchParams.get("error")}`)}`);
  const code = url.searchParams.get("code"), realmId = url.searchParams.get("realmId"), state = url.searchParams.get("state");
  if (!code || !realmId || !state || state !== expected) return back(`error=${encodeURIComponent("That QuickBooks sign-in link was old or opened in another browser. Press Connect to QuickBooks again.")}`);
  try {
    const t = await qboFinishConnect(code, realmId, s.user.id);
    await audit(s.user.id, "integration", "quickbooks", "connect", { realmId, company: t.companyName });
    return back(`ok=${encodeURIComponent(`Connected to QuickBooks${t.companyName ? ` (${t.companyName})` : ""}. Now pick the start date and accounts below, then press Save.`)}`);
  } catch (e) {
    return back(`error=${encodeURIComponent((e as Error).message)}`);
  }
}
