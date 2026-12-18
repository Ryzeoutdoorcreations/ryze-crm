-- Outside AI agents (MCP server, 2026-12-18): OAuth clients, connections, codes, tokens and the activity log. Additive only.
-- CreateTable
CREATE TABLE "ExternalClient" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "redirectUris" TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExternalClient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExternalGrant" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "clientName" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "scopes" TEXT[],
    "resource" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastUsedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "revokedWhy" TEXT,

    CONSTRAINT "ExternalGrant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExternalAuthCode" (
    "id" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "grantId" TEXT NOT NULL,
    "redirectUri" TEXT NOT NULL,
    "codeChallenge" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),

    CONSTRAINT "ExternalAuthCode_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExternalToken" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "grantId" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExternalToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AgentCall" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "grantId" TEXT,
    "client" TEXT,
    "tool" TEXT NOT NULL,
    "input" JSONB,
    "rows" INTEGER,
    "ms" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AgentCall_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ExternalClient_clientId_key" ON "ExternalClient"("clientId");

-- CreateIndex
CREATE INDEX "ExternalGrant_userId_idx" ON "ExternalGrant"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "ExternalAuthCode_codeHash_key" ON "ExternalAuthCode"("codeHash");

-- CreateIndex
CREATE UNIQUE INDEX "ExternalToken_tokenHash_key" ON "ExternalToken"("tokenHash");

-- CreateIndex
CREATE INDEX "ExternalToken_grantId_idx" ON "ExternalToken"("grantId");

-- CreateIndex
CREATE INDEX "AgentCall_createdAt_idx" ON "AgentCall"("createdAt");

-- CreateIndex
CREATE INDEX "AgentCall_grantId_createdAt_idx" ON "AgentCall"("grantId", "createdAt");

-- CreateIndex
CREATE INDEX "AgentCall_userId_createdAt_idx" ON "AgentCall"("userId", "createdAt");
