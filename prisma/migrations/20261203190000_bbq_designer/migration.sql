-- 3D BBQ island & fire pit builder (2026-12-03): the design on a quote, and Ryze Design Tool drafts of either kind.
ALTER TABLE "Quote" ADD COLUMN "bbqDesign" JSONB;
ALTER TABLE "PergolaDraft" ADD COLUMN "kind" TEXT NOT NULL DEFAULT 'pergola';
