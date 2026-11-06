// @vitest-environment node
import { createRequire } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { decryptContent, encryptContent } from '@/lib/crypto';
import { locales } from '@/lib/i18n';
import {
  deriveWriteAccess,
  type WriteProtection,
} from '@/lib/write-protection';
// @ts-expect-error -- plain JavaScript Worker module
import { verifyWriteKey } from '@/src/write-auth.js';
// @ts-expect-error -- plain JavaScript Worker modules
import { skillMarkdown, SKILL_PATH } from '@/src/agent-skill.js';
// @ts-expect-error -- plain JavaScript Worker modules
import { createNote, handleApiRequest, validateCreate } from '@/src/index.js';
// @ts-expect-error -- plain JavaScript Worker modules
import { handleMcpRequest, TOOLS } from '@/src/mcp.js';
// @ts-expect-error -- plain JavaScript Worker modules
import { agentDocument } from '@/src/agent-docs.js';
// @ts-expect-error -- plain JavaScript Worker modules
import { markdownForPath, prefersMarkdown } from '@/src/page-markdown.js';

const ORIGIN = 'https://protected-text.com';

async function protectedPayload(text: string, password: string) {
  return {
    ...(await encryptContent(text, password)),
    writeProtection: (await deriveWriteAccess(password)).protection,
  };
}

/**
 * A D1 binding over node:sqlite with the real migration, so the SQL under test
 * is the SQL production runs. createRequire keeps Vite from resolving the
 * prefix-only builtin.
 */
function d1() {
  const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite');
  const db = new DatabaseSync(':memory:');
  const migrations = path.resolve(__dirname, '../migrations');
  for (const name of readdirSync(migrations)
    .filter((name) => name.endsWith('.sql'))
    .sort())
    db.exec(readFileSync(path.join(migrations, name), 'utf8'));
  const calls = { reads: 0, writes: 0 };
  const statement = (sql: string, params: unknown[] = []) => ({
    bind: (...values: unknown[]) => statement(sql, values),
    first: async () => {
      calls.reads++;
      return db.prepare(sql).get(...params) ?? null;
    },
    all: async () => {
      calls.reads++;
      return { results: db.prepare(sql).all(...params) };
    },
    run: async () => {
      calls.writes++;
      const result = db.prepare(sql).run(...params);
      return { meta: { changes: Number(result.changes) } };
    },
  });
  return {
    calls,
    prepare: (sql: string) => statement(sql),
    batch: async (list: ReturnType<typeof statement>[]) => {
      db.exec('BEGIN');
      try {
        const results = [];
        for (const item of list) results.push(await item.run());
        db.exec('COMMIT');
        return results;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
  };
}

/** The JavaScript block of SKILL.md, evaluated exactly as an agent copies it. */
function skillCode() {
  const code = skillMarkdown(ORIGIN).match(/```js\n([\s\S]*?)```/)?.[1];
  if (!code) throw new Error('SKILL.md has no js block');
  return new Function(`${code}\nreturn { encryptNote, decryptNote };`)() as {
    encryptNote: (
      text: string,
      password: string,
    ) => Promise<{
      encrypted: string;
      iv: string;
      salt: string;
      writeProtection: WriteProtection;
    }>;
    decryptNote: (
      payload: { encrypted: string; iv: string; salt: string },
      password: string,
    ) => Promise<string>;
  };
}

describe('agent skill encryption matches lib/crypto.ts', () => {
  const text = 'agent note: ünïcødé, 中文, emoji 🔐\nsecond line';
  const password = 'correct horse battery staple';

  it('opens skill-encrypted notes in the web app', async () => {
    const { encryptNote } = skillCode();
    const payload = await encryptNote(text, password);
    expect(await decryptContent({ ...payload, version: 1 }, password)).toBe(
      text,
    );
    expect(validateCreate({ siteName: 'agent-note', ...payload })).toBeNull();
    const access = await deriveWriteAccess(password, payload.writeProtection);
    expect(
      await verifyWriteKey(access.key, payload.writeProtection.verifier),
    ).toBe(true);
  });

  it('opens web-app notes with the skill code', async () => {
    const { decryptNote } = skillCode();
    const payload = await protectedPayload(text, password);
    expect(await decryptNote(payload, password)).toBe(text);
    await expect(decryptNote(payload, 'wrong password')).rejects.toThrow();
  });
});

describe('create-only write path', () => {
  let env: { DB: ReturnType<typeof d1> };
  beforeEach(() => {
    env = { DB: d1() };
  });

  const post = (action: string, body: unknown) =>
    handleApiRequest(
      new Request(`${ORIGIN}/api/${action}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }),
      env,
    );

  it('creates a note once and never overwrites it', async () => {
    const first = await protectedPayload('first', 'pw');
    const second = await protectedPayload('second', 'pw');

    const created = await post('create', { siteName: 'agent-note', ...first });
    expect(created.status).toBe(201);
    expect(await created.json()).toMatchObject({
      ok: true,
      url: `${ORIGIN}/agent-note`,
    });

    const conflict = await post('create', {
      siteName: 'agent-note',
      ...second,
    });
    expect(conflict.status).toBe(409);

    const loaded = await (
      await post('load', { siteName: 'agent-note' })
    ).json();
    expect(await decryptContent(loaded.payload, 'pw')).toBe('first');
    expect(
      (await (await post('versions', { siteName: 'agent-note' })).json())
        .versions,
    ).toEqual([]);
  });

  it('rejects names the UI cannot open and malformed ciphertext', async () => {
    const payload = await protectedPayload('x', 'pw');
    for (const siteName of ['mcp', 'api', 'pro', 'ab', 'Upper', 'a_b'])
      expect(validateCreate({ siteName, ...payload })).toMatch(/siteName/);
    expect(
      validateCreate({ siteName: 'ok-name', ...payload, iv: 'AAAA' }),
    ).toMatch(/iv/);
    expect(
      validateCreate({ siteName: 'ok-name', ...payload, salt: 'AAAA' }),
    ).toMatch(/salt/);
    expect(
      validateCreate({ siteName: 'ok-name', ...payload, encrypted: 'AAAA' }),
    ).toMatch(/encrypted/);
    expect(
      await createNote(env, 'ok-name', {
        ...payload,
        content: payload.encrypted,
      }),
    ).toBeTypeOf('number');
  });
});

describe('new-note write protection and legacy compatibility', () => {
  let env: { DB: ReturnType<typeof d1> };
  beforeEach(() => {
    env = { DB: d1() };
  });
  const siteName = 'protected-note';
  const post = (action: string, body: unknown) =>
    handleApiRequest(
      new Request(`${ORIGIN}/api/${action}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }),
      env,
    );
  const load = async () => (await post('load', { siteName })).json();

  it('refuses creation through either API without protection metadata', async () => {
    const payload = await encryptContent('new', 'pw');
    for (const action of ['save', 'create'])
      expect((await post(action, { siteName, ...payload })).status).toBe(400);
    expect((await load()).payload).toBeNull();
  });

  it('rejects malformed protection metadata before creating a note', async () => {
    const payload = await protectedPayload('new', 'pw');
    for (const writeProtection of [
      null,
      {},
      { ...payload.writeProtection, scheme: 2 },
      { ...payload.writeProtection, verifier: 'AAAA' },
      { ...payload.writeProtection, salt: 'AAAA' },
    ])
      expect(
        (await post('create', { siteName, ...payload, writeProtection }))
          .status,
      ).toBe(400);
    expect((await load()).payload).toBeNull();
  });

  it('rejects missing/wrong credentials and replay of the stored verifier without changing history', async () => {
    const first = await protectedPayload('original', 'pw');
    expect((await post('create', { siteName, ...first })).status).toBe(201);
    const changed = await encryptContent('forged', 'pw');
    const wrong = (
      await deriveWriteAccess('other password', first.writeProtection)
    ).key;
    for (const writeKey of [
      undefined,
      'malformed',
      wrong,
      first.writeProtection.verifier,
    ]) {
      expect(
        (await post('save', { siteName, ...changed, writeKey })).status,
      ).toBe(403);
      expect((await post('delete', { siteName, writeKey })).status).toBe(403);
    }
    const loaded = await load();
    expect(await decryptContent(loaded.payload, 'pw')).toBe('original');
    expect(loaded.writeProtection).toEqual({
      salt: first.writeProtection.salt,
      scheme: 1,
    });
    expect('verifier' in loaded.writeProtection).toBe(false);
    expect(
      (await (await post('versions', { siteName })).json()).versions,
    ).toHaveLength(0);
  });

  it('authorizes saves, retains the old encrypted version and deletes with the correct key', async () => {
    const first = await protectedPayload('original', 'pw');
    const access = await deriveWriteAccess('pw', first.writeProtection);
    expect(
      (await post('save', { siteName, ...first, writeKey: access.key })).status,
    ).toBe(200);
    expect(
      (
        await post('save', {
          siteName,
          ...(await encryptContent('updated', 'pw')),
          writeKey: access.key,
        })
      ).status,
    ).toBe(200);
    expect(await decryptContent((await load()).payload, 'pw')).toBe('updated');
    const versions = (await (await post('versions', { siteName })).json())
      .versions;
    expect(versions).toHaveLength(1);
    expect(await decryptContent(versions[0], 'pw')).toBe('original');
    expect(
      (await post('delete', { siteName, writeKey: access.key })).status,
    ).toBe(200);
    expect((await load()).payload).toBeNull();
  });

  it('rotates ciphertext and verifier together and revokes the old write key', async () => {
    const first = await protectedPayload('original', 'old password');
    const old = await deriveWriteAccess('old password', first.writeProtection);
    await post('create', { siteName, ...first });
    const next = await deriveWriteAccess('new password');
    const ciphertext = await encryptContent('after rotation', 'new password');
    expect(
      (
        await post('save', {
          siteName,
          ...ciphertext,
          writeKey: old.key,
          writeProtection: next.protection,
        })
      ).status,
    ).toBe(200);
    expect((await post('delete', { siteName, writeKey: old.key })).status).toBe(
      403,
    );
    expect(
      (await post('save', { siteName, ...ciphertext, writeKey: old.key }))
        .status,
    ).toBe(403);
    const loaded = await load();
    expect(loaded.writeProtection.salt).toBe(next.protection.salt);
    expect(await decryptContent(loaded.payload, 'new password')).toBe(
      'after rotation',
    );
    await expect(
      decryptContent(loaded.payload, 'old password'),
    ).rejects.toThrow();
    expect(
      (await post('delete', { siteName, writeKey: next.key })).status,
    ).toBe(200);
  });

  it('keeps legacy rows writable and never binds them as a side effect', async () => {
    const first = await encryptContent('legacy', 'pw');
    await env.DB.prepare(
      'INSERT INTO notes (slug, content, iv, salt, size, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, 1)',
    )
      .bind(
        siteName,
        first.encrypted,
        first.iv,
        first.salt,
        first.encrypted.length,
      )
      .run();
    expect((await load()).writeProtection).toBeNull();
    expect(
      (
        await post('save', {
          siteName,
          ...(await protectedPayload('bind attempt', 'pw')),
        })
      ).status,
    ).toBe(409);
    expect(
      (
        await post('save', {
          siteName,
          ...(await encryptContent('still legacy', 'pw')),
        })
      ).status,
    ).toBe(200);
    const loaded = await load();
    expect(loaded.writeProtection).toBeNull();
    expect(await decryptContent(loaded.payload, 'pw')).toBe('still legacy');
    expect((await post('delete', { siteName })).status).toBe(200);
  });

  it('allows only one of two concurrent new-note creators to claim a name', async () => {
    const first = await protectedPayload('first', 'pw');
    const second = await protectedPayload('second', 'pw');
    const statuses = await Promise.all(
      [first, second].map(
        async (payload) =>
          (await post('save', { siteName, ...payload })).status,
      ),
    );
    expect(statuses.sort()).toEqual([200, 409]);
  });

  it('cannot commit an already-authorized old-key write after a concurrent rotation', async () => {
    const first = await protectedPayload('original', 'pw');
    const access = await deriveWriteAccess('pw', first.writeProtection);
    await post('create', { siteName, ...first });
    const rotated = await protectedPayload('rotated', 'new password');
    const originalBatch = env.DB.batch;
    env.DB.batch = async (statements) => {
      env.DB.batch = originalBatch;
      expect(
        (await post('save', { siteName, ...rotated, writeKey: access.key }))
          .status,
      ).toBe(200);
      return originalBatch(statements);
    };
    expect(
      (
        await post('save', {
          siteName,
          ...(await encryptContent('stale', 'pw')),
          writeKey: access.key,
        })
      ).status,
    ).toBe(409);
    expect(await decryptContent((await load()).payload, 'new password')).toBe(
      'rotated',
    );
    expect(
      (await (await post('versions', { siteName })).json()).versions,
    ).toHaveLength(1);
  });

  it('adds nullable columns to populated old schema without changing note data', () => {
    const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite');
    const db = new DatabaseSync(':memory:');
    db.exec(
      readFileSync(
        path.resolve(__dirname, '../migrations/0001_init.sql'),
        'utf8',
      ),
    );
    db.exec(
      "INSERT INTO notes (slug,content,iv,salt,size,created_at,updated_at) VALUES ('old','cipher','iv','salt',6,1,2)",
    );
    db.exec(
      readFileSync(
        path.resolve(__dirname, '../migrations/0003_write_protection.sql'),
        'utf8',
      ),
    );
    const row = db.prepare('SELECT * FROM notes').get();
    expect(row).toMatchObject({
      slug: 'old',
      content: 'cipher',
      updated_at: 2,
      write_verifier: null,
      verifier_salt: null,
      verifier_scheme: null,
    });
    db.close();
  });

  it('returns write parameters within the existing private-note read budget', async () => {
    await post('create', {
      siteName,
      ...(await protectedPayload('private', 'pw')),
    });
    const before = { ...env.DB.calls };
    await load();
    expect(env.DB.calls.reads - before.reads).toBe(1);
    // Existing access counting is one fixed update; metadata adds no operation.
    expect(env.DB.calls.writes - before.writes).toBe(1);
  });

  it('keeps only the last ten versions on the authorized save path', async () => {
    const first = await protectedPayload('v0', 'pw');
    const access = await deriveWriteAccess('pw', first.writeProtection);
    await post('create', { siteName, ...first });
    for (let i = 1; i <= 12; i++)
      expect(
        (
          await post('save', {
            siteName,
            ...(await encryptContent(`v${i}`, 'pw')),
            writeKey: access.key,
          })
        ).status,
      ).toBe(200);
    const versions = (await (await post('versions', { siteName })).json())
      .versions;
    expect(versions).toHaveLength(10);
    expect(await decryptContent(versions[0], 'pw')).toBe('v11');
    expect(await decryptContent(versions[9], 'pw')).toBe('v2');
  });
});

describe('MCP server', () => {
  let env: { DB: ReturnType<typeof d1> };
  beforeEach(() => {
    env = { DB: d1() };
  });

  const MODERN = '2026-07-28';
  const meta = { 'io.modelcontextprotocol/protocolVersion': MODERN };

  function rpc(
    body: Record<string, unknown>,
    headers: Record<string, string> = {},
  ) {
    return handleMcpRequest(
      new Request(`${ORIGIN}/mcp`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
          ...headers,
        },
        body: JSON.stringify({ jsonrpc: '2.0', ...body }),
      }),
      env,
    );
  }

  function modern(
    id: number,
    method: string,
    params: Record<string, unknown> = {},
  ) {
    const name = (params.name ?? params.uri) as string | undefined;
    return rpc(
      { id, method, params: { ...params, _meta: meta } },
      {
        'MCP-Protocol-Version': MODERN,
        'Mcp-Method': method,
        ...(name ? { 'Mcp-Name': name } : {}),
      },
    );
  }

  it('serves legacy clients through initialize', async () => {
    const init = await rpc({
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2025-06-18', capabilities: {} },
    });
    expect(init.status).toBe(200);
    expect(init.headers.get('Mcp-Session-Id')).toBeNull();
    const { result } = await init.json();
    expect(result.protocolVersion).toBe('2025-06-18');
    expect(result.serverInfo.name).toBe('protected-text');

    const ack = await rpc(
      { method: 'notifications/initialized' },
      { 'MCP-Protocol-Version': '2025-06-18' },
    );
    expect(ack.status).toBe(202);

    const list = await rpc(
      { id: 2, method: 'tools/list' },
      { 'MCP-Protocol-Version': '2025-06-18' },
    );
    expect(
      (await list.json()).result.tools.map((t: { name: string }) => t.name),
    ).toEqual(TOOLS.map((t: { name: string }) => t.name));
  });

  it('serves modern clients without a handshake', async () => {
    const discover = await modern(1, 'server/discover');
    const { result } = await discover.json();
    expect(result.resultType).toBe('complete');
    expect(result.supportedVersions).toContain(MODERN);
    expect(result._meta['io.modelcontextprotocol/serverInfo'].name).toBe(
      'protected-text',
    );

    const unknown = await modern(2, 'no/such-method');
    expect(unknown.status).toBe(404);
    expect((await unknown.json()).error.code).toBe(-32601);
  });

  it('enforces the transport rules', async () => {
    const mismatch = await rpc(
      { id: 1, method: 'tools/list', params: { _meta: meta } },
      { 'MCP-Protocol-Version': MODERN, 'Mcp-Method': 'tools/call' },
    );
    expect(mismatch.status).toBe(400);
    expect((await mismatch.json()).error.code).toBe(-32020);

    const unsupported = await rpc(
      { id: 2, method: 'tools/list' },
      { 'MCP-Protocol-Version': '1900-01-01' },
    );
    expect(unsupported.status).toBe(400);
    expect((await unsupported.json()).error.code).toBe(-32022);

    const foreign = await rpc(
      { id: 3, method: 'tools/list' },
      { Origin: 'https://evil.example' },
    );
    expect(foreign.status).toBe(403);

    const get = await handleMcpRequest(new Request(`${ORIGIN}/mcp`), env);
    expect(get.status).toBe(405);
  });

  it('creates, reads and refuses to overwrite notes via tools', async () => {
    const call = async (name: string, args: Record<string, unknown>) =>
      (await (await modern(9, 'tools/call', { name, arguments: args })).json())
        .result;

    const { siteName } = (await call('generate_note_name', {}))
      .structuredContent;
    expect(siteName).toMatch(/^note-[a-z2-7]{16}$/);

    const payload = await protectedPayload('via mcp', 'pw');
    const created = await call('create_encrypted_note', {
      siteName,
      ...payload,
    });
    expect(created.isError).toBeUndefined();
    expect(created.structuredContent.url).toBe(`${ORIGIN}/${siteName}`);

    const again = await call('create_encrypted_note', {
      siteName,
      ...(await protectedPayload('overwrite', 'pw')),
    });
    expect(again.isError).toBe(true);

    const note = (await call('get_encrypted_note', { siteName }))
      .structuredContent;
    expect(await decryptContent(note.payload, 'pw')).toBe('via mcp');
    expect(
      (await call('check_note', { siteName })).structuredContent.exists,
    ).toBe(true);

    const read = await modern(10, 'resources/read', {
      uri: `${ORIGIN}${SKILL_PATH}`,
    });
    expect((await read.json()).result.contents[0].text).toContain(
      '# Protected Text: encrypted notes for agents',
    );
  });
});

describe('discovery documents', () => {
  const get = async (pathname: string, origin = ORIGIN) =>
    agentDocument(new Request(`${origin}${pathname}`));

  it('robots.txt names AI crawlers and declares Content-Signal', async () => {
    const response = await get('/robots.txt');
    expect(response.headers.get('Content-Type')).toMatch(/^text\/plain/);
    const text = await response.text();
    for (const bot of ['GPTBot', 'OAI-SearchBot', 'ClaudeBot', 'PerplexityBot'])
      expect(text).toContain(`User-agent: ${bot}`);
    expect(text).toContain(
      'Content-Signal: search=yes, ai-input=yes, ai-train=yes',
    );
    expect(text).toContain('Disallow: /api/');
    expect(text).toContain('Sitemap: https://protected-text.com/sitemap.xml');
  });

  it('skills index digest matches the served SKILL.md bytes', async () => {
    const origin = 'https://abc-cloudnote-d1-production.example.workers.dev';
    const index = await (
      await get('/.well-known/agent-skills/index.json', origin)
    ).json();
    const skill = await (await get(SKILL_PATH, origin)).text();
    const digest = await crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(skill),
    );
    const hex = Array.from(new Uint8Array(digest), (b) =>
      b.toString(16).padStart(2, '0'),
    ).join('');
    expect(index.$schema).toBe(
      'https://schemas.agentskills.io/discovery/0.2.0/schema.json',
    );
    expect(index.skills[0].digest).toBe(`sha256:${hex}`);
    expect(skill).toContain(`${origin}/api/create`);
  });

  it('serves every well-known document with its media type', async () => {
    const catalog = await get('/.well-known/api-catalog');
    expect(catalog.headers.get('Content-Type')).toMatch(
      /^application\/linkset\+json/,
    );
    expect((await catalog.json()).linkset[0]['service-desc'][0].href).toBe(
      `${ORIGIN}/openapi.json`,
    );

    const card = await (await get('/.well-known/mcp/server-card.json')).json();
    expect(card.serverInfo.name).toBe('protected-text');
    expect(card.transport.endpoint).toBe(`${ORIGIN}/mcp`);

    const ard = await get('/.well-known/ai-catalog.json');
    expect(ard.headers.get('Access-Control-Allow-Origin')).toBe('*');
    for (const entry of (await ard.json()).entries)
      expect('url' in entry !== 'data' in entry).toBe(true);

    const openapi = await (await get('/openapi.json')).json();
    expect(Object.keys(openapi.paths)).toContain('/api/create');
    expect(JSON.stringify(openapi)).not.toMatch(/api\/(save|delete)/);

    const llms = await (await get('/llms.txt')).text();
    expect(llms.startsWith('# Protected Text\n')).toBe(true);
    expect(await (await get('/llms-full.txt')).text()).toContain(
      '## Frequently Asked Questions',
    );

    expect(
      (await (await get('/.well-known/poppy.json')).json()).organization.domain,
    ).toBe('protected-text.com');
    expect(await get('/not-a-document')).toBeNull();
  });

  it('answers HEAD without a body and refuses writes', async () => {
    const head = await agentDocument(
      new Request(`${ORIGIN}/llms.txt`, { method: 'HEAD' }),
    );
    expect(head.status).toBe(200);
    expect(await head.text()).toBe('');
    const write = await agentDocument(
      new Request(`${ORIGIN}/llms.txt`, { method: 'POST' }),
    );
    expect(write.status).toBe(405);
  });
});

describe('Markdown for agents', () => {
  it('only answers clients that ask for Markdown', () => {
    expect(prefersMarkdown('text/markdown')).toBe(true);
    expect(prefersMarkdown('text/markdown, text/html;q=0.9')).toBe(true);
    expect(prefersMarkdown('text/html,application/xhtml+xml,*/*;q=0.8')).toBe(
      false,
    );
    expect(prefersMarkdown('text/html, text/markdown;q=0.5')).toBe(false);
    expect(prefersMarkdown(null)).toBe(false);
  });

  it('renders every localized page without missing strings', () => {
    for (const locale of locales) {
      const prefix = locale === 'en' ? '' : `/${locale}`;
      for (const pathname of [prefix || '/', `${prefix}/pro`]) {
        const page = markdownForPath(pathname, ORIGIN);
        expect(page, pathname).not.toBeNull();
        expect(page.note).toBe(false);
        expect(page.markdown, pathname).toMatch(/^# \S/);
        expect(page.markdown, pathname).not.toMatch(
          /undefined|\[object Object\]/,
        );
      }
    }
  });

  it('describes note pages without content and skips other paths', () => {
    const note = markdownForPath('/zh/my-note', ORIGIN);
    expect(note.note).toBe(true);
    expect(note.markdown).toContain(`${ORIGIN}/api/load`);
    expect(markdownForPath('/en', ORIGIN)).toBeNull();
    expect(markdownForPath('/mcp', ORIGIN)).toBeNull();
    expect(markdownForPath('/a/b/c', ORIGIN)).toBeNull();
  });
});
