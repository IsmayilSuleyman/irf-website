import { NextResponse } from "next/server";
import { getAuthedContext } from "@/lib/api";
import { getGoldLiveQuote } from "@/lib/goldLiveServer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// The Qızılım card's once-a-second poll: just GLDM's current price. The
// anchor and our base offer arrive with the page, so the client does the
// rest. ok:false means "keep what you have", never "snap back".
export async function GET() {
  const ctx = await getAuthedContext();
  if (ctx instanceof NextResponse) return ctx;

  const q = await getGoldLiveQuote();
  return NextResponse.json(
    {
      ok: q != null,
      priceUsd: q?.priceUsd ?? null,
      mode: q?.mode ?? null,
      t: Date.now(),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
