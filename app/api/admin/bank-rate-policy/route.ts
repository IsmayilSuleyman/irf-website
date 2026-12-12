import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { getAuthedContext, rpcErrorResponse } from "@/lib/api";
import { policyFromBody, policyToPayload, validatePolicy } from "@/lib/bankRates";

export const runtime = "nodejs";

// Tənzimləmələr → Faiz dərəcələri: save the rule that lets the advertised
// deposit and credit tables follow the bank's liquidity (automatic mode
// on/off, the bounds, the liquidity range, the step and the term ladders).
//
// The database is the gatekeeper and the calculator: the RPC is
// is_fund_admin-gated, validates the same rules again, records the change
// and — in automatic mode — prices both tables at once from the latest
// nightly snapshot. Nothing here computes a rate.
export async function POST(req: Request) {
  const ctx = await getAuthedContext();
  if (ctx instanceof NextResponse) return ctx;

  const body = (await req.json().catch(() => null)) as { policy?: unknown } | null;
  const policy = policyFromBody(body?.policy);
  if (!policy) {
    return NextResponse.json({ error: "Yanlış sorğu." }, { status: 400 });
  }
  const problem = validatePolicy(policy);
  if (problem) {
    return NextResponse.json({ error: problem }, { status: 400 });
  }

  const { data, error } = await ctx.supabase.rpc("admin_set_bank_rate_policy", {
    p_policy: policyToPayload(policy),
  });
  if (error) {
    // PGRST202: the function is not in this database yet.
    if (error.code === "PGRST202") {
      return NextResponse.json(
        { error: "Avtomatik dərəcələr hələ qoşulmayıb — baza yenilənməlidir." },
        { status: 503 },
      );
    }
    return rpcErrorResponse(error);
  }

  // The calculators read the tables through unstable_cache.
  revalidateTag("bank-terms");

  return NextResponse.json({ ok: true, result: data });
}
