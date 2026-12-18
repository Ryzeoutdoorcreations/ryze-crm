/** OAuth Authorization Server Metadata (RFC 8414) for AI apps connecting to RyzeOS's MCP server. */
import { SCOPE } from "@/lib/mcp/core";
import { json, originOf } from "@/lib/mcp/http";

export const dynamic = "force-dynamic";

export function GET(req: Request) {
  const o = originOf(req);
  return json({
    issuer: o,
    authorization_endpoint: `${o}/oauth/authorize`,
    token_endpoint: `${o}/api/oauth/token`,
    registration_endpoint: `${o}/api/oauth/register`,
    revocation_endpoint: `${o}/api/oauth/revoke`,
    scopes_supported: [SCOPE],
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    revocation_endpoint_auth_methods_supported: ["none"],
  }, 200, { "Access-Control-Allow-Origin": "*" });
}
