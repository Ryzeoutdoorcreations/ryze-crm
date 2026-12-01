-- Customer portal (/portal): magic-link sign-in for homeowners
ALTER TABLE "Customer" ADD COLUMN "portalVersion" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Customer" ADD COLUMN "portalSeenAt" TIMESTAMP(3);
