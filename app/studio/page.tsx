import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { IsmayilBankMark } from "@/components/IsmayilBankLogo";
import { PosterStudio } from "@/components/studio/PosterStudio";
import { ThemeButton } from "@/components/ThemeToggle";
import { requireFamilyUser } from "@/lib/auth-guard";
import { isOwnerEmail } from "@/lib/fundSettings";
import { loadStudioData } from "@/lib/studio/data";

// Reklam studiyası — İsmayıl's own page for making İRF and İsmayılBank
// posters. Owner only: the same OWNER_EMAIL test that gates the dashboard's
// owner tools. Nothing here writes anywhere (the posters are painted in
// the browser and leave it as PNGs), so the gate keeps the tool private
// rather than guarding data — every figure a poster quotes is one the site
// already shows. The one thing it can take outside is a news post, which
// is written for members: sharing it is İsmayıl's call, hence owner only.
//
// The route is /studio, not /ads or /reklam: content blockers drop
// requests whose path looks like advertising, page chunks included.

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Reklam studiyası · İRF",
  robots: { index: false, follow: false },
};

export default async function StudioPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const user = await requireFamilyUser("/studio");
  if (!isOwnerEmail(user.email)) redirect("/portal");

  // ?xeber=<id>: «Paylaş» on a news item of the dashboard opens its poster.
  const [data, sp] = await Promise.all([loadStudioData(), searchParams]);

  return (
    <main className="min-h-screen pb-16">
      <header className="bg-white/80 px-5 py-3.5 backdrop-blur-xl dark:bg-white/10 sm:px-6 sm:py-4">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex shrink-0 items-center gap-1.5">
              <img
                src="/images/irf-mark.png"
                alt=""
                aria-hidden
                className="h-6 w-6 dark:invert dark:hue-rotate-180"
              />
              <IsmayilBankMark size={24} />
            </span>
            <span className="truncate text-[15px] font-semibold tracking-[-0.01em] text-ink dark:text-white/90">
              Reklam studiyası
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-2.5">
            <ThemeButton />
            <Link
              href="/portal"
              className="inline-flex h-[34px] items-center gap-1.5 rounded-full border border-black/10 bg-white/80 px-3.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-black/55 transition hover:border-brand-green/40 hover:text-brand-green dark:border-white/15 dark:bg-white/10 dark:text-white/60 dark:hover:text-emerald-400 sm:h-9"
            >
              <span aria-hidden>←</span>
              Portal
            </Link>
          </div>
        </div>
      </header>

      <section className="mx-auto w-full max-w-6xl px-5 pt-8 sm:px-6 sm:pt-10">
        <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-brand-green dark:text-emerald-400">
          İdarəetmə
        </p>
        <h1 className="mt-2 text-[1.9rem] font-semibold leading-tight tracking-[-0.03em] text-ink dark:text-white/90 sm:text-[2.4rem]">
          Reklam studiyası
        </h1>
        <p className="mt-3 max-w-2xl text-[15px] leading-7 text-black/55 dark:text-white/60">
          İRF və İsmayılBank üçün hazır posterlər. Şablonu seç, mətni öz sözlərinlə
          yaz, şəkli yüklə və ya birbaşa paylaş — rəqəmlər saytdakı cari şərtlərdən
          gəlir.
        </p>

        <div className="mt-7">
          <PosterStudio
            data={data}
            openNews={typeof sp.xeber === "string" ? sp.xeber : null}
          />
        </div>
      </section>
    </main>
  );
}
