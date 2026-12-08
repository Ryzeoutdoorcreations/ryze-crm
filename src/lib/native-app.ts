"use client";
/**
 * The RyzeOS iPhone/iPad App Store app (ios/ in this repo) opens ryzeos.net and adds native powers.
 * Everything here does nothing in a normal browser, so the website works exactly as before.
 */
import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";

export const inApp = () => Capacitor.isNativePlatform();

/** Native location tracking that keeps going while the phone is locked (ios/App/App/ClockTracker.swift). */
export interface ClockTrackerPlugin {
  start(o: { url: string; token: string; everySeconds: number }): Promise<{ permission: "granted" | "denied" | "prompt" }>;
  stop(): Promise<void>;
  addListener(event: "clockedOut", fn: (e: { why: string | null }) => void): Promise<PluginListenerHandle>;
}
export const ClockTracker = registerPlugin<ClockTrackerPlugin>("ClockTracker");

/** App notifications (Apple push). Returns the permission after asking, if `ask`. Saves this phone for whoever is signed in. */
export async function registerAppPush(ask: boolean): Promise<"granted" | "denied" | "prompt"> {
  const { PushNotifications } = await import("@capacitor/push-notifications");
  let { receive } = await PushNotifications.checkPermissions();
  if (receive !== "granted" && receive !== "denied" && ask) receive = (await PushNotifications.requestPermissions()).receive;
  if (receive !== "granted") return receive === "denied" ? "denied" : "prompt";
  await new Promise<void>((resolve, reject) => {
    const subs: Promise<PluginListenerHandle>[] = [];
    const done = (fn: () => void) => { subs.forEach((s) => void s.then((h) => h.remove())); fn(); };
    subs.push(PushNotifications.addListener("registration", async ({ value }) => {
      const r = await fetch("/api/push/app", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: value }) }).catch(() => null);
      try { localStorage.setItem("ryze.appPushToken", value); } catch { /* private mode */ }
      done(r?.ok ? resolve : () => reject(new Error("Couldn't save this device.")));
    }));
    subs.push(PushNotifications.addListener("registrationError", (e) => done(() => reject(new Error(e.error || "Apple didn't give this device a notification address.")))));
    void PushNotifications.register();
  });
  return "granted";
}

export async function unregisterAppPush() {
  let token: string | null = null;
  try { token = localStorage.getItem("ryze.appPushToken"); } catch { /* private mode */ }
  if (token) await fetch("/api/push/app", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) }).catch(() => {});
  const { PushNotifications } = await import("@capacitor/push-notifications");
  await PushNotifications.unregister().catch(() => {});
  try { localStorage.removeItem("ryze.appPushToken"); localStorage.setItem("ryze.appPushOff", "1"); } catch { /* private mode */ }
}

export const appPushTurnedOff = () => { try { return localStorage.getItem("ryze.appPushOff") === "1"; } catch { return false; } };
export const clearAppPushOff = () => { try { localStorage.removeItem("ryze.appPushOff"); } catch { /* private mode */ } };

/** Voice input for AXIS with Apple's speech recognizer (ios/App/App/Dictation.swift). Only in app builds that include it. */
export interface DictationPlugin {
  start(o: { lang: string }): Promise<void>;
  stop(): Promise<void>;
  openSettings(): Promise<void>;
  addListener(event: "result", fn: (e: { text: string; isFinal: boolean }) => void): Promise<PluginListenerHandle>;
  addListener(event: "end", fn: (e: { text: string; error?: string }) => void): Promise<PluginListenerHandle>;
}
export const Dictation = registerPlugin<DictationPlugin>("Dictation");
export const hasNativeDictation = () => Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("Dictation");

/**
 * AXIS hands-free voice mode with echo cancellation (ios/App/App/VoiceMode.swift, app 1.4+). The mic stays open and
 * AXIS's voice plays through the same audio engine, so you can talk over AXIS to interrupt it.
 */
export interface VoiceModePlugin {
  start(o: { lang: string; pauseSeconds?: number }): Promise<void>;
  stop(): Promise<void>;
  setMuted(o: { muted: boolean }): Promise<void>;
  /** One MP3 clip as base64; resolves when it has played (or was cut off). */
  play(o: { data: string }): Promise<{ interrupted: boolean }>;
  stopPlaying(): Promise<void>;
  addListener(event: "partial" | "utterance", fn: (e: { text: string }) => void): Promise<PluginListenerHandle>;
  addListener(event: "level", fn: (e: { mic: number; out: number }) => void): Promise<PluginListenerHandle>;
  addListener(event: "ended", fn: (e: { reason: string }) => void): Promise<PluginListenerHandle>;
}
export const VoiceMode = registerPlugin<VoiceModePlugin>("VoiceMode");
export const hasNativeVoiceMode = () => Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("VoiceMode");

/**
 * Crash guard for native voice code (TestFlight 1.4 crashed on the mic, 2026-12-05). A flag is set while native code
 * starts; if the app died there, the flag is still set next time and the feature is skipped instead of crashing
 * again. The flag remembers the app build, so a new app version tries again.
 */
let appBuild = "";
if (typeof window !== "undefined" && Capacitor.isNativePlatform()) {
  void import("@capacitor/app").then(({ App }) => App.getInfo()).then((i) => { appBuild = i.build; }).catch(() => {});
}
const crashKey = (name: string) => `ryze-crash:${name}`;
export const crashGuard = {
  start(name: string) { try { localStorage.setItem(crashKey(name), appBuild || "?"); } catch {} },
  ok(name: string) { try { localStorage.removeItem(crashKey(name)); } catch {} },
  tripped(name: string) {
    try { const v = localStorage.getItem(crashKey(name)); return v !== null && (v === "?" || !appBuild || v === appBuild); } catch { return false; }
  },
};

/**
 * Face ID / Touch ID sign-in (ios/App/App/FaceId.swift, app 1.5+). The app keeps a sign-in key in the Keychain behind
 * Face ID; src/components/face-id.tsx asks for it on the sign-in screen.
 */
export interface FaceIdPlugin {
  status(): Promise<{ available: boolean; kind: "faceId" | "touchId" | "none"; saved: boolean; email: string }>;
  save(o: { token: string; email: string; reason: string }): Promise<{ saved: boolean }>;
  unlock(o: { reason: string }): Promise<{ token: string }>;
  remove(): Promise<void>;
}
export const FaceId = registerPlugin<FaceIdPlugin>("FaceId");
export const hasFaceId = () => Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("FaceId");
export const faceIdName = (kind: string) => (kind === "touchId" ? "Touch ID" : "Face ID");
