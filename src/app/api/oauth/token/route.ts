/** OAuth token endpoint for AI apps: sign-in code → tokens (PKCE), and refresh with rotation. */
import { SCOPE } from "@/lib/mcp/core";
import { exchangeCode, refresh } from "@/lib/mcp/oauth";
import { json, readBody, resourceOf } from "@/lib/mcp/http";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const b = await readBody(req);
  const expectedResource = resourceOf(req);
  const common = { clientId: b.client_id ?? "", resource: b.resource ?? null, expectedResource, scope: SCOPE };
  const out = b.grant_type === "authorization_code"
    ? await exchangeCode({ ...common, code: b.code ?? "", verifier: b.code_verifier ?? "", redirectUri: b.redirect_uri ?? "" })
    : b.grant_type === "refresh_token"
      ? await refresh({ ...common, token: b.refresh_token ?? "" })
      : { error: "unsupported_grant_type" as const, error_description: "Use authorization_code or refresh_token." };
  return json(out, "error" in out ? 400 : 200, { Pragma: "no-cache" });
}
