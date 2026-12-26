"use client";

import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import {
  deleteFundNews,
  postFundNews,
  updateFundNews,
} from "@/app/dashboard/news-actions";
import { useLiveUnitPrice, type UnitPriceQuote } from "@/components/LivePricing";
import { TickerLogo } from "@/components/TickerLogo";
import type { FundNews, FundNewsItem } from "@/lib/fundNews";
import {
  FUND_TICKER,
  parseTickers,
  tickerField,
  tickerMove,
  tickerName,
  tickerPrice,
  type NewsTicker,
} from "@/lib/newsTickers";

// Fondumuz haqqında xəbərlər: dated posts from İsmayıl, each rendered as a
// green fund-styled banner (the credit-offer banner's composition, in the
// fund's colors). Fresh items — the last month — show in full; older ones
// live in the collapsible archive below. İsmayıl gets a compose form with
// an optional picture (uploaded to the public `news` bucket), can rewrite a
// post in place for 7 days after publishing it, and can turn any post into
// a picture to share (the studio's Xəbər poster).

/**
 * The pinned tickers with their logos, live prices and day changes — ▲/▼
 * carries the polarity so it stays readable on either plate. İRF moves with
 * the page's own live price, so it always agrees with the ticker strip. A
 * ticker without a price is left out.
 */
function TickerChips({
  tickers,
  irf,
}: {
  tickers: NewsTicker[];
  irf: UnitPriceQuote | null;
}) {
  const unit = useLiveUnitPrice(irf);
  const priced = tickers
    .map((t) =>
      t.symbol === FUND_TICKER
        ? { ...t, price: unit?.priceAzn ?? null, dayPct: unit?.changePct ?? null }
        : t,
    )
    .filter((t) => t.price != null);
  if (priced.length === 0) return null;
  return (
    // w-max: a row too wide for the space beside the picture goes below it
    // whole, instead of breaking the chips apart (phones).
    <div className="mt-2 flex w-max max-w-full flex-wrap gap-1.5">
      {priced.map((t) => (
        <span
          key={t.symbol}
          className="num inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-black/[0.05] px-2 py-1 text-[11px] font-semibold dark:bg-white/15"
        >
          <TickerLogo symbol={t.symbol} />
          {tickerName(t.symbol)}
          <span className="text-black/55 dark:text-white/75">{tickerPrice(t)}</span>
          {t.dayPct != null ? (
            <span
              className={
                t.dayPct >= 0
                  ? "text-emerald-700 dark:text-emerald-100"
                  : "text-rose-600 dark:text-rose-200"
              }
            >
              {tickerMove(t)}
            </span>
          ) : null}
        </span>
      ))}
    </div>
  );
}

/**
 * Opens the item as a poster in the studio, ready to share as a picture.
 * Not prefetched: the studio is a heavy page, and there is one of these on
 * every item.
 */
function ShareLink({ id }: { id: string }) {
  return (
    <Link
      href={`/studio?xeber=${encodeURIComponent(id)}`}
      prefetch={false}
      className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-brand-green-deep transition-colors hover:text-brand-green dark:text-emerald-400 dark:hover:text-emerald-300"
    >
      <svg
        width="14"
        height="14"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        <path d="M12 15V3m0 0L8 7m4-4 4 4" />
        <path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />
      </svg>
      Paylaş
    </Link>
  );
}

/** Browser upload to the public `news` bucket: the storage policy only
 *  admits the fund admin, so a rejected upload is an auth answer, not a bug.
 *  The supabase client loads lazily — only İsmayıl's upload path pays for
 *  it, not every dashboard visitor's bundle. */
async function uploadNewsImage(
  file: File,
): Promise<{ url: string } | { error: string }> {
  const { createSupabaseBrowserClient } = await import("@/lib/supabase/client");
  const supabase = createSupabaseBrowserClient();
  if (!supabase) return { error: "Supabase konfiqurasiya olunmayıb." };
  const ext = (file.name.split(".").pop() || "img")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .slice(0, 5);
  const path = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await supabase.storage
    .from("news")
    .upload(path, file, { contentType: file.type || undefined });
  if (error) return { error: `Şəkil yüklənmədi: ${error.message}` };
  return { url: supabase.storage.from("news").getPublicUrl(path).data.publicUrl };
}

type NewsDraft = {
  title: string;
  body: string;
  ticker: string;
  /** undefined keeps the current picture, null removes it. */
  imageUrl: string | null | undefined;
};

const fieldClass =
  "w-full rounded-lg border border-black/10 bg-white/60 p-3 text-sm text-black/85 outline-none focus:border-brand-green/50 focus:ring-1 focus:ring-brand-green/30 dark:border-white/15 dark:bg-white/5 dark:text-white/90";

/** The compose fields, shared by «Yeni xəbər» and the in-place edit. */
function NewsForm({
  initial,
  submitLabel,
  pendingLabel,
  onSave,
  onCancel,
}: {
  initial?: FundNewsItem;
  submitLabel: string;
  pendingLabel: string;
  onSave: (draft: NewsDraft) => Promise<{ ok: boolean; error?: string }>;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState(initial?.title ?? "");
  const [body, setBody] = useState(initial?.body ?? "");
  const [ticker, setTicker] = useState(tickerField(parseTickers(initial?.ticker)));
  const [removeImage, setRemoveImage] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploadPct, setUploadPct] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [pending, startTransition] = useTransition();

  function onSubmit() {
    setError(null);
    startTransition(async () => {
      // A new post without a file has no picture; an edit without a file
      // keeps its current one unless «Şəkli sil» is ticked.
      let imageUrl: string | null | undefined =
        initial && !removeImage ? undefined : null;
      const file = fileRef.current?.files?.[0];
      if (file) {
        setUploadPct("Şəkil yüklənir...");
        const up = await uploadNewsImage(file);
        setUploadPct(null);
        if ("error" in up) {
          setError(up.error);
          return;
        }
        imageUrl = up.url;
      }
      const result = await onSave({ title, body, ticker, imageUrl });
      if (!result.ok) setError(result.error ?? "Xəta baş verdi.");
    });
  }

  return (
    <div className="flex flex-col gap-3">
      <input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        maxLength={200}
        placeholder="Başlıq"
        disabled={pending}
        className={`${fieldClass} font-semibold`}
      />
      <textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        rows={6}
        maxLength={8000}
        placeholder="Xəbərin mətni..."
        disabled={pending}
        className={`${fieldClass} resize-y`}
      />
      <input
        value={ticker}
        onChange={(e) => setTicker(e.target.value)}
        maxLength={24}
        placeholder="Ticker (istəyə bağlı — məs. İRF, SPY, BTC-USD)"
        disabled={pending}
        className={`${fieldClass} num uppercase`}
      />
      <label className="flex flex-wrap items-center gap-2 text-[12px] text-black/55 dark:text-white/60">
        {initial?.imageUrl ? "Yeni şəkil (istəyə bağlı):" : "Şəkil (istəyə bağlı):"}
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          disabled={pending}
          className="text-[12px] file:mr-2 file:rounded-md file:border-0 file:bg-brand-green/10 file:px-3 file:py-1.5 file:text-[12px] file:font-medium file:text-brand-green dark:file:text-emerald-400"
        />
      </label>
      {initial?.imageUrl ? (
        <label className="flex items-center gap-2 text-[12px] text-black/55 dark:text-white/60">
          <input
            type="checkbox"
            checked={removeImage}
            onChange={(e) => setRemoveImage(e.target.checked)}
            disabled={pending}
            className="accent-brand-green"
          />
          Şəkli sil
        </label>
      ) : null}
      {uploadPct ? (
        <div className="text-xs text-black/50 dark:text-white/55">{uploadPct}</div>
      ) : null}
      {error ? (
        <div className="text-xs text-brand-red dark:text-red-400">{error}</div>
      ) : null}
      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          disabled={pending}
          className="rounded-md px-3 py-1.5 text-xs text-black/55 transition-colors hover:text-black/85 disabled:opacity-50 dark:text-white/60 dark:hover:text-white/90"
        >
          Ləğv et
        </button>
        <button
          type="button"
          onClick={onSubmit}
          disabled={pending || !title.trim() || !body.trim()}
          className="rounded-md bg-brand-green px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-brand-green-deep disabled:opacity-50"
        >
          {pending ? pendingLabel : submitLabel}
        </button>
      </div>
    </div>
  );
}

function NewsBanner({
  item,
  irf,
  canPost,
  onDelete,
  deleting,
}: {
  item: FundNewsItem;
  irf: UnitPriceQuote | null;
  canPost: boolean;
  onDelete: (id: string) => void;
  deleting: boolean;
}) {
  const [editing, setEditing] = useState(false);
  return (
    // A pale-green plate in light mode, a black one in dark: the text keeps
    // full contrast either way, the fund speaks through the green accents —
    // date, border, glow. overflow-clip, not -hidden: a hidden box is still
    // scrollable, and focusing the edit form would slide it onto the glow.
    <article className="relative overflow-clip rounded-2xl border border-brand-green/25 bg-[linear-gradient(135deg,#f4fbf6,#e5f4ea)] p-5 text-black/85 dark:bg-[linear-gradient(135deg,#0e1411,#18211b)] dark:text-white sm:p-6">
      <div
        aria-hidden
        className="absolute -right-10 -top-14 h-40 w-40 rounded-full bg-brand-green/10 blur-2xl dark:bg-brand-green/15"
      />
      <div className="relative">
        <div className="flex items-start justify-between gap-3">
          <p className="num text-[10px] font-semibold uppercase tracking-[0.22em] text-brand-green dark:text-emerald-400/90">
            {item.dateLabel}
          </p>
          {canPost && !editing ? (
            <div className="flex items-center gap-3">
              {item.editable ? (
                <button
                  type="button"
                  onClick={() => setEditing(true)}
                  className="text-[10px] font-semibold uppercase tracking-[0.14em] text-black/45 transition hover:text-black dark:text-white/55 dark:hover:text-white"
                >
                  Redaktə et
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => onDelete(item.id)}
                disabled={deleting}
                className="text-[10px] font-semibold uppercase tracking-[0.14em] text-black/45 transition hover:text-black disabled:opacity-50 dark:text-white/55 dark:hover:text-white"
              >
                Sil
              </button>
            </div>
          ) : null}
        </div>
        {editing ? (
          <div className="mt-3">
            <NewsForm
              initial={item}
              submitLabel="Yadda saxla"
              pendingLabel="Saxlanılır..."
              onSave={async (draft) => {
                const result = await updateFundNews(item.id, draft);
                if (result.ok) setEditing(false);
                return result;
              }}
              onCancel={() => setEditing(false)}
            />
          </div>
        ) : (
          // The picture floats as a compact square on the right: the title
          // wraps beside it, and the body reclaims the full card width as
          // soon as it clears the square (flow-root contains the float).
          <div className="flow-root">
            {item.imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={item.imageUrl}
                alt=""
                className="float-right mb-2 ml-4 mt-2 h-24 w-24 rounded-xl border border-black/10 object-cover shadow-[0_10px_28px_rgba(0,0,0,0.12)] dark:border-white/20 dark:shadow-[0_10px_28px_rgba(0,0,0,0.2)] sm:h-28 sm:w-28"
              />
            ) : null}
            <h3 className="mt-2 text-[clamp(1.15rem,2.6vw,1.45rem)] font-black tracking-[-0.03em]">
              {item.title}
            </h3>
            <TickerChips tickers={item.tickers} irf={irf} />
            <p className="mt-2.5 whitespace-pre-line text-[13px] leading-6 text-black/70 dark:text-white/85">
              {item.body}
            </p>
            {canPost ? (
              <div className="mt-3">
                <ShareLink id={item.id} />
              </div>
            ) : null}
          </div>
        )}
      </div>
    </article>
  );
}

export function FundNewsCard({
  news,
  irf,
  canPost,
}: {
  news: FundNews;
  /** The live unit price, for items that pin the fund's own share. */
  irf: UnitPriceQuote | null;
  canPost: boolean;
}) {
  const [composing, setComposing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const [deletingId, setDeletingId] = useState<string | null>(null);

  function onDelete(id: string) {
    if (!window.confirm("Bu xəbər silinsin?")) return;
    setDeletingId(id);
    startTransition(async () => {
      const result = await deleteFundNews(id);
      setDeletingId(null);
      if (!result.ok) setError(result.error ?? "Silinmədi.");
    });
  }

  const empty = news.fresh.length === 0 && news.archive.length === 0;

  return (
    <div className="glass flex flex-col gap-4 p-4 sm:p-6">
      <div className="flex items-center justify-between gap-4">
        <div className="card-label">
          Fondumuz haqqında xəbərlər
        </div>
        {canPost && !composing ? (
          <button
            type="button"
            onClick={() => setComposing(true)}
            className="text-[12px] font-semibold text-brand-green-deep transition-colors hover:text-brand-green dark:text-emerald-400"
          >
            Yeni xəbər
          </button>
        ) : null}
      </div>

      {composing ? (
        <NewsForm
          submitLabel="Dərc et"
          pendingLabel="Dərc olunur..."
          onSave={async (draft) => {
            const result = await postFundNews({
              ...draft,
              imageUrl: draft.imageUrl ?? null,
            });
            if (result.ok) setComposing(false);
            return result;
          }}
          onCancel={() => setComposing(false)}
        />
      ) : null}

      {news.fresh.length > 0 ? (
        <div className="flex flex-col gap-3">
          {news.fresh.map((item) => (
            <NewsBanner
              key={item.id}
              item={item}
              irf={irf}
              canPost={canPost}
              onDelete={onDelete}
              deleting={deletingId === item.id}
            />
          ))}
        </div>
      ) : !composing ? (
        <p className="text-sm text-black/45 dark:text-white/50">
          {empty
            ? canPost
              ? "İlk xəbəri dərc etmək üçün «Yeni xəbər»ə bas."
              : "Hələ xəbər yoxdur."
            : "Bu ay yeni xəbər yoxdur — köhnələri arxivdə tapılır."}
        </p>
      ) : null}

      {error && !composing ? (
        <div className="text-xs text-brand-red dark:text-red-400">{error}</div>
      ) : null}

      {news.archive.length > 0 ? (
        <details className="group">
          <summary className="flex cursor-pointer list-none items-center gap-1.5 border-t border-[color:var(--glass-border)] pt-3 text-[13px] font-semibold text-black/60 transition-colors hover:text-black/85 dark:text-white/65 dark:hover:text-white/90">
            Arxiv ({news.archive.length}){" "}
            <span className="inline-block transition-transform group-open:rotate-90">
              ▸
            </span>
          </summary>
          <div className="mt-3 flex flex-col divide-y divide-black/[0.06] dark:divide-white/10">
            {news.archive.map((item) => (
              <details key={item.id} className="py-2.5">
                <summary className="flex cursor-pointer list-none items-baseline justify-between gap-4">
                  <span className="text-[13px] font-medium text-black/75 dark:text-white/80">
                    {item.title}
                  </span>
                  <span className="num shrink-0 text-[11px] text-black/40 dark:text-white/45">
                    {item.dateLabel}
                  </span>
                </summary>
                <div className="mt-2 flow-root">
                  {item.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={item.imageUrl}
                      alt=""
                      className="float-right mb-1.5 ml-3 h-16 w-16 rounded-lg object-cover"
                    />
                  ) : null}
                  <p className="whitespace-pre-line text-[13px] leading-6 text-black/60 dark:text-white/65">
                    {item.body}
                  </p>
                </div>
                {canPost ? (
                  <div className="mt-2 flex items-center justify-between gap-4">
                    <ShareLink id={item.id} />
                    <button
                      type="button"
                      onClick={() => onDelete(item.id)}
                      disabled={deletingId === item.id}
                      className="text-[11px] font-semibold uppercase tracking-[0.14em] text-brand-red/70 transition hover:text-brand-red disabled:opacity-50 dark:text-red-400/70 dark:hover:text-red-400"
                    >
                      Sil
                    </button>
                  </div>
                ) : null}
              </details>
            ))}
          </div>
        </details>
      ) : null}
    </div>
  );
}
