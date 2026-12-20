// Local-database test for the one-time Academy discount-ladder patch (academy-seed.ts patchDiscountLadder).
// Makes a throwaway course with the old 7% wording, runs the patch, checks it, then deletes what it made. Local DB only.
// Run:  DATABASE_URL=postgresql://…@localhost:5432/… node --require ./tests/integration/no-server-only.cjs --import tsx --test tests/integration/discount-ladder-db.test.ts
import { test, after } from "node:test";
import assert from "node:assert/strict";

const url = process.env.DATABASE_URL ?? "";
const skip = !/@(localhost|127\.0\.0\.1)(:\d+)?\//.test(url) && "needs a local DATABASE_URL";
const FLAG = "academy.patch.discount-ladder-2026-12-20";
const tag = `ladder-${Date.now()}`;
let db: typeof import("../../src/lib/db").db;

after(async () => {
  if (skip) return;
  await db.academyLesson.deleteMany({ where: { module: { course: { category: { slug: tag } } } } });
  await db.academyModule.deleteMany({ where: { course: { category: { slug: tag } } } });
  await db.academyCourse.deleteMany({ where: { category: { slug: tag } } });
  await db.academyCategory.deleteMany({ where: { slug: tag } });
  await db.$disconnect();
});

test("old 7% lessons are rewritten once; worked examples stay", { skip }, async () => {
  ({ db } = await import("../../src/lib/db"));
  const { patchDiscountLadder } = await import("../../src/lib/academy-seed");
  const cat = await db.academyCategory.create({ data: { slug: tag, name: tag } });
  const course = await db.academyCourse.create({ data: { categoryId: cat.id, title: tag, summary: "Rep authority is 7%." } });
  const mod = await db.academyModule.create({ data: { courseId: course.id, title: "m" } });
  const lesson = await db.academyLesson.create({ data: { moduleId: mod.id, title: "t", summary: "Never go above 15%: nothing above 15%.",
    steps: [{ title: "x", body: "Reps may discount up to 7% on their own. | $30,000 | 7% | $2,100 |" }],
    quiz: { questions: [{ q: "What is the rep discount cap?", choices: ["7%", "15%", "5%", "10%"], answer: 0 }] } } });
  await db.setting.deleteMany({ where: { key: FLAG } });
  await patchDiscountLadder();
  const l = await db.academyLesson.findUniqueOrThrow({ where: { id: lesson.id } });
  const body = JSON.stringify(l.steps);
  assert.match(body, /up to 10% on their own/);
  assert.match(body, /\| \$30,000 \| 7% \| \$2,100 \|/, "worked example kept");
  assert.match(l.summary, /above 15% only with David or a Super Admin/);
  const q = (l.quiz as { questions: { choices: string[]; answer: number }[] }).questions[0];
  assert.equal(q.choices[q.answer], "10%");
  assert.equal((await db.academyCourse.findUniqueOrThrow({ where: { id: course.id } })).summary, "Rep authority is 10%.");
  // second call is a no-op (flag set)
  await db.academyLesson.update({ where: { id: lesson.id }, data: { summary: "Rep authority is 7%." } });
  await patchDiscountLadder();
  assert.equal((await db.academyLesson.findUniqueOrThrow({ where: { id: lesson.id } })).summary, "Rep authority is 7%.");
  assert.ok(await db.setting.findUnique({ where: { key: FLAG } }));
});
