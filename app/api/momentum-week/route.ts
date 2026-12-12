import { NextResponse } from "next/server";
import { rejectUnlessCron } from "@/lib/cronAuth";
import { runMomentumWeekSnapshot } from "@/lib/momentumSnapshot";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Manually (or externally) trigger this week's momentum snapshot. The normal
 * path is the Baku-Monday branch of the daily /api/record-price cron — both
 * Vercel cron slots are taken, so this route exists for backfilling a missed
 * Monday and for ?dryRun=1 inspection without waiting for the schedule.
 * Same Bearer guard as the other cron routes (401 too when CRON_SECRET is
 * unset); the RPC's shared secret is the real write authority.
 */
export async function GET(req: Request) {
  const denied = rejectUnlessCron(req);
  if (denied) return denied;

  const dryRun = new URL(req.url).searchParams.get("dryRun") === "1";
  try {
    const result = await runMomentumWeekSnapshot({ dryRun });
    return NextResponse.json(result, { status: result.ok ? 200 : 500 });
  } catch (err) {
    return NextResponse.json({ ok: false, reason: String(err) }, { status: 500 });
  }
}
