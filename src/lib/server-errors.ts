/**
 * Every server error, with its error code, screen and person (David 2026-12-30: a photo of "Error code: 3531561874" couldn't
 * be traced to a screen). Called by src/instrumentation.ts; listed on Bug reports for the Owner and Admins.
 * Kept in the audit log: entity "server_error", entityId = the error code on the screen.
 */
import { jwtVerify } from "jose";
import { db } from "./db";

export type ServerError = { route: string; type: string; method: string; message: string; stack: string; device: string };
type Ctx = { routePath: string; routeType: string };
type Req = { method: string; headers: NodeJS.Dict<string | string[]> };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
/** Folder names like (app) aren't part of the address people see. */
export const cleanRoute = (r: string) => r.replace(/\/\([^)]*\)/g, "").replace(/\/(page|route)$/, "") || "/";

export function describeError(error: unknown, req: Req, ctx: Ctx): { code: string; info: ServerError } {
  const e = error instanceof Error ? error : new Error(String(error));
  return { code: String((e as { digest?: unknown }).digest ?? "none").slice(0, 80), info: {
    // The route's pattern (/q/[token]), never the real address: customer links hold a private token.
    route: cleanRoute(ctx.routePath), type: ctx.routeType, method: req.method,
    message: e.message.replace(/\s+/g, " ").trim().slice(0, 600), stack: (e.stack ?? "").split("\n").filter((l) => /^\s+at /.test(l)).slice(0, 14).join("\n").slice(0, 3000),
    device: one(req.headers["user-agent"]).slice(0, 250) } };
}

async function whoIs(req: Req) {
  const token = one(req.headers.cookie).match(/(?:^|;\s*)ryze_session=([^;]+)/)?.[1];
  if (!token || !process.env.AUTH_SECRET) return null;
  try { return String((await jwtVerify(token, new TextEncoder().encode(process.env.AUTH_SECRET))).payload.sub ?? "") || null; } catch { return null; }
}

/** Never throws. If the database itself is what failed, it waits a moment and tries once more. */
export async function recordServerError(error: unknown, req: Req, ctx: Ctx) {
  const { code, info } = describeError(error, req, ctx);
  console.error(`[server error ${code}] ${info.type} ${info.route}: ${info.message}`);
  const userId = await whoIs(req);
  const save = (id: string | null) => db.auditLog.create({ data: { userId: id, entity: "server_error", entityId: code, action: info.type, changes: info }, select: { id: true } });
  try { await save(userId); } catch {
    await new Promise((r) => setTimeout(r, 1500));
    await save(null).catch((e) => console.error("[server error] not saved", (e as Error).message));
  }
}

export async function recentServerErrors(take = 30) {
  const rows = await db.auditLog.findMany({ where: { entity: "server_error", createdAt: { gte: new Date(Date.now() - 30 * 86_400_000) } }, orderBy: { createdAt: "desc" }, take,
    select: { id: true, entityId: true, createdAt: true, changes: true, user: { select: { name: true } } } });
  return rows.map((r) => ({ id: r.id, code: r.entityId, at: r.createdAt, who: r.user?.name ?? null, ...(r.changes as unknown as ServerError) }));
}
