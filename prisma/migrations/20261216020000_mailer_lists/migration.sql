-- Mailer lists: new-build homes (Maricopa assessor) or uploaded CSVs, scored and matched to customers
CREATE TABLE IF NOT EXISTS "MailerList" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "filters" JSONB,
    "code" TEXT,
    "notes" TEXT,
    "mailedAt" TIMESTAMP(3),
    "pieces" INTEGER,
    "costPerPiece" DOUBLE PRECISION,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "MailerList_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "MailerHome" (
    "id" TEXT NOT NULL,
    "listId" TEXT NOT NULL,
    "apn" TEXT,
    "ownerName" TEXT,
    "street" TEXT NOT NULL,
    "city" TEXT,
    "state" TEXT,
    "zip" TEXT,
    "mailStreet" TEXT,
    "mailCity" TEXT,
    "mailState" TEXT,
    "mailZip" TEXT,
    "yearBuilt" INTEGER,
    "homeValue" INTEGER,
    "lotSqft" INTEGER,
    "livingSqft" INTEGER,
    "boughtAt" TIMESTAMP(3),
    "salePrice" INTEGER,
    "ownerOccupied" BOOLEAN,
    "builderOwned" BOOLEAN NOT NULL DEFAULT false,
    "subdivision" TEXT,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "score" INTEGER NOT NULL DEFAULT 0,
    "addressKey" TEXT NOT NULL,
    "customerId" TEXT,
    "excluded" BOOLEAN NOT NULL DEFAULT false,
    CONSTRAINT "MailerHome_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "MailerHome_listId_idx" ON "MailerHome"("listId");
CREATE INDEX IF NOT EXISTS "MailerHome_addressKey_idx" ON "MailerHome"("addressKey");
DO $$ BEGIN
  ALTER TABLE "MailerHome" ADD CONSTRAINT "MailerHome_listId_fkey" FOREIGN KEY ("listId") REFERENCES "MailerList"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
