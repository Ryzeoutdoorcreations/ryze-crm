-- Time off booked for several days at once (picked dates or a weekly repeat) shares a seriesId
ALTER TABLE "TimeOff" ADD COLUMN IF NOT EXISTS "seriesId" TEXT;
CREATE INDEX IF NOT EXISTS "TimeOff_seriesId_idx" ON "TimeOff"("seriesId");
