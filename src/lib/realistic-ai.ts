/**
 * The call to Google's image model (Gemini API, Interactions endpoint). No "@/" imports and no database: the Netlify
 * background worker (netlify/functions/drawing-render-background.mts) and the site (local development) both use it.
 * Docs: https://ai.google.dev/gemini-api/docs/image-generation · prices: https://aistudio.google.com/docs/pricing
 */
export const IMAGE_MODEL = "gemini-nano-banana-3";
/** Google's list price for one 2K picture (checked 2026-12-26: $0.0504), in millionths of a dollar. */
export const PICTURE_MICROS = 50_400;

export type RenderJob = { model: string; matchPrompt: string; items: { id: string; prompt: string; guide: string }[] };
type Usage = { total_input_tokens?: number; total_output_tokens?: number; total_thought_tokens?: number; output_tokens_by_modality?: { modality?: string; tokens?: number }[] };
export type Painted = { mime: string; data: string; inputTokens: number; outputTokens: number; costMicros: number };

/** $1.50 per 1M tokens in, $30 per 1M picture tokens out, $7.50 per 1M text / thinking tokens out. */
export function pictureCost(u: Usage | undefined) {
  if (!u?.total_output_tokens) return PICTURE_MICROS + 2_000;
  const img = u.output_tokens_by_modality?.filter((m) => /image/i.test(m.modality ?? "")).reduce((a, m) => a + (m.tokens ?? 0), 0) ?? 0;
  const image = img || u.total_output_tokens;
  return Math.ceil((u.total_input_tokens ?? 0) * 1.5 + image * 30 + (u.total_output_tokens - image + (u.total_thought_tokens ?? 0)) * 7.5);
}

/** The finished picture in Google's answer: the last image in the model's output. */
export function pictureIn(j: unknown): { mime: string; data: string } | null {
  const o = j as { steps?: { type?: string; content?: { type?: string; data?: string; mime_type?: string }[] }[]; output_image?: { data?: string; mime_type?: string } } | null;
  const all = (o?.steps ?? []).filter((s) => s.type === "model_output").flatMap((s) => s.content ?? []).filter((c) => c.type === "image" && c.data);
  const p = all[all.length - 1] ?? o?.output_image;
  return p?.data ? { mime: p.mime_type === "image/png" ? "image/png" : "image/jpeg", data: p.data } : null;
}

export async function paint(model: string, prompt: string, images: { mime: string; data: string }[]): Promise<Painted> {
  const base = process.env.GEMINI_BASE_URL ?? "https://generativelanguage.googleapis.com";
  const body = JSON.stringify({ model, store: false,
    input: [{ type: "text", text: prompt }, ...images.map((i) => ({ type: "image", mime_type: i.mime, data: i.data }))],
    response_format: { type: "image", mime_type: "image/jpeg", aspect_ratio: "3:2", image_size: "2K" } });
  for (let attempt = 0; ; attempt++) {
    const r = await fetch(`${base}/v1beta/interactions`, { method: "POST", body, signal: AbortSignal.timeout(170_000),
      headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY?.trim() ?? "" } });
    if (r.ok) {
      const j = (await r.json()) as { usage?: Usage }, pic = pictureIn(j);
      if (!pic) throw new Error("Google didn't send a picture back. Try again.");
      return { ...pic, inputTokens: j.usage?.total_input_tokens ?? 0, outputTokens: j.usage?.total_output_tokens ?? 0, costMicros: pictureCost(j.usage) };
    }
    const text = await r.text().catch(() => "");
    if (attempt < 1 && (r.status === 429 || r.status >= 500)) { await new Promise((ok) => setTimeout(ok, 5000)); continue; }
    let msg = text.slice(0, 200);
    try { msg = String((JSON.parse(text) as { error?: { message?: string } }).error?.message ?? msg).slice(0, 200); } catch { /* not JSON */ }
    throw new Error(`Google said: ${msg || `error ${r.status}`}`);
  }
}

/** Makes a set, one picture after the other: later ones get the first as a look to match, so both show the same yard. */
export async function paintSet(job: RenderJob, done: (id: string, p: Painted) => Promise<void>, fail: (id: string, error: string) => Promise<void>) {
  let first: Painted | null = null;
  for (const it of job.items) {
    try {
      const guide = { mime: "image/jpeg", data: it.guide };
      const p: Painted = await paint(job.model, first ? `${it.prompt}\n${job.matchPrompt}` : it.prompt, first ? [guide, { mime: first.mime, data: first.data }] : [guide]);
      await done(it.id, p);
      first ??= p;
    } catch (e) { await fail(it.id, e instanceof Error ? (e.name === "TimeoutError" ? "Google took too long. Try again." : e.message) : String(e)); }
  }
}
