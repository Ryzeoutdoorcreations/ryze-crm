/**
 * Called every hour by netlify/functions/run-automations.mts, and every 15 minutes with ?only=confirmations by
 * appointment-confirmations.mts (day-before confirmations + the reps' 6:30 AM appointment summary + task reminders + events team evening-before reminders + the rep's after-appointment check-in alert + the 7 AM daily brief + the "At X's? Tap to start" alerts).
 */
import { NextResponse } from "next/server";
import { automationKeyOk, runAutomations } from "@/lib/automations";
import { sweepConfirmations } from "@/lib/appointment-confirm";
import { sweepMorningAlerts } from "@/lib/rep-alerts";
import { sweepTaskReminders } from "@/lib/task-alerts";
import { sweepEventReminders } from "@/lib/event-alerts";
import { sweepCalendarEventReminders } from "@/lib/calendar-event-alerts";
import { sweepCheckinAlerts, sweepMissingCheckins } from "@/lib/no-sale";
import { endStaleRuns } from "@/lib/tutorial-runs";
import { closeOverdueClocks } from "@/lib/events";
import { sweepDailyBrief } from "@/lib/daily-brief";
import { sweepStartAlerts } from "@/lib/start-alerts";

export async function POST(req: Request) {
  if (!automationKeyOk(req.headers.get("x-ryze-key"))) return NextResponse.json({ error: "Wrong or missing key" }, { status: 401 });
  if (new URL(req.url).searchParams.get("only") === "confirmations") {
    // Events team clock-outs 15 minutes after closing (breakdown time) run here too, so nobody stays on the clock for up to an hour.
    const [sent, morning, tasks, events, calendarEvents, checkins, clocks] = await Promise.all([closeOverdueClocks().catch((e) => { console.error("event clock-outs", e); return 0; }), sweepConfirmations(), sweepMorningAlerts().catch((e) => { console.error("morning alerts", e); return 0; }),
      sweepTaskReminders().catch((e) => { console.error("task reminders", e); return 0; }),
      sweepEventReminders().catch((e) => { console.error("event reminders", e); return 0; }),
      sweepCalendarEventReminders().catch((e) => { console.error("calendar event reminders", e); return 0; }),
      sweepCheckinAlerts().catch((e) => { console.error("check-in alerts", e); return 0; })]).then(([c, ...rest]) => [...rest, c] as const);
    // The 7 AM daily brief for owners and managers (src/lib/daily-brief.ts).
    const brief = await sweepDailyBrief().catch((e) => { console.error("daily brief", e); return 0; });
    // "At Smith's? Tap to start" shortly before each sales appointment (src/lib/start-alerts.ts).
    const startAlerts = await sweepStartAlerts().catch((e) => { console.error("start alerts", e); return 0; });
    // 9 PM: managers hear which of today's appointments still have no debrief.
    const missingCheckins = await sweepMissingCheckins().catch((e) => { console.error("missing check-ins alert", e); return 0; });
    return NextResponse.json({ ok: true, sent, morning, tasks, events, calendarEvents, checkins, clocks, brief, missingCheckins, startAlerts });
  }
  // Training practice runs left open for a day: closed, and their practice customers removed.
  const staleTraining = await endStaleRuns().catch((e) => { console.error("training cleanup", e); return 0; });
  return NextResponse.json({ ok: true, results: await runAutomations(), staleTraining });
}
