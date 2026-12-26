import type { ReactNode } from "react";
import type { BankProductTerms } from "@/lib/bankTermsData";
import type {
  BondPaymentDue,
  RecentPayment,
  RecordableSeries,
} from "@/lib/bondPaymentsDue";
import { Header } from "@/components/Header";
import { MotionSection } from "@/components/MotionSection";
import { RatesCard } from "@/components/settings/RatesCard";
import type { RatePolicyState } from "@/lib/bankRatePolicy";
import { AppearanceCard } from "@/components/settings/AppearanceCard";
import { PushCard } from "@/components/settings/PushCard";
import { CommissionCard } from "@/components/settings/CommissionCard";
import { ShareCapsCard } from "@/components/settings/ShareCapsCard";
import {
  BondPaymentsCard,
  type ReminderStatus,
} from "@/components/settings/BondPaymentsCard";
import { HistoryCard } from "@/components/settings/HistoryCard";
import type {
  SettingChange,
  SettingChangesStatus,
} from "@/lib/settingsChanges";
import type { ShareCapsState } from "@/lib/shareCaps";

// The layout of Tənzimləmələr: four groups under the fund header —
//   Bu cihaz     · Görünüş, Push bildirişləri   (this browser only)
//   Fond         · Pay komissiyası, Pay limitləri
//   İsmayılBank  · Faiz dərəcələri, İstiqraz ödənişləri
//   Tarixçə      · the record of commission / cap / rate changes
// app/settings/page.tsx loads the figures and gates the page; everything
// here is laid out from props.

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <div className="flex items-center gap-3">
        <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-ink dark:text-white/90">
          {title}
        </h2>
        <span className="h-px flex-1 bg-black/10 dark:bg-white/10" />
      </div>
      <div className="mt-4 flex flex-col gap-4">{children}</div>
    </div>
  );
}

export function SettingsView({
  dateLabel,
  initials,
  deviceCount,
  commission,
  unitPrice,
  shareCaps,
  terms,
  rates,
  due,
  upcoming,
  series,
  recent,
  selfNames,
  reminder,
  bondsLoadFailed,
  historyStatus,
  history,
}: {
  dateLabel: string;
  initials: string | null;
  /** How many of İsmayıl's devices receive push (null = unknown). */
  deviceCount: number | null;
  /** fund_config.commission as a fraction — null when it could not be read. */
  commission: number | null;
  unitPrice: number;
  /** Who may own how much of the fund, and how much of it is taken. */
  shareCaps: ShareCapsState;
  terms: BankProductTerms;
  /** The liquidity rule behind the tables, and the snapshot it reads. */
  rates: RatePolicyState;
  due: BondPaymentDue[];
  upcoming: BondPaymentDue[];
  series: RecordableSeries[];
  recent: RecentPayment[];
  selfNames: string[];
  reminder: ReminderStatus;
  bondsLoadFailed: boolean;
  historyStatus: SettingChangesStatus;
  history: SettingChange[];
}) {
  const lateCount = due.filter((p) => p.stage === "late").length;

  return (
    <main className="px-6 pb-24">
      <Header dateLabel={dateLabel} initials={initials} settings />

      <div className="mx-auto flex max-w-5xl flex-col gap-10">
        <MotionSection className="flex flex-col gap-3">
          <h1 className="text-3xl font-black tracking-tight text-black dark:text-white/90">
            Tənzimləmələr
          </h1>
          <p className="max-w-xl text-sm leading-relaxed text-black/55 dark:text-white/60">
            Görünüş və bildirişlər bu cihaza aiddir; komissiya, pay limitləri,
            faiz dərəcələri və istiqraz ödənişləri isə hamı üçün dəyişir. Bu
            səhifəni yalnız sən görürsən.
          </p>
          {due.length > 0 ? (
            // What needs doing, said at the top; the card itself is the
            // last one on the page.
            <a
              href="#istiqraz"
              className={`inline-flex w-fit items-center gap-2 rounded-full border px-3.5 py-1.5 text-[12px] font-semibold transition hover:-translate-y-px ${
                lateCount > 0
                  ? "border-status-late/30 bg-status-late-soft text-status-late dark:border-rose-400/30 dark:bg-status-late/20 dark:text-rose-400"
                  : "border-bank-blue-ring bg-bank-blue-soft text-bank-blue dark:border-bank-blue/40 dark:bg-bank-blue/20 dark:text-blue-400"
              }`}
            >
              <span
                aria-hidden
                className={`h-1.5 w-1.5 rounded-full ${
                  lateCount > 0 ? "bg-status-late" : "bg-bank-blue"
                }`}
              />
              {due.length} istiqraz ödənişi gözləyir
              <span aria-hidden>↓</span>
            </a>
          ) : null}
        </MotionSection>

        <MotionSection delay={0.05}>
          <Group title="Bu cihaz">
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <AppearanceCard />
              <PushCard deviceCount={deviceCount} />
            </div>
          </Group>
        </MotionSection>

        <MotionSection delay={0.1}>
          <Group title="Fond">
            <CommissionCard commission={commission} unitPrice={unitPrice} />
            <ShareCapsCard state={shareCaps} />
          </Group>
        </MotionSection>

        <MotionSection delay={0.15}>
          <Group title="İsmayılBank">
            <RatesCard terms={terms} rates={rates} />
            {/* The reminder (bell + push) lands on this card. The sticky
                header covers the top of the page from sm up. */}
            <div id="istiqraz" className="scroll-mt-6 sm:scroll-mt-24">
              <BondPaymentsCard
                due={due}
                upcoming={upcoming}
                series={series}
                recent={recent}
                selfNames={selfNames}
                reminder={reminder}
                loadFailed={bondsLoadFailed}
              />
            </div>
          </Group>
        </MotionSection>

        <MotionSection delay={0.2}>
          <Group title="Tarixçə">
            <HistoryCard status={historyStatus} changes={history} />
          </Group>
        </MotionSection>
      </div>
    </main>
  );
}
