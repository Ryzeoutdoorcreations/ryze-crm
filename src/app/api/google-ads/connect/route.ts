/** Owner presses "Connect Google Ads": off to Google's sign-in, which comes back to /api/public/google-ads/callback. */
import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { adsAuthorizeUrl, adsKeysSet } from "@/lib/google-ads";
import { integrationOn } from "@/lib/integration-switch";

const back = (req: Request, q: string) => NextResponse.redirect(new URL(`/settings/integrations?${q}#googleads`, req.url));

export async function GET(req: Request) {
  const s = await getSession();
  if (!s) return NextResponse.redirect(new URL("/login", req.url));
  if (s.user.role.key !== "owner") return back(req, `error=${encodeURIComponent("Only the Owner can connect Google Ads.")}`);
  if (!(await integrationOn("googleads"))) return back(req, `error=${encodeURIComponent("Google Ads is switched off. Switch it on first.")}`);
  if (!adsKeysSet()) return back(req, `error=${encodeURIComponent("Add GOOGLE_ADS_CLIENT_ID and GOOGLE_ADS_CLIENT_SECRET in Netlify first (see the steps on the Google Ads card).")}`);
  const state = randomBytes(16).toString("hex");
  (await cookies()).set("gads_state", state, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 600 });
  return NextResponse.redirect(adsAuthorizeUrl(state, s.user.email));
}
