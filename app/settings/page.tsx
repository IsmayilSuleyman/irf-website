import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireFamilyUser } from "@/lib/auth-guard";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getMarketQuotes, refreshUnitPriceFromSheet } from "@/lib/market";
import { getBankProductTerms } from "@/lib/bankTerms";
import { getRatePolicyState } from "@/lib/bankRatePolicy";
import { getBondPaymentAdminData } from "@/lib/bonds";
import { previewBondPaymentReminders } from "@/lib/bondReminders";
import { getSettingsChanges } from "@/lib/settingsChanges";
import { getShareCaps } from "@/lib/shareCaps";
import {
  bakuToday,
  bondPaymentsDue,
  foldHolderName,
  nextBondPayments,
  recentPayments,
  recordableSeries,
} from "@/lib/bondPaymentsDue";
import { FUND_PRINCIPAL_NAME } from "@/lib/holdings";
import { displayNameOf, formatBakuDate, initialsOf } from "@/lib/user";
import { SettingsView } from "@/components/settings/SettingsView";
import type { ReminderStatus } from "@/components/settings/BondPaymentsCard";

// Tənzimləmələr — İsmayıl's settings, one page for the switches that used
// to be scattered: the theme and this device's push (the header had the
// first, the bell half of the second), the pay commission and the caps on
// who may own how much of the fund (both stored in fund_config, but with no
// page to change them), the bank's advertised rates (was a panel at the
// bottom of /bank) and the istiqraz coupon / nominal payments (was a form on
// /bonds), now with the list of what is due — and, last, the record the
// database keeps of every commission / cap / rate change.
// The gear in the header cluster opens it.
//
// Admin only, by the database's own test (is_fund_admin) — the same one
// every write behind these cards checks again for itself.

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Tənzimləmələr · İRF",
  robots: { index: false, follow: false },
};

export default async function SettingsPage() {
  const user = await requireFamilyUser("/settings");
  const supabase = await createSupabaseServerClient();
  if (!supabase) redirect("/portal");

  const reminderSecret = process.env.PAYMENT_REMINDER_SECRET;

  // One round trip for the gate and everything the cards show. The reads
  // run under İsmayıl's own session, so for anyone else row-level security
  // would hand back nothing — and the gate below sends them away first.
  const [isAdmin, quotes, terms, bondData, reminderProbe, devices, history, rates, caps] =
    await Promise.all([
      // An RPC failure reads as "not admin": the page fails closed.
      Promise.resolve(supabase.rpc("is_fund_admin")).then(
        (r) => r.data === true,
        () => false,
      ),
      // The same order as /market: take the Sheet's unit price first, so
      // the preview quotes the prices the bazar would quote right now.
      refreshUnitPriceFromSheet(supabase).then(() => getMarketQuotes()),
      getBankProductTerms(),
      getBondPaymentAdminData(supabase),
      reminderSecret
        ? previewBondPaymentReminders(supabase, reminderSecret)
        : Promise.resolve(null),
      Promise.resolve(
        supabase
          .from("push_subscriptions")
          .select("endpoint", { count: "exact", head: true })
          .eq("user_id", user.id),
      ).then(
        (r) => (r.error ? null : (r.count ?? 0)),
        () => null,
      ),
      // Admin-only by row-level security; "pending" until the table exists.
      getSettingsChanges(supabase),
      // The liquidity rule behind the rate tables (admin-read as well) and
      // the nightly snapshot it prices from.
      getRatePolicyState(supabase),
      // Admin-gated in the database; "pending" until the function exists.
      getShareCaps(supabase),
    ]);
  if (!isAdmin) redirect("/portal");

  const name = displayNameOf(user.user_metadata);
  // A book that did not load whole shows nothing rather than a list worked
  // out from part of it (a missing payments read would make every past
  // date look unpaid); the card says the load failed.
  const book = bondData.ok
    ? bondData
    : { series: [], settledTrades: [], payments: [] };
  const dueInput = {
    series: book.series,
    trades: book.settledTrades,
    payments: book.payments,
    today: bakuToday(),
  };

  // İsmayıl holds most of the bonds himself (as the bank's principal): tag
  // those rows, so "pay yourself 2,08 ₼" does not read like a debt to chase.
  const selfNames = [
    ...new Set(
      [name, FUND_PRINCIPAL_NAME]
        .filter((n): n is string => !!n)
        .map(foldHolderName),
    ),
  ];

  const reminder: ReminderStatus = !reminderProbe
    ? "unknown"
    : reminderProbe.missing
      ? "pending"
      : reminderProbe.error
        ? "unknown"
        : "active";

  return (
    <SettingsView
      dateLabel={formatBakuDate(new Date())}
      initials={name ? initialsOf(name) : null}
      deviceCount={devices}
      commission={quotes?.commission ?? null}
      unitPrice={quotes?.unitPrice ?? 0}
      shareCaps={caps}
      terms={terms}
      rates={rates}
      due={bondPaymentsDue(dueInput)}
      upcoming={nextBondPayments(dueInput)}
      series={recordableSeries(book.series, book.payments)}
      recent={recentPayments(book.series, book.payments)}
      selfNames={selfNames}
      reminder={reminder}
      bondsLoadFailed={!bondData.ok}
      historyStatus={history.status}
      history={history.changes}
    />
  );
}
