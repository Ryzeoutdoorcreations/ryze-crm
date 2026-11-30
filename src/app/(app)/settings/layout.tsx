import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { settingsTabsFor } from "@/lib/settings-access";
import { SettingsTabs } from "@/components/settings-tabs";

export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect("/login");
  // Each page checks its own permission; this only builds the tab bar.
  const allowed = settingsTabsFor(session.perms, session.user.role.key === "owner");
  return (
    <div className="space-y-5">
      <div>
        <p className="text-sm font-medium text-slate-500 mb-2">Settings</p>
        <SettingsTabs allowed={allowed} />
      </div>
      {children}
    </div>
  );
}
