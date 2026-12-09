-- What happened to each message alert (sent / skipped and why), kept 7 days. Additive only.
CREATE TABLE IF NOT EXISTS "PushLog" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "result" TEXT NOT NULL,
    "ok" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PushLog_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "PushLog_userId_createdAt_idx" ON "PushLog"("userId", "createdAt");
CREATE INDEX IF NOT EXISTS "PushLog_createdAt_idx" ON "PushLog"("createdAt");
