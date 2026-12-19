import { NextResponse, type NextRequest } from "next/server";

/**
 * Optimistic route protection: send visitors with no session cookies to the
 * sign-in page before any app code loads. It only checks presence; the API
 * validates every request, and the client gate handles revoked sessions.
 *
 * dm_refresh is scoped to /api/v1/auth and is invisible here, so the readable
 * CSRF cookie (same lifetime as the refresh token, path /) stands in for it.
 */
const SESSION_HINT_COOKIES = ["dm_access", "dm_csrf"] as const;

export function proxy(request: NextRequest) {
  const hasSession = SESSION_HINT_COOKIES.some((name) => request.cookies.has(name));
  if (hasSession) return NextResponse.next();

  const login = new URL("/login", request.url);
  const { pathname, search } = request.nextUrl;
  login.searchParams.set("next", `${pathname}${search}`);
  return NextResponse.redirect(login);
}

export const config = {
  matcher: [
    "/overview/:path*",
    "/projects/:path*",
    "/datasets/:path*",
    "/analyses/:path*",
    "/agents/:path*",
    "/models/:path*",
    "/reports/:path*",
    "/history/:path*",
    "/settings/:path*",
  ],
};
