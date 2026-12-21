import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { resolveRouteGuardRedirect } from "@/lib/auth/route-guard";
import type { UserRole } from "@/lib/supabase/types";
import { supabaseCookieOptions } from "@/lib/supabase/cookie-options";
import { verifyIdleCookieValue, isIdleExpired, idleActivityCookie, IDLE_ACTIVITY_COOKIE } from "@/lib/auth/idle-session";

// SH-17 server-side enforcement (2026-12-21 audit, item 1): a plain
// timestamp cookie alone is useless -- anything that can send a cookie
// can keep rewriting it to "just now" and hold a session open forever.
// Signed with IDLE_COOKIE_SECRET (see docs/DEPLOYMENT.md, section 8) so
// only this server can produce a value `verifyIdleCookieValue` accepts.
// Set the moment a session starts (lib/auth/actions.ts's signIn(),
// app/auth/confirm/route.ts), not lazily here -- see
// lib/auth/idle-session.ts's own comment on IDLE_ACTIVITY_COOKIE for why.

/**
 * Next.js 16 renamed `middleware` to `proxy`. Runs on every request
 * (nodejs runtime only): refreshes the Supabase session cookie and
 * enforces sign-in + role-based route access (spec section 6, layer 2 of
 * 3 -- the menu hides it, this blocks the URL directly, RLS blocks the data),
 * plus the server-side idle timeout (SH-17).
 */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookieOptions: supabaseCookieOptions(),
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          for (const { name, value } of cookiesToSet) {
            request.cookies.set(name, value);
          }
          response = NextResponse.next({ request });
          for (const { name, value, options } of cookiesToSet) {
            response.cookies.set(name, value, options);
          }
        },
      },
    },
  );

  const { data: auth } = await supabase.auth.getUser();
  const pathname = request.nextUrl.pathname;

  let role: UserRole | undefined;
  let mustChangePassword: boolean | undefined;
  let idleExpired = false;
  const idleSecret = process.env.IDLE_COOKIE_SECRET;

  if (auth.user) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("role, must_change_password")
      .eq("id", auth.user.id)
      .single();
    role = profile?.role;
    mustChangePassword = profile?.must_change_password;

    if (!idleSecret) {
      // Fail closed: with no secret, no cookie this request could present
      // is verifiable, so every session is treated as idle-expired
      // rather than the check being silently skipped. See
      // docs/DEPLOYMENT.md, section 8 -- this must be set before deploy.
      idleExpired = true;
    } else {
      const { data: settingRow } = await supabase
        .from("settings")
        .select("value")
        .eq("key", "session.idle_timeout_minutes")
        .maybeSingle();
      const idleTimeoutMinutes = typeof settingRow?.value === "number" ? settingRow.value : 15;
      const lastActivity = verifyIdleCookieValue(request.cookies.get(IDLE_ACTIVITY_COOKIE)?.value, idleSecret);
      idleExpired = isIdleExpired(lastActivity, Date.now(), idleTimeoutMinutes);
    }
  }

  const redirectTo = resolveRouteGuardRedirect({
    pathname,
    authenticated: Boolean(auth.user),
    role,
    mustChangePassword,
    idleExpired,
  });

  if (redirectTo) {
    if (idleExpired) {
      // Reassigns `response` (via the setAll callback above) to one that
      // clears the real Supabase session cookies too -- not just our own
      // last_activity cookie.
      await supabase.auth.signOut();
    }
    const url = request.nextUrl.clone();
    const [redirectPathname, redirectSearch] = redirectTo.split("?");
    url.pathname = redirectPathname;
    url.search = redirectSearch ? `?${redirectSearch}` : "";
    // NextResponse.redirect() builds an unrelated response object -- any
    // cookies already queued on `response` (a token refresh above, or
    // the signOut() just above) would otherwise be silently dropped.
    const redirectResponse = NextResponse.redirect(url);
    for (const cookie of response.cookies.getAll()) {
      redirectResponse.cookies.set(cookie);
    }
    return redirectResponse;
  }

  if (auth.user && idleSecret && !idleExpired) {
    const idle = idleActivityCookie(idleSecret);
    response.cookies.set(idle.name, idle.value, idle.options);
  }

  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|webp)$).*)"],
};
