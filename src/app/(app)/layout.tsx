import { Suspense } from "react";
import { NavProgress } from "@/components/nav-progress";
import { ImageShrinker } from "@/components/image-shrinker";
import { RowLinks } from "@/components/row-links";
import { redirect } from "next/navigation";
import { getSession, destroySession } from "@/lib/auth";
import { navFor } from "@/lib/nav";
import { AppNav } from "@/components/app-nav";
import { chatAccess } from "@/lib/chat";



async function logout() {
  "use server";
  await destroySession();
  redirect("/login");
}

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.user.mustChangePassword) redirect("/account/password");
  const messages = (await chatAccess(session)).allowed;
  const { items, tabs } = navFor(session, { messages });
  return (
    <div className="min-h-screen bg-slate-50">
      <Suspense><NavProgress /></Suspense>
      <ImageShrinker />
      <RowLinks />
      <AppNav items={items} tabs={tabs} user={session.user.name} role={session.user.role.name} logout={logout} messages={messages} />
      <main className="min-w-0 px-4 pt-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:px-8 md:pt-6">{children}</main>
    </div>
  );
}
