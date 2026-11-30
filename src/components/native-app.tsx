"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { appPushTurnedOff, inApp, registerAppPush } from "@/lib/native-app";

/**
 * Only in the RyzeOS iPhone/iPad app: asks once for notifications after sign-in, keeps this phone's notification address
 * saved for whoever is signed in, and opens the right screen when a notification is tapped.
 */
export function NativeApp() {
  const router = useRouter();
  useEffect(() => {
    if (!inApp()) return;
    document.documentElement.classList.add("in-app");
    if (!appPushTurnedOff()) void registerAppPush(true).catch(() => {});
    let remove: (() => void) | undefined;
    void import("@capacitor/push-notifications").then(async ({ PushNotifications }) => {
      const h = await PushNotifications.addListener("pushNotificationActionPerformed", (a) => {
        const url = (a.notification.data as { url?: string } | undefined)?.url;
        if (url && url.startsWith("/")) router.push(url);
      });
      remove = () => void h.remove();
    });
    return () => remove?.();
  }, [router]);
  return null;
}
