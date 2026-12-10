-- Client follow-ups (David 2026-12-09): a task a rep schedules to call, text or visit a client.
ALTER TABLE "Task" ADD COLUMN IF NOT EXISTS "followUp" TEXT;
