-- AlterTable
ALTER TABLE "Agent" ADD COLUMN     "authorityLevel" INTEGER NOT NULL DEFAULT 2;

-- AlterTable
ALTER TABLE "AgentRun" ADD COLUMN     "request" JSONB,
ADD COLUMN     "reservedMicros" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "AgentMemory" (
    "id" TEXT NOT NULL,
    "agentKey" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'permanent',
    "expiresAt" TIMESTAMP(3),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "source" TEXT NOT NULL DEFAULT 'manual',
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AgentMemory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AgentMemoryVersion" (
    "id" TEXT NOT NULL,
    "memoryId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3),
    "byId" TEXT,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AgentMemoryVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AgentFeedback" (
    "id" TEXT NOT NULL,
    "agentKey" TEXT NOT NULL,
    "reportId" TEXT NOT NULL,
    "itemIndex" INTEGER NOT NULL,
    "itemText" TEXT NOT NULL,
    "verdict" TEXT NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "memoryId" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AgentFeedback_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AgentMemory_agentKey_active_idx" ON "AgentMemory"("agentKey", "active");

-- CreateIndex
CREATE INDEX "AgentMemoryVersion_memoryId_at_idx" ON "AgentMemoryVersion"("memoryId", "at");

-- CreateIndex
CREATE INDEX "AgentFeedback_agentKey_createdAt_idx" ON "AgentFeedback"("agentKey", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "AgentFeedback_reportId_itemIndex_key" ON "AgentFeedback"("reportId", "itemIndex");

-- AddForeignKey
ALTER TABLE "AgentMemoryVersion" ADD CONSTRAINT "AgentMemoryVersion_memoryId_fkey" FOREIGN KEY ("memoryId") REFERENCES "AgentMemory"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- David 2026-12-19: turn on Claude analysis for APEX and ATLAS with the daily 6 AM Arizona report, a $50 combined
-- monthly cap for all agents, and every agent at authority level 2. Rows are created if the screen never opened.
INSERT INTO "Agent" ("id", "key", "name", "title", "department", "model", "updatedAt")
VALUES ('agent_apex', 'apex', 'APEX', 'Sales Director', 'sales', 'claude-sonnet-5-5', NOW()),
       ('agent_atlas', 'atlas', 'ATLAS', 'Director of Operations', 'production', 'claude-haiku-5-5', NOW())
ON CONFLICT ("key") DO NOTHING;
UPDATE "Agent" SET "enabled" = true, "schedule" = 'daily_6am', "authorityLevel" = 2 WHERE "key" IN ('apex', 'atlas');
INSERT INTO "Setting" ("key", "value", "updatedAt") VALUES ('agents.monthlyBudget', '50', NOW())
ON CONFLICT ("key") DO UPDATE SET "value" = '50', "updatedAt" = NOW();
