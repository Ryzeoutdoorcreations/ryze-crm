-- CreateTable
CREATE TABLE "SalesCarryover" (
    "id" TEXT NOT NULL,
    "repName" TEXT NOT NULL,
    "soldOn" TIMESTAMP(3) NOT NULL,
    "revenue" DECIMAL(12,2) NOT NULL,
    "sales" INTEGER NOT NULL,
    "sits" INTEGER NOT NULL DEFAULT 0,
    "onBoard" BOOLEAN NOT NULL DEFAULT true,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SalesCarryover_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SalesCarryover_soldOn_idx" ON "SalesCarryover"("soldOn");

