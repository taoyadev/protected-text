import type { MetadataRoute } from 'next';
import { locales, localePath, siteUrl } from '@/lib/i18n';

// Indexable pages only. Note pages (/<slug>) are deliberately absent: they are
// noindex, and listing them would publish the slugs.
const INDEXABLE_PATHS = ['/', '/pro'] as const;

export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date();

  return INDEXABLE_PATHS.flatMap((path) =>
    locales.map((locale) => ({
      url: `${siteUrl}${localePath(locale, path)}`,
      lastModified,
      changeFrequency: 'monthly' as const,
      priority: path === '/' ? 1 : 0.8,
      alternates: {
        languages: Object.fromEntries(
          locales.map((lang) => [lang, `${siteUrl}${localePath(lang, path)}`]),
        ),
      },
    })),
  );
}
