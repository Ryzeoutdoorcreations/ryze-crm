-- Ryze Academy (additive only): categories, courses, modules, lessons, progress, quiz attempts, certificates, assignments, media, roleplay
-- CreateTable
CREATE TABLE "AcademyCategory" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "emoji" TEXT NOT NULL DEFAULT '📘',
    "description" TEXT NOT NULL DEFAULT '',
    "color" TEXT NOT NULL DEFAULT '#6d28d9',
    "order" INTEGER NOT NULL DEFAULT 0,
    "archived" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "AcademyCategory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AcademyCourse" (
    "id" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "key" TEXT,
    "title" TEXT NOT NULL,
    "summary" TEXT NOT NULL DEFAULT '',
    "emoji" TEXT NOT NULL DEFAULT '📘',
    "coverMediaId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "audience" TEXT NOT NULL DEFAULT 'everyone',
    "order" INTEGER NOT NULL DEFAULT 0,
    "exam" JSONB,
    "passScore" INTEGER NOT NULL DEFAULT 80,
    "certificate" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AcademyCourse_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AcademyModule" (
    "id" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "summary" TEXT NOT NULL DEFAULT '',
    "order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "AcademyModule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AcademyLesson" (
    "id" TEXT NOT NULL,
    "moduleId" TEXT NOT NULL,
    "legacySlug" TEXT,
    "title" TEXT NOT NULL,
    "emoji" TEXT NOT NULL DEFAULT '📘',
    "summary" TEXT NOT NULL DEFAULT '',
    "minutes" INTEGER NOT NULL DEFAULT 3,
    "steps" JSONB NOT NULL,
    "resources" JSONB,
    "quiz" JSONB,
    "approval" TEXT NOT NULL DEFAULT 'pending',
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "order" INTEGER NOT NULL DEFAULT 0,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AcademyLesson_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AcademyProgress" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "lessonId" TEXT NOT NULL,
    "completedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AcademyProgress_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AcademyAttempt" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "lessonId" TEXT,
    "courseId" TEXT,
    "score" INTEGER NOT NULL,
    "passed" BOOLEAN NOT NULL,
    "answers" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AcademyAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AcademyCertificate" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "score" INTEGER,
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AcademyCertificate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AcademyAssignment" (
    "id" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "roleKey" TEXT,
    "userId" TEXT,
    "dueDays" INTEGER,
    "dueAt" TIMESTAMP(3),
    "assignedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AcademyAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AcademyMedia" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "name" TEXT,
    "sizeBytes" INTEGER,
    "chunks" INTEGER NOT NULL DEFAULT 0,
    "width" INTEGER,
    "height" INTEGER,
    "blob" BOOLEAN NOT NULL DEFAULT false,
    "data" BYTEA,
    "thumb" BYTEA,
    "uploadedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AcademyMedia_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AcademyChunk" (
    "id" TEXT NOT NULL,
    "mediaId" TEXT NOT NULL,
    "idx" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,

    CONSTRAINT "AcademyChunk_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AcademyScenario" (
    "id" TEXT NOT NULL,
    "key" TEXT,
    "title" TEXT NOT NULL,
    "persona" TEXT NOT NULL,
    "focus" TEXT NOT NULL DEFAULT 'full',
    "difficulty" INTEGER NOT NULL DEFAULT 2,
    "order" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AcademyScenario_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AcademyRoleplay" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "scenarioId" TEXT,
    "focus" TEXT NOT NULL,
    "messages" JSONB NOT NULL,
    "score" INTEGER,
    "feedback" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),

    CONSTRAINT "AcademyRoleplay_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AcademyCategory_slug_key" ON "AcademyCategory"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "AcademyCourse_key_key" ON "AcademyCourse"("key");

-- CreateIndex
CREATE INDEX "AcademyCourse_categoryId_idx" ON "AcademyCourse"("categoryId");

-- CreateIndex
CREATE INDEX "AcademyModule_courseId_idx" ON "AcademyModule"("courseId");

-- CreateIndex
CREATE UNIQUE INDEX "AcademyLesson_legacySlug_key" ON "AcademyLesson"("legacySlug");

-- CreateIndex
CREATE INDEX "AcademyLesson_moduleId_idx" ON "AcademyLesson"("moduleId");

-- CreateIndex
CREATE INDEX "AcademyProgress_userId_idx" ON "AcademyProgress"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "AcademyProgress_userId_lessonId_key" ON "AcademyProgress"("userId", "lessonId");

-- CreateIndex
CREATE INDEX "AcademyAttempt_userId_idx" ON "AcademyAttempt"("userId");

-- CreateIndex
CREATE INDEX "AcademyAttempt_lessonId_idx" ON "AcademyAttempt"("lessonId");

-- CreateIndex
CREATE INDEX "AcademyAttempt_courseId_idx" ON "AcademyAttempt"("courseId");

-- CreateIndex
CREATE INDEX "AcademyCertificate_userId_idx" ON "AcademyCertificate"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "AcademyCertificate_userId_courseId_key" ON "AcademyCertificate"("userId", "courseId");

-- CreateIndex
CREATE INDEX "AcademyAssignment_courseId_idx" ON "AcademyAssignment"("courseId");

-- CreateIndex
CREATE INDEX "AcademyAssignment_userId_idx" ON "AcademyAssignment"("userId");

-- CreateIndex
CREATE INDEX "AcademyAssignment_roleKey_idx" ON "AcademyAssignment"("roleKey");

-- CreateIndex
CREATE UNIQUE INDEX "AcademyChunk_mediaId_idx_key" ON "AcademyChunk"("mediaId", "idx");

-- CreateIndex
CREATE UNIQUE INDEX "AcademyScenario_key_key" ON "AcademyScenario"("key");

-- CreateIndex
CREATE INDEX "AcademyRoleplay_userId_idx" ON "AcademyRoleplay"("userId");

-- AddForeignKey
ALTER TABLE "AcademyCourse" ADD CONSTRAINT "AcademyCourse_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "AcademyCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AcademyModule" ADD CONSTRAINT "AcademyModule_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "AcademyCourse"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AcademyLesson" ADD CONSTRAINT "AcademyLesson_moduleId_fkey" FOREIGN KEY ("moduleId") REFERENCES "AcademyModule"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AcademyProgress" ADD CONSTRAINT "AcademyProgress_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "AcademyLesson"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AcademyCertificate" ADD CONSTRAINT "AcademyCertificate_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "AcademyCourse"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AcademyAssignment" ADD CONSTRAINT "AcademyAssignment_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "AcademyCourse"("id") ON DELETE CASCADE ON UPDATE CASCADE;

