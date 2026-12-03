import { redirect } from "next/navigation";
import { requireAccess, getSession } from "@/lib/auth";
import { settingsTabsFor } from "@/lib/settings-access";
import { SettingsGrid } from "@/components/settings-tabs";

/** Settings home: a tile for every section this person can open, like the home screen. */
export default async function SettingsHome() {
  const session = await getSession();
  if (!session) redirect("/login");
  const allowed = settingsTabsFor(session.perms, session.user.role.key === "owner", session.user.role.key);
  if (!allowed.length) await requireAccess("settings");
  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <header>
        <h1 className="text-3xl font-bold text-slate-900">Settings</h1>
        <p className="text-sm text-slate-500">Tap a section to open it.</p>
      </header>
      <SettingsGrid allowed={allowed} />
    </div>
  );
}
