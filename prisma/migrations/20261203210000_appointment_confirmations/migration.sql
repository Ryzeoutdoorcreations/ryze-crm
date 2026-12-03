-- CreateTable
CREATE TABLE "AppointmentConfirmation" (
    "id" TEXT NOT NULL,
    "appointmentId" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "startAt" TIMESTAMP(3) NOT NULL,
    "firstSentAt" TIMESTAMP(3),
    "resentAt" TIMESTAMP(3),
    "response" TEXT,
    "respondedAt" TIMESTAMP(3),
    "newStartAt" TIMESTAMP(3),
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AppointmentConfirmation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AppointmentConfirmation_appointmentId_key" ON "AppointmentConfirmation"("appointmentId");

-- CreateIndex
CREATE UNIQUE INDEX "AppointmentConfirmation_token_key" ON "AppointmentConfirmation"("token");

-- CreateIndex
CREATE INDEX "AppointmentConfirmation_startAt_idx" ON "AppointmentConfirmation"("startAt");

-- AddForeignKey
ALTER TABLE "AppointmentConfirmation" ADD CONSTRAINT "AppointmentConfirmation_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "Appointment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
