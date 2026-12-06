-- AlterTable
ALTER TABLE "SocialMedia" ADD COLUMN     "folder" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "library" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "name" TEXT,
ADD COLUMN     "sourceId" TEXT;

-- CreateIndex
CREATE INDEX "SocialMedia_library_folder_idx" ON "SocialMedia"("library", "folder");
