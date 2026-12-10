-- Description of work on quotes (David 2026-12-09): shown on the proposal, contract and crew work order
ALTER TABLE "Quote" ADD COLUMN IF NOT EXISTS "workDescription" TEXT;
