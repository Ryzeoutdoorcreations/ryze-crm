/**
 * RyzeOS MCP server for outside AI apps (ChatGPT and its Dots, Claude, Grok). Read-only. Streamable HTTP, stateless:
 * each POST carries one JSON-RPC message (or a list) and gets one JSON answer. No GET stream, no sessions.
 * Sign-in: RyzeOS OAuth (src/lib/mcp/oauth.ts). Off unless an Owner switches it on in Settings › AI agents.
 */
import { checkAccess } from "@/lib/mcp/oauth";
import { handleRpc } from "@/lib/mcp/server";
import { json, originAllowed, resourceOf, unauthorized } from "@/lib/mcp/http";

export const dynamic = "force-dynamic";
export const maxDuration = 26;

export async function POST(req: Request) {
  if (!originAllowed(req)) return json({ error: "Origin not allowed" }, 403);
  const auth = req.headers.get("authorization") ?? "";
  const token = /^Bearer\s+(\S+)$/i.exec(auth)?.[1];
  if (!token) return unauthorized(req);
  const grant = await checkAccess(token, resourceOf(req));
  if (!grant) return unauthorized(req, "The token is missing, expired, revoked or not for this server.");
  const body = await req.json().catch(() => undefined);
  if (body === undefined) return json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, 400);
  if (Array.isArray(body)) {
    if (body.length > 10) return json({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "At most 10 messages per request" } }, 400);
    const out = (await Promise.all(body.map((m) => handleRpc(m, grant)))).filter(Boolean);
    return out.length ? json(out) : new Response(null, { status: 202 });
  }
  const out = await handleRpc(body, grant);
  return out ? json(out) : new Response(null, { status: 202 });
}

/** No server-to-client stream (stateless server). */
export const GET = () => new Response("Method Not Allowed", { status: 405, headers: { Allow: "POST" } });
export const DELETE = GET;
