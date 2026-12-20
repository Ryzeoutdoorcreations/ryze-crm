/**
 * Loads the Ryze Academy starting content into the database, once (setting academy.seeded). After that the database is
 * the source of truth and Owner/Admin edit everything in the app.
 *
 * The RyzeOS Software Training category is built from the existing Training library lessons
 * (src/lib/training-library.ts, PR #174): one course per track, screenshots kept, and lessons people already marked
 * done carry over.
 */
import "server-only";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { LESSONS, TRACKS, WIDE } from "@/lib/training-library";
import type { AcademyStep } from "@/lib/academy";
import { SEED_CATEGORIES, SEED_SCENARIOS, type SeedCourse } from "@/lib/academy-seed-content";
import { CONFIRM } from "@/lib/academy";
import { CATEGORY, CURRICULUM_VERSION, PRODUCT_COURSES } from "@/lib/academy-product-curriculum";
import { SALES_COURSES, SALES_PROGRAM, SALES_REFERENCES, SALES_SCENARIOS, SALES_VERSION } from "@/lib/academy-curriculum/sales";
import { DEFAULT_REQS } from "@/lib/academy-program";
import { ASM_COURSES, ASM_PROGRAM, ASM_REFERENCES, ASM_SIMS, ASM_VERSION } from "@/lib/academy-curriculum/advanced";
import { ASSUMPTIVE_COURSE, ASSUMPTIVE_REFERENCES, ASSUMPTIVE_SIMS, ASSUMPTIVE_VERSION } from "@/lib/academy-curriculum/assumptive";
import { CULTURE_COURSES, CULTURE_PROGRAM, CULTURE_REFERENCES, CULTURE_SIMS, CULTURE_VERSION } from "@/lib/academy-curriculum/culture";
import { mentionsOldPolicy, rewritePolicy } from "@/lib/academy-discount-policy";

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
  if (await db.setting.findUnique({ where: { key: FLAG } })) { await ensureProductCurriculum(); await ensureSalesProgram(); await ensureAdvancedSales(); await ensureAssumptiveSelling(); await ensureContentAudit(); await ensureCultureProgram(); await patchDiscountLadder(); ready = true; return; }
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
  await ensureSalesProgram();
  await ensureAdvancedSales();
  await ensureAssumptiveSelling();
  await ensureContentAudit();
  await ensureCultureProgram();
  await patchDiscountLadder();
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
  if ((cur?.value as { version?: string } | null)?.version === CURRICULUM_VERSION) { await patchSamplePolicy(); return; }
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

/**
 * David 2026-12-06 (sales policy): reps never leave physical samples with customers. The 2026-12-06 product curriculum
 * had two turf lessons that said to leave samples; this rewrites just those two lessons in the database (once), from
 * the corrected text in src/lib/academy-curriculum/c01-turf.ts. Nothing else about the course changes.
 */
async function patchSamplePolicy() {
  const FLAG2 = "academy.patch.samples-2026-12-06";
  if (await db.setting.findUnique({ where: { key: FLAG2 } })) return;
  const turf = PRODUCT_COURSES.find((c) => c.key === "pk01-turf");
  const fixed = turf?.modules.flatMap((m) => m.lessons).filter((l) => l.title === "Presenting Turf Samples" || l.title === "Presenting Samples") ?? [];
  const rows = await db.academyLesson.findMany({ where: { title: { in: fixed.map((l) => l.title) }, module: { course: { key: `pk01-turf@${CURRICULUM_VERSION}` } } }, select: { id: true, title: true, steps: true } });
  for (const r of rows) {
    if (!/leave (appropriate|suitable) samples|samples with the customer/i.test(JSON.stringify(r.steps))) continue;
    const l = fixed.find((x) => x.title === r.title)!;
    await db.academyLesson.update({ where: { id: r.id }, data: { summary: l.summary, steps: l.steps as unknown as Prisma.InputJsonValue, quiz: l.quiz as unknown as Prisma.InputJsonValue } });
  }
  await db.setting.create({ data: { key: FLAG2, value: { fixed: rows.length, at: new Date().toISOString() } } });
}

/**
 * David 2026-12-20 (Apex/Carter governance): the discount ladder is rep up to 10%, MOD above 10% through 15%, David or
 * a Super Admin above 15%; the old 7% rep rule is superseded. The curriculum source files already say this; this
 * rewrites the Academy content already in the database once, with the same rules (src/lib/academy-discount-policy.ts).
 * Only rows whose text actually changes are written. People's progress, quiz attempts and practice history stay.
 */
export async function patchDiscountLadder() {
  const FLAG3 = "academy.patch.discount-ladder-2026-12-20";
  if (await db.setting.findUnique({ where: { key: FLAG3 } })) return;
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  const json = (v: unknown) => (v ?? undefined) as Prisma.InputJsonValue | undefined;
  const counts = { lessons: 0, courses: 0, programs: 0, references: 0, scenarios: 0 };
  for (const r of await db.academyLesson.findMany({ select: { id: true, summary: true, steps: true, quiz: true } })) {
    if (!mentionsOldPolicy([r.summary, r.steps, r.quiz])) continue;
    const next = rewritePolicy({ summary: r.summary, steps: r.steps, quiz: r.quiz });
    if (same(next, { summary: r.summary, steps: r.steps, quiz: r.quiz })) continue;
    await db.academyLesson.update({ where: { id: r.id }, data: { summary: next.summary, steps: json(next.steps)!, quiz: json(next.quiz) } });
    counts.lessons++;
  }
  for (const r of await db.academyCourse.findMany({ select: { id: true, summary: true, exam: true, guide: true } })) {
    if (!mentionsOldPolicy([r.summary, r.exam, r.guide])) continue;
    const next = rewritePolicy({ summary: r.summary, exam: r.exam, guide: r.guide });
    if (same(next, { summary: r.summary, exam: r.exam, guide: r.guide })) continue;
    await db.academyCourse.update({ where: { id: r.id }, data: { summary: next.summary, exam: json(next.exam), guide: json(next.guide) } });
    counts.courses++;
  }
  for (const r of await db.academyProgram.findMany({ select: { id: true, summary: true, requirements: true } })) {
    const next = rewritePolicy({ summary: r.summary, requirements: r.requirements });
    if (same(next, { summary: r.summary, requirements: r.requirements })) continue;
    await db.academyProgram.update({ where: { id: r.id }, data: { summary: next.summary, requirements: json(next.requirements)! } });
    counts.programs++;
  }
  for (const r of await db.academyReference.findMany({ select: { id: true, title: true, body: true } })) {
    const next = rewritePolicy({ title: r.title, body: r.body });
    if (same(next, { title: r.title, body: r.body })) continue;
    await db.academyReference.update({ where: { id: r.id }, data: next });
    counts.references++;
  }
  const SC = ["title", "persona", "objective", "expected", "wordTrack", "mistakes", "criteria", "opening", "hidden", "outcome"] as const;
  for (const r of await db.academyScenario.findMany({ select: { id: true, title: true, persona: true, objective: true, expected: true, wordTrack: true, mistakes: true, criteria: true, opening: true, hidden: true, outcome: true } })) {
    const cur = Object.fromEntries(SC.map((k) => [k, r[k]])) as Record<(typeof SC)[number], string>;
    const next = rewritePolicy(cur);
    if (same(next, cur)) continue;
    await db.academyScenario.update({ where: { id: r.id }, data: next });
    counts.scenarios++;
  }
  await db.setting.upsert({ where: { key: FLAG3 }, update: {}, create: { key: FLAG3, value: { ...counts, at: new Date().toISOString() } } });
}

const SP_FLAG = "academy.salesProgram";

/**
 * Loads the Ryze 10-Step Sales Process (David 2026-12-06) once per SALES_VERSION: 10 courses (one per step), their
 * lessons and knowledge checks, the 78 roleplay scenarios, the Quick Reference and the program (final exam settings
 * and certification requirements). It replaces the old sales training: every other course in the sales and
 * advanced-sales categories (Sales Process, Pricing Guide, Objections, Negotiation & Closing) is archived with people's
 * records kept, the advanced-sales category is archived and the 6 old practice customers are turned off. The new
 * lessons are new rows, so nobody gets credit for the old courses. Every row has a stable key, so running again
 * (or two servers at once, thanks to the advisory lock) never makes duplicates.
 */
async function ensureSalesProgram() {
  if (!SALES_VERSION || !SALES_COURSES.length) return;
  const cur = await db.setting.findUnique({ where: { key: SP_FLAG } });
  if ((cur?.value as { version?: string } | null)?.version === SALES_VERSION) return;
  await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('academy.salesProgram'))`;
    const again = await tx.setting.findUnique({ where: { key: SP_FLAG } });
    if ((again?.value as { version?: string } | null)?.version === SALES_VERSION) return;
    const cat = await tx.academyCategory.upsert({ where: { slug: "sales" }, update: { name: SALES_PROGRAM.title, description: SALES_PROGRAM.summary, archived: false },
      create: { slug: "sales", name: SALES_PROGRAM.title, description: SALES_PROGRAM.summary, emoji: "🤝", color: "#059669", order: 3 } });
    const keep = SALES_COURSES.map((c) => c.key);
    // Advanced Sales Mastery (category advanced-sales) is its own program and is left alone here.
    const archived = await tx.academyCourse.updateMany({ where: { category: { slug: "sales" }, status: { not: "archived" }, NOT: { key: { in: keep } } }, data: { status: "archived" } });
    const oldScenarios = await tx.academyScenario.updateMany({ where: { key: { in: SEED_SCENARIOS.map((x) => x.key) } }, data: { active: false } });
    const counts = { courses: 0, lessons: 0, checks: 0, scenarios: 0, references: 0, archived: archived.count, oldScenarios: oldScenarios.count };
    const courseIds = new Map<string, string>();
    for (const [oi, sc] of SALES_COURSES.entries()) {
      const found = await tx.academyCourse.findUnique({ where: { key: sc.key }, select: { id: true } });
      if (found) { courseIds.set(sc.key, found.id); continue; }
      const lessons = sc.modules.reduce((n, m) => n + m.lessons.length, 0);
      const course = await tx.academyCourse.create({ data: {
        categoryId: cat.id, key: sc.key, title: sc.title, summary: sc.summary, emoji: sc.emoji, audience: sc.audience, status: sc.status, order: oi,
        certificate: true, passScore: 90, examDraw: Math.min(10, lessons), guide: sc.guide as unknown as Prisma.InputJsonValue,
      } });
      courseIds.set(sc.key, course.id);
      counts.courses++;
      for (const [mi, m] of sc.modules.entries()) {
        const mod = await tx.academyModule.create({ data: { courseId: course.id, title: m.title, summary: m.summary ?? "", order: mi } });
        // Lesson keys (legacySlug "sales10-01.01") are unique, so a lesson can never be created twice.
        await tx.academyLesson.createMany({ skipDuplicates: true, data: m.lessons.map((l, li) => ({
          moduleId: mod.id, title: l.title, emoji: l.emoji, summary: l.summary, minutes: l.minutes ?? 3, order: li, approval: l.approval,
          approvedAt: new Date(), legacySlug: l.legacySlug ?? null,
          steps: l.steps as unknown as Prisma.InputJsonValue, quiz: (l.quiz ?? undefined) as Prisma.InputJsonValue | undefined,
        })) });
        counts.lessons += m.lessons.length;
        counts.checks += m.lessons.filter((l) => l.quiz?.questions.length).length;
      }
      if (sc.assign?.roles.length) await tx.academyAssignment.createMany({ data: sc.assign.roles.map((roleKey) => ({ courseId: course.id, roleKey, dueDays: sc.assign!.dueDays })) });
    }
    const program = await tx.academyProgram.upsert({ where: { key: SALES_PROGRAM.key }, update: { categoryId: cat.id, title: SALES_PROGRAM.title, summary: SALES_PROGRAM.summary },
      create: { key: SALES_PROGRAM.key, categoryId: cat.id, title: SALES_PROGRAM.title, summary: SALES_PROGRAM.summary, requirements: DEFAULT_REQS, finalDraw: 40, finalPass: 90 } });
    const bullets = (xs: string[]) => xs.map((x) => `- ${x}`).join("\n");
    for (const [i, s] of SALES_SCENARIOS.entries()) {
      const data = { title: s.title, persona: s.persona, focus: s.focus, difficulty: s.difficulty, order: 100 + i, active: true, courseId: courseIds.get(s.course) ?? null,
        objective: s.objective, expected: s.expected, wordTrack: s.wordTrack, mistakes: bullets(s.mistakes), criteria: bullets(s.criteria) };
      await tx.academyScenario.upsert({ where: { key: s.key }, update: {}, create: { key: s.key, ...data } });
      counts.scenarios++;
    }
    for (const r of SALES_REFERENCES) {
      await tx.academyReference.upsert({ where: { key: r.key }, update: {}, create: { key: r.key, programId: program.id, title: r.title, emoji: r.emoji, body: r.body, kind: r.kind, order: r.order } });
      counts.references++;
    }
    await tx.setting.upsert({ where: { key: SP_FLAG }, update: { value: { version: SALES_VERSION, ...counts, at: new Date().toISOString() } },
      create: { key: SP_FLAG, value: { version: SALES_VERSION, ...counts, at: new Date().toISOString() } } });
  }, { timeout: 120_000 });
}

const ASM_FLAG = "academy.advancedSales";

/**
 * Loads Advanced Sales Mastery (David 2026-12-06) once per ASM_VERSION into the existing Advanced Sales Mastery
 * category: 11 instructional courses (164 lessons + knowledge checks), Course 12 (the Onyx AI Sales Simulator, no
 * lessons) with its 30 simulation scenarios, the Quick Reference and the program with the Elite Closer certification
 * requirements. The earlier Advanced Sales courses (Objections, Negotiation & Closing) are archived with people's
 * records kept; nobody gets credit for them. Product Knowledge and the 10-Step Sales Process are not touched.
 * Stable keys + flag + advisory lock: running twice never duplicates.
 */
async function ensureAdvancedSales() {
  if (!ASM_VERSION || !ASM_COURSES.length) return;
  const cur = await db.setting.findUnique({ where: { key: ASM_FLAG } });
  if ((cur?.value as { version?: string } | null)?.version === ASM_VERSION) return;
  await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('academy.advancedSales'))`;
    const again = await tx.setting.findUnique({ where: { key: ASM_FLAG } });
    if ((again?.value as { version?: string } | null)?.version === ASM_VERSION) return;
    const cat = await tx.academyCategory.upsert({ where: { slug: "advanced-sales" }, update: { name: ASM_PROGRAM.title, description: ASM_PROGRAM.summary, archived: false },
      create: { slug: "advanced-sales", name: ASM_PROGRAM.title, description: ASM_PROGRAM.summary, emoji: "🏆", color: "#7c3aed", order: 4 } });
    // Course 13 (Assumptive Selling Mastery) has its own loader below and is never archived here.
    const keep = [...ASM_COURSES.map((c) => c.key), ASSUMPTIVE_COURSE.key];
    const archived = await tx.academyCourse.updateMany({ where: { categoryId: cat.id, status: { not: "archived" }, NOT: { key: { in: keep } } }, data: { status: "archived" } });
    const counts = { courses: 0, lessons: 0, checks: 0, simulations: 0, references: 0, archived: archived.count };
    const ids = new Map<string, string>();
    for (const [oi, sc] of ASM_COURSES.entries()) {
      const found = await tx.academyCourse.findUnique({ where: { key: sc.key }, select: { id: true } });
      if (found) { ids.set(sc.key, found.id); continue; }
      const lessons = sc.modules.reduce((n, m) => n + m.lessons.length, 0);
      const course = await tx.academyCourse.create({ data: {
        categoryId: cat.id, key: sc.key, title: sc.title, summary: sc.summary, emoji: sc.emoji, audience: sc.audience, status: sc.status, order: oi,
        certificate: lessons > 0, passScore: 90, examDraw: Math.min(10, lessons), guide: sc.guide as unknown as Prisma.InputJsonValue,
      } });
      ids.set(sc.key, course.id);
      counts.courses++;
      for (const [mi, m] of sc.modules.entries()) {
        const mod = await tx.academyModule.create({ data: { courseId: course.id, title: m.title, summary: m.summary ?? "", order: mi } });
        await tx.academyLesson.createMany({ skipDuplicates: true, data: m.lessons.map((l, li) => ({
          moduleId: mod.id, title: l.title, emoji: l.emoji, summary: l.summary, minutes: l.minutes ?? 3, order: li, approval: l.approval,
          approvedAt: new Date(), legacySlug: l.legacySlug ?? null,
          steps: l.steps as unknown as Prisma.InputJsonValue, quiz: (l.quiz ?? undefined) as Prisma.InputJsonValue | undefined,
        })) });
        counts.lessons += m.lessons.length;
        counts.checks += m.lessons.filter((l) => l.quiz?.questions.length).length;
      }
      if (sc.assign?.roles.length) await tx.academyAssignment.createMany({ data: sc.assign.roles.map((roleKey) => ({ courseId: course.id, roleKey, dueDays: sc.assign!.dueDays })) });
    }
    const requirements = { lessons: true, lessonChecks: true, courseExams: true, finalExam: false, managerSignoff: true, simulations: true,
      simPass: ASM_PROGRAM.simPass, simMin: ASM_PROGRAM.simMin, simRequired: ASM_PROGRAM.simRequired };
    const program = await tx.academyProgram.upsert({ where: { key: ASM_PROGRAM.key }, update: { categoryId: cat.id, title: ASM_PROGRAM.title, summary: ASM_PROGRAM.summary },
      create: { key: ASM_PROGRAM.key, categoryId: cat.id, title: ASM_PROGRAM.title, summary: ASM_PROGRAM.summary, requirements, finalDraw: 40, finalPass: 90 } });
    const simCourse = ids.get(ASM_COURSES.find((c) => c.guide.simulator)!.key) ?? null;
    for (const x of ASM_SIMS) {
      const data = { title: x.title, persona: `${x.level} · ${x.style}`, focus: x.focus, difficulty: x.difficulty, order: x.order, active: true, kind: "simulation",
        courseId: simCourse, level: x.level, style: x.style, investment: x.investment, opening: x.opening, hidden: x.hidden, expected: x.expected, outcome: x.outcome,
        inHome: x.inHome, mapCourses: x.courses.flatMap((k) => (ids.get(k) ? [ids.get(k)!] : [])) };
      await tx.academyScenario.upsert({ where: { key: x.key }, update: {}, create: { key: x.key, ...data } });
      counts.simulations++;
    }
    const postClose = SALES_REFERENCES.find((r) => r.slug === "post-close-questions")?.body ?? "";
    for (const r of ASM_REFERENCES) {
      const body = r.body === "POSTCLOSE" ? `From the Ryze 10-Step Sales Process (Contract Signing & Post-Close Questions).\n\n${postClose}` : r.body;
      await tx.academyReference.upsert({ where: { key: r.key }, update: {}, create: { key: r.key, programId: program.id, title: r.title, emoji: r.emoji, body, kind: r.kind, order: r.order } });
      counts.references++;
    }
    await tx.setting.upsert({ where: { key: ASM_FLAG }, update: { value: { version: ASM_VERSION, ...counts, at: new Date().toISOString() } },
      create: { key: ASM_FLAG, value: { version: ASM_VERSION, ...counts, at: new Date().toISOString() } } });
  }, { timeout: 120_000 });
}

const AS_FLAG = "academy.assumptiveSelling";

/**
 * Adds Assumptive Selling Mastery (David 2026-12-06) to Advanced Sales Mastery as Course 13, once per ASSUMPTIVE_VERSION:
 * the course (20 lessons + checks, drawn course quiz of all 20, pass 90), its 10 Onyx simulations (assumptive scorecard),
 * its Quick Reference entries and its assignment (sales reps and sales managers, like the other courses). It only adds:
 * no other course, progress, attempt or certificate is touched. It is optional for the Elite Closer certificate unless
 * management turns it on (program requirements `optionalCourses`), so certificates already earned stay valid.
 */
async function ensureAssumptiveSelling() {
  if (!ASSUMPTIVE_VERSION) return;
  const cur = await db.setting.findUnique({ where: { key: AS_FLAG } });
  if ((cur?.value as { version?: string } | null)?.version === ASSUMPTIVE_VERSION) return;
  await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('academy.assumptiveSelling'))`;
    const again = await tx.setting.findUnique({ where: { key: AS_FLAG } });
    if ((again?.value as { version?: string } | null)?.version === ASSUMPTIVE_VERSION) return;
    const cat = await tx.academyCategory.findUnique({ where: { slug: "advanced-sales" } });
    const program = await tx.academyProgram.findUnique({ where: { key: ASM_PROGRAM.key } });
    if (!cat || !program) return;
    const counts = { courses: 0, lessons: 0, checks: 0, simulations: 0, references: 0 };
    const sc = ASSUMPTIVE_COURSE;
    const lessons = sc.modules.reduce((n, m) => n + m.lessons.length, 0);
    let course = await tx.academyCourse.findUnique({ where: { key: sc.key }, select: { id: true } });
    if (!course) {
      const last = await tx.academyCourse.aggregate({ where: { categoryId: cat.id }, _max: { order: true } });
      course = await tx.academyCourse.create({ data: {
        categoryId: cat.id, key: sc.key, title: sc.title, summary: sc.summary, emoji: sc.emoji, audience: sc.audience, status: sc.status,
        order: (last._max.order ?? 11) + 1, certificate: true, passScore: 90, examDraw: lessons,
        // Course completion designation: all ten roleplays completed and the full appointment (ASM-S10) passed; editable in Manage.
        guide: { ...sc.guide, practical: { sims: ASSUMPTIVE_SIMS.map((x) => x.key), complete: ASSUMPTIVE_SIMS.length, pass: ["ASM-S10"] } } as unknown as Prisma.InputJsonValue,
      }, select: { id: true } });
      counts.courses++;
      for (const [mi, m] of sc.modules.entries()) {
        const mod = await tx.academyModule.create({ data: { courseId: course.id, title: m.title, summary: m.summary ?? "", order: mi } });
        await tx.academyLesson.createMany({ skipDuplicates: true, data: m.lessons.map((l, li) => ({
          moduleId: mod.id, title: l.title, emoji: l.emoji, summary: l.summary, minutes: l.minutes ?? 4, order: li, approval: "approved",
          approvedAt: new Date(), legacySlug: l.legacySlug ?? null,
          steps: l.steps as unknown as Prisma.InputJsonValue, quiz: (l.quiz ?? undefined) as Prisma.InputJsonValue | undefined,
        })) });
        counts.lessons += m.lessons.length;
        counts.checks += m.lessons.filter((l) => l.quiz?.questions.length).length;
      }
      if (sc.assign?.roles.length) await tx.academyAssignment.createMany({ data: sc.assign.roles.map((roleKey) => ({ courseId: course!.id, roleKey, dueDays: sc.assign!.dueDays })) });
    }
    // Optional for Elite Closer by default (management can make it required in Manage > program settings).
    const reqs = (program.requirements ?? {}) as Record<string, unknown>;
    const optional = Array.isArray(reqs.optionalCourses) ? (reqs.optionalCourses as string[]) : [];
    if (!optional.includes(sc.key) && !reqs.optionalSet) await tx.academyProgram.update({ where: { id: program.id }, data: { requirements: { ...reqs, optionalCourses: [...optional, sc.key], optionalSet: true } as Prisma.InputJsonValue } });
    const simCourse = await tx.academyCourse.findUnique({ where: { key: ASM_COURSES.find((c) => c.guide.simulator)!.key }, select: { id: true } });
    for (const x of ASSUMPTIVE_SIMS) {
      const data = { title: x.title, persona: `${x.level} · ${x.style}`, objective: x.brief, focus: x.focus, difficulty: x.difficulty, order: x.order, active: true, kind: "simulation",
        courseId: simCourse?.id ?? null, level: x.level, style: x.style, investment: x.investment, opening: x.opening, hidden: x.hidden, expected: x.expected, outcome: x.outcome,
        inHome: true, rubric: "assumptive", stage: x.stage, turnLimit: x.turnLimit, criteria: x.focusText, mapCourses: [course.id] };
      await tx.academyScenario.upsert({ where: { key: x.key }, update: {}, create: { key: x.key, ...data } });
      counts.simulations++;
    }
    for (const r of ASSUMPTIVE_REFERENCES) {
      await tx.academyReference.upsert({ where: { key: r.key }, update: {}, create: { key: r.key, programId: program.id, title: r.title, emoji: r.emoji, body: r.body, kind: r.kind, order: r.order } });
      counts.references++;
    }
    await tx.setting.upsert({ where: { key: AS_FLAG }, update: { value: { version: ASSUMPTIVE_VERSION, ...counts, at: new Date().toISOString() } },
      create: { key: AS_FLAG, value: { version: ASSUMPTIVE_VERSION, ...counts, at: new Date().toISOString() } } });
  }, { timeout: 120_000 });
}

const AUDIT_FLAG = "academy.contentAudit";
const AUDIT_VERSION = "2026-12-07";

/**
 * Content audit (David 2026-12-07): brings databases loaded from the old starting content in line with the cleaned-up
 * seed (src/lib/academy-seed-content.ts), once per AUDIT_VERSION. Nothing a person edited in the app is overwritten
 * (lessons with updatedById set are left alone), and no progress, attempt or certificate is deleted:
 * - starting-content lessons that still had "TO CONFIRM" notes or were pending get the completed seed text and are approved;
 * - starting-content lessons with no supplied company policy behind them are retired: deleted when nobody has a record
 *   on them, otherwise moved to an archived "Retired lessons" course so the records stay;
 * - pending lessons inside archived (replaced) courses are marked "retired" so they stop showing as waiting for approval;
 * - any other untouched lesson in a live course loses its leftover "TO CONFIRM" paragraphs and is approved.
 * The counts are kept in the setting for the audit report.
 */
async function ensureContentAudit() {
  const cur = await db.setting.findUnique({ where: { key: AUDIT_FLAG } });
  if ((cur?.value as { version?: string } | null)?.version === AUDIT_VERSION) return;
  await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('academy.contentAudit'))`;
    const again = await tx.setting.findUnique({ where: { key: AUDIT_FLAG } });
    if ((again?.value as { version?: string } | null)?.version === AUDIT_VERSION) return;
    const counts = { inspected: 0, placeholdersResolved: 0, lessonsCompleted: 0, lessonsRetired: 0, lessonsDeleted: 0, lessonsMoved: 0, archivedRetired: 0, notesRemoved: 0, approved: 0, editedLeft: 0 };
    const all = await tx.academyLesson.findMany({ select: { id: true, title: true, approval: true, steps: true, updatedById: true,
      module: { select: { course: { select: { id: true, key: true, status: true, categoryId: true } } } } } });
    counts.inspected = all.length;
    const notes = (steps: unknown) => asStepsLoose(steps).reduce((n, st) => n + st.body.split(/\n\s*\n/).filter((p) => p.trim().startsWith(CONFIRM)).length, 0);
    const seed = new Map<string, Map<string, SeedCourse["modules"][number]["lessons"][number]>>();
    for (const cat of SEED_CATEGORIES) for (const c of cat.courses) seed.set(c.key, new Map(c.modules.flatMap((m) => m.lessons.map((l) => [l.title, l] as const))));
    const now = new Date();
    const holding = new Map<string, string>();
    const holdingModule = async (categoryId: string) => {
      if (holding.has(categoryId)) return holding.get(categoryId)!;
      const cat = await tx.academyCategory.findUnique({ where: { id: categoryId }, select: { slug: true } });
      const key = `retired-${cat?.slug ?? categoryId}`;
      const course = await tx.academyCourse.upsert({ where: { key }, update: {}, create: { categoryId, key, title: "Retired lessons (content audit)", emoji: "🗄️",
        summary: "Lessons removed in the 2026-12-07 content audit because no company policy was supplied for them. Kept only so people's records stay.", audience: "managers", status: "archived", order: 999 } });
      const mod = (await tx.academyModule.findFirst({ where: { courseId: course.id }, select: { id: true } }))
        ?? await tx.academyModule.create({ data: { courseId: course.id, title: "Retired", order: 0 }, select: { id: true } });
      holding.set(categoryId, mod.id);
      return mod.id;
    };
    for (const l of all) {
      const c = l.module.course;
      const n = notes(l.steps);
      if (c.status === "archived") {
        if (l.approval === "pending") { await tx.academyLesson.update({ where: { id: l.id }, data: { approval: "retired" } }); counts.archivedRetired++; counts.placeholdersResolved += n; }
        continue;
      }
      if (l.updatedById) { if (n || l.approval === "pending") counts.editedLeft++; continue; }
      const fromSeed = c.key ? seed.get(c.key) : undefined;
      if (fromSeed) {
        const sl = fromSeed.get(l.title);
        if (sl) {
          if (n || l.approval !== "approved") {
            await tx.academyLesson.update({ where: { id: l.id }, data: { summary: sl.summary, emoji: sl.emoji, minutes: sl.minutes ?? 3, steps: sl.steps as unknown as Prisma.InputJsonValue,
              quiz: (sl.quiz ?? Prisma.DbNull) as Prisma.InputJsonValue, approval: "approved", approvedAt: now } });
            counts.lessonsCompleted++; counts.placeholdersResolved += n;
          }
          continue;
        }
        if (l.approval === "pending" || n) {
          const used = await tx.academyProgress.count({ where: { lessonId: l.id } }) + await tx.academyAttempt.count({ where: { lessonId: l.id } });
          if (used) { await tx.academyLesson.update({ where: { id: l.id }, data: { moduleId: await holdingModule(c.categoryId), approval: "retired" } }); counts.lessonsMoved++; }
          else { await tx.academyLesson.delete({ where: { id: l.id } }); counts.lessonsDeleted++; }
          counts.lessonsRetired++; counts.placeholdersResolved += n;
          continue;
        }
      }
      if (n) {
        const steps = asStepsLoose(l.steps).map((st) => ({ ...st, body: st.body.split(/\n\s*\n/).filter((p) => !p.trim().startsWith(CONFIRM)).join("\n\n") }));
        await tx.academyLesson.update({ where: { id: l.id }, data: { steps: steps as unknown as Prisma.InputJsonValue, approval: "approved", approvedAt: now } });
        counts.notesRemoved += n; counts.placeholdersResolved += n;
        if (l.approval === "pending") counts.approved++;
      }
    }
    await tx.setting.upsert({ where: { key: AUDIT_FLAG }, update: { value: { version: AUDIT_VERSION, ...counts, at: now.toISOString() } },
      create: { key: AUDIT_FLAG, value: { version: AUDIT_VERSION, ...counts, at: now.toISOString() } } });
  }, { timeout: 120_000 });
}

function asStepsLoose(v: unknown): AcademyStep[] {
  return Array.isArray(v) ? v.filter((x): x is AcademyStep => !!x && typeof x === "object" && typeof (x as AcademyStep).body === "string") : [];
}

const CC_FLAG = "academy.cultureProgram";

/**
 * Loads David's Company Culture & Onboarding curriculum (2026-12-07) into the Company Culture and Onboarding category,
 * once per CULTURE_VERSION: 9 courses / 90 lessons with checks (drawn course assessment of every lesson check, pass 90),
 * the Onyx Situational Simulator (25 scenarios, culture scorecard), the "Ryze Culture Certified" program and its Quick
 * Reference, assigned to every role except Owner/Admin and Field Crew ("installer", removed 2026-12-14) (due in 30 days). It replaces, never merges: any other course in
 * the category (the old Welcome course) is archived, so people's progress, attempts and certificates on it are kept.
 * Nothing outside the category is touched.
 */
async function ensureCultureProgram() {
  if (!CULTURE_VERSION) return;
  const cur = await db.setting.findUnique({ where: { key: CC_FLAG } });
  if ((cur?.value as { version?: string } | null)?.version === CULTURE_VERSION) return;
  await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('academy.cultureProgram'))`;
    const again = await tx.setting.findUnique({ where: { key: CC_FLAG } });
    if ((again?.value as { version?: string } | null)?.version === CULTURE_VERSION) return;
    const cat = await tx.academyCategory.upsert({ where: { slug: "culture" }, update: { description: CULTURE_PROGRAM.summary, archived: false },
      create: { slug: "culture", name: CULTURE_PROGRAM.title, description: CULTURE_PROGRAM.summary, emoji: "🌅", color: "#7c3aed", order: 0 } });
    const keep = CULTURE_COURSES.map((c) => c.key);
    const archived = await tx.academyCourse.updateMany({ where: { categoryId: cat.id, status: { not: "archived" }, NOT: { key: { in: keep } } }, data: { status: "archived" } });
    const counts = { courses: 0, lessons: 0, checks: 0, simulations: 0, references: 0, assignments: 0, archived: archived.count };
    const ids = new Map<string, string>();
    for (const [oi, sc] of CULTURE_COURSES.entries()) {
      const found = await tx.academyCourse.findUnique({ where: { key: sc.key }, select: { id: true } });
      if (found) { ids.set(sc.key, found.id); continue; }
      const lessons = sc.modules.reduce((n, m) => n + m.lessons.length, 0);
      const course = await tx.academyCourse.create({ data: {
        categoryId: cat.id, key: sc.key, title: sc.title, summary: sc.summary, emoji: sc.emoji, audience: sc.audience, status: sc.status, order: oi,
        certificate: lessons > 0, passScore: 90, examDraw: lessons, guide: sc.guide as unknown as Prisma.InputJsonValue,
      } });
      ids.set(sc.key, course.id);
      counts.courses++;
      for (const [mi, m] of sc.modules.entries()) {
        const mod = await tx.academyModule.create({ data: { courseId: course.id, title: m.title, summary: m.summary ?? "", order: mi } });
        await tx.academyLesson.createMany({ skipDuplicates: true, data: m.lessons.map((l, li) => ({
          moduleId: mod.id, title: l.title, emoji: l.emoji, summary: l.summary, minutes: l.minutes ?? 3, order: li, approval: "approved",
          approvedAt: new Date(), legacySlug: l.legacySlug ?? null,
          steps: l.steps as unknown as Prisma.InputJsonValue, quiz: (l.quiz ?? undefined) as Prisma.InputJsonValue | undefined,
        })) });
        counts.lessons += m.lessons.length;
        counts.checks += m.lessons.filter((l) => l.quiz?.questions.length).length;
      }
      if (sc.assign?.roles.length) {
        await tx.academyAssignment.createMany({ data: sc.assign.roles.map((roleKey) => ({ courseId: course.id, roleKey, dueDays: sc.assign!.dueDays })) });
        counts.assignments += sc.assign.roles.length;
      }
    }
    // Ryze Culture Certified: every lesson, every lesson check and every course assessment. Simulations are practice
    // unless management turns them on (Program settings), like a final assessment or a manager sign-off.
    const requirements = { lessons: true, lessonChecks: true, courseExams: true, finalExam: false, managerSignoff: false, simulations: false,
      simPass: 90, simMin: CULTURE_SIMS.length, simRequired: [] as string[] };
    const program = await tx.academyProgram.upsert({ where: { key: CULTURE_PROGRAM.key }, update: { categoryId: cat.id, title: CULTURE_PROGRAM.title, summary: CULTURE_PROGRAM.summary },
      create: { key: CULTURE_PROGRAM.key, categoryId: cat.id, title: CULTURE_PROGRAM.title, summary: CULTURE_PROGRAM.summary, requirements, finalDraw: 40, finalPass: 90 } });
    const simCourse = ids.get(CULTURE_COURSES.find((c) => c.guide.simulator)!.key) ?? null;
    for (const x of CULTURE_SIMS) {
      const data = { title: x.title, persona: `${x.level} · ${x.style}`, focus: "culture", difficulty: 1, order: x.order, active: true, kind: "simulation",
        courseId: simCourse, level: x.level, style: x.style, investment: null, opening: x.opening, hidden: "", expected: x.expected,
        outcome: "Concludes when the situation is resolved, the participant ends it, or the turn limit is reached.", inHome: false,
        objective: x.situation, rubric: "culture", stage: false, turnLimit: 12, mapCourses: ids.get(x.course) ? [ids.get(x.course)!] : [] };
      await tx.academyScenario.upsert({ where: { key: x.key }, update: {}, create: { key: x.key, ...data } });
      counts.simulations++;
    }
    for (const r of CULTURE_REFERENCES) {
      await tx.academyReference.upsert({ where: { key: r.key }, update: {}, create: { key: r.key, programId: program.id, title: r.title, emoji: r.emoji, body: r.body, kind: r.kind, order: r.order } });
      counts.references++;
    }
    await tx.setting.upsert({ where: { key: CC_FLAG }, update: { value: { version: CULTURE_VERSION, ...counts, at: new Date().toISOString() } },
      create: { key: CC_FLAG, value: { version: CULTURE_VERSION, ...counts, at: new Date().toISOString() } } });
  }, { timeout: 120_000 });
}
