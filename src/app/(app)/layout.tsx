import { Suspense } from "react";
import { NavProgress } from "@/components/nav-progress";
import { ImageShrinker } from "@/components/image-shrinker";
import { RowLinks } from "@/components/row-links";
import { TransitionNudge } from "@/components/transition-nudge";
import { KeepScroll } from "@/components/keep-scroll";
import { redirect } from "next/navigation";
import { getSession, destroySession } from "@/lib/auth";
import { navFor, textsVisible } from "@/lib/nav";
import { AppNav } from "@/components/app-nav";
import { chatAccess } from "@/lib/chat";
import { can } from "@/lib/permissions";
import { db } from "@/lib/db";
import { EventGeofence } from "@/components/events/geofence";
import { MeetingDock } from "@/components/meetings/meeting-dock";
import { NativeApp } from "@/components/native-app";
import { BugReporter } from "@/components/bug-reporter";
import { FaceIdOffer } from "@/components/face-id";
import { ThemeSync } from "@/components/theme-picker";
import { asTheme } from "@/lib/theme";
import { pendingPaperwork } from "@/lib/onboarding";
import { needsRepProfile } from "@/lib/rep-profile";
import { OfflineStatus } from "@/components/offline/offline-status";
import { Coach } from "@/components/tutorial/coach";
import { buildTour, tourFor, type TourKey } from "@/lib/tutorials";
import { canManageTraining, currentRun } from "@/lib/tutorial-runs";
import { afterAppointmentPopup } from "@/lib/no-sale";
import { AfterAppointmentPopup } from "@/components/after-appointment-popup";



async function logout() {
  "use server";
  await destroySession();
  redirect("/login?out=1"); // signed out on purpose: the app doesn't pop up Face ID straight away
}

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.user.mustChangePassword) redirect("/account/password");
  // New teammates fill out and e-sign their onboarding paperwork before anything else opens (Settings > Onboarding paperwork).
  if (await pendingPaperwork(session.user.id)) redirect("/onboarding");
  // Sales Reps add their photo and bio (used in the customer's "Meet your rep" text and email) before going on.
  if (needsRepProfile(session.user)) redirect("/account/profile");
  // Guided training for their role (src/lib/tutorials.ts): new teammates get it on their first screen after paperwork.
  const roleTour = tourFor(session.user.role.key, session.perms);
  // Every screen waits for this frame, so its lookups go out together.
  const [chat, run, clock, checkin] = await Promise.all([
    chatAccess(session), currentRun(session.user, roleTour),
    // On the clock at an event: the phone checks in about once a minute (catches closing time while the app is open).
    can(session.perms, "events") ? db.timeEntry.findFirst({ where: { userId: session.user.id, clockOutAt: null }, select: { id: true } }) : null,
    // "How did it go?" pops up on any screen once the rep's sales appointment is over (src/lib/no-sale.ts).
    can(session.perms, "scheduling", "edit") ? afterAppointmentPopup(session.user.id).catch((e) => { console.error("check-in pop-up", e); return null; }) : null,
  ]);
  const messages = chat.allowed;
  const { items, tabs } = navFor(session, { messages });
  const tour = buildTour((run?.tour as TourKey | undefined) ?? roleTour, { first: session.user.name.split(/\s+/)[0], items, tabs, settings: canManageTraining(session.user.role.key) });
  return (
    <div className="min-h-screen bg-slate-50">
      <Suspense><NavProgress /></Suspense>
      <ImageShrinker />
      <RowLinks />
      <TransitionNudge />
      <KeepScroll />
      <NativeApp />
      {/* Report a bug (More menu): keeps recent errors on this phone and opens the reporter with a screenshot. */}
      <BugReporter />
      <FaceIdOffer />
      <ThemeSync theme={asTheme(session.user.theme)} />
      {/* Stays mounted after an auto clock-out so its notice survives the refresh. */}
      {can(session.perms, "events") && <EventGeofence entryId={clock ? clock.id : null} />}
      <AppNav items={items} tabs={tabs} user={session.user.name} role={session.user.role.name} logout={logout} messages={messages} texts={textsVisible(session.perms)} theme={asTheme(session.user.theme)} />
      {/* The video call: keeps going while someone moves around RyzeOS (src/components/meetings). */}
      <MeetingDock />
      {/* No signal: today's screens stay on the phone, saves wait and upload later (src/lib/offline). */}
      <OfflineStatus userId={session.user.id} />
      <Suspense><Coach tour={tour} run={run ? { id: run.id, status: run.status === "active" ? "active" : "assigned", step: run.step, tour: run.tour, customerId: run.practiceCustomerIds[0] ?? null } : null} /></Suspense>
      {/* Always mounted when there's a check-in to work out, so "Check-in saved" stays up after the day's last one. */}
      {checkin && (
        <AfterAppointmentPopup items={checkin.items} nextEndAt={checkin.nextEndAt} mod={checkin.mod} people={checkin.people} tomorrow={new Date(Date.now() + 86_400_000).toLocaleDateString("en-CA", { timeZone: "America/Phoenix" })} />)}
      <main className="min-w-0 px-4 pt-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:px-8 md:pt-6">{children}</main>
    </div>
  );
}
