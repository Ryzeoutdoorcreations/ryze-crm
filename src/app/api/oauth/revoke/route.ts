/** OAuth token revocation (RFC 7009): revoking either token ends that AI app's connection. Always 200. */
import { revokeToken } from "@/lib/mcp/oauth";
import { json, readBody } from "@/lib/mcp/http";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const b = await readBody(req);
  if (b.token) await revokeToken(b.token);
  return json({});
}
