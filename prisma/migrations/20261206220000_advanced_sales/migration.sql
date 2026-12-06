-- AlterTable
ALTER TABLE "AcademyCoaching" ADD COLUMN     "dueAt" TIMESTAMP(3),
ADD COLUMN     "kind" TEXT NOT NULL DEFAULT 'note';

-- AlterTable
ALTER TABLE "AcademyRoleplay" ADD COLUMN     "evaluation" JSONB,
ADD COLUMN     "events" JSONB,
ADD COLUMN     "kind" TEXT NOT NULL DEFAULT 'practice',
ADD COLUMN     "outcome" TEXT,
ADD COLUMN     "passed" BOOLEAN,
ADD COLUMN     "review" JSONB,
ADD COLUMN     "status" TEXT;

-- AlterTable
ALTER TABLE "AcademyScenario" ADD COLUMN     "hidden" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "inHome" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "investment" INTEGER,
ADD COLUMN     "kind" TEXT NOT NULL DEFAULT 'roleplay',
ADD COLUMN     "level" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "mapCourses" JSONB,
ADD COLUMN     "opening" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "outcome" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "style" TEXT NOT NULL DEFAULT '';

