-- Confirmation link answers go on the client's Notes tab (Ron 2026-12-10). New answers are noted by the app;
-- this adds a note for every answer already given, dated when they answered. Safe to re-run (fixed ids).
INSERT INTO "Activity" ("id", "type", "body", "customerId", "opportunityId", "occurredAt")
SELECT 'cfmnote_' || c."id", 'note',
  'Confirmation reply: ' ||
  CASE c."response"
    WHEN 'confirmed' THEN '✅ Confirmed their ' || to_char(c."startAt" AT TIME ZONE 'UTC' AT TIME ZONE 'America/Phoenix', 'FMDay, FMMonth FMDD, FMHH12:MI AM') || ' appointment.'
    WHEN 'rescheduled' THEN '📅 Moved their appointment from ' || to_char(c."startAt" AT TIME ZONE 'UTC' AT TIME ZONE 'America/Phoenix', 'FMDay, FMMonth FMDD, FMHH12:MI AM') || ' to ' || to_char(c."newStartAt" AT TIME ZONE 'UTC' AT TIME ZONE 'America/Phoenix', 'FMDay, FMMonth FMDD, FMHH12:MI AM') || '.'
    WHEN 'requested' THEN '📅 Can''t make ' || to_char(c."startAt" AT TIME ZONE 'UTC' AT TIME ZONE 'America/Phoenix', 'FMDay, FMMonth FMDD, FMHH12:MI AM') || ' and asked to move to ' || to_char(c."newStartAt" AT TIME ZONE 'UTC' AT TIME ZONE 'America/Phoenix', 'FMDay, FMMonth FMDD, FMHH12:MI AM') || '. Move it on the calendar and let them know.'
    ELSE '📞 Can''t make ' || to_char(c."startAt" AT TIME ZONE 'UTC' AT TIME ZONE 'America/Phoenix', 'FMDay, FMMonth FMDD, FMHH12:MI AM') || ' and asked us to call about a new time.'
  END ||
  CASE WHEN c."note" IS NOT NULL AND c."note" <> '' THEN E'\nThey wrote: "' || c."note" || '"' ELSE '' END,
  a."customerId", a."opportunityId", c."respondedAt"
FROM "AppointmentConfirmation" c
JOIN "Appointment" a ON a."id" = c."appointmentId"
WHERE c."response" IS NOT NULL AND c."respondedAt" IS NOT NULL
ON CONFLICT ("id") DO NOTHING;
