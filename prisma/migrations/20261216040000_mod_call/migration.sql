-- AlterTable
ALTER TABLE "Opportunity" ADD COLUMN     "modCall" BOOLEAN,
ADD COLUMN     "modCallAt" TIMESTAMP(3),
ADD COLUMN     "modCallById" TEXT;

-- AddForeignKey
ALTER TABLE "Opportunity" ADD CONSTRAINT "Opportunity_modCallById_fkey" FOREIGN KEY ("modCallById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

