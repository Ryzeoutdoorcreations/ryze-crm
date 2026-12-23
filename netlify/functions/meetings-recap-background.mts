// Background worker: Onyx reads one video meeting's transcript (started by startRecap in src/lib/meetings-recap.ts).
// Reading a long meeting takes longer than a page request may run, so the Claude call happens here (background functions
// may run up to 15 minutes) and the site does the rest at /api/public/meetings.
import { createHmac } from "node:crypto";

export default async (req: Request) => {
  const key = createHmac("sha256", process.env.AUTH_SECRET ?? "").update("ryze-meetings").digest("hex");
  if (req.headers.get("x-ryze-key") !== key) return;
  const { id } = (await req.json().catch(() => ({}))) as { id?: string };
  if (!id) return;
  const base = process.env.URL ?? "https://ryzeos.net";
  const site = (step: string, body: object) => fetch(`${base}/api/public/meetings?step=${step}`, { method: "POST", headers: { "Content-Type": "application/json", "x-ryze-key": key }, body: JSON.stringify({ id, ...body }) });
  try {
    const q = (await (await site("prepare", {})).json()) as { skip?: boolean; model?: string; max_tokens?: number; system?: string; user?: string };
    if (q.skip || !q.system) return;
    const res = await fetch(`${process.env.ANTHROPIC_BASE_URL ?? "https://api.anthropic.com"}/v1/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": process.env.ANTHROPIC_API_KEY ?? "", "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: q.model, max_tokens: q.max_tokens, system: q.system, messages: [{ role: "user", content: q.user }] }),
      signal: AbortSignal.timeout(300_000),
    });
    if (!res.ok) { await site("fail", { error: `${res.status} ${(await res.text().catch(() => "")).slice(0, 200)}` }); return; }
    const j = (await res.json()) as { model: string; usage: object; content: { type: string; text?: string }[] };
    const done = await site("finish", { raw: j.content.filter((c) => c.type === "text").map((c) => c.text ?? "").join(""), model: j.model, usage: j.usage });
    console.log("meeting recap", id, done.status);
  } catch (e) {
    await site("fail", { error: String(e) }).catch(() => {});
  }
};
