"use client";

import { useCallback, useEffect, useState } from "react";

// This device's Web Push subscription: is it on, turn it on, turn it off.
// Shared by the bell's enable row (PushControls) and the Bildirişlər card in
// Tənzimləmələr; a window event keeps both in step when either changes it.
// A subscription belongs to one browser on one device — the server stores
// one row per subscription (push_subscriptions, own rows only).

// The VAPID public key is public by design (handed to every client + the push
// service), so it's safe to ship as a fallback. This way the "enable" button
// works even if NEXT_PUBLIC_VAPID_PUBLIC_KEY wasn't set at build time.
const VAPID_PUBLIC =
  process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ||
  "BPpa36JzM4PgP4PBBvCukwt8QiyHuJ8GIar2h43jwMNEcPafVYLEJtaQmT2LG4fFbVLNGbTgc1dDmyyE5UCutBg";

const PUSH_EVENT = "irf:push";

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const b64 = (base64 + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(b64);
  const arr = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i += 1) arr[i] = raw.charCodeAt(i);
  return arr;
}

export type PushState =
  | "loading"
  | "unsupported"
  | "denied"
  | "idle"
  | "subscribed";

/** The service worker registration, or null if it is not ready in time —
 *  `ready` never settles where registration failed or was blocked. */
function swReady(timeoutMs: number): Promise<ServiceWorkerRegistration | null> {
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise<null>((resolve) => setTimeout(() => resolve(null), timeoutMs)),
  ]);
}

async function readState(): Promise<PushState> {
  if (
    typeof window === "undefined" ||
    !("serviceWorker" in navigator) ||
    !("PushManager" in window) ||
    !("Notification" in window) ||
    !VAPID_PUBLIC
  ) {
    return "unsupported";
  }
  if (Notification.permission === "denied") return "denied";
  try {
    const reg = await swReady(4000);
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    return sub ? "subscribed" : "idle";
  } catch {
    return "idle";
  }
}

export function usePushSubscription() {
  const [state, setState] = useState<PushState>("loading");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const refresh = () => {
      readState().then((s) => {
        if (alive) setState(s);
      });
    };
    refresh();
    window.addEventListener(PUSH_EVENT, refresh);
    return () => {
      alive = false;
      window.removeEventListener(PUSH_EVENT, refresh);
    };
  }, []);

  /** Ask for permission, subscribe this device and store the subscription. */
  const enable = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") {
        setState(perm === "denied" ? "denied" : "idle");
        return;
      }
      const reg = await swReady(10_000);
      if (!reg) {
        setError("Tətbiq hələ hazır deyil — səhifəni yeniləyib yenidən cəhd edin.");
        return;
      }
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC),
      });
      const res = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subscription: sub.toJSON() }),
      });
      if (!res.ok) {
        // A subscription the server does not know would look "on" here and
        // never receive anything — undo it so the switch tells the truth.
        await sub.unsubscribe().catch(() => undefined);
        setError("Aktivləşdirmək alınmadı — bir az sonra yenidən cəhd edin.");
        return;
      }
      setState("subscribed");
      window.dispatchEvent(new Event(PUSH_EVENT));
    } catch {
      // The prompt was dismissed, or a transient error: nothing changed.
      setError("Aktivləşdirmək alınmadı — bir az sonra yenidən cəhd edin.");
    } finally {
      setBusy(false);
    }
  }, []);

  /** Stop notifications on this device: forget it server-side, then locally. */
  const disable = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const reg = await swReady(10_000);
      const sub = reg ? await reg.pushManager.getSubscription() : null;
      if (sub) {
        // Server first: if this fails the device stays subscribed on both
        // sides, rather than the server pushing to an endpoint that is gone.
        const res = await fetch("/api/push/subscribe", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: sub.endpoint }),
        });
        if (!res.ok) {
          setError("Söndürmək alınmadı — bir az sonra yenidən cəhd edin.");
          return;
        }
        await sub.unsubscribe();
      }
      setState("idle");
      window.dispatchEvent(new Event(PUSH_EVENT));
    } catch {
      setError("Söndürmək alınmadı — bir az sonra yenidən cəhd edin.");
    } finally {
      setBusy(false);
    }
  }, []);

  return { state, busy, error, enable, disable };
}
