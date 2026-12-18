import "server-only";
/** Addresses and HTTP bits shared by the MCP and OAuth routes. */
import { canonicalResource, SCOPE } from "./core";

/** This site's origin as the caller typed it (ryzeos.net, a deploy preview, or localhost). Netlify's req.url carries the netlify.app host. */
export function originOf(req: Request) {
  const h = req.headers;
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? new URL(req.url).host;
  const proto = (h.get("x-forwarded-proto") ?? new URL(req.url).protocol.replace(":", "")).split(",")[0].trim();
  return `${proto}://${host}`;
}
export const resourceOf = (req: Request) => canonicalResource(originOf(req));
export const resourceMetadataUrl = (req: Request) => `${originOf(req)}/.well-known/oauth-protected-resource/api/mcp`;

export const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });

/** 401 that tells the AI app where to sign in (RFC 9728 §5.1). */
export const unauthorized = (req: Request, desc = "Sign in to RyzeOS first.") =>
  json({ error: "invalid_token", error_description: desc }, 401, {
    "WWW-Authenticate": `Bearer resource_metadata="${resourceMetadataUrl(req)}", scope="${SCOPE}", error="invalid_token", error_description="${desc.replace(/"/g, "'")}"`,
  });

/** Form or JSON body, as a plain string map. */
export async function readBody(req: Request): Promise<Record<string, string>> {
  const type = req.headers.get("content-type") ?? "";
  if (type.includes("application/json")) {
    const j = await req.json().catch(() => ({}));
    return Object.fromEntries(Object.entries(j ?? {}).map(([k, v]) => [k, Array.isArray(v) ? JSON.stringify(v) : String(v)]));
  }
  const text = await req.text().catch(() => "");
  return Object.fromEntries(new URLSearchParams(text));
}

/** Browser pages on other sites must not call the MCP server (DNS-rebinding / cross-site protection). Server-to-server calls send no Origin. */
const TRUSTED_ORIGINS = ["https://chatgpt.com", "https://chat.openai.com", "https://claude.ai", "https://claude.com", "https://grok.com"];
export function originAllowed(req: Request) {
  const o = req.headers.get("origin");
  if (!o) return true;
  if (o === originOf(req) || TRUSTED_ORIGINS.includes(o)) return true;
  try { return ["localhost", "127.0.0.1"].includes(new URL(o).hostname); } catch { return false; }
}
