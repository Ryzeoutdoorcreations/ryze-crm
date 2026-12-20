import "server-only";
import { createHmac } from "node:crypto";
import type { Trigger } from "./runner";

/** Key the background worker and /api/public/agents/run share (derived from AUTH_SECRET, never stored). */
export const agentWorkerKey = () => createHmac("sha256", process.env.AUTH_SECRET ?? "").update("ryze-agents").digest("hex");

/**
 * Hand a real run to the background worker (netlify/functions/agents-run-background.mts), which may take up to
 * 15 minutes. Returns false outside Netlify or if the worker didn't start, so the caller can run it in-process.
 */
export async function startBackgroundRun(key: string, trigger: Trigger, userId: string | null) {
  const base = process.env.URL;
  if (!process.env.NETLIFY || !base || !process.env.AUTH_SECRET) return false;
  return fetch(`${base}/.netlify/functions/agents-run-background`, {
    method: "POST", headers: { "Content-Type": "application/json", "x-ryze-key": agentWorkerKey() }, body: JSON.stringify({ key, trigger, userId }),
  }).then((r) => r.ok).catch(() => false);
}
