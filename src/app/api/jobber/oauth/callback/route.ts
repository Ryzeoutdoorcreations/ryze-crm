/** Jobber sends the Owner back here after they allow access. Tokens are saved encrypted on the server. */
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { exchangeCode } from "@/lib/jobber/api";
import { ownerSession, redirectUri } from "@/lib/jobber/access";
import { audit } from "@/lib/audit";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const s = await ownerSession();
  if (!s) return new Response("Owners only", { status: 403 });
  const url = new URL(req.url);
  const back = (q: string) => { const r = NextResponse.redirect(new URL(`/settings/jobber?${q}`, req.url)); r.cookies.delete({ name: "jobber_oauth", path: "/api/jobber/oauth" }); return r; };
  let saved: { state?: string; verifier?: string } = {};
  try { saved = JSON.parse((await cookies()).get("jobber_oauth")?.value ?? "{}"); } catch { /* missing */ }
  if (url.searchParams.get("error")) return back(`error=${encodeURIComponent(url.searchParams.get("error_description") ?? url.searchParams.get("error")!)}`);
  const code = url.searchParams.get("code");
  if (!code || !saved.state || saved.state !== url.searchParams.get("state") || !saved.verifier) return back("error=The+sign-in+link+expired.+Tap+Connect+Jobber+again.");
  try {
    await exchangeCode(code, redirectUri(req), saved.verifier, s.user.id);
    await audit(s.user.id, "jobber", "oauth", "connect");
    return back("connected=1");
  } catch (e) {
    return back(`error=${encodeURIComponent((e as Error).message.slice(0, 200))}`);
  }
}
