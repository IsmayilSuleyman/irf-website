"use server";

import { revalidatePath } from "next/cache";
import {
  createSupabaseServerClient,
  getSupabaseServerUser,
} from "@/lib/supabase/server";
import { isOwnerEmail } from "@/lib/fundSettings";
import { isNewsEditable } from "@/lib/fundNews";
import { TICKER_FIELD_MAX, parseTickers } from "@/lib/newsTickers";

// Fondumuz haqqında xəbərlər: İsmayıl posts, edits (for a week after
// publishing) and removes items. RLS (is_fund_admin) enforces the write
// gate; the owner-email check here just fails fast with a readable message.

/** The ticker field as stored: Yahoo-style symbols (SPY, BTC-USD, GC=F) and
 *  İRF, joined by commas. Too many are refused, not cut: half a symbol shows
 *  no price and says nothing about why. */
function cleanTicker(
  raw: string | null | undefined,
): { ticker: string | null } | { error: string } {
  const ticker = parseTickers(raw).join(",");
  return ticker.length > TICKER_FIELD_MAX
    ? {
        error: `Ticker sahəsinə vergüllə birlikdə ən çox ${TICKER_FIELD_MAX} simvol sığır.`,
      }
    : { ticker: ticker || null };
}

export async function postFundNews(input: {
  title: string;
  body: string;
  imageUrl?: string | null;
  ticker?: string | null;
}): Promise<{ ok: boolean; error?: string }> {
  const { user } = await getSupabaseServerUser();
  if (!user) return { ok: false, error: "Giriş tələb olunur." };
  if (!isOwnerEmail(user.email)) return { ok: false, error: "İcazə yoxdur." };

  const title = input.title.trim().slice(0, 200);
  const body = input.body.trim().slice(0, 8000);
  if (!title || !body) {
    return { ok: false, error: "Başlıq və mətn boş ola bilməz." };
  }
  const imageUrl = input.imageUrl?.trim() || null;
  const pinned = cleanTicker(input.ticker);
  if ("error" in pinned) return { ok: false, error: pinned.error };

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return { ok: false, error: "Supabase konfiqurasiya olunmayıb." };
  }
  const { error } = await supabase.from("fund_news").insert({
    title,
    body,
    image_url: imageUrl,
    ticker: pinned.ticker,
    created_by: user.id,
  });
  if (error) {
    console.error("[fund-news] insert failed:", error.message);
    return { ok: false, error: "Yadda saxlanılmadı." };
  }
  revalidatePath("/dashboard");
  return { ok: true };
}

/** Rewrites a post inside its edit window. `imageUrl`: undefined keeps the
 *  current picture, null removes it, a string replaces it. The date stays
 *  the publication date. */
export async function updateFundNews(
  id: string,
  input: {
    title: string;
    body: string;
    imageUrl?: string | null;
    ticker?: string | null;
  },
): Promise<{ ok: boolean; error?: string }> {
  const { user } = await getSupabaseServerUser();
  if (!user) return { ok: false, error: "Giriş tələb olunur." };
  if (!isOwnerEmail(user.email)) return { ok: false, error: "İcazə yoxdur." };

  const title = input.title.trim().slice(0, 200);
  const body = input.body.trim().slice(0, 8000);
  if (!title || !body) {
    return { ok: false, error: "Başlıq və mətn boş ola bilməz." };
  }
  const pinned = cleanTicker(input.ticker);
  if ("error" in pinned) return { ok: false, error: pinned.error };

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return { ok: false, error: "Supabase konfiqurasiya olunmayıb." };
  }
  const { data: row, error: readErr } = await supabase
    .from("fund_news")
    .select("created_at")
    .eq("id", id)
    .maybeSingle();
  if (readErr || !row) return { ok: false, error: "Xəbər tapılmadı." };
  if (!isNewsEditable(String(row.created_at))) {
    return {
      ok: false,
      error: "Dərcdən 7 gün keçib — xəbər artıq redaktə olunmur.",
    };
  }

  const patch: Record<string, string | null> = {
    title,
    body,
    ticker: pinned.ticker,
  };
  if (input.imageUrl !== undefined) {
    patch.image_url = input.imageUrl?.trim() || null;
  }
  const { error } = await supabase
    .from("fund_news")
    .update(patch)
    .eq("id", id);
  if (error) {
    console.error("[fund-news] update failed:", error.message);
    return { ok: false, error: "Yadda saxlanılmadı." };
  }
  revalidatePath("/dashboard");
  return { ok: true };
}

export async function deleteFundNews(
  id: string,
): Promise<{ ok: boolean; error?: string }> {
  const { user } = await getSupabaseServerUser();
  if (!user) return { ok: false, error: "Giriş tələb olunur." };
  if (!isOwnerEmail(user.email)) return { ok: false, error: "İcazə yoxdur." };

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return { ok: false, error: "Supabase konfiqurasiya olunmayıb." };
  }
  const { error } = await supabase.from("fund_news").delete().eq("id", id);
  if (error) {
    console.error("[fund-news] delete failed:", error.message);
    return { ok: false, error: "Silinmədi." };
  }
  revalidatePath("/dashboard");
  return { ok: true };
}
