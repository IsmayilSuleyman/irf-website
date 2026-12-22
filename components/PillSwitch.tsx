"use client";

const FILL = {
  fund: "bg-brand-green-deep",
  sell: "bg-red-700",
  bank: "bg-bank-blue",
};

/**
 * The segmented switch shared by Bazar and Fond: a soft track with the chosen
 * option filled green; `tone: "sell"` fills red, `tone: "bank"` bank blue.
 */
export function PillSwitch<K extends string>({
  label,
  options,
  value,
  onChange,
  stretch = false,
}: {
  /** What is being switched, for screen readers. */
  label: string;
  options: { key: K; label: string; tone?: "sell" | "bank" }[];
  value: K;
  onChange: (key: K) => void;
  /** Fill the row, every option equally wide. */
  stretch?: boolean;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={`rounded-full bg-black/5 p-[3px] dark:bg-white/10 ${
        stretch ? "flex w-full" : "inline-flex max-w-full"
      }`}
    >
      {options.map((o) => {
        const on = o.key === value;
        return (
          <button
            key={o.key}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(o.key)}
            className={`h-8 whitespace-nowrap rounded-full px-3 text-[12px] font-semibold transition sm:px-4 ${
              stretch ? "min-w-0 flex-1" : ""
            } ${
              on
                ? `${FILL[o.tone ?? "fund"]} text-white`
                : "text-black/60 hover:text-black/85 dark:text-white/65 dark:hover:text-white/90"
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
