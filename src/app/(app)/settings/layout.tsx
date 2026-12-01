import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { SettingsBack } from "@/components/settings-tabs";

export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect("/login");
  // Each page checks its own permission; /settings itself shows the tiles, and each section gets a way back to them.
  return (
    <div className="space-y-4">
      <SettingsBack />
      {children}
    </div>
  );
}
