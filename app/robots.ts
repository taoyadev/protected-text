import type { MetadataRoute } from 'next';
import { siteUrl } from '@/lib/i18n';

export default function robots(): MetadataRoute.Robots {
  return {
    // Note pages are kept out of search engines with noindex (meta tag +
    // X-Robots-Tag), not with Disallow: a disallowed URL is never fetched, so
    // the crawler would never see the noindex.
    rules: [{ userAgent: '*', allow: '/', disallow: '/api/' }],
    sitemap: `${siteUrl}/sitemap.xml`,
    host: siteUrl,
  };
}
