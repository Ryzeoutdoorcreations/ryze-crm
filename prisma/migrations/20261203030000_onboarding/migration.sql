-- CreateTable
CREATE TABLE "OnboardingPacket" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "roleKeys" TEXT[],
    "active" BOOLEAN NOT NULL DEFAULT true,
    "pdf" BYTEA NOT NULL,
    "pdfSha256" TEXT NOT NULL,
    "pageCount" INTEGER NOT NULL,
    "pageSizes" JSONB NOT NULL,
    "layout" JSONB NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OnboardingPacket_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OnboardingPage" (
    "id" TEXT NOT NULL,
    "packetId" TEXT NOT NULL,
    "page" INTEGER NOT NULL,
    "mime" TEXT NOT NULL,
    "data" BYTEA NOT NULL,

    CONSTRAINT "OnboardingPage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OnboardingSubmission" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "packetId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "answers" JSONB,
    "signature" TEXT,
    "signedFields" JSONB,
    "step" INTEGER NOT NULL DEFAULT 0,
    "consentAt" TIMESTAMP(3),
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "ip" TEXT,
    "userAgent" TEXT,
    "pdf" BYTEA,
    "pdfSha256" TEXT,
    "skippedById" TEXT,
    "skipReason" TEXT,
    "skippedAt" TIMESTAMP(3),
    "remindedAt" TIMESTAMP(3),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OnboardingSubmission_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "OnboardingPage_packetId_page_key" ON "OnboardingPage"("packetId", "page");

-- CreateIndex
CREATE INDEX "OnboardingSubmission_userId_status_idx" ON "OnboardingSubmission"("userId", "status");

-- CreateIndex
CREATE INDEX "OnboardingSubmission_packetId_idx" ON "OnboardingSubmission"("packetId");

-- AddForeignKey
ALTER TABLE "OnboardingPage" ADD CONSTRAINT "OnboardingPage_packetId_fkey" FOREIGN KEY ("packetId") REFERENCES "OnboardingPacket"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OnboardingSubmission" ADD CONSTRAINT "OnboardingSubmission_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OnboardingSubmission" ADD CONSTRAINT "OnboardingSubmission_packetId_fkey" FOREIGN KEY ("packetId") REFERENCES "OnboardingPacket"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

