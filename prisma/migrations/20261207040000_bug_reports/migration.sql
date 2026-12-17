-- In-app bug reports (Report a bug in the More menu) that open GitHub issues for the auto-fix workflow.
CREATE TABLE IF NOT EXISTS "BugReport" (
    "id" TEXT NOT NULL,
    "number" SERIAL NOT NULL,
    "userId" TEXT,
    "note" TEXT NOT NULL,
    "shot" BYTEA,
    "context" JSONB,
    "logs" JSONB,
    "status" TEXT NOT NULL DEFAULT 'new',
    "issueNumber" INTEGER,
    "issueUrl" TEXT,
    "prNumber" INTEGER,
    "prUrl" TEXT,
    "statusNote" TEXT,
    "fixedAt" TIMESTAMP(3),
    "checkedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "BugReport_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "BugReport_status_createdAt_idx" ON "BugReport"("status", "createdAt");
CREATE INDEX IF NOT EXISTS "BugReport_userId_createdAt_idx" ON "BugReport"("userId", "createdAt");
DO $$ BEGIN
  ALTER TABLE "BugReport" ADD CONSTRAINT "BugReport_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
