-- Google Calendar sync (staff connect their own Google Calendar from My account)
ALTER TABLE "TimeOff" ADD COLUMN IF NOT EXISTS "source" TEXT;

CREATE TABLE IF NOT EXISTS "GoogleCalendarConnection" (
    "userId" TEXT NOT NULL,
    "googleEmail" TEXT,
    "calendarId" TEXT,
    "refreshTokenEnc" TEXT NOT NULL,
    "accessToken" TEXT,
    "accessExpiresAt" TIMESTAMP(3),
    "push" BOOLEAN NOT NULL DEFAULT true,
    "pull" BOOLEAN NOT NULL DEFAULT true,
    "needsReconnect" BOOLEAN NOT NULL DEFAULT false,
    "lastSyncAt" TIMESTAMP(3),
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "GoogleCalendarConnection_pkey" PRIMARY KEY ("userId")
);
CREATE INDEX IF NOT EXISTS "GoogleCalendarConnection_lastSyncAt_idx" ON "GoogleCalendarConnection"("lastSyncAt");
ALTER TABLE "GoogleCalendarConnection" ADD CONSTRAINT "GoogleCalendarConnection_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "GoogleCalendarItem" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "hash" TEXT NOT NULL,
    "startAt" TIMESTAMP(3) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "GoogleCalendarItem_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "GoogleCalendarItem_userId_key_key" ON "GoogleCalendarItem"("userId", "key");
CREATE INDEX IF NOT EXISTS "GoogleCalendarItem_userId_startAt_idx" ON "GoogleCalendarItem"("userId", "startAt");
