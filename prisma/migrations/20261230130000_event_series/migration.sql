-- Repeating events (David, 2026-12-30): dates booked together share a seriesId. Existing events stay one-offs.
ALTER TABLE "Event" ADD COLUMN "seriesId" TEXT;
CREATE INDEX "Event_seriesId_idx" ON "Event"("seriesId");
