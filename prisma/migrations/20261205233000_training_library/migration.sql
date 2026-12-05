-- Training library: lessons people marked done (additive only)
CREATE TABLE IF NOT EXISTS "TrainingLessonDone" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "lesson" TEXT NOT NULL,
    "doneAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TrainingLessonDone_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "TrainingLessonDone_userId_lesson_key" ON "TrainingLessonDone"("userId", "lesson");
CREATE INDEX IF NOT EXISTS "TrainingLessonDone_userId_idx" ON "TrainingLessonDone"("userId");
