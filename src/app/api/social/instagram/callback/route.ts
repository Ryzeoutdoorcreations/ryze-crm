/** Meta sends the person back here after "Connect with Facebook" (this URL must be in the Meta app's Valid OAuth Redirect URIs). */
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import { canEditSocial } from "@/lib/social-rules";
import { fbFinishConnect } from "@/lib/instagram";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const to = (path: string, q: Record<string, string>) => NextResponse.redirect(new URL(`${path}?${new URLSearchParams(q)}`, req.url));
  const s = await getSession();
  if (!s) return NextResponse.redirect(new URL("/login", req.url));
  if (!canEditSocial(s.perms)) return NextResponse.redirect(new URL("/social", req.url));
  const jar = await cookies();
  const expected = jar.get("ig_state")?.value;
  jar.delete("ig_state");
  const err = url.searchParams.get("error");
  if (err) {
    const why = url.searchParams.get("error_reason") === "user_denied" || err === "access_denied"
      ? "Instagram wasn't connected (you pressed Cancel)."
      : `Facebook said: ${url.searchParams.get("error_description") || err}`;
    return to("/social/connect", { error: why });
  }
  const code = url.searchParams.get("code"), state = url.searchParams.get("state");
  if (!code || !state || state !== expected) return to("/social/connect", { error: "That Facebook sign-in link was old or opened in another browser. Press Connect with Facebook again." });
  try {
    const name = await fbFinishConnect(code, s.user.id);
    revalidatePath("/social");
    return to("/social", { ok: `Connected to @${name}. Scheduled posts will go out on time.` });
  } catch (e) {
    return to("/social/connect", { error: (e as Error).message });
  }
}
