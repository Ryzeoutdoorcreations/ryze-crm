/** A sign-in link from a text or email: sets the portal cookie and opens the portal. */
import { NextResponse, type NextRequest } from "next/server";
import { redeemLoginLink } from "@/lib/portal";

export async function GET(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const ok = await redeemLoginLink(token);
  // Use the address the person typed (see middleware.ts): on Netlify req.url carries the netlify.app host.
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  const proto = req.headers.get("x-forwarded-proto") ?? req.nextUrl.protocol.replace(":", "");
  const base = host ? `${proto}://${host}` : req.url;
  return NextResponse.redirect(new URL(ok ? "/portal" : "/portal?expired=1", base), 303);
}
