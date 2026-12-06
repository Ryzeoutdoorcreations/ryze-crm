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
import { CATEGORY, CURRICULUM_VERSION, PRODUCT_COURSES } from "@/lib/academy-product-curriculum";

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
  if (await db.setting.findUnique({ where: { key: FLAG } })) { await ensureProductCurriculum(); ready = true; return; }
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
  await ensureProductCurriculum();
  ready = true;
}

const PC_FLAG = "academy.productCurriculum";

/**
 * Loads Ryze's master Product Knowledge & Installation Standards curriculum (David 2026-12-06), once per
 * CURRICULUM_VERSION. It replaces, never merges: every other course in the Product Knowledge and Installation and
 * Service Standards categories is archived (hidden from employees, Onyx and search; people's records on them stay for
 * the office), the Installation category is archived, and Product Knowledge is renamed. The new lessons are new rows,
 * so everyone takes the new curriculum no matter what they finished before.
 */
async function ensureProductCurriculum() {
  if (!CURRICULUM_VERSION || !PRODUCT_COURSES.length) return;
  const cur = await db.setting.findUnique({ where: { key: PC_FLAG } });
  if ((cur?.value as { version?: string } | null)?.version === CURRICULUM_VERSION) return;
  await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('academy.productCurriculum'))`;
    const again = await tx.setting.findUnique({ where: { key: PC_FLAG } });
    if ((again?.value as { version?: string } | null)?.version === CURRICULUM_VERSION) return;
    const cat = await tx.academyCategory.upsert({ where: { slug: "products" }, update: { name: CATEGORY.name, description: CATEGORY.description, archived: false },
      create: { slug: "products", name: CATEGORY.name, description: CATEGORY.description, emoji: "🧱", color: "#0891b2", order: 1 } });
    const keep = PRODUCT_COURSES.map((c) => `${c.key}@${CURRICULUM_VERSION}`);
    const archived = await tx.academyCourse.updateMany({ where: { category: { slug: { in: ["products", "installs"] } }, status: { not: "archived" }, NOT: { key: { in: keep } } }, data: { status: "archived" } });
    await tx.academyCategory.updateMany({ where: { slug: "installs" }, data: { archived: true } });
    const counts = { courses: 0, modules: 0, lessons: 0, archived: archived.count };
    for (const [oi, sc] of PRODUCT_COURSES.entries()) {
      const key = `${sc.key}@${CURRICULUM_VERSION}`;
      if (await tx.academyCourse.findUnique({ where: { key } })) continue;
      const course = await tx.academyCourse.create({ data: {
        categoryId: cat.id, key, title: sc.title, summary: sc.summary, emoji: sc.emoji, audience: sc.audience, status: sc.status, order: oi,
        certificate: true, exam: (sc.exam ?? undefined) as Prisma.InputJsonValue | undefined,
      } });
      counts.courses++;
      for (const [mi, m] of sc.modules.entries()) {
        const mod = await tx.academyModule.create({ data: { courseId: course.id, title: m.title, summary: m.summary ?? "", order: mi } });
        counts.modules++;
        await tx.academyLesson.createMany({ data: m.lessons.map((l, li) => ({
          moduleId: mod.id, title: l.title, emoji: l.emoji, summary: l.summary, minutes: l.minutes ?? 4, order: li, approval: l.approval,
          approvedAt: l.approval === "approved" ? new Date() : null,
          steps: l.steps as unknown as Prisma.InputJsonValue, quiz: (l.quiz ?? undefined) as Prisma.InputJsonValue | undefined,
        })) });
        counts.lessons += m.lessons.length;
      }
      if (sc.assign?.roles.length) await tx.academyAssignment.createMany({ data: sc.assign.roles.map((roleKey) => ({ courseId: course.id, roleKey, dueDays: sc.assign!.dueDays })) });
    }
    await tx.setting.upsert({ where: { key: PC_FLAG }, update: { value: { version: CURRICULUM_VERSION, ...counts, at: new Date().toISOString() } },
      create: { key: PC_FLAG, value: { version: CURRICULUM_VERSION, ...counts, at: new Date().toISOString() } } });
  }, { timeout: 120_000 });
}
