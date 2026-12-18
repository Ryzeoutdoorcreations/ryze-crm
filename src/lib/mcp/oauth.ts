import "server-only";
/**
 * RyzeOS's own OAuth 2.1 sign-in for outside AI apps (MCP authorization spec 2025-11-25): dynamic client registration,
 * authorization code + PKCE S256, access tokens bound to this server's address, refresh tokens rotated on every use with
 * replay detection (a reused refresh token or sign-in code revokes the whole connection). Only token hashes are stored.
 */
import { db } from "../db";
import { audit } from "../audit";
import { mergePermissions, ownRecordsLimits, type PermissionMap } from "../permissions";
import { ACCESS_TTL_S, CODE_TTL_S, REFRESH_TTL_S, ROLES_ALLOWED, cleanConfig, hashToken, newToken, pkceOk, sameResource, type Area, type McpConfig } from "./core";

const CONFIG_KEY = "mcp.config";

export async function getMcpConfig(): Promise<McpConfig> {
  const row = await db.setting.findUnique({ where: { key: CONFIG_KEY } });
  return cleanConfig(row?.value);
}
export async function saveMcpConfig(cfg: McpConfig, userId: string) {
  const value = cleanConfig(cfg);
  await db.setting.upsert({ where: { key: CONFIG_KEY }, update: { value, updatedById: userId }, create: { key: CONFIG_KEY, value, updatedById: userId } });
}

/** Whether this person may connect an outside AI right now. */
export async function mayConnect(userId: string, cfg?: McpConfig): Promise<string | null> {
  const c = cfg ?? (await getMcpConfig());
  if (!c.enabled) return "Outside AI access is switched off in RyzeOS (Settings › AI agents).";
  if (!c.allowedUserIds.includes(userId)) return "Your login isn't on the list of people allowed to connect an outside AI.";
  const u = await db.user.findUnique({ where: { id: userId }, select: { active: true, deletedAt: true, role: { select: { key: true } } } });
  if (!u?.active || u.deletedAt) return "This login is not active.";
  if (!ROLES_ALLOWED.includes(u.role.key)) return "Only the Owner can connect an outside AI for now.";
  return null;
}

/** The same session shape the app builds from the login cookie (src/lib/auth.ts getSession), for a user id. */
export async function sessionForUser(userId: string) {
  const user = await db.user.findUnique({ where: { id: userId }, include: { role: true, crewMember: { select: { id: true } } } });
  if (!user || !user.active || user.deletedAt) return null;
  const perms = ownRecordsLimits(mergePermissions(user.role.permissions as PermissionMap, user.permissionOverrides as PermissionMap | null), user.role.ownRecordsOnly);
  return { user, perms };
}

// ── Registration ──

export async function registerClient(name: string, redirectUris: string[]) {
  const clientId = newToken("ryzeai");
  await db.externalClient.create({ data: { clientId, name: name.slice(0, 80) || "AI app", redirectUris } });
  return clientId;
}
export const findClient = (clientId: string) => db.externalClient.findUnique({ where: { clientId } });

// ── Consent → code ──

export async function createGrantAndCode(o: { clientId: string; clientName: string; userId: string; scopes: Area[]; resource: string; redirectUri: string; codeChallenge: string }) {
  const grant = await db.externalGrant.create({ data: { clientId: o.clientId, clientName: o.clientName, userId: o.userId, scopes: o.scopes, resource: o.resource } });
  const code = newToken("ryzecode");
  await db.externalAuthCode.create({ data: { codeHash: hashToken(code), grantId: grant.id, redirectUri: o.redirectUri, codeChallenge: o.codeChallenge, expiresAt: new Date(Date.now() + CODE_TTL_S * 1000) } });
  await audit(o.userId, "external_grant", grant.id, "create", { client: o.clientName, scopes: o.scopes });
  return code;
}

export async function revokeGrant(grantId: string, why: string, byUserId: string | null) {
  const g = await db.externalGrant.updateMany({ where: { id: grantId, revokedAt: null }, data: { revokedAt: new Date(), revokedWhy: why } });
  await db.externalToken.deleteMany({ where: { grantId } });
  if (g.count) await audit(byUserId, "external_grant", grantId, "revoke", { why });
  return g.count > 0;
}

/** Owner's "Disconnect all": every connection ends at once. */
export async function revokeAll(why: string, byUserId: string) {
  const open = await db.externalGrant.findMany({ where: { revokedAt: null }, select: { id: true } });
  for (const g of open) await revokeGrant(g.id, why, byUserId);
  return open.length;
}

type TokenErr = { error: "invalid_grant" | "invalid_request" | "invalid_client" | "invalid_target" | "access_denied"; error_description: string };
type TokenPair = { access_token: string; token_type: "Bearer"; expires_in: number; refresh_token: string; scope: string };

async function issuePair(grantId: string, scope: string): Promise<TokenPair> {
  const access = newToken("ryzeat"), refresh = newToken("ryzert");
  const now = Date.now();
  await db.externalToken.createMany({ data: [
    { kind: "access", tokenHash: hashToken(access), grantId, expiresAt: new Date(now + ACCESS_TTL_S * 1000) },
    { kind: "refresh", tokenHash: hashToken(refresh), grantId, expiresAt: new Date(now + REFRESH_TTL_S * 1000) },
  ] });
  // Expired tokens of this connection are no use to anyone.
  await db.externalToken.deleteMany({ where: { grantId, expiresAt: { lt: new Date(now) } } });
  return { access_token: access, token_type: "Bearer", expires_in: ACCESS_TTL_S, refresh_token: refresh, scope };
}

/** grant_type=authorization_code */
export async function exchangeCode(o: { code: string; verifier: string; redirectUri: string; clientId: string; resource: string | null; expectedResource: string; scope: string }): Promise<TokenPair | TokenErr> {
  const row = await db.externalAuthCode.findUnique({ where: { codeHash: hashToken(o.code) } });
  if (!row) return { error: "invalid_grant", error_description: "Unknown sign-in code." };
  const grant = await db.externalGrant.findUnique({ where: { id: row.grantId } });
  if (!grant || grant.revokedAt) return { error: "invalid_grant", error_description: "This connection was revoked." };
  // A code used twice means someone copied it: end the connection (OAuth 2.1 §4.1.3).
  const used = await db.externalAuthCode.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: new Date() } });
  if (!used.count) { await revokeGrant(grant.id, "code_replay", null); return { error: "invalid_grant", error_description: "Sign-in code already used." }; }
  if (row.expiresAt < new Date()) return { error: "invalid_grant", error_description: "Sign-in code expired." };
  if (grant.clientId !== o.clientId) return { error: "invalid_grant", error_description: "Code was issued to a different app." };
  if (row.redirectUri !== o.redirectUri) return { error: "invalid_grant", error_description: "redirect_uri doesn't match." };
  if (!pkceOk(o.verifier, row.codeChallenge)) return { error: "invalid_grant", error_description: "PKCE check failed." };
  if (o.resource && !sameResource(o.resource, o.expectedResource)) return { error: "invalid_target", error_description: "Tokens here are only for this RyzeOS MCP server." };
  const why = await mayConnect(grant.userId);
  if (why) return { error: "access_denied", error_description: why };
  return issuePair(grant.id, o.scope);
}

/** grant_type=refresh_token: the old refresh token is spent; using it again revokes the connection. */
export async function refresh(o: { token: string; clientId: string; resource: string | null; expectedResource: string; scope: string }): Promise<TokenPair | TokenErr> {
  const row = await db.externalToken.findUnique({ where: { tokenHash: hashToken(o.token) } });
  if (!row || row.kind !== "refresh") return { error: "invalid_grant", error_description: "Unknown refresh token." };
  const grant = await db.externalGrant.findUnique({ where: { id: row.grantId } });
  if (!grant || grant.revokedAt) return { error: "invalid_grant", error_description: "This connection was revoked." };
  if (grant.clientId !== o.clientId) return { error: "invalid_grant", error_description: "Token was issued to a different app." };
  const spent = await db.externalToken.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: new Date() } });
  if (!spent.count) { await revokeGrant(grant.id, "refresh_replay", null); return { error: "invalid_grant", error_description: "Refresh token already used; the connection was ended for safety." }; }
  if (row.expiresAt < new Date()) return { error: "invalid_grant", error_description: "Refresh token expired. Connect again." };
  if (o.resource && !sameResource(o.resource, o.expectedResource)) return { error: "invalid_target", error_description: "Tokens here are only for this RyzeOS MCP server." };
  const why = await mayConnect(grant.userId);
  if (why) return { error: "access_denied", error_description: why };
  return issuePair(grant.id, o.scope);
}

/** RFC 7009: revoking either token of a connection ends the connection. Unknown tokens are ignored. */
export async function revokeToken(token: string) {
  const row = await db.externalToken.findUnique({ where: { tokenHash: hashToken(token) } });
  if (row) await revokeGrant(row.grantId, "by_app", null);
}

/** Checks a Bearer token for /api/mcp: known, an access token, not expired, connection open and for THIS server. */
export async function checkAccess(token: string, expectedResource: string) {
  const row = await db.externalToken.findUnique({ where: { tokenHash: hashToken(token) } });
  if (!row || row.kind !== "access" || row.expiresAt < new Date()) return null;
  const grant = await db.externalGrant.findUnique({ where: { id: row.grantId } });
  if (!grant || grant.revokedAt || !sameResource(grant.resource, expectedResource)) return null;
  return grant;
}
