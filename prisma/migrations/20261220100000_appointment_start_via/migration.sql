-- How each appointment start was recorded (button, home, calendar, alert, drawing, quote, design) + the start alert send time
ALTER TABLE "Appointment" ADD COLUMN "startedVia" TEXT;
ALTER TABLE "Appointment" ADD COLUMN "startAlertAt" TIMESTAMP(3);
