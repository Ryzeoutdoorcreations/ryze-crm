-- Pergola / Outdoor kitchen / Fire pit builders inside the site drawing: designs made before the drawing has a quote
ALTER TABLE "PergolaDraft" ADD COLUMN IF NOT EXISTS "drawingId" TEXT;
CREATE INDEX IF NOT EXISTS "PergolaDraft_drawingId_idx" ON "PergolaDraft"("drawingId");
