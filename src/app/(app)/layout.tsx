import { Suspense } from "react";
import { NavProgress } from "@/components/nav-progress";
import { ImageShrinker } from "@/components/image-shrinker";
import { RowLinks } from "@/components/row-links";
import { TransitionNudge } from "@/components/transition-nudge";
import { redirect } from "next/navigation";
import { getSession, destroySession } from "@/lib/auth";
import { navFor, textsVisible } from "@/lib/nav";
import { AppNav } from "@/components/app-nav";
import { chatAccess } from "@/lib/chat";
import { can } from "@/lib/permissions";
import { db } from "@/lib/db";
import { EventGeofence } from "@/components/events/geofence";
import { NativeApp } from "@/components/native-app";
import { ThemeSync } from "@/components/theme-picker";
import { asTheme } from "@/lib/theme";
import { pendingPaperwork } from "@/lib/onboarding";
import { OfflineStatus } from "@/components/offline/offline-status";



async function logout() {
  "use server";
  await destroySession();
  redirect("/login");
}

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.user.mustChangePassword) redirect("/account/password");
  // New teammates fill out and e-sign their onboarding paperwork before anything else opens (Settings > Onboarding paperwork).
  if (await pendingPaperwork(session.user.id)) redirect("/onboarding");
  const messages = (await chatAccess(session)).allowed;
  const { items, tabs } = navFor(session, { messages });
  // On the clock at an event with a geofence: watch the phone's location on every screen.
  const clock = can(session.perms, "events") ? await db.timeEntry.findFirst({ where: { userId: session.user.id, clockOutAt: null }, select: { id: true, event: { select: { latitude: true, locationSource: true } } } }) : null;
  const fenced = clock?.event?.latitude != null && clock.event.locationSource !== "approx";
  return (
    <div className="min-h-screen bg-slate-50">
      <Suspense><NavProgress /></Suspense>
      <ImageShrinker />
      <RowLinks />
      <TransitionNudge />
      <NativeApp />
      <ThemeSync theme={asTheme(session.user.theme)} />
      {/* Stays mounted after an auto clock-out so its notice survives the refresh. */}
      {can(session.perms, "events") && <EventGeofence entryId={clock && fenced ? clock.id : null} />}
      <AppNav items={items} tabs={tabs} user={session.user.name} role={session.user.role.name} logout={logout} messages={messages} texts={textsVisible(session.perms)} theme={asTheme(session.user.theme)} />
      {/* No signal: today's screens stay on the phone, saves wait and upload later (src/lib/offline). */}
      <OfflineStatus userId={session.user.id} />
      <main className="min-w-0 px-4 pt-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:px-8 md:pt-6">{children}</main>
    </div>
  );
}
