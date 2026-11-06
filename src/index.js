/**
 * D1-backed note API.
 *
 * This is the only data path for the site: the Next.js app ships no API routes,
 * and `src/worker.js` sends every /api/* request here before handing anything
 * else to the Next.js handler.
 *
 * Request/response shapes are the ones lib/api.ts and
 * components/editor/version-history-dialog.tsx expect. The API field
 * `encrypted` maps to the D1 column `content`.
 */
import { applyCommonSecurityHeaders } from './http.js';
import { isSiteNameValid } from '../lib/site';
import { validateWriteProtection, verifyWriteKey } from './write-auth.js';

const VERSION_LIMIT = 10;

const MAX_CONTENT_B64 = 800_000; // ~600KB binary payload
const MAX_IV_B64 = 128;
const MAX_SALT_B64 = 128;

// lib/crypto.ts always writes a 12-byte IV and a 16-byte salt, and AES-GCM
// output ends in a 16-byte tag. /api/create (used by agents, which encrypt
// with their own code) enforces these so a wrong implementation fails loudly
// instead of storing a note nobody can ever decrypt.
const CREATE_IV_B64_LENGTH = 16; // 12 bytes
const CREATE_SALT_B64_LENGTH = 24; // 16 bytes
const MIN_CONTENT_B64_LENGTH = 24; // 16-byte tag + at least 1 byte

const BASE64_RE = /^[A-Za-z0-9+/]+={0,2}$/;

function parseAllowedOrigins(env) {
  const raw = env?.CORS_ALLOW_ORIGINS;
  if (!raw) return null;
  const trimmed = String(raw).trim();
  if (!trimmed) return null;
  if (trimmed === '*') return '*';
  return new Set(
    trimmed
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  );
}

function corsHeaders(request, env) {
  const allow = parseAllowedOrigins(env);
  if (!allow) return {};
  const origin = request.headers.get('Origin') || '';
  if (allow === '*') {
    return {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    };
  }
  if (!origin || !allow.has(origin)) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    Vary: 'Origin',
  };
}

function json(data, init = {}, request, env) {
  const headers = new Headers(init.headers || {});
  headers.set('Content-Type', 'application/json; charset=utf-8');
  headers.set('Cache-Control', 'no-store');
  applyCommonSecurityHeaders(headers);
  const cors = request && env ? corsHeaders(request, env) : {};
  for (const [k, v] of Object.entries(cors)) headers.set(k, v);
  return new Response(JSON.stringify(data), { ...init, headers });
}

/**
 * Slug rules are intentionally wider than the UI's lib/site.ts regex: notes
 * created by the interim CloudNote UI may use uppercase, "_" or short names,
 * and they must stay readable through the API.
 */
export function isValidSlug(slug) {
  if (typeof slug !== 'string') return false;
  if (slug.length < 1 || slug.length > 128) return false;
  if (!/^[a-zA-Z0-9-_]+$/.test(slug)) return false;
  if (slug === 'api') return false;
  if (slug === '_') return false;
  return true;
}

function isBase64(str, maxLen) {
  if (typeof str !== 'string') return false;
  if (str.length < 1 || str.length > maxLen) return false;
  if (str.length % 4 !== 0) return false;
  return BASE64_RE.test(str);
}

async function parseJson(request) {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

async function writeState(env, slug) {
  return env.DB.prepare(
    'SELECT write_verifier, verifier_salt, verifier_scheme FROM notes WHERE slug = ?',
  )
    .bind(slug)
    .first();
}

async function saveNote(
  env,
  slug,
  { content, iv, salt, now },
  state,
  protection,
) {
  if (!state)
    return createNote(env, slug, {
      content,
      iv,
      salt,
      writeProtection: protection,
    });
  const expected = state.write_verifier ?? null;
  // Legacy rows never acquire ownership as a side effect of saving.
  const next = expected
    ? protection || {
        verifier: expected,
        salt: state.verifier_salt,
        scheme: state.verifier_scheme,
      }
    : null;
  const results = await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO note_versions (slug, content, iv, salt, size, created_at)
       SELECT slug, content, iv, salt, size, updated_at FROM notes
       WHERE slug = ? AND write_verifier IS ?`,
    ).bind(slug, expected),
    env.DB.prepare(
      `UPDATE notes SET content = ?, iv = ?, salt = ?, size = ?,
       access_count = access_count + 1, updated_at = ?, write_verifier = ?,
       verifier_salt = ?, verifier_scheme = ?
       WHERE slug = ? AND write_verifier IS ?`,
    ).bind(
      content,
      iv,
      salt,
      content.length,
      now,
      next?.verifier ?? null,
      next?.salt ?? null,
      next?.scheme ?? null,
      slug,
      expected,
    ),
    env.DB.prepare(
      `DELETE FROM note_versions WHERE slug = ? AND EXISTS
       (SELECT 1 FROM notes WHERE slug = ? AND write_verifier IS ?)
       AND id NOT IN (SELECT id FROM note_versions WHERE slug = ? ORDER BY id DESC LIMIT ${VERSION_LIMIT})`,
    ).bind(slug, slug, next?.verifier ?? null, slug),
  ]);
  return Boolean(results[1].meta?.changes);
}

async function deleteNote(env, slug, state) {
  const expected = state.write_verifier ?? null;
  const results = await env.DB.batch([
    env.DB.prepare(
      `DELETE FROM note_versions WHERE slug = ? AND EXISTS
      (SELECT 1 FROM notes WHERE slug = ? AND write_verifier IS ?)`,
    ).bind(slug, slug, expected),
    env.DB.prepare(
      'DELETE FROM notes WHERE slug = ? AND write_verifier IS ?',
    ).bind(slug, expected),
  ]);
  return Boolean(results[1].meta?.changes);
}

/**
 * Validation for the agent-facing create path. Returns an error message, or
 * null when the request can be stored. Names follow the UI rule (lib/site.ts)
 * so every created note opens in the browser.
 */
export function validateCreate({
  siteName,
  encrypted,
  iv,
  salt,
  writeProtection,
}) {
  if (typeof siteName !== 'string' || !isSiteNameValid(siteName))
    return 'Invalid siteName: use 3-32 lowercase letters, digits or hyphens, starting with a letter or digit';
  if (
    !isBase64(encrypted, MAX_CONTENT_B64) ||
    encrypted.length < MIN_CONTENT_B64_LENGTH
  )
    return 'Invalid encrypted: expected base64 AES-GCM output (ciphertext + 16-byte tag)';
  if (!isBase64(iv, MAX_IV_B64) || iv.length !== CREATE_IV_B64_LENGTH)
    return 'Invalid iv: expected 12 random bytes, base64-encoded';
  if (!isBase64(salt, MAX_SALT_B64) || salt.length !== CREATE_SALT_B64_LENGTH)
    return 'Invalid salt: expected 16 random bytes, base64-encoded';
  return validateWriteProtection(writeProtection);
}

/**
 * Insert a note only if the slug is free. Never touches an existing note, so
 * agents get a write path that cannot overwrite or delete anyone's data.
 * Returns the creation time, or null when the slug is already taken.
 */
export async function createNote(
  env,
  slug,
  { content, iv, salt, writeProtection },
) {
  const invalid = validateWriteProtection(writeProtection);
  if (invalid) throw new Error(invalid);
  const now = Date.now();
  const result = await env.DB.prepare(
    `INSERT INTO notes (slug, content, iv, salt, size, access_count, created_at, updated_at, write_verifier, verifier_salt, verifier_scheme)
     VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?)
     ON CONFLICT(slug) DO NOTHING`,
  )
    .bind(
      slug,
      content,
      iv,
      salt,
      content.length,
      now,
      now,
      writeProtection.verifier,
      writeProtection.salt,
      writeProtection.scheme,
    )
    .run();
  return result.meta?.changes ? now : null;
}

export async function getNoteStatus(env, slug) {
  const row = await env.DB.prepare(
    'SELECT updated_at FROM notes WHERE slug = ?',
  )
    .bind(slug)
    .first();
  return { exists: Boolean(row), updatedAt: row?.updated_at };
}

/** Load the current ciphertext and count the access. Null if absent. */
export async function loadNote(env, slug) {
  await env.DB.prepare(
    'UPDATE notes SET access_count = access_count + 1 WHERE slug = ?',
  )
    .bind(slug)
    .run();

  const row = await env.DB.prepare(
    'SELECT content, iv, salt, access_count, updated_at, write_verifier, verifier_salt, verifier_scheme FROM notes WHERE slug = ?',
  )
    .bind(slug)
    .first();
  if (!row) return null;
  return {
    payload: {
      encrypted: row.content,
      iv: row.iv,
      salt: row.salt,
      version: 1,
    },
    writeProtection: row.write_verifier
      ? { salt: row.verifier_salt, scheme: row.verifier_scheme }
      : null,
    accessCount: row.access_count,
    updatedAt: row.updated_at,
  };
}

export async function listVersions(env, slug) {
  const rows = await env.DB.prepare(
    `SELECT content, iv, salt, created_at, size
     FROM note_versions
     WHERE slug = ?
     ORDER BY id DESC
     LIMIT ${VERSION_LIMIT}`,
  )
    .bind(slug)
    .all();

  return (rows.results || []).map((r, idx) => ({
    encrypted: r.content,
    iv: r.iv,
    salt: r.salt,
    timestamp: r.created_at,
    version: VERSION_LIMIT - idx,
    size: r.size,
  }));
}

/**
 * Handle an /api/* request.
 * Returns a Response, or null when the path is not an API path.
 */
export async function handleApiRequest(request, env) {
  const url = new URL(request.url);
  const segments = url.pathname.split('/').filter(Boolean);
  if (segments[0] !== 'api') return null;

  if (request.method === 'OPTIONS') {
    const cors = corsHeaders(request, env);
    const headers = new Headers(cors);
    applyCommonSecurityHeaders(headers);
    return new Response(null, { status: 204, headers });
  }

  const action = segments[1];

  if (action === 'health' && request.method === 'GET') {
    // Cheap DB ping; catches missing bindings early.
    await env.DB.prepare('SELECT 1').first();
    return json({ ok: true, now: Date.now() }, {}, request, env);
  }

  if (action === 'check' && request.method === 'GET') {
    const site = url.searchParams.get('site') ?? '';
    if (!isValidSlug(site))
      return json({ message: 'Invalid site' }, { status: 400 }, request, env);
    return json(await getNoteStatus(env, site), {}, request, env);
  }

  if (action === 'load' && request.method === 'POST') {
    const body = await parseJson(request);
    if (!body)
      return json({ message: 'Invalid JSON' }, { status: 400 }, request, env);

    const siteName = body?.siteName;
    if (!isValidSlug(siteName))
      return json(
        { message: 'Invalid siteName' },
        { status: 400 },
        request,
        env,
      );

    const note = await loadNote(env, siteName);
    if (!note) return json({ payload: null }, { status: 200 }, request, env);
    return json(note, {}, request, env);
  }

  if (action === 'save' && request.method === 'POST') {
    const body = await parseJson(request);
    if (!body)
      return json({ message: 'Invalid JSON' }, { status: 400 }, request, env);

    const siteName = body?.siteName;
    const encrypted = body?.encrypted;
    const iv = body?.iv;
    const salt = body?.salt;

    if (!isValidSlug(siteName))
      return json(
        { message: 'Invalid siteName' },
        { status: 400 },
        request,
        env,
      );
    if (!isBase64(encrypted, MAX_CONTENT_B64))
      return json(
        { message: 'Invalid encrypted' },
        { status: 400 },
        request,
        env,
      );
    if (!isBase64(iv, MAX_IV_B64))
      return json({ message: 'Invalid iv' }, { status: 400 }, request, env);
    if (!isBase64(salt, MAX_SALT_B64))
      return json({ message: 'Invalid salt' }, { status: 400 }, request, env);

    const state = await writeState(env, siteName);
    if (
      state?.write_verifier &&
      !(await verifyWriteKey(body.writeKey, state.write_verifier))
    )
      return json(
        { message: 'Write credential required or invalid' },
        { status: 403 },
        request,
        env,
      );
    if (
      !state ||
      (state.write_verifier && body.writeProtection !== undefined)
    ) {
      const invalid = validateWriteProtection(body.writeProtection);
      if (invalid)
        return json({ message: invalid }, { status: 400 }, request, env);
    }
    if (state && !state.write_verifier && body.writeProtection !== undefined)
      return json(
        {
          message:
            'Legacy notes keep their existing write behavior; reload the note',
        },
        { status: 409 },
        request,
        env,
      );
    const now = Date.now();
    const saved = await saveNote(
      env,
      siteName,
      { content: encrypted, iv, salt, now },
      state,
      body.writeProtection,
    );
    if (!saved)
      return json(
        { message: 'Note changed; reload and try again' },
        { status: 409 },
        request,
        env,
      );
    return json({ ok: true, updatedAt: now }, {}, request, env);
  }

  if (action === 'create' && request.method === 'POST') {
    const body = await parseJson(request);
    if (!body)
      return json({ message: 'Invalid JSON' }, { status: 400 }, request, env);

    const invalid = validateCreate(body);
    if (invalid)
      return json({ message: invalid }, { status: 400 }, request, env);

    const createdAt = await createNote(env, body.siteName, {
      content: body.encrypted,
      iv: body.iv,
      salt: body.salt,
      writeProtection: body.writeProtection,
    });
    if (!createdAt)
      return json(
        { message: 'Note already exists', siteName: body.siteName },
        { status: 409 },
        request,
        env,
      );
    return json(
      {
        ok: true,
        siteName: body.siteName,
        url: `${new URL(request.url).origin}/${body.siteName}`,
        updatedAt: createdAt,
      },
      { status: 201 },
      request,
      env,
    );
  }

  if (action === 'delete' && request.method === 'POST') {
    const body = await parseJson(request);
    if (!body)
      return json({ message: 'Invalid JSON' }, { status: 400 }, request, env);

    const siteName = body?.siteName;
    if (!isValidSlug(siteName))
      return json(
        { message: 'Invalid siteName' },
        { status: 400 },
        request,
        env,
      );
    const state = await writeState(env, siteName);
    if (!state) return json({ success: true }, {}, request, env);
    if (
      state.write_verifier &&
      !(await verifyWriteKey(body.writeKey, state.write_verifier))
    )
      return json(
        { message: 'Write credential required or invalid' },
        { status: 403 },
        request,
        env,
      );
    if (!(await deleteNote(env, siteName, state)))
      return json(
        { message: 'Note changed; reload and try again' },
        { status: 409 },
        request,
        env,
      );
    return json({ success: true }, {}, request, env);
  }

  if (action === 'versions') {
    if (request.method !== 'POST')
      return json(
        { message: 'Method Not Allowed' },
        { status: 405 },
        request,
        env,
      );

    const body = await parseJson(request);
    if (!body)
      return json({ message: 'Invalid JSON' }, { status: 400 }, request, env);

    const siteName = body?.siteName;
    if (!isValidSlug(siteName))
      return json(
        { message: 'Invalid siteName' },
        { status: 400 },
        request,
        env,
      );

    return json(
      { versions: await listVersions(env, siteName) },
      {},
      request,
      env,
    );
  }

  return json({ message: 'Not Found' }, { status: 404 }, request, env);
}
