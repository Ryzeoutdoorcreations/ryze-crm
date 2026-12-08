-- Events follow the events team's Google calendar (Events → Google calendar). Additive only.
ALTER TABLE "Event" ADD COLUMN IF NOT EXISTS "googleEventId" TEXT;
ALTER TABLE "Event" ADD COLUMN IF NOT EXISTS "googleData" JSONB;
CREATE UNIQUE INDEX IF NOT EXISTS "Event_googleEventId_key" ON "Event"("googleEventId");

-- Evening-before reminders for the events team.
ALTER TABLE "EventShift" ADD COLUMN IF NOT EXISTS "remindedFor" TEXT;
