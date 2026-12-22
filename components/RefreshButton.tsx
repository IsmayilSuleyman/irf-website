"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { revalidateSheetData } from "@/app/dashboard/refresh-actions";

export function RefreshButton() {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [justDone, setJustDone] = useState(false);

  async function handleRefresh() {
    startTransition(async () => {
      await revalidateSheetData();
      router.refresh();
      setJustDone(true);
      setTimeout(() => setJustDone(false), 1500);
    });
  }

  return (
    <button
      onClick={handleRefresh}
      disabled={isPending}
      title="Məlumatı yenilə"
      className="inline-flex min-h-[32px] items-center gap-1.5 rounded-full border border-black/10 px-3 text-[12px] font-medium text-black/60 transition hover:text-black/85 disabled:opacity-40 dark:border-white/15 dark:text-white/65 dark:hover:text-white/90"
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={`w-3.5 h-3.5 ${isPending ? "animate-spin" : ""}`}
      >
        <path d="M13.5 8A5.5 5.5 0 1 1 10 3.07" />
        <polyline points="13.5 2 13.5 5.5 10 5.5" />
      </svg>
      {justDone ? "Yeniləndi" : "Yenilə"}
    </button>
  );
}
