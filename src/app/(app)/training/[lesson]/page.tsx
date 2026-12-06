import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { ensureAcademy } from "@/lib/academy-seed";

/** Old Training library lesson links (Onyx answers, bookmarks) open the same lesson in Ryze Academy. */
export default async function OldLesson({ params }: { params: Promise<{ lesson: string }> }) {
  const { lesson } = await params;
  await ensureAcademy();
  const l = await db.academyLesson.findUnique({ where: { legacySlug: lesson }, select: { id: true } });
  redirect(l ? `/academy/lesson/${l.id}` : "/academy");
}
