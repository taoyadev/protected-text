import type { Metadata, Viewport } from 'next';
import { headers } from 'next/headers';
import localFont from 'next/font/local';
import { Providers } from '@/components/shared/providers';
import { defaultLocale, isValidLocale } from '@/lib/i18n';
import './globals.css';
import { Toaster } from 'sonner';

// Fonts are vendored (see app/fonts/NOTICE.md) instead of pulled with
// next/font/google: the build host has no outbound access to Google Fonts, and
// a self-contained build does not depend on a third party being reachable.
// next/font/google would self-host these same files in the output anyway.
const inter = localFont({
  src: './fonts/inter-latin-variable.woff2',
  variable: '--font-inter',
  weight: '100 900',
  display: 'swap',
});
const jetbrains = localFont({
  src: './fonts/jetbrains-mono-latin-variable.woff2',
  variable: '--font-jetbrains',
  weight: '100 800',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Protected Text – Encrypted Notes That Actually Work',
  description:
    'Free encrypted notepad. Your password never leaves your device. No ads, no tracking, no BS. Just works.',
  metadataBase: new URL('https://protected-text.com'),
  icons: {
    icon: [
      { url: '/favicon.svg', type: 'image/svg+xml', sizes: 'any' },
      { url: '/favicon.ico' },
    ],
    apple: '/apple-touch-icon.png',
  },
  manifest: '/manifest.json',
  openGraph: {
    title: 'Protected Text',
    description: 'Encrypted notes. Nobody can read them. Not even us.',
    url: 'https://protected-text.com',
    siteName: 'Protected Text',
    images: [{ url: '/og.png', width: 1200, height: 630 }],
  },
  twitter: {
    card: 'summary_large_image',
    creator: '@protectedtext',
    site: '@protectedtext',
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#0f172a' },
  ],
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // middleware sets x-locale to the locale it routed the request to, which is
  // the only place the root layout can learn it (params belong to [locale]).
  const requestHeaders = await headers();
  const headerLocale = requestHeaders.get('x-locale') ?? '';
  const lang = isValidLocale(headerLocale) ? headerLocale : defaultLocale;

  return (
    <html
      lang={lang}
      className={`${inter.variable} ${jetbrains.variable}`}
      suppressHydrationWarning
    >
      <body className="min-h-screen">
        <Providers>
          {children}
          <Toaster richColors position="top-center" />
        </Providers>
      </body>
    </html>
  );
}
