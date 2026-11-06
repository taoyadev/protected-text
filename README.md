# Protected Text

A Next.js interface and encrypted-note API served by one Cloudflare Worker,
with ciphertext stored in D1. Passwords and note plaintext stay in the browser.

- Open a note by its URL, create it with a password, and save encrypted content.
- Keep the last 10 encrypted versions, change passwords, and export or import notes.
- Serve eight locales, Markdown responses, OpenAPI, MCP and agent discovery documents.
- Browser tools can read or edit the open note after the user unlocks it.
- New notes require a separately derived write credential for saves and deletes.
  Older unbound notes keep their legacy write behavior; the editor labels this.
  Old clients must refresh before creating or editing a protected note.

## Install and check

Use Node.js 22 LTS (22.12 or newer). Install exactly the committed dependencies:

```bash
npm ci
npm run type-check
npm run lint
npm test
```

## Run the complete application locally

Copy the configuration example, build Next.js for Workers, and initialize local D1:

```bash
cp wrangler.toml.example wrangler.toml
npm run cf:build
npx wrangler d1 migrations apply DB --local
npx wrangler dev --local
```

Open the URL printed by Wrangler and visit `/my-private-note`. The example's
root database ID is a local placeholder; local development requires no account
credentials. Local D1 data stays under `.wrangler/`.

`npm run dev` starts the Next.js UI alone. The note APIs, MCP server, discovery
documents, Markdown negotiation and shared security headers run in the Worker,
so use Wrangler for full application checks. `npm run build` builds Next.js;
`npm run cf:build` produces the Workers assets and generated server.

## Deploy your own instance

Create a D1 database in your intended Cloudflare account and replace the target
environment's placeholder `database_id` in your private `wrangler.toml`. Check
the account, Worker name and database before remote commands. Runtime credentials
and the filled configuration are excluded from Git.

Initialize the database, build and upload a candidate:

```bash
npx wrangler d1 migrations apply DB --remote --env production
npm run cf:build
npx wrangler versions upload --env production
```

Migration `0003_write_protection.sql` adds nullable verifier metadata without
binding or re-encrypting existing notes. Back up an existing database before
applying migrations, and apply this migration before serving the updated Worker.

The uploaded version URL is a preview of the Worker, but it uses the configured
D1 binding. A preview bound to a production database writes production data;
use local D1 or a separate database for editing tests.

Check the preview in a browser, record the currently deployed version for
rollback, then promote the accepted version:

```bash
npx wrangler versions deploy <VERSION_ID>@100 --env production
```

Verify the canonical URL after promotion. To restore the recorded prior version:

```bash
npx wrangler rollback <PREVIOUS_VERSION_ID> --env production
```

GitHub Actions runs validation only. The legacy deployment workflow is retired;
pushing this repository does not deploy or run remote D1 migrations.

## Code map

| Path | Responsibility |
| --- | --- |
| `app/[locale]/` | Localized Next.js pages and note UI |
| `components/editor/` | Browser encryption, editing and version controls |
| `lib/crypto.ts` | PBKDF2 and AES-GCM; existing payload parameters remain compatible |
| `src/worker.js` | Custom Worker entry wrapping the generated OpenNext server |
| `src/index.js` | D1-backed note API |
| `src/agent-docs.js`, `src/mcp.js` | Agent discovery and MCP endpoints |
| `src/page-markdown.js` | Markdown content negotiation |
| `migrations/` | D1 schema migrations |
| `wrangler.toml.example` | Account-independent Worker configuration template |

The public deployment guide is [DEPLOYMENT.md](DEPLOYMENT.md). The former Vercel
guide is archived as [DEPLOYMENT.vercel.md](DEPLOYMENT.vercel.md).
