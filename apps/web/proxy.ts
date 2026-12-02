import { NextRequest, NextResponse } from "next/server";

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

/**
 * Pages that are fully public — no session required.
 * Authenticated users visiting / are redirected to /dashboard.
 */
const PUBLIC_EXACT_PAGES = ["/"];
const PUBLIC_PAGE_PREFIXES = ["/login", "/sign-up", "/verify-token"];

/**
 * Cookie names set by the backend server for authentication.
 * Mirrors what the server writes — update here if they change.
 */
const ACCESS_TOKEN_COOKIE = "accessToken";
const REFRESH_TOKEN_COOKIE = "refreshToken";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

export function isPublicPage(pathname: string): boolean {
    if (PUBLIC_EXACT_PAGES.includes(pathname)) {
        return true;
    }
    return PUBLIC_PAGE_PREFIXES.some(
        (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
    );
}

function hasSession(request: NextRequest): boolean {
    return Boolean(
        request.cookies.get(ACCESS_TOKEN_COOKIE)?.value ||
        request.cookies.get(REFRESH_TOKEN_COOKIE)?.value,
    );
}

// ---------------------------------------------------------------------------
// Next.js Proxy — Page Route Session Guard
// ---------------------------------------------------------------------------

/**
 * Enforces session-based access control on page navigation:
 * • Unauthenticated user → protected page  →  redirect /
 * • Authenticated user   → /               →  redirect /dashboard
 *
 * This is an optimistic check based on cookie presence — the backend remains
 * the authoritative verifier. Expired tokens are handled by the refresh/logout
 * flow in interceptor.ts on the first API call.
 */
export function proxy(request: NextRequest): NextResponse {
    const { pathname } = request.nextUrl;

    const authenticated = hasSession(request);

    // Unauthenticated user trying to access a protected page
    if (!isPublicPage(pathname) && !authenticated) {
        const url = request.nextUrl.clone();
        url.pathname = "/";
        url.search = "";
        return NextResponse.redirect(url);
    }

    // Authenticated user landing on / (landing page)
    if (pathname === "/" && authenticated) {
        const url = request.nextUrl.clone();
        url.pathname = "/dashboard";
        url.search = "";
        return NextResponse.redirect(url);
    }

    return NextResponse.next();
}

// ---------------------------------------------------------------------------
// Matcher — run on page routes; skip Next.js internals & static assets
// ---------------------------------------------------------------------------

export const config = {
    matcher: [
        "/((?!_next/static|_next/image|favicon.ico).*)",
    ],
};
