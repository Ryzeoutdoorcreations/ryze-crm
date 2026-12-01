import type { CapacitorConfig } from "@capacitor/cli";

/**
 * The iPhone/iPad app. It opens https://ryzeos.net inside a native shell, so every website update shows up in the app
 * right away with no App Store release. The native parts (notifications, location while the phone is locked) live in ios/.
 * mobile/www is only the "you're offline" screen shown if ryzeos.net can't be reached.
 */
const config: CapacitorConfig = {
  appId: "net.ryzeos.app",
  appName: "RyzeOS",
  webDir: "mobile/www",
  server: {
    url: "https://ryzeos.net",
    errorPath: "index.html",
    // Quote and contract links, Google sign-in pages and so on open in Safari; ryzeos.net stays in the app.
    allowNavigation: ["ryzeos.net", "*.ryzeos.net"],
  },
  ios: {
    contentInset: "never",
    backgroundColor: "#ffffff",
    limitsNavigationsToAppBoundDomains: false,
    // Lets the website tell it's inside the app.
    appendUserAgent: "RyzeOSApp/1",
  },
  plugins: {
    PushNotifications: { presentationOptions: ["badge", "sound", "alert"] },
  },
};

export default config;
