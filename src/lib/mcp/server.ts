import "server-only";
/**
 * The MCP server itself (Streamable HTTP, stateless: one JSON answer per POST, no long-lived stream, which suits
 * Netlify functions). Speaks JSON-RPC: initialize, ping, tools/list, tools/call. Read-only tools only.
 *
 * Every tools/call: token → master switch + allowed person → connection's ticked areas → the person's own role
 * (the same Onyx lookup, with the same "own records only" filters the screens use) → rate limits → answer cleaned
 * (contact details masked, notes hidden) → one AgentCall row (inputs cleaned, answer never stored).
 */
import { db } from "../db";
import { toolsFor } from "../ai/tools";
import { MAX_ANSWER_CHARS, MCP_TOOLS, PER_DAY, PER_MINUTE, READ_ONLY, SERVER_INSTRUCTIONS, countRows, pickVersion, sanitizeAnswer, sanitizeForLog, type McpConfig } from "./core";
import { getMcpConfig, mayConnect, revokeGrant, sessionForUser } from "./oauth";

type Grant = { id: string; userId: string; clientName: string; scopes: string[] };
type Rpc = { jsonrpc?: string; id?: string | number | null; method?: unknown; params?: Record<string, unknown> };
type Session = NonNullable<Awaited<ReturnType<typeof sessionForUser>>>;

const ok = (id: Rpc["id"], result: unknown) => ({ jsonrpc: "2.0", id: id ?? null, result });
const fail = (id: Rpc["id"], code: number, message: string) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });

/** The tools this connection can use: the proof-of-concept list ∩ areas ticked on consent ∩ the person's role. */
function toolsForGrant(s: Session, grant: Grant) {
  return toolsFor(s).filter((t) => {
    const m = MCP_TOOLS[t.def.name];
    return m && grant.scopes.includes(m.area);
  });
}

async function log(grant: Grant, tool: string, status: "ok" | "refused" | "error", started: number, extra: { input?: unknown; rows?: number; reason?: string } = {}) {
  await db.agentCall.create({ data: { userId: grant.userId, grantId: grant.id, client: grant.clientName, tool, status, ms: Date.now() - started,
    input: extra.input === undefined ? undefined : (sanitizeForLog(extra.input) as object), rows: extra.rows, reason: extra.reason?.slice(0, 300) } });
}

/** Old activity rows go after the retention period (checked on about one call in 50). */
async function maybePurge(cfg: McpConfig) {
  if (Math.random() > 0.02) return;
  await db.agentCall.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - cfg.logRetentionDays * 864e5) } } });
}

async function overLimit(grantId: string) {
  const now = Date.now();
  const [minute, day] = await Promise.all([
    db.agentCall.count({ where: { grantId, createdAt: { gte: new Date(now - 60_000) } } }),
    db.agentCall.count({ where: { grantId, createdAt: { gte: new Date(now - 864e5) } } }),
  ]);
  if (minute >= PER_MINUTE) return `Rate limit: ${PER_MINUTE} calls a minute per connection. Wait a minute and try again.`;
  if (day >= PER_DAY) return `Daily limit reached (${PER_DAY} calls per connection). Try again tomorrow.`;
  return null;
}

/** One JSON-RPC message. Returns null for notifications (no answer). */
export async function handleRpc(msg: Rpc, grant: Grant): Promise<object | null> {
  const started = Date.now();
  const method = typeof msg.method === "string" ? msg.method : "";
  if (msg.id === undefined || method.startsWith("notifications/")) return null;
  if (msg.jsonrpc !== "2.0" || !method) return fail(msg.id, -32600, "Invalid request");

  const cfg = await getMcpConfig();
  const why = await mayConnect(grant.userId, cfg);
  if (why) {
    await log(grant, method === "tools/call" ? String(msg.params?.name ?? "tools/call") : method, "refused", started, { reason: why });
    if (!cfg.enabled) return fail(msg.id, -32001, why);
    await revokeGrant(grant.id, "user_not_allowed", null);
    return fail(msg.id, -32001, why);
  }
  const s = await sessionForUser(grant.userId);
  if (!s) { await revokeGrant(grant.id, "user_inactive", null); return fail(msg.id, -32001, "This login is not active."); }

  if (method === "initialize") {
    await log(grant, "initialize", "ok", started);
    return ok(msg.id, { protocolVersion: pickVersion(msg.params?.protocolVersion), capabilities: { tools: { listChanged: false } },
      serverInfo: { name: "ryzeos", title: "RyzeOS (read-only)", version: "0.1.0" }, instructions: SERVER_INSTRUCTIONS });
  }
  if (method === "ping") return ok(msg.id, {});
  if (method === "tools/list") {
    await log(grant, "tools/list", "ok", started);
    return ok(msg.id, { tools: toolsForGrant(s, grant).map((t) => ({ name: t.def.name, title: MCP_TOOLS[t.def.name].title, description: t.def.description,
      inputSchema: t.def.input_schema, annotations: { title: MCP_TOOLS[t.def.name].title, ...READ_ONLY } })) });
  }
  if (method === "tools/call") {
    const name = String(msg.params?.name ?? "");
    const args = (msg.params?.arguments ?? {}) as unknown;
    const limit = await overLimit(grant.id);
    if (limit) { await log(grant, name, "refused", started, { input: args, reason: limit }); return ok(msg.id, { content: [{ type: "text", text: limit }], isError: true }); }
    const t = toolsForGrant(s, grant).find((x) => x.def.name === name);
    if (!t) {
      const reason = MCP_TOOLS[name] ? "Not allowed for this connection or this person's role." : "Unknown tool.";
      await log(grant, name || "tools/call", "refused", started, { input: args, reason });
      return ok(msg.id, { content: [{ type: "text", text: reason }], isError: true });
    }
    const parsed = t.input.safeParse(args);
    if (!parsed.success) {
      const reason = `Invalid input: ${parsed.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`;
      await log(grant, name, "refused", started, { input: args, reason });
      return ok(msg.id, { content: [{ type: "text", text: reason }], isError: true });
    }
    try {
      const raw = await t.run(s, parsed.data as never);
      const clean = sanitizeAnswer(raw, cfg) as Record<string, unknown>;
      let text = JSON.stringify(clean);
      if (text.length > MAX_ANSWER_CHARS) text = `${text.slice(0, MAX_ANSWER_CHARS)}… [cut: ask for a narrower date range]`;
      const isError = !!(clean && typeof clean === "object" && "error" in clean);
      await log(grant, name, isError ? "error" : "ok", started, { input: args, rows: countRows(clean), reason: isError ? String(clean.error) : undefined });
      await db.externalGrant.update({ where: { id: grant.id }, data: { lastUsedAt: new Date() } });
      await maybePurge(cfg);
      return ok(msg.id, { content: [{ type: "text", text }], ...(text.length <= MAX_ANSWER_CHARS ? { structuredContent: clean } : {}), isError });
    } catch (e) {
      console.error("MCP tool failed", name, e);
      await log(grant, name, "error", started, { input: args, reason: "lookup failed" });
      return ok(msg.id, { content: [{ type: "text", text: "The lookup failed. Try a narrower question." }], isError: true });
    }
  }
  return fail(msg.id, -32601, `Method not found: ${method}`);
}
