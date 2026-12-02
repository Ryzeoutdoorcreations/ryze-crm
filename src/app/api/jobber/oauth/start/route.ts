/** "Connect Jobber": sends the Owner to Jobber's sign-in page (OAuth with PKCE). */
import { NextResponse } from "next/server";
import { authorizeUrl, jobberConfigured, pkcePair } from "@/lib/jobber/api";
import { ownerSession, redirectUri } from "@/lib/jobber/access";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!(await ownerSession())) return new Response("Owners only", { status: 403 });
  if (!jobberConfigured()) return NextResponse.redirect(new URL("/settings/jobber?error=missing_keys", req.url));
  const { verifier, challenge, state } = pkcePair();
  const res = NextResponse.redirect(authorizeUrl(redirectUri(req), state, challenge));
  res.cookies.set("jobber_oauth", JSON.stringify({ state, verifier }), { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/api/jobber/oauth", maxAge: 600 });
  return res;
}
