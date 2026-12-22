"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { AnimatePresence, m } from "framer-motion";
import { claimDailyReward } from "@/app/bank/reward-actions";
import { formatGrouped } from "@/lib/portfolio";
import { DAILY_REWARD_AZN, type DailyRewardState } from "@/lib/dailyReward";

// Günlük mükafat card: sign in, tap, +0,10 ₼. One compact row in the bank
// card language — gift icon, today's status, the last-7-days strip with the
// running streak, and the claim button. The server action + RPC enforce
// one-claim-per-Baku-day; this component only reports and celebrates — a
// successful claim raises a 7-second thank-you toast confirming the gift
// landed in the İsmayılBank deposit.

const TOAST_MS = 7_000;

// Presentational toast body — exported for the visual harness.
export function RewardToastBody({ onClose }: { onClose: () => void }) {
  return (
    <div
      role="status"
      className="pointer-events-auto flex max-w-md items-start gap-3 rounded-2xl border border-brand-green/30 dark:border-emerald-400/30 bg-white/95 dark:bg-[#101418]/95 p-4 shadow-[0_18px_40px_-12px_rgba(0,0,0,0.3)] backdrop-blur"
    >
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-green-mist dark:bg-brand-green/15 text-status-paid dark:text-emerald-400">
        <svg width="15" height="15" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M2 6.2 4.8 9 10 3.4" />
        </svg>
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold tracking-[-0.01em] text-ink dark:text-white/90">
          Təşəkkür edirik!
        </p>
        <p className="num mt-0.5 text-[12px] leading-5 tabular-nums text-black/55 dark:text-white/60">
          Hədiyyə məbləğiniz — {formatGrouped(DAILY_REWARD_AZN, 2)} ₼ —
          İsmayılBank depozit hesabınıza əlavə olundu.
        </p>
      </div>
      <button
        type="button"
        aria-label="Bildirişi bağla"
        onClick={onClose}
        className="shrink-0 rounded-md p-1 text-black/40 transition hover:text-black/70 dark:text-white/45 dark:hover:text-white/80"
      >
        <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
          <path d="M2 2l8 8M10 2l-8 8" />
        </svg>
      </button>
    </div>
  );
}

export function DailyRewardCard({
  state,
  surface = "bank",
}: {
  state: DailyRewardState;
  /** The fund's dashboard wears the glass card, /bank its own white one. */
  surface?: "bank" | "glass";
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [localClaimed, setLocalClaimed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Toast lifecycle: shown on a successful claim, auto-hidden after 7s.
  // Portaled to <body> below because the MotionSection ancestors animate
  // transforms, which would re-anchor a fixed element to themselves.
  const [showToast, setShowToast] = useState(false);
  const [mounted, setMounted] = useState(false);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setMounted(true);
    return () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    };
  }, []);

  const closeToast = () => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setShowToast(false);
  };

  const claimedToday = state.claimedToday || localClaimed;
  const bump = localClaimed && !state.claimedToday ? DAILY_REWARD_AZN : 0;
  const totalAzn = state.totalAzn + bump;
  const monthAzn = state.monthAzn + bump;
  const streak = claimedToday && !state.claimedToday ? state.streak + 1 : state.streak;
  const today = state.recentDays[state.recentDays.length - 1]?.date;

  const onClaim = () => {
    setError(null);
    startTransition(async () => {
      const res = await claimDailyReward();
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setLocalClaimed(true);
      if (res.claimed) {
        setShowToast(true);
        if (toastTimer.current) clearTimeout(toastTimer.current);
        toastTimer.current = setTimeout(() => setShowToast(false), TOAST_MS);
      }
      router.refresh();
    });
  };

  return (
    <section
      className={
        surface === "glass"
          ? "glass p-4 sm:p-5"
          : "rounded-hero border border-black/10 dark:border-white/10 bg-white/90 dark:bg-white/10 p-5 sm:px-6"
      }
    >
      <div className="flex flex-wrap items-center gap-x-5 gap-y-4">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-brand-green-mist dark:bg-brand-green/15 text-status-paid dark:text-emerald-400">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="8" width="18" height="4" rx="1" />
            <path d="M5 12v8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8" />
            <path d="M12 8v13" />
            <path d="M12 8s-4.5-.5-4.5-3A1.9 1.9 0 0 1 9.4 3C11.4 3 12 8 12 8Z" />
            <path d="M12 8s4.5-.5 4.5-3A1.9 1.9 0 0 0 14.6 3C12.6 3 12 8 12 8Z" />
          </svg>
        </span>

        {/* min-w floor (not min-w-0): without it this block shrinks to a
            one-word-per-line sliver on phones instead of letting the
            strip+button cluster wrap to its own row. */}
        <div className="min-w-[11rem] flex-1">
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-black/45 dark:text-white/50">
            Gündəlik Üzvlük Mükafatı
          </p>
          <p className="mt-1 text-sm font-semibold tracking-[-0.01em] text-ink dark:text-white/90">
            {claimedToday
              ? "Bu gün götürülüb — sabah yenidən gəl"
              : "Mükafatı almaq üçün düyməyə sıx."}
          </p>
          <p className="num mt-0.5 text-[11px] tabular-nums text-black/45 dark:text-white/50">
            Cəmi {formatGrouped(totalAzn, 2)} ₼ · bu ay {formatGrouped(monthAzn, 2)} ₼
          </p>
        </div>

        {/* On phones this cluster wraps under the text and spreads across
            the row; on sm+ it sits compact at the card's right edge. */}
        <div className="flex flex-1 items-center justify-between gap-4 sm:flex-none sm:justify-start">
          <div className="flex flex-col items-center gap-1.5">
            <div className="flex items-center gap-1" aria-hidden>
              {state.recentDays.map((d) => {
                const filled = d.claimed || (localClaimed && d.date === today);
                return (
                  <span
                    key={d.date}
                    title={d.date}
                    className={`h-2 w-2 rounded-full ${
                      filled
                        ? "bg-status-paid dark:bg-emerald-400"
                        : "bg-black/10 dark:bg-white/15"
                    } ${d.date === today ? "ring-2 ring-brand-green/30 dark:ring-emerald-400/30" : ""}`}
                  />
                );
              })}
            </div>
            <span className="num text-[10px] font-semibold tabular-nums text-black/45 dark:text-white/50">
              {streak > 0 ? `${streak} gün seriya` : "son 7 gün"}
            </span>
          </div>

          {claimedToday ? (
            <span className="inline-flex items-center gap-1.5 rounded-xl bg-brand-green-mist dark:bg-brand-green/15 px-3.5 py-2.5 text-[13px] font-semibold text-status-paid dark:text-emerald-400">
              <svg width="14" height="14" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M2 6.2 4.8 9 10 3.4" />
              </svg>
              Götürülüb
            </span>
          ) : (
            <button
              type="button"
              onClick={onClaim}
              disabled={pending}
              className="num inline-flex items-center justify-center rounded-xl bg-brand-green px-4 py-2.5 text-[13px] font-semibold tabular-nums text-white shadow-sm transition hover:-translate-y-0.5 hover:bg-brand-green-deep disabled:cursor-wait disabled:opacity-60"
            >
              {pending
                ? "Götürülür…"
                : `+${formatGrouped(DAILY_REWARD_AZN, 2)} ₼ götür`}
            </button>
          )}
        </div>
      </div>
      {error ? (
        <p className="mt-2 text-[11px] font-medium text-status-late dark:text-rose-400">
          {error}
        </p>
      ) : null}
      {mounted
        ? createPortal(
            <AnimatePresence>
              {showToast ? (
                <m.div
                  key="reward-toast"
                  initial={{ opacity: 0, y: 16 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 8 }}
                  transition={{ duration: 0.25, ease: "easeOut" }}
                  // bottom-24 clears the glass dock; lg+ sits nearer the edge.
                  className="pointer-events-none fixed inset-x-0 bottom-24 z-[100] flex justify-center px-4 lg:bottom-8"
                >
                  <RewardToastBody onClose={closeToast} />
                </m.div>
              ) : null}
            </AnimatePresence>,
            document.body,
          )
        : null}
    </section>
  );
}
