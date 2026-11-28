import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";
import { db } from "@/lib/db";
import { Deck } from "./deck";

export const metadata: Metadata = { title: "Ryze Outdoor Creations", robots: { index: false, follow: false } };

/** The company presentation (Settings > Presentation) that plays before the proposal in Present mode. */
export default async function DeckPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const q = await db.quote.findUnique({ where: { publicToken: token }, select: { customer: { select: { firstName: true, displayName: true } } } });
  if (!q) notFound();
  const slides = await db.presentationSlide.findMany({ where: { active: true }, orderBy: [{ order: "asc" }, { updatedAt: "asc" }], select: { id: true, title: true, body: true, imageMime: true, updatedAt: true } });
  const proposalUrl = `/q/${token}?present=1`;
  if (!slides.length) redirect(proposalUrl);
  return <Deck proposalUrl={proposalUrl} customerFirst={q.customer.firstName || q.customer.displayName.split(/\s+/)[0]}
    slides={slides.map((s) => ({ id: s.id, title: s.title, lines: (s.body ?? "").split("\n").map((l) => l.trim()).filter(Boolean), imageUrl: s.imageMime ? `/api/public/slide/${s.id}?v=${s.updatedAt.getTime()}` : null }))} />;
}
