"use client";

import { useState, type ReactNode } from "react";
import { MetalMark, metalOf } from "@/components/MetalMark";
import { formatAzn } from "@/lib/portfolio";
import {
  HISTORY_GROUP_LABEL,
  sumHistory,
  type HistoryGroup,
  type HistoryRow,
  type UpcomingRow,
} from "@/lib/myHistory";

// Əməliyyatlarım after İsmayıl's reference (2026-12-26): the latest three
// deals and the next recurring payments as cards, all one size. "Hamısına
// bax" opens the whole history in place, with the kind chips, the totals and
// every deal under its month.

const PAGE = 50;
const PREVIEW = 3;
const GROUPS = Object.keys(HISTORY_GROUP_LABEL) as HistoryGroup[];

// Manual dates, no Intl (hydration rule).
const AZ_MONTHS = [
  "yanvar", "fevral", "mart", "aprel", "may", "iyun",
  "iyul", "avqust", "sentyabr", "oktyabr", "noyabr", "dekabr",
];
const monthOf = (iso: string) => AZ_MONTHS[Number(iso.slice(5, 7)) - 1] ?? "";
const monthTitle = (date: string | null) =>
  date ? `${monthOf(date)} ${date.slice(0, 4)}` : "Tarixi oxunmayanlar";
const dayMonth = (iso: string) => `${Number(iso.slice(8, 10))} ${monthOf(iso)}`;

/** "Bu gün", "Dünən", "3 gün əvvəl", then the date itself. */
function whenOf(iso: string | null, todayIso: string): string {
  if (!iso) return "tarixsiz";
  const days = Math.round((Date.parse(todayIso) - Date.parse(iso)) / 86_400_000);
  if (days === 0) return "Bu gün";
  if (days === 1) return "Dünən";
  if (days > 1 && days < 7) return `${days} gün əvvəl`;
  return iso.slice(0, 4) === todayIso.slice(0, 4)
    ? dayMonth(iso)
    : `${dayMonth(iso)} ${iso.slice(0, 4)}`;
}

const signed = (n: number) => `${n < 0 ? "−" : "+"}${formatAzn(Math.abs(n))}`;

export function MyHistoryList({
  rows,
  upcoming,
  missing,
  todayIso,
}: {
  rows: HistoryRow[];
  upcoming: UpcomingRow[];
  /** Sources that failed to load; the lists are incomplete without them. */
  missing: string[];
  /** Today's Baku day, from the server so both renders agree. */
  todayIso: string;
}) {
  const [all, setAll] = useState(false);
  const [allNext, setAllNext] = useState(false);

  return (
    <div className="flex flex-col gap-9">
      {missing.length > 0 ? (
        <p
          role="status"
          className="rounded-[18px] bg-amber-500/10 px-4 py-3 text-[13px] leading-relaxed text-amber-800 dark:text-amber-300"
        >
          Siyahı tam deyil. Yüklənmədi: {missing.join(", ")}. Bir azdan səhifəni yeniləyin.
        </p>
      ) : null}

      <section>
        <Heading
          title={all ? "Bütün əməliyyatlar" : "Son əməliyyatlar"}
          open={all}
          onToggle={rows.length > 0 ? () => setAll((v) => !v) : undefined}
        />
        {rows.length === 0 ? (
          missing.length === 0 ? (
            <Card>
              <p className="w-full py-3 text-center text-[13px] text-black/55 dark:text-white/60">
                Hələ əməliyyat yoxdur.
              </p>
            </Card>
          ) : null
        ) : all ? (
          <FullHistory rows={rows} todayIso={todayIso} />
        ) : (
          <Cards>
            {rows.slice(0, PREVIEW).map((r) => (
              <Deal key={r.id} r={r} todayIso={todayIso} />
            ))}
          </Cards>
        )}
      </section>

      {!all && upcoming.length > 0 ? (
        <section>
          <Heading
            title="Müntəzəm ödənişlər"
            open={allNext}
            onToggle={upcoming.length > PREVIEW ? () => setAllNext((v) => !v) : undefined}
          />
          <Cards>
            {(allNext ? upcoming : upcoming.slice(0, PREVIEW)).map((u) => (
              <Line
                key={u.id}
                icon={u.icon}
                title={u.title}
                lead={u.rhythm}
                rest={
                  u.date < todayIso ? (
                    <span className="font-semibold text-status-late dark:text-rose-400">
                      vaxtı {dayMonth(u.date)} idi
                    </span>
                  ) : u.date === todayIso ? (
                    "Bu gün"
                  ) : (
                    `Növbəti ${dayMonth(u.date)}`
                  )
                }
                amountAzn={u.amountAzn}
              />
            ))}
          </Cards>
        </section>
      ) : null}
    </div>
  );
}

function FullHistory({ rows, todayIso }: { rows: HistoryRow[]; todayIso: string }) {
  const [group, setGroup] = useState<HistoryGroup | "all">("all");
  const [limit, setLimit] = useState(PAGE);

  const present = GROUPS.filter((g) => rows.some((r) => r.group === g));
  const shown = group === "all" ? rows : rows.filter((r) => r.group === group);
  const { paidAzn, receivedAzn } = sumHistory(shown);

  const months: { title: string; rows: HistoryRow[] }[] = [];
  for (const r of shown.slice(0, limit)) {
    const title = monthTitle(r.date);
    const last = months[months.length - 1];
    if (last?.title === title) last.rows.push(r);
    else months.push({ title, rows: [r] });
  }

  return (
    <div className="flex flex-col gap-5">
      {present.length > 1 ? (
        <div role="group" aria-label="Əməliyyat növü" className="flex flex-wrap gap-2">
          {(["all", ...present] as const).map((g) => (
            <button
              key={g}
              type="button"
              aria-pressed={group === g}
              onClick={() => {
                setGroup(g);
                setLimit(PAGE);
              }}
              className={`h-9 rounded-full px-3.5 text-[12px] font-semibold transition ${
                group === g
                  ? "bg-bank-blue text-white"
                  : "bg-black/5 text-black/60 hover:text-black/85 dark:bg-white/10 dark:text-white/65 dark:hover:text-white/90"
              }`}
            >
              {g === "all" ? "Hamısı" : HISTORY_GROUP_LABEL[g]}
            </button>
          ))}
        </div>
      ) : null}

      <dl className="grid grid-cols-2 gap-x-6 px-1">
        <Total label="Ödədiyim" value={formatAzn(paidAzn)} />
        <Total label="Aldığım" value={formatAzn(receivedAzn)} green />
      </dl>

      {months.map((m) => (
        <div key={m.title}>
          <h3 className="mb-2 px-1 text-[13px] font-semibold text-black/60 first-letter:uppercase dark:text-white/65">
            {m.title}
          </h3>
          <Cards>
            {m.rows.map((r) => (
              <Deal key={r.id} r={r} todayIso={todayIso} full />
            ))}
          </Cards>
        </div>
      ))}

      {shown.length > limit ? (
        <button
          type="button"
          onClick={() => setLimit((l) => l + PAGE)}
          className="min-h-[36px] self-center rounded-full border border-bank-blue/30 bg-bank-blue/5 px-4 text-[12px] font-medium text-bank-blue transition hover:bg-bank-blue/10 dark:text-blue-400"
        >
          Daha çox ({shown.length - limit} qalır)
        </button>
      ) : null}

      <p className="px-1 text-[12px] leading-relaxed text-black/55 dark:text-white/60">
        Depozitə pul qoyuluşu və depozitdən çıxarış burada görünmür: bank
        cədvəlində yalnız cari depozit balansı saxlanılır.
      </p>
    </div>
  );
}

function Heading({
  title,
  open,
  onToggle,
}: {
  title: string;
  open: boolean;
  /** Absent when there is nothing more to show. */
  onToggle?: () => void;
}) {
  return (
    <div className="mb-2 flex min-h-[44px] items-center justify-between gap-3 px-1">
      <h2 className="text-[19px] font-bold tracking-[-0.02em] text-ink dark:text-white/90">
        {title}
      </h2>
      {onToggle ? (
        <button
          type="button"
          aria-expanded={open}
          onClick={onToggle}
          className="min-h-[44px] shrink-0 text-[14px] font-semibold text-bank-blue transition hover:underline dark:text-blue-400"
        >
          {open ? "Yığ" : "Hamısına bax"}
        </button>
      ) : null}
    </div>
  );
}

/** Cards one under another. */
function Cards({ children }: { children: ReactNode[] }) {
  return (
    <ul className="flex flex-col gap-2.5">
      {children.map((child, i) => (
        <li key={i} className="min-w-0">
          <Card>{child}</Card>
        </li>
      ))}
    </ul>
  );
}

/** One fixed size for every card on the page; long lines end in "…". */
function Card({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-[84px] items-center gap-3.5 rounded-[22px] border border-black/[0.04] bg-white px-3.5 py-3 shadow-[0_6px_20px_rgba(30,50,90,0.09)] dark:border-white/[0.08] dark:bg-[#171e2f] dark:shadow-[0_6px_20px_rgba(0,0,0,0.35)] sm:px-4">
      {children}
    </div>
  );
}

function Deal({ r, todayIso, full = false }: { r: HistoryRow; todayIso: string; full?: boolean }) {
  return (
    <Line
      icon={r.icon}
      title={r.title}
      lead={HISTORY_GROUP_LABEL[r.group]}
      rest={
        r.pending ? (
          <span className="font-semibold text-amber-700 dark:text-amber-300">təsdiq gözləyir</span>
        ) : (
          whenOf(r.date, todayIso)
        )
      }
      detail={full ? r.detail : undefined}
      amountAzn={r.amountAzn}
      muted={r.pending}
    />
  );
}

/** Picture, name over "kind · when", amount. */
function Line({
  icon,
  title,
  lead,
  rest,
  detail,
  amountAzn,
  muted = false,
}: {
  icon: string;
  title: string;
  lead: string;
  rest: ReactNode;
  /** Units × price, in the full list. */
  detail?: string;
  amountAzn: number | null;
  muted?: boolean;
}) {
  return (
    <>
      <IconTile icon={icon} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[15px] font-semibold leading-snug tracking-[-0.01em] text-ink dark:text-white/90">
          {title}
        </p>
        <p className="mt-0.5 truncate text-[12px] leading-snug text-black/55 dark:text-white/60">
          <span className="font-semibold text-black/75 dark:text-white/80">{lead}</span> · {rest}
        </p>
        {detail ? (
          <p className="num mt-0.5 truncate text-[12px] leading-snug text-black/55 dark:text-white/60">
            {detail}
          </p>
        ) : null}
      </div>
      <p
        className={`num shrink-0 whitespace-nowrap text-[15px] font-bold tabular-nums ${
          muted || amountAzn == null
            ? "text-black/55 dark:text-white/60"
            : amountAzn > 0
              ? "text-brand-green-deep dark:text-emerald-400"
              : "text-ink dark:text-white/90"
        }`}
      >
        {amountAzn == null ? "—" : signed(amountAzn)}
      </p>
    </>
  );
}

const GLYPH: Record<string, { tile: string; path: ReactNode }> = {
  bond: {
    tile: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
    path: (
      <>
        <rect x="4" y="3" width="16" height="18" rx="2" />
        <path d="M8 7h8M8 11h8M8 15h4" />
        <circle cx="16" cy="16.5" r="1.6" />
      </>
    ),
  },
  credit: {
    tile: "bg-rose-500/15 text-rose-700 dark:text-rose-300",
    path: (
      <>
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <path d="M3 10h18M7 15h4" />
      </>
    ),
  },
  interest: {
    tile: "bg-bank-blue/10 text-bank-blue dark:bg-blue-400/15 dark:text-blue-300",
    path: (
      <>
        <path d="M18 6 6 18" />
        <circle cx="7.5" cy="7.5" r="2.5" />
        <circle cx="16.5" cy="16.5" r="2.5" />
      </>
    ),
  },
  reward: {
    tile: "bg-violet-500/15 text-violet-700 dark:text-violet-300",
    path: (
      <>
        <rect x="3.5" y="8" width="17" height="4" rx="1" />
        <path d="M5 12v8h14v-8M12 8v12M12 8c-5 0-5-5-2.5-5S12 8 12 8Zm0 0c5 0 5-5 2.5-5S12 8 12 8Z" />
      </>
    ),
  },
  // Any stock or index fund without a mark of its own.
  fund: {
    tile: "bg-brand-green/15 text-brand-green-deep dark:text-emerald-300",
    path: <path d="M3 17l5-5 4 4 8-8M15 8h5v5" />,
  },
};

function IconTile({ icon }: { icon: string }) {
  const tile = "grid h-11 w-11 shrink-0 place-items-center rounded-[13px]";
  if (icon === "irf") {
    return (
      <span aria-hidden className={`${tile} bg-brand-green/15`}>
        <img src="/images/irf-mark.png" alt="" className="h-6 w-6" />
      </span>
    );
  }
  const metal = metalOf(icon);
  if (metal) {
    return (
      <span
        aria-hidden
        className={`${tile} ${metal === "gold" ? "bg-yellow-500/20" : "bg-slate-400/25"}`}
      >
        <MetalMark metal={metal} className="h-6 w-6" />
      </span>
    );
  }
  if (icon === "IBIT") {
    return (
      <span
        aria-hidden
        className={`${tile} bg-orange-500/15 text-[22px] font-bold leading-none text-orange-600 dark:text-orange-400`}
      >
        ₿
      </span>
    );
  }
  const glyph = GLYPH[icon] ?? GLYPH.fund;
  return (
    <span aria-hidden className={`${tile} ${glyph.tile}`}>
      <svg
        viewBox="0 0 24 24"
        className="h-6 w-6"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {glyph.path}
      </svg>
    </span>
  );
}

function Total({ label, value, green = false }: { label: string; value: string; green?: boolean }) {
  return (
    <div>
      <dt className="text-[12px] font-medium text-black/60 dark:text-white/65">{label}</dt>
      <dd
        className={`num mt-1 text-[17px] font-bold tabular-nums ${
          green ? "text-brand-green-deep dark:text-emerald-400" : "text-ink dark:text-white/90"
        }`}
      >
        {value}
      </dd>
    </div>
  );
}
