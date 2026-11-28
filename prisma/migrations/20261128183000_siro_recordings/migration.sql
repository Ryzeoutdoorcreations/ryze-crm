-- CreateTable
CREATE TABLE "CallRecording" (
    "id" TEXT NOT NULL,
    "siroRecordingId" TEXT NOT NULL,
    "appointmentId" TEXT,
    "customerId" TEXT,
    "opportunityId" TEXT,
    "title" TEXT,
    "summary" TEXT,
    "details" JSONB,
    "link" TEXT,
    "durationMs" INTEGER,
    "result" TEXT,
    "recordedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CallRecording_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CallRecording_siroRecordingId_key" ON "CallRecording"("siroRecordingId");

-- CreateIndex
CREATE INDEX "CallRecording_customerId_idx" ON "CallRecording"("customerId");

-- AddForeignKey
ALTER TABLE "CallRecording" ADD CONSTRAINT "CallRecording_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "Appointment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

