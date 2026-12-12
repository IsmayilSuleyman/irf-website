"use client";

import { useRouter } from "next/navigation";
import { usePushSubscription } from "@/components/usePushSubscription";
import {
  CARD,
  CARD_TITLE,
  ERROR_TEXT,
  EYEBROW,
  HINT,
  switchKnob,
  switchTrack,
} from "@/components/settings/ui";

// Tənzimləmələr → Bildirişlər: turn web push on or off for THIS device.
// The bell could only ever turn it on. The list inside the bell is not
// affected — it shows every notification regardless.

export function PushCard({
  deviceCount,
}: {
  /** How many of the account's devices are subscribed (null = unknown). */
  deviceCount: number | null;
}) {
  const router = useRouter();
  const { state, busy, error, enable, disable } = usePushSubscription();

  const on = state === "subscribed";
  const canToggle = state === "idle" || state === "subscribed";

  const toggle = async () => {
    if (on) await disable();
    else await enable();
    // The device count below is a server read.
    router.refresh();
  };

  const status =
    state === "loading"
      ? "Yoxlanılır…"
      : state === "unsupported"
        ? "Bu brauzer push bildirişlərini dəstəkləmir"
        : state === "denied"
          ? "Bildirişlər brauzerdə bloklanıb"
          : on
            ? "Aktivdir — bu cihaza bildiriş gəlir"
            : "Söndürülüb — bu cihaza bildiriş gəlmir";

  return (
    <div className={CARD}>
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className={EYEBROW}>Push bildirişləri</p>
          <p className={CARD_TITLE}>{status}</p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label="Bu cihazda push bildirişləri"
          disabled={busy || !canToggle}
          onClick={toggle}
          className={switchTrack(on)}
        >
          <span className={switchKnob(on)} />
        </button>
      </div>

      <ul className={`${HINT} mt-3 space-y-1`}>
        <li>
          · Açar yalnız bu cihaza aiddir; zəngdəki bildiriş siyahısı həmişə
          işləyir.
        </li>
        {state === "unsupported" ? (
          <li>
            · iPhone-da əvvəlcə saytı «Ana ekrana əlavə et» ilə quraşdırın,
            sonra tətbiqin içindən aktiv edin.
          </li>
        ) : null}
        {state === "denied" ? (
          <li>
            · Brauzerin sayt icazələrindən bildirişlərə icazə verin, sonra
            səhifəni yeniləyin.
          </li>
        ) : null}
        {deviceCount != null ? (
          <li>
            ·{" "}
            {deviceCount > 0
              ? `Hesabın hazırda ${deviceCount} cihazda push alır.`
              : "Hesabın heç bir cihazda push almır."}
          </li>
        ) : null}
      </ul>

      {error ? <p className={`${ERROR_TEXT} mt-2`}>{error}</p> : null}
    </div>
  );
}
