import { NextResponse, type NextRequest } from "next/server";
import { isNewsletterHost, newsletterOrigin } from "~/lib/newsletter-host";
import {
  NEWSLETTER_ORIGIN,
  NEWSLETTER_PREFIX,
  newsletterExactRoutes,
  newsletterInternalPathname,
  newsletterRouteRoots,
} from "~/lib/newsletter-routing.js";

const MAIN_ORIGIN = "https://www.awesomeintune.com";
const sharedAssets =
  /^\/(?:favicon[^/]*|apple-touch-icon\.png|awesome-a-512\.png|site\.webmanifest|ugur-labs-logo(?:-dark)?\.svg)$/;
const staticFile =
  /\.(?:png|jpg|jpeg|webp|svg|ico|gif|txt|xml|webmanifest|json|mp4|webm)$/;
const subscriptionPages = new Set(
  ["/confirm", "/unsubscribe"].flatMap((pathname) => [
    pathname,
    newsletterInternalPathname(pathname),
  ]),
);

function redirect(pathname: string, search: string, origin: string) {
  const url = new URL(origin);
  url.pathname = pathname;
  url.search = search;
  return NextResponse.redirect(url, 308);
}

/**
 * Sets a per-request Content-Security-Policy with a nonce so inline scripts do
 * not need 'unsafe-inline'. The nonce is forwarded as x-nonce so server
 * components can apply it to their own inline scripts. The same policy is set
 * on the response header for the browser.
 */
export function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const newsletter = isNewsletterHost(request.headers.get("host") ?? "");
  if (
    pathname === NEWSLETTER_PREFIX ||
    pathname.startsWith(`${NEWSLETTER_PREFIX}/`)
  ) {
    const origin = newsletter ? newsletterOrigin(request) : NEWSLETTER_ORIGIN;
    return redirect(
      pathname.slice(NEWSLETTER_PREFIX.length) || "/",
      search,
      origin,
    );
  }

  if (newsletter && sharedAssets.test(pathname)) return NextResponse.next();
  if (
    newsletter &&
    !newsletterExactRoutes.includes(pathname) &&
    !newsletterRouteRoots.some(
      (root) => pathname === root || pathname.startsWith(`${root}/`),
    )
  ) {
    return redirect(pathname, search, MAIN_ORIGIN);
  }

  if (!newsletter) {
    if (staticFile.test(pathname)) return NextResponse.next();
    if (pathname === "/tools" || pathname === "/tools/pppc-builder-for-macos") {
      const url = request.nextUrl.clone();
      url.pathname = pathname === "/tools" ? "/" : "/tools/macpppc";
      return NextResponse.redirect(url, 308);
    }
  }

  const nonce = btoa(crypto.randomUUID());
  const isDev = process.env.NODE_ENV === "development";

  const csp = [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    // React dev mode and Turbopack use eval; production never does.
    `script-src 'self' 'nonce-${nonce}'${isDev ? " 'unsafe-eval'" : ""} https://plausible.io https://challenges.cloudflare.com`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    "connect-src 'self' https://plausible.io https://challenges.cloudflare.com https://*.supabase.co https://changelog.ugurlabs.com https://api.github.com",
    "frame-src https://challenges.cloudflare.com",
    "worker-src 'self' blob:",
    "upgrade-insecure-requests",
  ].join("; ");

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("content-security-policy", csp);

  requestHeaders.delete("x-newsletter-page");
  if (newsletter) requestHeaders.set("x-newsletter-page", "1");
  const internalPathname = newsletter
    ? newsletterInternalPathname(pathname)
    : pathname;
  requestHeaders.delete("x-subscription-page");
  if (subscriptionPages.has(internalPathname)) {
    requestHeaders.set("x-subscription-page", "1");
  }
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("content-security-policy", csp);
  return response;
}

export const config = {
  matcher: ["/((?!api(?:/|$)|_next(?:/|$)).*)"],
};
