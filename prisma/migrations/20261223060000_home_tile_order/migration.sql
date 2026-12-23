-- Each person's own order for the "Go to" tiles on the home page (screen addresses). Empty = the standard order.
ALTER TABLE "User" ADD COLUMN "homeTileOrder" TEXT[] DEFAULT ARRAY[]::TEXT[];
