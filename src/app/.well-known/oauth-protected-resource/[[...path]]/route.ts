/** OAuth Protected Resource Metadata (RFC 9728) for the MCP server: where AI apps sign in. Served at the root and at /api/mcp. */
import { SCOPE } from "@/lib/mcp/core";
import { json, originOf, resourceOf } from "@/lib/mcp/http";

export const dynamic = "force-dynamic";

export function GET(req: Request) {
  return json({ resource: resourceOf(req), authorization_servers: [originOf(req)], scopes_supported: [SCOPE], bearer_methods_supported: ["header"],
    resource_name: "RyzeOS (read-only)" }, 200, { "Access-Control-Allow-Origin": "*" });
}
