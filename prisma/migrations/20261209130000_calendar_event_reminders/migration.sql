-- Calendar events: the evening-before reminder is sent once per event (cleared when the event moves)
ALTER TABLE "CalendarEvent" ADD COLUMN IF NOT EXISTS "remindedAt" TIMESTAMP(3);
