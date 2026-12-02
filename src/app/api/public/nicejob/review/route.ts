/**
 * New reviews from NiceJob, through Zapier ("NiceJob · Review Created or Updated" → "Webhooks by Zapier · POST"):
 *   POST /api/public/nicejob/review?key=<shown on Settings > Google reviews>
 * Fields (JSON or form): id, rating, name, text, source, email, phone, created_at. See src/lib/review-posts.ts.
 */
import { NextResponse } from "next/server";
import { feedKeyOk } from "@/lib/reviews";
import { readReview, receiveReview } from "@/lib/review-posts";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!feedKeyOk(new URL(req.url).searchParams.get("key"))) return NextResponse.json({ error: "Wrong or missing key" }, { status: 401 });
  let body: Record<string, unknown> = {};
  const type = req.headers.get("content-type") ?? "";
  try {
    if (type.includes("json")) body = await req.json();
    else { const f = await req.formData(); f.forEach((v, k) => { if (typeof v === "string") body[k] = v; }); }
  } catch { return NextResponse.json({ error: "Couldn't read the review" }, { status: 400 }); }
  // Zapier's "data" sometimes nests the fields.
  if (body.data && typeof body.data === "object" && !Array.isArray(body.data)) body = { ...body, ...(body.data as Record<string, unknown>) };
  const r = readReview(body);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
  return NextResponse.json({ ok: true, ...(await receiveReview(r)) });
}
