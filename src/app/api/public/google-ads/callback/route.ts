/**
 * Google sends the Owner back here after they allow RyzeOS to read Google Ads (must match the redirect URI in the
 * Google Cloud OAuth client exactly). Needs the Owner's RyzeOS sign-in in the same browser and the one-time state cookie
 * set by /api/google-ads/connect.
 */
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { adsFinishConnect, getAdsConfig, syncGoogleAds } from "@/lib/google-ads";

export const maxDuration = 26;

export async function GET(req: Request) {
  const url = new URL(req.url);
  const back = (q: string) => NextResponse.redirect(new URL(`/settings/integrations?${q}#googleads`, req.url));
  const s = await getSession();
  if (!s) return NextResponse.redirect(new URL("/login", req.url));
  if (s.user.role.key !== "owner") return back(`error=${encodeURIComponent("Only the Owner can connect Google Ads.")}`);
  const jar = await cookies();
  const expected = jar.get("gads_state")?.value;
  jar.set("gads_state", "", { path: "/", maxAge: 0 });
  const error = url.searchParams.get("error");
  if (error) return back(`error=${encodeURIComponent(error === "access_denied" ? "Google Ads wasn't connected (you pressed Cancel)." : `Google said: ${error}`)}`);
  const code = url.searchParams.get("code"), state = url.searchParams.get("state");
  if (!code || !state || !expected || state !== expected) return back(`error=${encodeURIComponent("That Google sign-in link was old or opened in another browser. Press Connect Google Ads again on a computer.")}`);
  try {
    const r = await adsFinishConnect(code, s.user.id);
    await audit(s.user.id, "integration", "googleads", "connect", { googleEmail: r.googleEmail, accounts: r.accessible.length });
    if (r.listError) return back(`error=${encodeURIComponent(`Signed in${r.googleEmail ? ` as ${r.googleEmail}` : ""}, but Google Ads didn't answer yet: ${r.listError}`)}`);
    const cfg = await getAdsConfig();
    if (!cfg.customerId) return back(`ok=${encodeURIComponent(`Connected${r.googleEmail ? ` as ${r.googleEmail}` : ""}. Now pick which Google Ads account to read below and press Save.`)}`);
    const run = await syncGoogleAds();
    return back(run.ok
      ? `ok=${encodeURIComponent(`Connected${r.googleEmail ? ` as ${r.googleEmail}` : ""}. First pull: $${(run.spendTotal ?? 0).toLocaleString("en-US", { minimumFractionDigits: 2 })} spend and ${run.lsaLeads ?? 0} LSA leads in the last 30 days.`)}`
      : `error=${encodeURIComponent(`Connected, but the first pull didn't work: ${run.error}`)}`);
  } catch (e) {
    return back(`error=${encodeURIComponent((e as Error).message)}`);
  }
}
