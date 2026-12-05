/** Owner presses "Connect to QuickBooks": off to Intuit's sign-in, which comes back to /api/quickbooks/callback. */
import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { qboAuthorizeUrl, qboKeysSet } from "@/lib/quickbooks";

const back = (req: Request, q: string) => NextResponse.redirect(new URL(`/settings/integrations?${q}#quickbooks`, req.url));

export async function GET(req: Request) {
  const s = await getSession();
  if (!s) return NextResponse.redirect(new URL("/login", req.url));
  if (s.user.role.key !== "owner") return back(req, `error=${encodeURIComponent("Only the Owner can connect QuickBooks.")}`);
  if (!qboKeysSet()) return back(req, `error=${encodeURIComponent("Add QBO_CLIENT_ID and QBO_CLIENT_SECRET in Netlify first (see the steps on the QuickBooks card).")}`);
  const state = randomBytes(16).toString("hex");
  (await cookies()).set("qbo_state", state, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 600 });
  return NextResponse.redirect(qboAuthorizeUrl(state));
}
