import { Bone } from "@/components/Skeleton";

// Shown while the studio's live figures (rate tiers, bond series, unit
// prices) load. Mirrors the page: a slim top bar, the title block, then
// the controls column beside the poster stage.
export default function StudioLoading() {
  return (
    <main className="min-h-screen pb-16">
      <div className="bg-white/80 px-5 py-3.5 backdrop-blur-xl dark:bg-white/10 sm:px-6 sm:py-4">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4">
          <Bone className="h-6 w-44" />
          <Bone className="h-[34px] w-24 rounded-full sm:h-9" />
        </div>
      </div>
      <section className="mx-auto w-full max-w-6xl px-5 pt-8 sm:px-6 sm:pt-10">
        <Bone className="h-3 w-24" />
        <Bone className="mt-3 h-9 w-64" />
        <Bone className="mt-4 h-3 w-full max-w-xl" />
        <div className="mt-7 grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.06fr)] lg:gap-6">
          <div className="rounded-hero border border-black/10 bg-white/70 p-5 dark:border-white/10 dark:bg-white/10 lg:order-last">
            <Bone className="mx-auto aspect-[9/16] max-h-[58vh] w-auto rounded-2xl" />
            <div className="mt-3 grid grid-cols-4 gap-2">
              {Array.from({ length: 4 }, (_, i) => (
                <Bone key={i} className="h-20 rounded-2xl" />
              ))}
            </div>
          </div>
          <div className="flex flex-col gap-4">
            {Array.from({ length: 3 }, (_, i) => (
              <div
                key={i}
                className="rounded-hero border border-black/10 bg-white/70 p-5 dark:border-white/10 dark:bg-white/10"
              >
                <Bone className="h-3 w-20" />
                <Bone className="mt-4 h-16 w-full rounded-2xl" />
              </div>
            ))}
          </div>
        </div>
      </section>
    </main>
  );
}
