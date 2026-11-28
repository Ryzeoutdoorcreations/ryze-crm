import { redirect } from "next/navigation";
import { requireAccess, getSession } from "@/lib/auth";
import { settingsTabsFor } from "@/lib/settings-access";

export default async function SettingsHome() {
  const session = await getSession();
  const first = session ? settingsTabsFor(session.perms)[0] : undefined;
  if (first) redirect(first);
  await requireAccess("settings");
}
