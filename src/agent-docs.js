/**
 * Machine-readable documents for crawlers and agents, served by the Worker
 * before Next.js sees the request (src/worker.js):
 *
 *   /robots.txt                            crawl rules + Content-Signal
 *   /llms.txt, /llms-full.txt              llmstxt.org summary / full text
 *   /openapi.json                          the agent-facing REST API
 *   /.well-known/api-catalog               RFC 9727 linkset
 *   /.well-known/mcp/server-card.json      MCP Server Card (SEP-1649)
 *   /.well-known/agent-skills/index.json   Agent Skills discovery v0.2.0
 *   /.well-known/agent-skills/.../SKILL.md the agent guide (agent-skill.js)
 *   /.well-known/ai-catalog.json           ARD capability manifest
 *   /.well-known/poppy.json                Personal Agent Protocol, web only
 *
 * URLs inside the documents use the request origin, so a preview version
 * describes itself. robots.txt keeps the canonical sitemap URL.
 */
import { applyCommonSecurityHeaders } from './http.js';
import {
  INSTRUCTIONS,
  MCP_PATH,
  SERVER_INFO,
  SUPPORTED_VERSIONS,
  TOOLS,
} from './mcp.js';
import {
  MAX_ENCRYPTED_BASE64,
  SKILL_DESCRIPTION,
  SKILL_NAME,
  SKILL_PATH,
  skillMarkdown,
} from './agent-skill.js';
import { homeMarkdown, proMarkdown } from './page-markdown.js';
import { languages, localePath, locales, siteUrl } from '../lib/i18n';

const OPENAPI_PATH = '/openapi.json';
const SERVER_CARD_PATH = '/.well-known/mcp/server-card.json';
const BRAND = 'Protected Text';
const CANONICAL_DOMAIN = 'protected-text.com';
const CONTACT_EMAIL = 'hello@protected-text.com';

// Answer engines first (they fetch pages for AI answers), then crawlers that
// collect training data. Both get the same rules as everyone else; naming them
// makes the policy explicit instead of implied by the wildcard.
const AI_CRAWLERS = [
  'OAI-SearchBot',
  'ChatGPT-User',
  'Claude-SearchBot',
  'Claude-User',
  'PerplexityBot',
  'Perplexity-User',
  'DuckAssistBot',
  'GPTBot',
  'ClaudeBot',
  'Google-Extended',
  'Applebot-Extended',
  'Amazonbot',
  'meta-externalagent',
  'CCBot',
  'Bytespider',
];

// Public marketing pages only; note content is ciphertext and note pages are
// noindex, so allowing AI use of the site text exposes nothing private.
const CONTENT_SIGNAL = 'search=yes, ai-input=yes, ai-train=yes';

/**
 * Link header for HTML and Markdown pages (RFC 8288), so an agent that only
 * fetched a page can find the machine-readable descriptions.
 */
export const DISCOVERY_LINKS = [
  '</.well-known/api-catalog>; rel="api-catalog"',
  `<${OPENAPI_PATH}>; rel="service-desc"; type="application/openapi+json"`,
  `<${SKILL_PATH}>; rel="service-doc"; type="text/markdown"`,
  '</llms.txt>; rel="describedby"; type="text/plain"',
].join(', ');

export function robotsTxt() {
  const rules = [
    'Allow: /',
    'Disallow: /api/',
    `Disallow: ${MCP_PATH}`,
    `Content-Signal: ${CONTENT_SIGNAL}`,
  ];
  return [
    '# Note pages (/<name>) are kept out of search with noindex (meta tag and',
    '# X-Robots-Tag), not Disallow: a disallowed URL is never fetched, so the',
    '# crawler would never see the noindex.',
    '',
    ...AI_CRAWLERS.map((bot) => `User-agent: ${bot}`),
    ...rules,
    '',
    'User-agent: *',
    ...rules,
    '',
    `Host: ${siteUrl}`,
    `Sitemap: ${siteUrl}/sitemap.xml`,
    '',
  ].join('\n');
}

export function llmsTxt(origin) {
  const skillUrl = `${origin}${SKILL_PATH}`;
  const localized = locales
    .filter((locale) => locale !== 'en')
    .map(
      (locale) =>
        `- [${languages[locale]}](${origin}${localePath(locale, '/')}): home page in ${languages[locale]}`,
    );
  return `# ${BRAND}

> ${BRAND} (${CANONICAL_DOMAIN}) is a free online notepad with end-to-end encryption. Pick any URL such as ${origin}/my-notes, set a password and type. The browser encrypts the note with AES-256-GCM, using a key derived from the password with PBKDF2-SHA256 (100,000 iterations). The server stores ciphertext and write-verifier metadata, and never receives the password.

- No account, sign-up or email address.
- The password is the encryption key. It cannot be recovered or reset.
- The last 10 saved versions of each note are kept, also encrypted.
- Interface in English, 中文, Español, Français, Deutsch, 日本語, Português and Русский.
- Free and without ads. Source code: https://github.com/taoyadev/protected-text
- Contact: ${CONTACT_EMAIL}

Any page is also available as Markdown: request it with \`Accept: text/markdown\`.

## Pages

- [Home](${origin}/): what ${BRAND} is, how the encryption works, FAQ
- [Pro roadmap](${origin}/pro): features under consideration

## For agents

- [Agent skill](${skillUrl}): encryption format plus working JavaScript and Python code to create and read notes
- [OpenAPI description](${origin}${OPENAPI_PATH}): create-only write API and ciphertext reads, no authentication
- [MCP server](${origin}${MCP_PATH}): Streamable HTTP, no authentication; tools ${TOOLS.map((tool) => `\`${tool.name}\``).join(', ')}
- [MCP Server Card](${origin}${SERVER_CARD_PATH})
- [API catalog](${origin}/.well-known/api-catalog)

## Optional

- [Full text](${origin}/llms-full.txt): this file plus the home page, the Pro page and the agent skill
${localized.join('\n')}
`;
}

export function llmsFullTxt(origin) {
  const skillBody = skillMarkdown(origin).replace(
    /^---\n[\s\S]*?\n---\n\n/,
    '',
  );
  return [
    llmsTxt(origin),
    homeMarkdown('en', origin),
    proMarkdown('en', origin),
    skillBody,
  ].join('\n---\n\n');
}

export function openApi(origin) {
  const ref = (name) => ({ $ref: `#/components/schemas/${name}` });
  const json = (schema) => ({ 'application/json': { schema } });
  const body = (schema) => ({ required: true, content: json(schema) });
  const reply = (description, schema) => ({
    description,
    content: json(schema),
  });
  const badRequest = reply(
    'Malformed request; `message` names the field',
    ref('Error'),
  );
  const nameBody = body({
    type: 'object',
    required: ['siteName'],
    properties: { siteName: ref('SiteName') },
  });
  const base64 = (description) => ({
    type: 'string',
    contentEncoding: 'base64',
    description,
  });

  return {
    openapi: '3.1.0',
    info: {
      title: `${BRAND} API`,
      version: '1.1.0',
      summary:
        'Create and read end-to-end encrypted notes. The server cannot decrypt note content.',
      description:
        `Encrypt and decrypt in your own code with the parameters in the agent skill (${origin}${SKILL_PATH}): ` +
        'PBKDF2-HMAC-SHA256 with 100,000 iterations, AES-256-GCM, a 16-byte salt and a 12-byte IV, all base64. ' +
        'New notes also require independently derived writeProtection metadata (scheme 1); see the skill. ' +
        'Never send a password or plaintext. Writes are create-only: nothing in this API changes or deletes an ' +
        'existing note. Some default library user agents (for example Python-urllib) are blocked; send a ' +
        'User-Agent that names your agent.',
      contact: { email: CONTACT_EMAIL },
      license: { name: 'MIT', identifier: 'MIT' },
    },
    externalDocs: {
      description: 'Agent skill with working code',
      url: `${origin}${SKILL_PATH}`,
    },
    servers: [{ url: origin }],
    paths: {
      '/api/health': {
        get: {
          operationId: 'getHealth',
          summary: 'Check that the service and its database answer',
          responses: {
            200: reply('Healthy', {
              type: 'object',
              properties: {
                ok: { type: 'boolean' },
                now: {
                  type: 'integer',
                  description: 'Server time, ms since the Unix epoch',
                },
              },
            }),
          },
        },
      },
      '/api/check': {
        get: {
          operationId: 'checkNote',
          summary: 'Report whether a note exists, without reading it',
          parameters: [
            {
              name: 'site',
              in: 'query',
              required: true,
              schema: ref('SiteName'),
            },
          ],
          responses: {
            200: reply('Existence and last save time', {
              type: 'object',
              required: ['exists'],
              properties: {
                exists: { type: 'boolean' },
                updatedAt: {
                  type: 'integer',
                  description: 'Last save, ms since the Unix epoch',
                },
              },
            }),
            400: badRequest,
          },
        },
      },
      '/api/load': {
        post: {
          operationId: 'getEncryptedNote',
          summary: 'Get the current ciphertext of a note',
          requestBody: nameBody,
          responses: {
            200: reply(
              'The ciphertext, or `payload: null` when no note has this name',
              {
                type: 'object',
                required: ['payload'],
                properties: {
                  payload: {
                    oneOf: [ref('EncryptedPayload'), { type: 'null' }],
                  },
                  writeProtection: {
                    oneOf: [ref('WriteParameters'), { type: 'null' }],
                  },
                  accessCount: { type: 'integer' },
                  updatedAt: {
                    type: 'integer',
                    description: 'Last save, ms since the Unix epoch',
                  },
                },
              },
            ),
            400: badRequest,
          },
        },
      },
      '/api/versions': {
        post: {
          operationId: 'listNoteVersions',
          summary: 'List up to 10 earlier versions of a note, newest first',
          requestBody: nameBody,
          responses: {
            200: reply(
              'Earlier versions, each encrypted like the current note',
              {
                type: 'object',
                required: ['versions'],
                properties: {
                  versions: {
                    type: 'array',
                    maxItems: 10,
                    items: {
                      allOf: [
                        ref('EncryptedPayload'),
                        {
                          type: 'object',
                          properties: {
                            timestamp: {
                              type: 'integer',
                              description: 'When this version was saved, ms',
                            },
                            size: {
                              type: 'integer',
                              description: 'Length of `encrypted`',
                            },
                          },
                        },
                      ],
                    },
                  },
                },
              },
            ),
            400: badRequest,
          },
        },
      },
      '/api/create': {
        post: {
          operationId: 'createEncryptedNote',
          summary: 'Store a new note that you encrypted locally',
          description:
            'Fails with 409 and changes nothing when the name is taken.',
          requestBody: body(ref('CreateNote')),
          responses: {
            201: reply('Created', {
              type: 'object',
              properties: {
                ok: { type: 'boolean', const: true },
                siteName: { type: 'string' },
                url: {
                  type: 'string',
                  format: 'uri',
                  description: 'Give this to the user with the password',
                },
                updatedAt: { type: 'integer' },
              },
            }),
            400: badRequest,
            409: reply('The name is taken; nothing was changed', ref('Error')),
          },
        },
      },
    },
    components: {
      schemas: {
        SiteName: {
          type: 'string',
          minLength: 1,
          maxLength: 128,
          pattern: '^[A-Za-z0-9_-]+$',
          description: 'Note name: the URL path after the domain',
        },
        EncryptedPayload: {
          type: 'object',
          required: ['encrypted', 'iv', 'salt'],
          properties: {
            encrypted: base64(
              'AES-256-GCM ciphertext followed by the 16-byte tag',
            ),
            iv: base64('12-byte IV'),
            salt: base64('16-byte PBKDF2 salt'),
            version: {
              type: 'integer',
              const: 1,
              description: 'Payload format version',
            },
          },
        },
        CreateNote: {
          type: 'object',
          required: ['siteName', 'encrypted', 'iv', 'salt', 'writeProtection'],
          properties: {
            siteName: {
              type: 'string',
              pattern: '^[a-z0-9][a-z0-9-]{2,31}$',
              description:
                'New note name. `api`, `mcp` and `pro` are reserved. For a private note use a random name, ' +
                'for example `note-` plus 16 random base32 characters.',
            },
            encrypted: {
              ...base64('AES-256-GCM ciphertext followed by the 16-byte tag'),
              maxLength: MAX_ENCRYPTED_BASE64,
            },
            iv: { ...base64('12 random bytes'), minLength: 16, maxLength: 16 },
            salt: {
              ...base64('16 random bytes'),
              minLength: 24,
              maxLength: 24,
            },
            writeProtection: ref('WriteProtection'),
          },
        },
        WriteParameters: {
          type: 'object',
          required: ['scheme', 'salt'],
          properties: {
            scheme: { type: 'integer', const: 1 },
            salt: {
              ...base64('Independent write-credential salt, 16 bytes'),
              minLength: 24,
              maxLength: 24,
            },
          },
        },
        WriteProtection: {
          allOf: [
            ref('WriteParameters'),
            {
              type: 'object',
              required: ['verifier'],
              properties: {
                verifier: {
                  ...base64(
                    'SHA-256 of the separately derived write key; see SKILL.md',
                  ),
                  minLength: 44,
                  maxLength: 44,
                },
              },
            },
          ],
        },
        Error: {
          type: 'object',
          required: ['message'],
          properties: { message: { type: 'string' } },
        },
      },
    },
  };
}

export function apiCatalog(origin) {
  const skill = { href: `${origin}${SKILL_PATH}`, type: 'text/markdown' };
  return {
    linkset: [
      {
        anchor: `${origin}/api`,
        'service-desc': [
          {
            href: `${origin}${OPENAPI_PATH}`,
            type: 'application/openapi+json',
          },
        ],
        'service-doc': [skill],
        status: [{ href: `${origin}/api/health`, type: 'application/json' }],
      },
      {
        anchor: `${origin}${MCP_PATH}`,
        'service-desc': [
          { href: `${origin}${SERVER_CARD_PATH}`, type: 'application/json' },
        ],
        'service-doc': [skill],
      },
    ],
  };
}

export function mcpServerCard(origin) {
  return {
    serverInfo: SERVER_INFO,
    description:
      'Create and read end-to-end encrypted Protected Text notes. The tools move ciphertext only; encrypt and decrypt in your own code.',
    url: `${origin}${MCP_PATH}`,
    transport: { type: 'streamable-http', endpoint: `${origin}${MCP_PATH}` },
    protocolVersions: SUPPORTED_VERSIONS,
    capabilities: {
      tools: { listChanged: false },
      resources: { listChanged: false },
    },
    authentication: { required: false },
    instructions: INSTRUCTIONS,
    tools: TOOLS.map(({ name, title, description }) => ({
      name,
      title,
      description,
    })),
    resources: [
      {
        uri: `${origin}${SKILL_PATH}`,
        name: SKILL_NAME,
        mimeType: 'text/markdown',
      },
    ],
    documentation: `${origin}${SKILL_PATH}`,
  };
}

async function sha256Hex(text) {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(text),
  );
  return Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('');
}

export async function skillsIndex(origin) {
  return {
    $schema: 'https://schemas.agentskills.io/discovery/0.2.0/schema.json',
    skills: [
      {
        name: SKILL_NAME,
        type: 'skill-md',
        description: SKILL_DESCRIPTION,
        url: SKILL_PATH,
        // Digest of the exact bytes served at SKILL_PATH for this origin.
        digest: `sha256:${await sha256Hex(skillMarkdown(origin))}`,
      },
    ],
  };
}

export function aiCatalog(origin) {
  const urn = (namespace, name) =>
    `urn:air:${CANONICAL_DOMAIN}:${namespace}:${name}`;
  return {
    specVersion: '1.0',
    host: { displayName: BRAND, identifier: `did:web:${CANONICAL_DOMAIN}` },
    entries: [
      {
        identifier: urn('server', 'notes'),
        displayName: `${BRAND} MCP server`,
        description:
          'Create and read end-to-end encrypted notes over MCP (ciphertext only, no authentication).',
        type: 'application/mcp-server-card+json',
        url: `${origin}${SERVER_CARD_PATH}`,
        representativeQueries: [
          'save this text as a password-protected note',
          'create an encrypted note I can open in a browser',
          'read my protected-text.com note',
        ],
      },
      {
        identifier: urn('skill', SKILL_NAME),
        displayName: `${BRAND} agent skill`,
        description: SKILL_DESCRIPTION,
        type: 'text/markdown',
        url: `${origin}${SKILL_PATH}`,
        representativeQueries: [
          'how do I encrypt a note for protected-text.com',
          'share a secret with a link and a password',
          'decrypt a Protected Text note with its password',
        ],
      },
      {
        identifier: urn('api', 'notes'),
        displayName: `${BRAND} REST API`,
        description: 'OpenAPI description of the create-only note API.',
        type: 'application/openapi+json',
        url: `${origin}${OPENAPI_PATH}`,
        representativeQueries: [
          'API to store encrypted text without an account',
          'check whether a protected-text.com note name is taken',
        ],
      },
    ],
  };
}

export function poppyManifest() {
  // Website-only discovery: no sessions, APIs or sign-in are declared because
  // none use this protocol.
  return {
    protocol_version: '0.1',
    organization: { name: BRAND, domain: CANONICAL_DOMAIN },
    web: {},
  };
}

const TEXT = 'text/plain; charset=utf-8';
const JSON_TYPE = 'application/json; charset=utf-8';
const pretty = (value) => `${JSON.stringify(value, null, 2)}\n`;

const DOCUMENTS = new Map([
  ['/robots.txt', { type: TEXT, build: () => robotsTxt() }],
  ['/llms.txt', { type: TEXT, build: llmsTxt }],
  ['/llms-full.txt', { type: TEXT, build: llmsFullTxt }],
  [OPENAPI_PATH, { type: JSON_TYPE, build: (o) => pretty(openApi(o)) }],
  [
    '/.well-known/api-catalog',
    {
      type: 'application/linkset+json; profile="https://www.rfc-editor.org/info/rfc9727"',
      build: (o) => pretty(apiCatalog(o)),
    },
  ],
  [
    SERVER_CARD_PATH,
    { type: JSON_TYPE, build: (o) => pretty(mcpServerCard(o)) },
  ],
  [
    '/.well-known/agent-skills/index.json',
    { type: JSON_TYPE, build: async (o) => pretty(await skillsIndex(o)) },
  ],
  [SKILL_PATH, { type: 'text/markdown; charset=utf-8', build: skillMarkdown }],
  [
    '/.well-known/ai-catalog.json',
    { type: JSON_TYPE, build: (o) => pretty(aiCatalog(o)) },
  ],
  [
    '/.well-known/poppy.json',
    { type: JSON_TYPE, build: () => pretty(poppyManifest()) },
  ],
]);

/**
 * Serve a discovery document, or return null when the path is not one.
 */
export async function agentDocument(request) {
  const url = new URL(request.url);
  const doc = DOCUMENTS.get(url.pathname);
  if (!doc) return null;

  const headers = new Headers();
  applyCommonSecurityHeaders(headers);
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    headers.set('Allow', 'GET, HEAD');
    return new Response(null, { status: 405, headers });
  }

  const body = await doc.build(url.origin);
  headers.set('Content-Type', doc.type);
  headers.set('Cache-Control', 'public, max-age=3600');
  // Public, credential-free documents: let browser-based agents read them.
  headers.set('Access-Control-Allow-Origin', '*');
  headers.set('Cross-Origin-Resource-Policy', 'cross-origin');
  return new Response(request.method === 'HEAD' ? null : body, { headers });
}
