"use client";
/** Whether "View in your yard" (AR) can run here. Kept apart from ar-view.ts so pages can check without loading three.js. */
import { Capacitor } from "@capacitor/core";

export const inNativeApp = () => Capacitor.isNativePlatform();

/** iPhone or iPad (iPadOS Safari says it's a Mac, so check for touch too). */
export function isAppleMobile() {
  if (typeof navigator === "undefined") return false;
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

/** Where the button shows: the RyzeOS iPhone/iPad app, or Safari on an iPhone/iPad. */
export function arAvailable() {
  if (typeof window === "undefined") return false;
  if (inNativeApp()) return Capacitor.getPlatform() === "ios";
  if (!isAppleMobile()) return false;
  try { return document.createElement("a").relList.supports("ar"); } catch { return false; }
}
