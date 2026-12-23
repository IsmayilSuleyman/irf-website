import { NextResponse } from "next/server";
import { rejectUnlessCron } from "@/lib/cronAuth";
import { createClient } from "@supabase/supabase-js";
import { getFundData } from "@/lib/sheets";
import {
  runMomentumWeekSnapshot,
  type SnapshotRunResult,
} from "@/lib/momentumSnapshot";

export const runtime = "nodejs";

// Reads the price through getFundData, which finds the row by its label
// ("1 payın qiyməti") like every page does. A fixed cell address here once
// recorded the unit count as the price after a row was added above it.
async function getCurrentUnitPrice(): Promise<number> {
  const { unitPrice } = await getFundData();
  if (!(unitPrice > 0)) throw new Error("unit price unavailable in the sheet");
  return unitPrice;
}

export async function GET(req: Request) {
  // Protect the endpoint with CRON_SECRET; 401 too when it is unset.
  const denied = rejectUnlessCron(req);
  if (denied) return denied;

  try {
    const price = await getCurrentUnitPrice();
    const now = new Date();

    // Date string for uniqueness constraint e.g. "2026-04-11"
    const recorded_at = new Date().toLocaleDateString("en-CA", {
      timeZone: "Asia/Baku",
    });

    // Human label e.g. "11 Apr 26"
    const label = now.toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "2-digit",
      timeZone: "Asia/Baku",
    });

    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    );

    // price_history is read-only to anon and authenticated
    // (20261127130000_lock_price_history_writes.sql). The one write path is
    // the record_price_cron RPC, authorized by the shared cron secret, the
    // same PAYMENT_REMINDER_SECRET the momentum snapshot below already uses.
    // The RPC stamps recorded_at with the Baku date itself.
    const { data: recorded, error: rpcError } = await supabase.rpc(
      "record_price_cron",
      {
        p_price: price,
        p_label: label,
        p_secret: process.env.PAYMENT_REMINDER_SECRET ?? null,
      },
    );

    let error = rpcError;
    if (rpcError?.code === "PGRST202") {
      // The RPC is missing because the migration isn't applied yet, and the
      // old allow_all policy is still live. Keep the nightly row landing the
      // old way. Remove this branch once the migration is in prod.
      console.warn("[record-price] record_price_cron missing, using legacy upsert");
      ({ error } = await supabase
        .from("price_history")
        .upsert({ label, price, recorded_at }, { onConflict: "recorded_at" }));
    }

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    const recordedDay =
      (recorded as { recorded_at?: string } | null)?.recorded_at ?? recorded_at;

    // Piggybacked weekly momentum snapshot: this cron fires daily at 21:30
    // UTC = 01:30 Baku — after the US close in BOTH winter (21:00 UTC) and
    // summer (20:00 UTC), so every row holds the settled close, and still
    // early in the Baku day so the row labeled D keeps meaning "the close
    // before session D" for the day-change reference. The run whose Baku
    // date is a Monday is the start of the Baku week — US markets have been
    // closed since Friday, making the sample a deterministic Friday close
    // instead of "whenever the admin first opened the dashboard". Both
    // Vercel cron slots are taken, hence the ride-along. Its failure never
    // fails the price record.
    let momentumWeek: SnapshotRunResult | null = null;
    const bakuWeekday = now.toLocaleDateString("en-US", {
      weekday: "short",
      timeZone: "Asia/Baku",
    });
    if (bakuWeekday === "Mon") {
      momentumWeek = await runMomentumWeekSnapshot().catch((err) => ({
        ok: false,
        reason: String(err),
      }));
    }

    return NextResponse.json({
      success: true,
      price,
      label,
      recorded_at: recordedDay,
      ...(momentumWeek ? { momentumWeek } : {}),
    });
  } catch (err) {
    return NextResponse.json(
      { error: String(err) },
      { status: 500 },
    );
  }
}
