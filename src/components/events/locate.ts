"use client";
export type Pos = { lat: number; lng: number; accuracy: number };

/**
 * The phone's best location reading, or null if location is off, blocked or too slow.
 * A phone's first fix is often a rough Wi-Fi/cell guess that can be a mile or more off, so this keeps listening for a
 * few seconds and returns the most accurate reading, stopping early once one is good enough (David 2026-12-09: clock-in
 * said reps standing at the booth were over a mile away).
 */
export function getPos(timeoutMs = 15_000, goodEnoughM = 35): Promise<Pos | null> {
  return new Promise((resolve) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) return resolve(null);
    let best: Pos | null = null, done = false, id: number | null = null;
    const finish = () => {
      if (done) return;
      done = true;
      if (id != null) navigator.geolocation.clearWatch(id);
      clearTimeout(timer);
      if (best) return resolve(best);
      // No fresh reading in time: settle for the phone's last known spot (up to 2 minutes old) rather than no pin at all.
      navigator.geolocation.getCurrentPosition(
        (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }),
        () => resolve(null), { enableHighAccuracy: false, timeout: 3000, maximumAge: 120_000 });
    };
    // After the first reading, wait at most this long for a better one.
    let settle: ReturnType<typeof setTimeout> | null = null;
    const timer = setTimeout(finish, timeoutMs);
    id = navigator.geolocation.watchPosition(
      (p) => {
        const pos = { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy };
        if (!best || pos.accuracy < best.accuracy) best = pos;
        if (best.accuracy <= goodEnoughM) return finish();
        if (!settle) settle = setTimeout(finish, 8000);
      },
      () => { if (!best) finish(); },
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 0 },
    );
  });
}
