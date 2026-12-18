/** OAuth dynamic client registration (RFC 7591) for AI apps. Registering grants nothing: a RyzeOS person still has to approve it. */
import { redirectOk } from "@/lib/mcp/core";
import { registerClient } from "@/lib/mcp/oauth";
import { json } from "@/lib/mcp/http";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const uris: unknown[] = Array.isArray(body?.redirect_uris) ? body.redirect_uris : [];
  if (!uris.length || uris.length > 10 || !uris.every(redirectOk)) return json({ error: "invalid_redirect_uri", error_description: "redirect_uris must be https (or http on localhost)." }, 400);
  if (body?.token_endpoint_auth_method && body.token_endpoint_auth_method !== "none") return json({ error: "invalid_client_metadata", error_description: "Only public clients (token_endpoint_auth_method none) with PKCE." }, 400);
  // A flood of registrations is the only thing anyone can do here without signing in.
  if ((await db.externalClient.count({ where: { createdAt: { gte: new Date(Date.now() - 3600_000) } } })) >= 30) return json({ error: "temporarily_unavailable" }, 429);
  const name = typeof body?.client_name === "string" ? body.client_name : "AI app";
  const clientId = await registerClient(name, uris as string[]);
  return json({ client_id: clientId, client_id_issued_at: Math.floor(Date.now() / 1000), client_name: name, redirect_uris: uris,
    grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], token_endpoint_auth_method: "none" }, 201);
}
