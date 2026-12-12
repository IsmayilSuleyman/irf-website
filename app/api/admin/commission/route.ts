import { NextResponse } from "next/server";
import { getAuthedContext, rpcErrorResponse } from "@/lib/api";
import { commissionFromPct, parseCommissionPct } from "@/lib/priceMath";

export const runtime = "nodejs";

// İsmayıl's commission setting (Tənzimləmələr → Komissiya): the one
// percentage the fund adds when it sells a pay and takes off when it buys
// one back. Stored in fund_config.commission, which market_status and
// place_order price every order from — so a change is live on the next
// order, and trades already matched keep the price they were matched at.
//
// The write goes through sync_fund_state: it is is_fund_admin-gated and
// touches only the keys it is handed (every column is coalesce(new, old),
// and opening balances only move when their key is present), so a payload
// of just { commission } changes the commission and nothing else.
export async function POST(req: Request) {
  const ctx = await getAuthedContext();
  if (ctx instanceof NextResponse) return ctx;

  const body = (await req.json().catch(() => null)) as {
    commissionPct?: unknown;
  } | null;
  const raw =
    typeof body?.commissionPct === "string"
      ? body.commissionPct
      : typeof body?.commissionPct === "number"
        ? String(body.commissionPct)
        : "";

  const parsed = parseCommissionPct(raw);
  if ("error" in parsed) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  const commission = commissionFromPct(parsed.pct);
  const { error } = await ctx.supabase.rpc("sync_fund_state", {
    p_payload: { commission },
  });
  if (error) return rpcErrorResponse(error);

  return NextResponse.json({ ok: true, commission, commissionPct: parsed.pct });
}
