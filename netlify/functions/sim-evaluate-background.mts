// Background worker: scores one Onyx Simulator attempt (started by endSim in src/lib/academy-simulator.ts).
// A full rubric evaluation can take longer than a normal page request may run, so the AI call happens here
// (background functions may run up to 15 minutes) and the site does the rest at /api/public/sim-eval.
import { createHmac } from "node:crypto";

export default async (req: Request) => {
  const key = createHmac("sha256", process.env.AUTH_SECRET ?? "").update("ryze-sim-eval").digest("hex");
  if (req.headers.get("x-ryze-key") !== key) return;
  const { id } = (await req.json().catch(() => ({}))) as { id?: string };
  if (!id) return;
  const base = process.env.URL ?? "https://ryzeos.net";
  const site = (step: string, body: object) => fetch(`${base}/api/public/sim-eval?step=${step}`, {
    method: "POST", headers: { "Content-Type": "application/json", "x-ryze-key": key }, body: JSON.stringify({ id, ...body }),
  });
  try {
    const q = (await (await site("prepare", {})).json()) as { skip?: boolean; model?: string; max_tokens?: number; system?: string; user?: string };
    if (q.skip || !q.system) return;
    let lastError = "";
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await fetch(`${process.env.ANTHROPIC_BASE_URL ?? "https://api.anthropic.com"}/v1/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-api-key": process.env.ANTHROPIC_API_KEY ?? "", "anthropic-version": "2023-06-01" },
        body: JSON.stringify({ model: q.model, max_tokens: q.max_tokens, system: q.system, messages: [{ role: "user", content: q.user }] }),
        signal: AbortSignal.timeout(240_000),
      }).catch((e) => { lastError = String(e); return null; });
      if (res?.ok) {
        const j = (await res.json()) as { model: string; usage: object; content: { type: string; text?: string }[] };
        const raw = j.content.filter((c) => c.type === "text").map((c) => c.text ?? "").join("");
        const done = await site("finish", { raw, model: j.model, usage: j.usage });
        console.log("sim evaluate", id, done.status);
        return;
      }
      if (res) lastError = `${res.status} ${(await res.text().catch(() => "")).slice(0, 300)}`;
      await new Promise((r) => setTimeout(r, 3000));
    }
    await site("fail", { error: lastError });
  } catch (e) {
    console.error("sim evaluate", id, e);
    await site("fail", { error: String(e) }).catch(() => {});
  }
};
