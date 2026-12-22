import { IsmayilBankMark } from "@/components/IsmayilBankLogo";

// The full-page "Yüklənir…" circle for a route's loading.tsx. It exists only
// while the page is being fetched, so it never adds waiting of its own.
// Server component, CSS only: it paints before any script has loaded.
export function PageLoader({ house = "fund" }: { house?: "fund" | "bank" }) {
  return (
    <main
      role="status"
      className="page-loader flex min-h-[100svh] flex-col items-center justify-center gap-4 px-6"
    >
      <span className="loader-ring relative grid h-[76px] w-[76px] place-items-center">
        {house === "bank" ? (
          <IsmayilBankMark size={34} />
        ) : (
          <img src="/images/irf-mark.png" alt="" className="h-[34px] w-[34px]" />
        )}
      </span>
      <span className="text-[13px] font-medium text-black/60 dark:text-white/65">
        Yüklənir…
      </span>
    </main>
  );
}
