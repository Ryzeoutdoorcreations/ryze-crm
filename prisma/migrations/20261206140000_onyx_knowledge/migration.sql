-- Onyx knowledge base and unanswered questions (David 2026-12-06)
CREATE TABLE "OnyxFact" (
    "id" TEXT NOT NULL,
    "key" TEXT,
    "topic" TEXT NOT NULL,
    "question" TEXT NOT NULL,
    "answer" TEXT NOT NULL,
    "keywords" TEXT NOT NULL DEFAULT '',
    "source" TEXT NOT NULL DEFAULT 'ryze',
    "status" TEXT NOT NULL DEFAULT 'live',
    "audience" TEXT NOT NULL DEFAULT 'everyone',
    "reviewed" BOOLEAN NOT NULL DEFAULT false,
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "OnyxFact_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "OnyxFact_key_key" ON "OnyxFact"("key");
CREATE INDEX "OnyxFact_topic_idx" ON "OnyxFact"("topic");
CREATE INDEX "OnyxFact_status_idx" ON "OnyxFact"("status");

CREATE TABLE "OnyxMiss" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "question" TEXT NOT NULL,
    "resolved" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "OnyxMiss_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "OnyxMiss_resolved_createdAt_idx" ON "OnyxMiss"("resolved", "createdAt");
