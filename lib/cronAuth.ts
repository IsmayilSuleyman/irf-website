import { NextResponse } from "next/server";

// The bearer guard of the routes the Vercel cron calls (vercel.json):
// /api/record-price, /api/payment-reminders, and /api/momentum-week for a
// manual run. Vercel sends "Authorization: Bearer <CRON_SECRET>" with every
// cron invocation when the project has that environment variable.
//
// FAILS CLOSED. The routes used to skip the check when CRON_SECRET was not
// set, so losing the variable (a new Vercel project, a mistyped name) would
// have opened them to anyone. Now an unset secret authorizes nobody: the
// crons answer 401 and stop working until the variable is back, which is
// the visible, harmless way to fail.

/** True only when a secret is configured AND the request carries it. */
export function isCronAuthorized(
  req: Request,
  secret: string | undefined = process.env.CRON_SECRET,
): boolean {
  if (!secret) return false;
  return req.headers.get("authorization") === `Bearer ${secret}`;
}

/**
 * The 401 to return, or null when the request may proceed. The body never
 * says why (a missing variable looks the same from outside as a wrong
 * bearer); the server log does.
 */
export function rejectUnlessCron(req: Request): NextResponse | null {
  if (isCronAuthorized(req)) return null;
  if (!process.env.CRON_SECRET) {
    console.error(
      `[cron] CRON_SECRET is not set, refusing ${new URL(req.url).pathname}`,
    );
  }
  return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
}
