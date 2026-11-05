import { NextRequest, NextResponse } from 'next/server';
import { isValidLocale } from './lib/i18n';

const LOCALE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365; // 1 year

/**
 * Locale routing.
 *
 * English is canonical without a prefix (/, /pro, /<slug>): those paths are
 * rewritten to the /en tree without changing the URL, and /en… is redirected
 * to the unprefixed URL so every page has exactly one indexable address.
 * Other locales keep their prefix (/zh, /zh/<slug>, …).
 *
 * The matched locale is passed to the app as the `x-locale` request header so
 * the root layout can set <html lang> for the page it is about to render.
 */
export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Skip API routes (served by the Worker, not Next), Next internals and files.
  if (
    pathname.startsWith('/api') ||
    pathname.startsWith('/_next') ||
    pathname.includes('/icon') ||
    pathname.includes('/manifest') ||
    pathname.includes('/robots') ||
    pathname.includes('/sitemap') ||
    /\.(ico|png|jpg|jpeg|gif|svg|webp|woff|woff2|ttf|eot|txt|xml|webmanifest)$/i.test(
      pathname,
    )
  ) {
    return NextResponse.next();
  }

  const firstSegment = pathname.split('/')[1] ?? '';

  // /en, /en/pro, /en/my-note -> /, /pro, /my-note (301, one canonical URL)
  if (firstSegment === 'en') {
    const url = request.nextUrl.clone();
    url.pathname = pathname.slice('/en'.length) || '/';
    return NextResponse.redirect(url, 301);
  }

  // Non-English locales keep their prefix.
  if (isValidLocale(firstSegment)) {
    const response = next(request, firstSegment);
    response.cookies.set('NEXT_LOCALE', firstSegment, {
      maxAge: LOCALE_COOKIE_MAX_AGE,
      path: '/',
    });
    return response;
  }

  // Everything else is English: render the /en tree, keep the URL unprefixed.
  const url = request.nextUrl.clone();
  url.pathname = `/en${pathname === '/' ? '' : pathname}`;
  const response = rewrite(request, url, 'en');
  response.cookies.set('NEXT_LOCALE', 'en', {
    maxAge: LOCALE_COOKIE_MAX_AGE,
    path: '/',
  });
  return response;
}

function localeHeaders(request: NextRequest, locale: string) {
  const headers = new Headers(request.headers);
  headers.set('x-locale', locale);
  return headers;
}

function next(request: NextRequest, locale: string) {
  return NextResponse.next({
    request: { headers: localeHeaders(request, locale) },
  });
}

function rewrite(request: NextRequest, url: URL, locale: string) {
  return NextResponse.rewrite(url, {
    request: { headers: localeHeaders(request, locale) },
  });
}

export const config = {
  matcher: [
    /*
     * Match all request paths except:
     * - api (served by the Worker's D1 handlers)
     * - _next/static, _next/image
     * - favicon.ico, sitemap.xml, robots.txt
     */
    '/((?!api|_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt).*)',
  ],
};
