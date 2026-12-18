import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { resolveRouteGuardRedirect } from "@/lib/auth/route-guard";
import type { UserRole } from "@/lib/supabase/types";
import { supabaseCookieOptions } from "@/lib/supabase/cookie-options";

/**
 * Next.js 16 renamed `middleware` to `proxy`. Runs on every request
 * (nodejs runtime only): refreshes the Supabase session cookie and
 * enforces sign-in + role-based route access (spec section 6, layer 2 of
 * 3 -- the menu hides it, this blocks the URL directly, RLS blocks the data).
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

  if (auth.user) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("role, must_change_password")
      .eq("id", auth.user.id)
      .single();
    role = profile?.role;
    mustChangePassword = profile?.must_change_password;
  }

  const redirectTo = resolveRouteGuardRedirect({
    pathname,
    authenticated: Boolean(auth.user),
    role,
    mustChangePassword,
  });

  if (redirectTo) {
    const url = request.nextUrl.clone();
    const [redirectPathname, redirectSearch] = redirectTo.split("?");
    url.pathname = redirectPathname;
    url.search = redirectSearch ? `?${redirectSearch}` : "";
    return NextResponse.redirect(url);
  }

  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|webp)$).*)"],
};
