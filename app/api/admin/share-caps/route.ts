import { NextResponse } from "next/server";
import { getAuthedContext, rpcErrorResponse } from "@/lib/api";
import { parseShareCaps, shareCapsPayload } from "@/lib/shareCaps";

export const runtime = "nodejs";

// Tənzimləmələr → Pay limitləri: how much of the fund everyone except
// İsmayıl may own together, and the external members' slice of it. Stored
// in fund_config; place_order reads both on every order, so a change is
// live on the next one and nobody's existing shares move.
//
// The database is the gatekeeper: admin_set_share_caps is
// is_fund_admin-gated, checks the range again, refuses a cap that a sale of
// İsmayıl's already under way would break, and a trigger records the change.
export async function POST(req: Request) {
  const ctx = await getAuthedContext();
  if (ctx instanceof NextResponse) return ctx;

  const body = (await req.json().catch(() => null)) as {
    othersPct?: unknown;
    externalPct?: unknown;
  } | null;
  const text = (v: unknown) =>
    typeof v === "string" || typeof v === "number" ? String(v) : "";

  const caps = parseShareCaps(text(body?.othersPct), text(body?.externalPct));
  if ("error" in caps) {
    return NextResponse.json({ error: caps.error }, { status: 400 });
  }

  const { error } = await ctx.supabase.rpc(
    "admin_set_share_caps",
    shareCapsPayload(caps),
  );
  if (error) {
    // PGRST202: the function is not in this database yet.
    if (error.code === "PGRST202") {
      return NextResponse.json(
        { error: "Pay limitləri hələ qoşulmayıb — baza yenilənməlidir." },
        { status: 503 },
      );
    }
    return rpcErrorResponse(error);
  }

  return NextResponse.json({ ok: true, ...caps });
}
