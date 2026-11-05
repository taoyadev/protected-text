/**
 * Next.js config for the Cloudflare Worker deployment (@opennextjs/cloudflare).
 *
 * Security headers are NOT set here: `headers()` only covers responses rendered
 * by Next, not static assets served from the Workers assets binding. The worker
 * entry (src/worker.js) is the single place that sets them, so every response
 * carries the same policy. CSP `frame-ancestors` also only works as a real HTTP
 * header, never in a <meta> tag.
 */
const nextConfig = {
  reactStrictMode: true,
};

export default nextConfig;
