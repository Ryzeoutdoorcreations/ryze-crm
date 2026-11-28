-- CreateTable
CREATE TABLE "SelectionGroup" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "SelectionGroup_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SelectionOption" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "unitPriceDiff" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "imageMime" TEXT,
    "imageData" BYTEA,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "order" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SelectionOption_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LineSelection" (
    "id" TEXT NOT NULL,
    "lineItemId" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "optionId" TEXT,
    "appliedDiff" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "pickedBy" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LineSelection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "_ProductToSelectionGroup" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_ProductToSelectionGroup_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE UNIQUE INDEX "SelectionGroup_name_key" ON "SelectionGroup"("name");

-- CreateIndex
CREATE UNIQUE INDEX "LineSelection_lineItemId_groupId_key" ON "LineSelection"("lineItemId", "groupId");

-- CreateIndex
CREATE INDEX "_ProductToSelectionGroup_B_index" ON "_ProductToSelectionGroup"("B");

-- AddForeignKey
ALTER TABLE "SelectionOption" ADD CONSTRAINT "SelectionOption_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "SelectionGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LineSelection" ADD CONSTRAINT "LineSelection_lineItemId_fkey" FOREIGN KEY ("lineItemId") REFERENCES "QuoteLineItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LineSelection" ADD CONSTRAINT "LineSelection_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "SelectionGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LineSelection" ADD CONSTRAINT "LineSelection_optionId_fkey" FOREIGN KEY ("optionId") REFERENCES "SelectionOption"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_ProductToSelectionGroup" ADD CONSTRAINT "_ProductToSelectionGroup_A_fkey" FOREIGN KEY ("A") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_ProductToSelectionGroup" ADD CONSTRAINT "_ProductToSelectionGroup_B_fkey" FOREIGN KEY ("B") REFERENCES "SelectionGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

