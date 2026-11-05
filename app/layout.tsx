import type { Metadata, Viewport } from 'next';
import { headers } from 'next/headers';
import { Inter, JetBrains_Mono } from 'next/font/google';
import { Providers } from '@/components/shared/providers';
import { defaultLocale, isValidLocale } from '@/lib/i18n';
import './globals.css';
import { Toaster } from 'sonner';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter' });
const jetbrains = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-jetbrains',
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
