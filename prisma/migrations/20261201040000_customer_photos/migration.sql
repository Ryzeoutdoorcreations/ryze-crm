-- CompanyCam-style customer photos (2026-12-01): photos and videos on the customer (job optional), tags, GPS, markup, required photos, customer photo page.
-- AlterTable
ALTER TABLE "JobPhoto" ADD COLUMN     "accuracyM" DOUBLE PRECISION,
ADD COLUMN     "blob" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "chunks" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "customerId" TEXT,
ADD COLUMN     "durationS" DOUBLE PRECISION,
ADD COLUMN     "kind" TEXT NOT NULL DEFAULT 'photo',
ADD COLUMN     "lat" DOUBLE PRECISION,
ADD COLUMN     "lng" DOUBLE PRECISION,
ADD COLUMN     "markedUp" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "original" BYTEA,
ADD COLUMN     "requirementId" TEXT,
ADD COLUMN     "shared" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "sizeBytes" INTEGER,
ADD COLUMN     "takenAt" TIMESTAMP(3),
ALTER COLUMN "jobId" DROP NOT NULL,
ALTER COLUMN "data" DROP NOT NULL;

-- Existing job photos belong to the job's customer.
UPDATE "JobPhoto" p SET "customerId" = j."customerId" FROM "Job" j WHERE j."id" = p."jobId";
UPDATE "JobPhoto" SET "takenAt" = "createdAt" WHERE "takenAt" IS NULL;
ALTER TABLE "JobPhoto" ALTER COLUMN "customerId" SET NOT NULL;

-- CreateTable
CREATE TABLE "MediaChunk" (
    "photoId" TEXT NOT NULL,
    "idx" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,

    CONSTRAINT "MediaChunk_pkey" PRIMARY KEY ("photoId","idx")
);

-- CreateTable
CREATE TABLE "PhotoRequirement" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phase" TEXT NOT NULL,
    "help" TEXT,
    "order" INTEGER NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PhotoRequirement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PhotoShare" (
    "id" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "title" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),
    "viewedAt" TIMESTAMP(3),

    CONSTRAINT "PhotoShare_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PhotoShare_customerId_key" ON "PhotoShare"("customerId");

-- CreateIndex
CREATE UNIQUE INDEX "PhotoShare_token_key" ON "PhotoShare"("token");

-- CreateIndex
CREATE INDEX "JobPhoto_customerId_createdAt_idx" ON "JobPhoto"("customerId", "createdAt");

-- AddForeignKey
ALTER TABLE "JobPhoto" ADD CONSTRAINT "JobPhoto_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobPhoto" ADD CONSTRAINT "JobPhoto_requirementId_fkey" FOREIGN KEY ("requirementId") REFERENCES "PhotoRequirement"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PhotoShare" ADD CONSTRAINT "PhotoShare_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;
