-- AlterTable
ALTER TABLE "Opportunity" ADD COLUMN     "eventId" TEXT,
ADD COLUMN     "eventWorkerId" TEXT;

-- CreateTable
CREATE TABLE "Event" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'planned',
    "startDay" TEXT NOT NULL,
    "endDay" TEXT NOT NULL,
    "opensAt" TEXT NOT NULL DEFAULT '09:00',
    "closesAt" TEXT NOT NULL DEFAULT '17:00',
    "venue" TEXT,
    "street" TEXT,
    "city" TEXT,
    "state" TEXT DEFAULT 'AZ',
    "zip" TEXT,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "locationSource" TEXT,
    "radiusFeet" INTEGER NOT NULL DEFAULT 1000,
    "cost" DECIMAL(12,2),
    "notes" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Event_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventContact" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "notes" TEXT,
    "order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "EventContact_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventStaff" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "hourlyRate" DECIMAL(8,2) NOT NULL DEFAULT 0,
    "ranBonus" DECIMAL(8,2),
    "soldBonus" DECIMAL(8,2),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EventStaff_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventShift" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,

    CONSTRAINT "EventShift_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TimeEntry" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "eventId" TEXT,
    "clockInAt" TIMESTAMP(3) NOT NULL,
    "clockOutAt" TIMESTAMP(3),
    "outReason" TEXT,
    "hourlyRate" DECIMAL(8,2) NOT NULL DEFAULT 0,
    "inLat" DOUBLE PRECISION,
    "inLng" DOUBLE PRECISION,
    "inDistanceFt" INTEGER,
    "outLat" DOUBLE PRECISION,
    "outLng" DOUBLE PRECISION,
    "miles" DOUBLE PRECISION,
    "lastSeenAt" TIMESTAMP(3),
    "lastSeenInsideAt" TIMESTAMP(3),
    "flag" TEXT,
    "note" TEXT,
    "editedById" TEXT,
    "editedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TimeEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Event_startDay_idx" ON "Event"("startDay");

-- CreateIndex
CREATE INDEX "Event_endDay_idx" ON "Event"("endDay");

-- CreateIndex
CREATE INDEX "EventContact_eventId_idx" ON "EventContact"("eventId");

-- CreateIndex
CREATE UNIQUE INDEX "EventStaff_userId_key" ON "EventStaff"("userId");

-- CreateIndex
CREATE INDEX "EventShift_userId_idx" ON "EventShift"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "EventShift_eventId_userId_key" ON "EventShift"("eventId", "userId");

-- CreateIndex
CREATE INDEX "TimeEntry_userId_clockInAt_idx" ON "TimeEntry"("userId", "clockInAt");

-- CreateIndex
CREATE INDEX "TimeEntry_eventId_idx" ON "TimeEntry"("eventId");

-- CreateIndex
CREATE INDEX "TimeEntry_clockOutAt_idx" ON "TimeEntry"("clockOutAt");

-- CreateIndex
CREATE INDEX "Opportunity_eventId_idx" ON "Opportunity"("eventId");

-- CreateIndex
CREATE INDEX "Opportunity_eventWorkerId_idx" ON "Opportunity"("eventWorkerId");

-- AddForeignKey
ALTER TABLE "Opportunity" ADD CONSTRAINT "Opportunity_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Opportunity" ADD CONSTRAINT "Opportunity_eventWorkerId_fkey" FOREIGN KEY ("eventWorkerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventContact" ADD CONSTRAINT "EventContact_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventStaff" ADD CONSTRAINT "EventStaff_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventShift" ADD CONSTRAINT "EventShift_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventShift" ADD CONSTRAINT "EventShift_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TimeEntry" ADD CONSTRAINT "TimeEntry_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TimeEntry" ADD CONSTRAINT "TimeEntry_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE SET NULL ON UPDATE CASCADE;

