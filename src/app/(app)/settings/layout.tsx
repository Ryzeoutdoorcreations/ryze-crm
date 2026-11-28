import { requireAccess } from "@/lib/auth";
import { SettingsTabs } from "@/components/settings-tabs";

export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  await requireAccess("settings");
  return (
    <div className="space-y-5">
      <div>
        <p className="text-sm font-medium text-slate-500 mb-2">Settings</p>
        <SettingsTabs />
      </div>
      {children}
    </div>
  );
}
