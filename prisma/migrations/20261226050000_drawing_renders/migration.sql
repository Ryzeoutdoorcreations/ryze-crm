-- CreateTable
CREATE TABLE "DrawingRender" (
    "id" TEXT NOT NULL,
    "drawingId" TEXT NOT NULL,
    "setId" TEXT NOT NULL,
    "view" TEXT NOT NULL,
    "look" TEXT NOT NULL DEFAULT 'day',
    "status" TEXT NOT NULL DEFAULT 'working',
    "error" TEXT,
    "guide" BYTEA NOT NULL,
    "prompt" TEXT NOT NULL,
    "labels" JSONB NOT NULL,
    "designKey" TEXT,
    "mime" TEXT,
    "data" BYTEA,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DrawingRender_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DrawingRender_drawingId_createdAt_idx" ON "DrawingRender"("drawingId", "createdAt");

-- CreateIndex
CREATE INDEX "DrawingRender_setId_idx" ON "DrawingRender"("setId");

-- AddForeignKey
ALTER TABLE "DrawingRender" ADD CONSTRAINT "DrawingRender_drawingId_fkey" FOREIGN KEY ("drawingId") REFERENCES "SiteDrawing"("id") ON DELETE CASCADE ON UPDATE CASCADE;

