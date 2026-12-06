-- AlterTable
ALTER TABLE "AcademyAttempt" ADD COLUMN     "programId" TEXT;

-- AlterTable
ALTER TABLE "AcademyCourse" ADD COLUMN     "examDraw" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "guide" JSONB;

-- AlterTable
ALTER TABLE "AcademyReset" ADD COLUMN     "snapshot" JSONB;

-- AlterTable
ALTER TABLE "AcademyScenario" ADD COLUMN     "aiEnabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "courseId" TEXT,
ADD COLUMN     "criteria" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "expected" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "mistakes" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "objective" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "wordTrack" TEXT NOT NULL DEFAULT '';

-- CreateTable
CREATE TABLE "AcademyPractice" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "scenarioId" TEXT NOT NULL,
    "roleplayId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AcademyPractice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AcademyCoaching" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "coachId" TEXT NOT NULL,
    "scenarioId" TEXT,
    "courseId" TEXT,
    "rating" INTEGER,
    "note" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AcademyCoaching_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AcademyProgram" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "summary" TEXT NOT NULL DEFAULT '',
    "requirements" JSONB NOT NULL,
    "finalDraw" INTEGER NOT NULL DEFAULT 30,
    "finalPass" INTEGER NOT NULL DEFAULT 90,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AcademyProgram_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AcademySignoff" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "programId" TEXT NOT NULL,
    "managerId" TEXT NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AcademySignoff_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AcademyProgramCert" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "programId" TEXT NOT NULL,
    "finalScore" INTEGER,
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AcademyProgramCert_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AcademyReference" (
    "id" TEXT NOT NULL,
    "key" TEXT,
    "programId" TEXT,
    "title" TEXT NOT NULL,
    "emoji" TEXT NOT NULL DEFAULT '📄',
    "body" TEXT NOT NULL DEFAULT '',
    "kind" TEXT NOT NULL DEFAULT 'text',
    "order" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AcademyReference_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AcademyPractice_userId_idx" ON "AcademyPractice"("userId");

-- CreateIndex
CREATE INDEX "AcademyPractice_scenarioId_idx" ON "AcademyPractice"("scenarioId");

-- CreateIndex
CREATE INDEX "AcademyCoaching_userId_idx" ON "AcademyCoaching"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "AcademyProgram_key_key" ON "AcademyProgram"("key");

-- CreateIndex
CREATE UNIQUE INDEX "AcademyProgram_categoryId_key" ON "AcademyProgram"("categoryId");

-- CreateIndex
CREATE INDEX "AcademySignoff_userId_programId_idx" ON "AcademySignoff"("userId", "programId");

-- CreateIndex
CREATE UNIQUE INDEX "AcademyProgramCert_userId_programId_key" ON "AcademyProgramCert"("userId", "programId");

-- CreateIndex
CREATE UNIQUE INDEX "AcademyReference_key_key" ON "AcademyReference"("key");

-- CreateIndex
CREATE INDEX "AcademyReference_programId_idx" ON "AcademyReference"("programId");

-- CreateIndex
CREATE INDEX "AcademyScenario_courseId_idx" ON "AcademyScenario"("courseId");

