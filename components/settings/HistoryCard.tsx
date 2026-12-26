import {
  formatBakuDateTime,
  historyEntries,
  type SettingChange,
  type SettingChangesStatus,
} from "@/lib/settingsChanges";
import { CARD, CARD_TITLE, EYEBROW, HINT } from "@/components/settings/ui";

// "Tarixçə" — the last changes to the money settings above (commission,
// ownership caps, deposit and credit rates, the rule that prices them): what
// it was, what it became, when. The rows are written by the database
// (public.settings_changes), not by this page; the save buttons refresh the
// route, so a change shows up here at once. A nightly repricing of both
// rate tables reads as one entry (historyEntries).

const TITLE: Record<SettingChangesStatus, string> = {
  ready: "Son dəyişikliklər",
  pending: "Tarixçə hələ qoşulmayıb",
  failed: "Tarixçə oxunmadı",
};

export function HistoryCard({
  status,
  changes,
}: {
  status: SettingChangesStatus;
  changes: SettingChange[];
}) {
  const entries = historyEntries(changes);
  return (
    <div className={CARD}>
      <p className={EYEBROW}>Komissiya, limitlər və faizlər</p>
      <p className={CARD_TITLE}>
        {status === "ready" && changes.length === 0
          ? "Hələ heç nə dəyişməyib"
          : TITLE[status]}
      </p>
      <p className={`mt-2 max-w-2xl ${HINT}`}>
        {status === "pending"
          ? "Baza yenilənəndən sonra işə düşəcək; o vaxta qədər komissiya və faiz dəyişiklikləri qeydə alınmır."
          : status === "failed"
            ? "Səhifəni yeniləyin. Qeydlərin özü bazada qalır."
            : "Komissiyanın, pay limitlərinin və faiz dərəcələrinin hər dəyişikliyi burada qalır — əl ilə edilən də, likvidliyə görə avtomatik hesablanan da: nə idi, nə oldu, nə vaxt. Qeydi baza özü yazır — silmək və ya düzəltmək olmur."}
      </p>

      {entries.length > 0 ? (
        <div className="mt-3 flex flex-col divide-y divide-black/5 dark:divide-white/10">
          {entries.map((e) => (
            <div key={e.key} className="py-2.5 text-xs">
              <div className="flex items-baseline justify-between gap-3">
                <span className="font-medium text-black/70 dark:text-white/75">
                  {e.label}
                </span>
                <span className="num shrink-0 text-[11px] text-black/45 dark:text-white/50">
                  {formatBakuDateTime(e.changedAt)}
                </span>
              </div>
              <div className="mt-0.5 flex flex-wrap gap-x-4 gap-y-0.5 text-black/55 dark:text-white/60">
                {e.lines.map((line) => (
                  <span key={line} className="num whitespace-nowrap">
                    {line}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
