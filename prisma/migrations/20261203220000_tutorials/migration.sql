-- CreateTable
CREATE TABLE "TutorialRun" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tour" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'assigned',
    "step" INTEGER NOT NULL DEFAULT 0,
    "practiceCustomerIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "assignedById" TEXT,
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TutorialRun_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TutorialRun_userId_status_idx" ON "TutorialRun"("userId", "status");
