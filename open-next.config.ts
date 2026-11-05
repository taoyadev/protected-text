import { defineCloudflareConfig } from '@opennextjs/cloudflare';

// No incremental cache / queue / tag cache is configured: every page is either
// static assets or rendered on demand, so the generated worker only needs a
// fetch handler. Keep this empty unless caching is added (then the custom
// worker in src/worker.js must re-export the matching Durable Objects).
export default defineCloudflareConfig();
