-- "Unconfirmed Issued" appointments: customer didn't confirm, rep still sent
ALTER TABLE "Appointment" ADD COLUMN IF NOT EXISTS "unconfirmedIssued" BOOLEAN NOT NULL DEFAULT false;
