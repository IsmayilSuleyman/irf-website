"use client";

import { useEffect, useState, useTransition, type MouseEvent } from "react";
import { useRouter } from "next/navigation";

// Instant feedback for the main navigation (header tabs, phone dock). A
// Portfelim ↔ Fond switch is the same route with another ?view=, so no
// loading screen appears while the server renders it, and with no feedback
// the button read as dead (İsmayıl, 2026-11-05). For the whole navigation the
// pressed tab already shows as the current one with a turning ring, and
// html[data-view-switching] dims the page body (see globals.css).
export function usePendingNav() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [target, setTarget] = useState<string | null>(null);

  useEffect(() => {
    if (!pending) return;
    const root = document.documentElement;
    root.dataset.viewSwitching = "1";
    return () => {
      delete root.dataset.viewSwitching;
    };
  }, [pending]);

  /** onClick for a real <a>: modified clicks keep their browser meaning. */
  const go = (href: string, current: boolean) => (e: MouseEvent) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)
      return;
    e.preventDefault();
    if (current) {
      window.scrollTo({ top: 0 });
      return;
    }
    setTarget(href);
    startTransition(() => router.push(href));
  };

  return { pendingHref: pending ? target : null, go };
}
