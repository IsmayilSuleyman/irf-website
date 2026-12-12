"use client";

import { usePushSubscription } from "@/components/usePushSubscription";

// Shown inside the notifications bell: lets the user turn on push notifications
// (app-icon badge + banner). On iOS this only works in the installed PWA.
// The subscription logic lives in usePushSubscription, shared with the
// Bildirişlər card in Tənzimləmələr (which can also turn it off).
export function PushControls() {
  const { state, busy, enable } = usePushSubscription();

  if (state === "loading" || state === "unsupported") return null;

  if (state === "subscribed") {
    return (
      <div className="border-b border-black/[0.06] px-4 py-2 text-[10px] text-brand-green/80">
        Push bildirişləri aktivdir ✓
      </div>
    );
  }

  if (state === "denied") {
    return (
      <div className="border-b border-black/[0.06] px-4 py-2 text-[10px] text-black/45 dark:text-white/50">
        Bildirişlər brauzer tərəfindən bloklanıb.
      </div>
    );
  }

  return (
    <button
      onClick={enable}
      disabled={busy}
      className="w-full border-b border-black/[0.06] px-4 py-2 text-left text-[11px] font-medium text-brand-green dark:text-emerald-400 transition hover:bg-brand-green/[0.06] disabled:opacity-50"
    >
      {busy ? "Aktivləşdirilir..." : "🔔 Push bildirişlərini aktiv et"}
    </button>
  );
}
