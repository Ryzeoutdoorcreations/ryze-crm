-- CreateTable
CREATE TABLE "CarterCase" (
    "id" TEXT NOT NULL,
    "opportunityId" TEXT NOT NULL,
    "appointmentId" TEXT NOT NULL,
    "repId" TEXT,
    "followUp" TEXT NOT NULL,
    "test" BOOLEAN NOT NULL DEFAULT false,
    "signal" TEXT,
    "signalAt" TIMESTAMP(3),
    "alertedAt" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'active',
    "reason" TEXT,
    "takenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "takenById" TEXT,
    "closedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CarterCase_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CarterMessage" (
    "id" TEXT NOT NULL,
    "caseId" TEXT NOT NULL,
    "step" INTEGER,
    "replyToId" TEXT,
    "body" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "error" TEXT,
    "sendAt" TIMESTAMP(3),
    "sentAt" TIMESTAMP(3),
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "textMessageId" TEXT,
    "costMicros" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CarterMessage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CarterCase_appointmentId_key" ON "CarterCase"("appointmentId");

-- CreateIndex
CREATE INDEX "CarterCase_status_idx" ON "CarterCase"("status");

-- CreateIndex
CREATE INDEX "CarterCase_opportunityId_idx" ON "CarterCase"("opportunityId");

-- CreateIndex
CREATE UNIQUE INDEX "CarterMessage_replyToId_key" ON "CarterMessage"("replyToId");

-- CreateIndex
CREATE INDEX "CarterMessage_status_sendAt_idx" ON "CarterMessage"("status", "sendAt");

-- CreateIndex
CREATE UNIQUE INDEX "CarterMessage_caseId_step_key" ON "CarterMessage"("caseId", "step");

-- AddForeignKey
ALTER TABLE "CarterCase" ADD CONSTRAINT "CarterCase_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "Opportunity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CarterMessage" ADD CONSTRAINT "CarterMessage_caseId_fkey" FOREIGN KEY ("caseId") REFERENCES "CarterCase"("id") ON DELETE CASCADE ON UPDATE CASCADE;

