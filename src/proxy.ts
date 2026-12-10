import { NextResponse, type NextRequest } from "next/server";
import { isPlatformHost } from "@/lib/brand-host";

/**
 * Optimistic auth gate. Proxy only checks that a session cookie exists, so signed-out
 * visitors are redirected before any rendering work. It is NOT the security boundary: every
 * layout, page, server action and route handler validates the session against the database
 * and checks permissions itself.
 *
 * On a white-label reseller's domain (docs/26-white-label.md) only the customer app is served:
 * our marketing site and the staff admin redirect to the reseller's login / dashboard.
 */
const SESSION_COOKIES = ["__Host-sf_session", "sf_session"];

/** Paths a reseller's domain serves: sign-in flows, the dashboard and what they need. */
const WHITE_LABEL_PATHS = [
  "/login",
  "/register",
  "/forgot-password",
  "/reset-password",
  "/verify-email",
  "/invite",
  "/onboarding",
  "/dashboard",
  "/brand-logo",
  // Shared live campaign reports (no sign-in).
  "/live",
];

function servedOnWhiteLabel(pathname: string): boolean {
  return WHITE_LABEL_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const hasSession = SESSION_COOKIES.some((name) => request.cookies.has(name));
  const whiteLabelOn = (process.env.LARAVEL_FEATURES ?? "").split(",").map((s) => s.trim()).includes("whiteLabel");

  if (whiteLabelOn && !isPlatformHost(request.headers.get("x-forwarded-host") ?? request.headers.get("host")) && !servedOnWhiteLabel(pathname)) {
    const url = request.nextUrl.clone();
    url.pathname = hasSession ? "/dashboard" : "/login";
    url.search = "";
    return NextResponse.redirect(url);
  }

  const gated = pathname.startsWith("/dashboard") || pathname.startsWith("/admin") || pathname === "/onboarding";
  if (gated && !hasSession) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = `?next=${encodeURIComponent(pathname + request.nextUrl.search)}`;
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  // Everything except Next internals, API routes and files with an extension (icons, images, robots.txt…).
  matcher: ["/((?!api/|_next/|.*\\.[a-zA-Z0-9]+$).*)"],
};
