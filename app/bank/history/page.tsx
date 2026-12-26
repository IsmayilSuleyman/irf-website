import Link from "next/link";
import { BankHeader } from "@/components/BankHeader";
import { MotionSection } from "@/components/MotionSection";
import { MyHistoryList } from "@/components/MyHistoryList";
import { requireUserWithScope } from "@/lib/auth-guard";
import { bakuDayIsoOf } from "@/lib/bankFlows";
import { loadMyHistory } from "@/lib/myHistoryData";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { displayNameOf, formatBakuDate, initialsOf } from "@/lib/user";

export const dynamic = "force-dynamic";

// Əməliyyatlarım: the viewer's own deals across the fund and the bank. It
// lives under /bank so external members reach it too and the session
// middleware already covers it.
export default async function MyHistoryPage() {
  const { user, scope } = await requireUserWithScope("/bank/history");
  const now = new Date();
  const isFamily = scope === "family";
  const name = displayNameOf(user.user_metadata);
  const supabase = await createSupabaseServerClient();
  const [history, isAdmin] = await Promise.all([
    supabase && name ? loadMyHistory(supabase, user.id, name) : null,
    supabase
      ? Promise.resolve(supabase.rpc("is_fund_admin")).then(
          (r) => r.data === true,
          () => false,
        )
      : false,
  ]);

  return (
    <main
      className="min-h-screen bg-bank-section"
      data-access-scope={isFamily ? undefined : "external"}
    >
      <BankHeader
        dateLabel={formatBakuDate(now)}
        isFamily={isFamily}
        initials={name ? initialsOf(name) : null}
        settings={isAdmin}
      />
      <section className="mx-auto flex max-w-2xl flex-col gap-6 px-4 py-6 sm:px-6 sm:py-8">
        <MotionSection>
          <Link
            href="/bank"
            className="inline-flex min-h-[36px] items-center gap-1.5 text-[13px] font-semibold text-bank-blue transition hover:underline dark:text-blue-400"
          >
            <span aria-hidden>←</span> Hesabım
          </Link>
          <h1 className="mt-1 text-[28px] font-bold leading-tight tracking-[-0.025em] text-black/85 dark:text-white/90 sm:text-[32px]">
            Əməliyyatlarım
          </h1>
        </MotionSection>
        <MotionSection delay={0.04}>
          <MyHistoryList
            rows={history?.rows ?? []}
            upcoming={history?.upcoming ?? []}
            missing={history ? history.missing : ["Hamısı"]}
            todayIso={bakuDayIsoOf(now.toISOString())}
          />
        </MotionSection>
      </section>
    </main>
  );
}
