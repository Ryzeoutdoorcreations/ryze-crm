// Background worker for AI agent runs (APEX, ATLAS). A report can take longer than a page request may run, so the Claude
// call happens here (background functions may run up to 15 minutes) and the site does the checks and saving at
// /api/public/agents/run. Started by a tap on "Run now" (one agent) or by the 6 AM schedule (every agent due).
import { createHmac } from "node:crypto";

type Request0 = { model: string; maxOutputTokens: number; system: string; user: string };

export default async (req: Request) => {
  const key = createHmac("sha256", process.env.AUTH_SECRET ?? "").update("ryze-agents").digest("hex");
  if (req.headers.get("x-ryze-key") !== key) return;
  const job = (await req.json().catch(() => ({}))) as { key?: string; trigger?: string; userId?: string | null };
  const base = process.env.URL ?? "https://ryzeos.net";
  const site = async (step: string, body: object) => {
    const res = await fetch(`${base}/api/public/agents/run?step=${step}`, { method: "POST", headers: { "Content-Type": "application/json", "x-ryze-key": key }, body: JSON.stringify(body) });
    return res.json() as Promise<Record<string, unknown>>;
  };
  const keys = job.trigger === "schedule" ? (((await site("list", {})).keys as string[]) ?? []) : job.key ? [job.key] : [];
  for (const agent of keys) {
    try {
      const p = await site("prepare", { key: agent, trigger: job.trigger, userId: job.userId ?? null });
      if (!p.runId) { console.log("agent", agent, "not run:", JSON.stringify(p.done ?? p)); continue; }
      const r = p.request as Request0;
      // Sonnet and Opus fall back to another model if a safety check declines; Haiku has no server-side fallback.
      const fallback = !r.model.includes("haiku");
      const res = await fetch(`${process.env.ANTHROPIC_BASE_URL ?? "https://api.anthropic.com"}/v1/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-api-key": process.env.ANTHROPIC_API_KEY ?? "", "anthropic-version": "2023-06-01",
          ...(fallback ? { "anthropic-beta": "server-side-fallback-2026-07-01" } : {}) },
        body: JSON.stringify({ model: r.model, max_tokens: r.maxOutputTokens, output_config: { effort: "low" },
          system: [{ type: "text", text: r.system, cache_control: { type: "ephemeral" } }], messages: [{ role: "user", content: r.user }],
          ...(fallback ? { fallbacks: "default" } : {}) }),
        signal: AbortSignal.timeout(300_000),
      }).catch((e) => ({ ok: false, status: 0, text: async () => String(e) }) as unknown as Response);
      if (!res.ok) {
        await site("finish", { runId: p.runId, error: `Claude returned ${res.status}: ${(await res.text().catch(() => "")).slice(0, 200)}` });
        continue;
      }
      const j = (await res.json()) as { model: string; stop_reason: string; usage: object; content: { type: string; text?: string }[] };
      if (j.stop_reason === "refusal") { await site("finish", { runId: p.runId, error: "The model declined to write this report." }); continue; }
      const text = j.content.filter((c) => c.type === "text").map((c) => c.text ?? "").join("");
      const done = await site("finish", { runId: p.runId, text, model: j.model, usage: j.usage });
      console.log("agent", agent, done.status, done.reason ?? "");
    } catch (e) {
      console.error("agent run", agent, e);
    }
  }
};
