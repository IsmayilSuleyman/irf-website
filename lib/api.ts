import { NextResponse } from "next/server";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type AuthedContext = { supabase: SupabaseClient; user: User };

/** Returns an authenticated Supabase client + user, or a NextResponse to return. */
export async function getAuthedContext(): Promise<AuthedContext | NextResponse> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Supabase environment variables are not configured." },
      { status: 503 },
    );
  }
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return { supabase, user };
}

/**
 * getAuthedContext plus the admin gate: 403 unless is_fund_admin() (the
 * admin_users table) says yes. For admin routes that do anything before
 * their admin-gated RPC — read the Sheet, look a name up — so a signed-in
 * non-admin learns nothing from how the route answers. Fails closed: an
 * RPC error is a no. The RPCs keep their own check; this is the earlier one.
 */
export async function getAdminContext(): Promise<AuthedContext | NextResponse> {
  const ctx = await getAuthedContext();
  if (ctx instanceof NextResponse) return ctx;
  const { data, error } = await ctx.supabase.rpc("is_fund_admin");
  if (error || data !== true) {
    return NextResponse.json({ error: "İcazə yoxdur." }, { status: 403 });
  }
  return ctx;
}

/** Maps a Postgres/PostgREST error to an HTTP response (42501 = not authorized). */
export function rpcErrorResponse(error: { message: string; code?: string }) {
  const status = error.code === "42501" ? 403 : 400;
  return NextResponse.json({ error: error.message }, { status });
}
