-- Pictures attached to texts (MMS)
CREATE TABLE "TextMedia" (
    "id" TEXT NOT NULL,
    "customerId" TEXT,
    "mime" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "data" BYTEA,
    "blob" BOOLEAN NOT NULL DEFAULT false,
    "uploadedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TextMedia_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "TextMedia_customerId_idx" ON "TextMedia"("customerId");
