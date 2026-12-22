import { Odometer } from "@/components/Odometer";

export function PriceBadge({
  current,
  ask,
  bid,
}: {
  current: number;
  ask: number | null;
  bid: number;
}) {
  return (
    <section className="glass flex flex-col gap-2.5 p-4 sm:p-6">
      <h2 className="card-label">1 payın qiyməti</h2>
      <dl className="flex flex-col gap-1 text-sm">
        <Row label="Alış" value={ask} />
        <Row label="Hazırki" value={current} bold />
        <Row label="Satış" value={bid} />
      </dl>
    </section>
  );
}

function Row({
  label,
  value,
  bold = false,
}: {
  label: string;
  value: number | null;
  bold?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-6">
      <dt className="text-black/60 dark:text-white/65">{label}</dt>
      <dd
        className={`num text-black/85 dark:text-white/90 ${
          bold ? "text-lg font-bold" : "font-medium"
        }`}
      >
        {value != null ? (
          <Odometer value={value} fractionDigits={2} suffix={"\u00a0₼"} />
        ) : (
          "—"
        )}
      </dd>
    </div>
  );
}
