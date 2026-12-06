/** "Connect with Facebook" on /social/connect: off to Meta's sign-in, which comes back to /api/social/instagram/callback. */
import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { canEditSocial } from "@/lib/social-rules";
import { fbAuthorizeUrl } from "@/lib/instagram";

const back = (req: Request, q: string) => NextResponse.redirect(new URL(`/social/connect?${q}`, req.url));

export async function GET(req: Request) {
  const s = await getSession();
  if (!s) return NextResponse.redirect(new URL("/login", req.url));
  if (!canEditSocial(s.perms)) return NextResponse.redirect(new URL("/social", req.url));
  const state = randomBytes(16).toString("hex");
  try {
    const url = await fbAuthorizeUrl(state);
    (await cookies()).set("ig_state", state, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 900 });
    return NextResponse.redirect(url);
  } catch (e) {
    return back(req, new URLSearchParams({ error: (e as Error).message }).toString());
  }
}
