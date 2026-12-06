/**
 * Loads the Ryze Academy starting content into the database, once (setting academy.seeded). After that the database is
 * the source of truth and Owner/Admin edit everything in the app.
 *
 * The RyzeOS Software Training category is built from the existing Training library lessons
 * (src/lib/training-library.ts, PR #174): one course per track, screenshots kept, and lessons people already marked
 * done carry over.
 */
import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { LESSONS, TRACKS, WIDE } from "@/lib/training-library";
import type { AcademyStep } from "@/lib/academy";
import { SEED_CATEGORIES, SEED_SCENARIOS, type SeedCourse } from "@/lib/academy-seed-content";

const FLAG = "academy.seeded";
let ready = false;

/** The Training library tracks as Academy courses. */
function ryzeosCourses(): SeedCourse[] {
  const assign: Record<string, string[]> = { sales: ["sales_rep", "sales_manager"], events: ["event_staff", "events_manager"], office: ["office", "setter"] };
  return TRACKS.map((t) => ({
    key: `ryzeos-${t.key}`, title: `RyzeOS for ${t.name}`, emoji: t.emoji, audience: t.key === "events" ? "everyone" : "team", status: "published",
    summary: t.blurb, assign: { roles: assign[t.key] ?? [], dueDays: 7 },
    modules: [{
      title: t.name,
      lessons: LESSONS.filter((l) => l.track === t.key).map((l) => {
        const steps: AcademyStep[] = l.steps.map((s) => ({ title: s.title, body: s.body, ...(s.shot ? { media: [{ type: "image" as const, src: `/training/${s.shot}.jpg`, wide: WIDE.has(s.shot) }] } : {}) }));
        if (l.tips?.length) steps.push({ title: "Good to know", body: l.tips.map((x) => `- ${x}`).join("\n") });
        if (l.open) steps[steps.length - 1] = { ...steps[steps.length - 1], media: [...(steps[steps.length - 1].media ?? []), { type: "link", url: l.open.href, caption: l.open.label }] };
        return { title: l.who ? `${l.title} (${l.who})` : l.title, emoji: l.emoji, summary: l.summary, minutes: l.minutes, approval: "approved" as const, steps, legacySlug: l.slug };
      }),
    }],
  }));
}

export async function ensureAcademy() {
  if (ready) return;
  if (await db.setting.findUnique({ where: { key: FLAG } })) { ready = true; return; }
  await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('academy.seeded'))`;
    if (await tx.setting.findUnique({ where: { key: FLAG } })) return;
    const counts = { categories: 0, courses: 0, lessons: 0 };
    for (const [ci, cat] of SEED_CATEGORIES.entries()) {
      const c = await tx.academyCategory.upsert({ where: { slug: cat.slug }, update: {}, create: { slug: cat.slug, name: cat.name, emoji: cat.emoji, description: cat.description, color: cat.color, order: ci } });
      counts.categories++;
      const courses = cat.slug === "ryzeos" ? ryzeosCourses() : cat.courses;
      for (const [oi, sc] of courses.entries()) {
        if (await tx.academyCourse.findUnique({ where: { key: sc.key } })) continue;
        const course = await tx.academyCourse.create({ data: {
          categoryId: c.id, key: sc.key, title: sc.title, summary: sc.summary, emoji: sc.emoji, audience: sc.audience, status: sc.status, order: oi,
          exam: (sc.exam ?? undefined) as Prisma.InputJsonValue | undefined,
        } });
        counts.courses++;
        for (const [mi, m] of sc.modules.entries()) {
          const mod = await tx.academyModule.create({ data: { courseId: course.id, title: m.title, summary: m.summary ?? "", order: mi } });
          for (const [li, l] of m.lessons.entries()) {
            await tx.academyLesson.create({ data: {
              moduleId: mod.id, title: l.title, emoji: l.emoji, summary: l.summary, minutes: l.minutes ?? 3, order: li, approval: l.approval,
              approvedAt: l.approval === "approved" ? new Date() : null, legacySlug: l.legacySlug ?? null,
              steps: l.steps as unknown as Prisma.InputJsonValue, quiz: (l.quiz ?? undefined) as Prisma.InputJsonValue | undefined,
            } });
            counts.lessons++;
          }
        }
        if (sc.assign?.roles.length) await tx.academyAssignment.createMany({ data: sc.assign.roles.map((roleKey) => ({ courseId: course.id, roleKey, dueDays: sc.assign!.dueDays })) });
      }
    }
    for (const [i, s] of SEED_SCENARIOS.entries()) {
      await tx.academyScenario.upsert({ where: { key: s.key }, update: {}, create: { ...s, order: i } });
    }
    // Lessons already marked done in the old Training library count here too.
    await tx.$executeRaw`INSERT INTO "AcademyProgress" ("id", "userId", "lessonId", "completedAt")
      SELECT 'tl_' || d."id", d."userId", l."id", d."doneAt" FROM "TrainingLessonDone" d JOIN "AcademyLesson" l ON l."legacySlug" = d."lesson"
      ON CONFLICT ("userId", "lessonId") DO NOTHING`;
    await tx.setting.create({ data: { key: FLAG, value: { ...counts, at: new Date().toISOString() } } });
  }, { timeout: 60_000 });
  ready = true;
}
