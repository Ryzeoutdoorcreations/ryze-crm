-- Ryze Academy: admin resets of a person's course progress (David 2026-12-06)
CREATE TABLE "AcademyReset" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "resetById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AcademyReset_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "AcademyReset_userId_courseId_idx" ON "AcademyReset"("userId", "courseId");
