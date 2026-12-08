-- Face ID / Touch ID sign-in keys for the iPhone/iPad app. Additive only.
CREATE TABLE IF NOT EXISTS "FaceIdKey" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "keyHash" TEXT NOT NULL,
    "device" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastUsedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "FaceIdKey_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "FaceIdKey_keyHash_key" ON "FaceIdKey"("keyHash");
CREATE INDEX IF NOT EXISTS "FaceIdKey_userId_idx" ON "FaceIdKey"("userId");
DO $$ BEGIN
  ALTER TABLE "FaceIdKey" ADD CONSTRAINT "FaceIdKey_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
