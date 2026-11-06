/**
 * MCP server at /mcp: Streamable HTTP, no authentication, no sessions.
 *
 * Dual-era, so it keeps no state between POSTs:
 *   - modern clients (2026-07-28) send no handshake; every request carries its
 *     protocol version in params._meta and in the MCP-Protocol-Version header.
 *   - legacy clients (2025-03-26 to 2025-11-25) start with `initialize` and
 *     then send plain requests. We never mint an Mcp-Session-Id.
 *
 * The tools move ciphertext only. Agents encrypt and decrypt in their own code
 * (see the SKILL.md resource), so no password or plaintext reaches the server.
 * The only write is create-only, like /api/create.
 */
import { applyCommonSecurityHeaders } from './http.js';
import {
  createNote,
  getNoteStatus,
  isValidSlug,
  listVersions,
  loadNote,
  validateCreate,
} from './index.js';
import { SKILL_NAME, SKILL_PATH, skillMarkdown } from './agent-skill.js';
import { generateUnguessableSiteName } from '../lib/site';

export const MCP_PATH = '/mcp';
export const SERVER_INFO = {
  name: 'protected-text',
  title: 'Protected Text',
  version: '1.1.0',
};

const MODERN_VERSIONS = ['2026-07-28'];
const LEGACY_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26'];
export const SUPPORTED_VERSIONS = [...MODERN_VERSIONS, ...LEGACY_VERSIONS];

const META_VERSION = 'io.modelcontextprotocol/protocolVersion';
const META_SERVER_INFO = 'io.modelcontextprotocol/serverInfo';

const PARSE_ERROR = -32700;
const INVALID_REQUEST = -32600;
const METHOD_NOT_FOUND = -32601;
const INVALID_PARAMS = -32602;
const INTERNAL_ERROR = -32603;
const RESOURCE_NOT_FOUND = -32002;
const HEADER_MISMATCH = -32020;
const UNSUPPORTED_VERSION = -32022;

export const INSTRUCTIONS =
  'Protected Text stores end-to-end encrypted notes. These tools only move ciphertext: ' +
  'encrypt before create_encrypted_note and decrypt after get_encrypted_note in your own code, ' +
  `using the parameters in the ${SKILL_NAME} SKILL.md resource (PBKDF2-SHA256 100,000 iterations, ` +
  'AES-256-GCM). Never send a password or plaintext to this server. ' +
  'Give the user the note URL and the password; they open it in a browser.';

const READ_NAME = {
  type: 'string',
  description:
    'Note name: the URL path after the domain, e.g. "my-note" for https://protected-text.com/my-note',
  minLength: 1,
  maxLength: 128,
  pattern: '^[A-Za-z0-9_-]+$',
};

const NO_ARGS = { type: 'object', properties: {}, additionalProperties: false };
const NAME_ARGS = {
  type: 'object',
  properties: { siteName: READ_NAME },
  required: ['siteName'],
  additionalProperties: false,
};
const READ_ONLY = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};

export const TOOLS = [
  {
    name: 'generate_note_name',
    title: 'Generate a private note name',
    description:
      'Return a random, unguessable note name ("note-" plus 16 base32 characters). Anyone who knows a name can download its ciphertext, so use one of these for private notes.',
    inputSchema: NO_ARGS,
    annotations: READ_ONLY,
  },
  {
    name: 'check_note',
    title: 'Check whether a note exists',
    description:
      'Report whether a note with this name exists and when it was last saved, without reading it.',
    inputSchema: NAME_ARGS,
    annotations: READ_ONLY,
  },
  {
    name: 'get_encrypted_note',
    title: 'Get the encrypted note',
    description:
      'Return the current ciphertext of a note: {encrypted, iv, salt} as base64. Decrypt it locally with the note password; the server cannot.',
    inputSchema: NAME_ARGS,
    // Reading counts the access, so it is not strictly side-effect free.
    annotations: { ...READ_ONLY, idempotentHint: false },
  },
  {
    name: 'list_note_versions',
    title: 'List earlier encrypted versions',
    description:
      'Return up to 10 earlier versions of a note, newest first, each encrypted like get_encrypted_note plus a timestamp in ms.',
    inputSchema: NAME_ARGS,
    annotations: READ_ONLY,
  },
  {
    name: 'create_encrypted_note',
    title: 'Create an encrypted note',
    description:
      'Store a NEW note that you already encrypted locally. Fails without changing anything if the name is taken. Returns the note URL to give the user together with the password.',
    inputSchema: {
      type: 'object',
      properties: {
        siteName: {
          type: 'string',
          description:
            '3-32 characters of a-z, 0-9 and "-", starting with a letter or digit. Use generate_note_name for a private note.',
          pattern: '^[a-z0-9][a-z0-9-]{2,31}$',
        },
        encrypted: {
          type: 'string',
          description:
            'base64 of AES-256-GCM ciphertext followed by the 16-byte tag',
        },
        iv: { type: 'string', description: 'base64 of the 12-byte IV' },
        salt: {
          type: 'string',
          description: 'base64 of the 16-byte PBKDF2 salt',
        },
        writeProtection: {
          type: 'object',
          description:
            'Required write-verifier metadata; derive separately from the password using SKILL.md. Never send the content key.',
          properties: {
            scheme: { type: 'integer', const: 1 },
            salt: { type: 'string', minLength: 24, maxLength: 24 },
            verifier: { type: 'string', minLength: 44, maxLength: 44 },
          },
          required: ['scheme', 'salt', 'verifier'],
          additionalProperties: false,
        },
      },
      required: ['siteName', 'encrypted', 'iv', 'salt', 'writeProtection'],
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
  },
];

function resources(origin) {
  return [
    {
      uri: `${origin}${SKILL_PATH}`,
      name: SKILL_NAME,
      title: 'How to encrypt, create and read Protected Text notes',
      mimeType: 'text/markdown',
    },
  ];
}

function httpResponse(status, body) {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Robots-Tag': 'noindex',
  });
  applyCommonSecurityHeaders(headers);
  if (status === 405) headers.set('Allow', 'POST');
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers,
  });
}

function rpcError(status, id, code, message, data) {
  const error =
    data === undefined ? { code, message } : { code, message, data };
  // A JSON-RPC error for a message we could not identify carries no id.
  const body =
    id === undefined
      ? { jsonrpc: '2.0', error }
      : { jsonrpc: '2.0', id, error };
  return httpResponse(status, body);
}

/** Mcp-Name and Mcp-Param-* values may use the =?base64?...?= sentinel. */
function decodeHeaderValue(value) {
  if (value === null) return null;
  const match = /^=\?base64\?(.*)\?=$/.exec(value);
  if (!match) return value;
  try {
    const binary = atob(match[1]);
    return new TextDecoder().decode(
      Uint8Array.from(binary, (char) => char.charCodeAt(0)),
    );
  } catch {
    return undefined;
  }
}

function toolResult(data) {
  return {
    content: [{ type: 'text', text: JSON.stringify(data) }],
    structuredContent: data,
  };
}

function toolError(message) {
  return { content: [{ type: 'text', text: message }], isError: true };
}

async function callTool(name, args, env, origin) {
  if (name === 'generate_note_name') {
    const siteName = generateUnguessableSiteName();
    return toolResult({ siteName, url: `${origin}/${siteName}` });
  }

  if (name === 'create_encrypted_note') {
    const invalid = validateCreate(args);
    if (invalid) return toolError(invalid);
    const updatedAt = await createNote(env, args.siteName, {
      content: args.encrypted,
      iv: args.iv,
      salt: args.salt,
      writeProtection: args.writeProtection,
    });
    if (!updatedAt)
      return toolError(
        `Note "${args.siteName}" already exists and was not changed. Pick another name.`,
      );
    return toolResult({
      ok: true,
      siteName: args.siteName,
      url: `${origin}/${args.siteName}`,
      updatedAt,
    });
  }

  const siteName = args.siteName;
  if (!isValidSlug(siteName))
    return toolError(
      'Invalid siteName: use letters, digits, "-" or "_", 1-128 characters',
    );

  if (name === 'check_note')
    return toolResult(await getNoteStatus(env, siteName));

  if (name === 'get_encrypted_note') {
    const note = await loadNote(env, siteName);
    if (!note) return toolResult({ exists: false, siteName, payload: null });
    return toolResult({
      exists: true,
      siteName,
      url: `${origin}/${siteName}`,
      payload: note.payload,
      updatedAt: note.updatedAt,
    });
  }

  // list_note_versions
  return toolResult({ siteName, versions: await listVersions(env, siteName) });
}

/**
 * Run one JSON-RPC method. Returns { result } or { error: [status, code, message, data?] }.
 */
async function dispatch(method, params, { env, origin, modern }) {
  if (method === 'initialize' && !modern) {
    const requested = params.protocolVersion;
    return {
      result: {
        protocolVersion: LEGACY_VERSIONS.includes(requested)
          ? requested
          : LEGACY_VERSIONS[0],
        capabilities: {
          tools: { listChanged: false },
          resources: { listChanged: false },
        },
        serverInfo: SERVER_INFO,
        instructions: INSTRUCTIONS,
      },
    };
  }

  if (method === 'server/discover' && modern) {
    return {
      result: {
        supportedVersions: SUPPORTED_VERSIONS,
        capabilities: { tools: {}, resources: {} },
        instructions: INSTRUCTIONS,
      },
    };
  }

  if (method === 'ping' && !modern) return { result: {} };

  if (method === 'tools/list') return { result: { tools: TOOLS } };

  if (method === 'tools/call') {
    const tool = TOOLS.find((t) => t.name === params.name);
    if (!tool)
      return { error: [200, INVALID_PARAMS, `Unknown tool: ${params.name}`] };
    const args =
      params.arguments && typeof params.arguments === 'object'
        ? params.arguments
        : {};
    return { result: await callTool(tool.name, args, env, origin) };
  }

  if (method === 'resources/list')
    return { result: { resources: resources(origin) } };

  if (method === 'resources/read') {
    const resource = resources(origin).find((r) => r.uri === params.uri);
    if (!resource)
      return {
        error: [
          200,
          RESOURCE_NOT_FOUND,
          'Resource not found',
          { uri: params.uri },
        ],
      };
    return {
      result: {
        contents: [
          {
            uri: resource.uri,
            mimeType: resource.mimeType,
            text: skillMarkdown(origin),
          },
        ],
      },
    };
  }

  // Modern servers answer unknown methods with HTTP 404 so clients can tell
  // them apart from servers that do not host /mcp at all.
  return {
    error: [
      modern ? 404 : 200,
      METHOD_NOT_FOUND,
      `Method not found: ${method}`,
    ],
  };
}

/**
 * Modern requests mirror body fields into headers; a mismatch means some hop
 * may be routing on a value the server would not execute. Returns an error
 * message, or null when the headers agree with the body.
 */
function headerMismatch(request, message, version) {
  if (request.headers.get('MCP-Protocol-Version') !== version)
    return 'MCP-Protocol-Version header does not match params._meta';
  if (request.headers.get('Mcp-Method') !== message.method)
    return 'Mcp-Method header does not match the request method';
  const nameField = {
    'tools/call': 'name',
    'resources/read': 'uri',
    'prompts/get': 'name',
  }[message.method];
  if (nameField) {
    const header = decodeHeaderValue(request.headers.get('Mcp-Name'));
    if (header !== message.params?.[nameField])
      return 'Mcp-Name header does not match the request body';
  }
  return null;
}

export async function handleMcpRequest(request, env) {
  const url = new URL(request.url);
  if (request.method !== 'POST') return httpResponse(405);

  // DNS-rebinding guard from the transport spec. Server-side clients send no
  // Origin; a browser page may only call us from our own origin.
  const origin = request.headers.get('Origin');
  if (origin && origin !== url.origin)
    return rpcError(403, undefined, INVALID_REQUEST, 'Origin not allowed');

  let message;
  try {
    message = await request.json();
  } catch {
    return rpcError(400, null, PARSE_ERROR, 'Parse error');
  }
  if (
    !message ||
    typeof message !== 'object' ||
    Array.isArray(message) ||
    message.jsonrpc !== '2.0' ||
    typeof message.method !== 'string'
  )
    return rpcError(
      400,
      null,
      INVALID_REQUEST,
      'Expected one JSON-RPC 2.0 message',
    );

  // Notifications (no id) need no answer; there is no session to update.
  if (!('id' in message)) return httpResponse(202);

  const { id } = message;
  const params =
    message.params && typeof message.params === 'object' ? message.params : {};
  const metaVersion = params._meta?.[META_VERSION];
  const headerVersion = request.headers.get('MCP-Protocol-Version');

  // Only modern clients put the version in _meta. Legacy clients send it in
  // the header after initialize (2025-06-18 and later) or not at all.
  const modern = metaVersion !== undefined;
  const version = modern ? metaVersion : headerVersion;
  if (version !== null && !SUPPORTED_VERSIONS.includes(version))
    return rpcError(
      400,
      id,
      UNSUPPORTED_VERSION,
      'Unsupported protocol version',
      {
        supported: SUPPORTED_VERSIONS,
        requested: version,
      },
    );
  if (modern) {
    const mismatch = headerMismatch(request, message, metaVersion);
    if (mismatch)
      return rpcError(400, id, HEADER_MISMATCH, `Header mismatch: ${mismatch}`);
  } else if (MODERN_VERSIONS.includes(headerVersion)) {
    return rpcError(
      400,
      id,
      HEADER_MISMATCH,
      `Header mismatch: ${META_VERSION} missing from params._meta`,
    );
  }

  let outcome;
  try {
    outcome = await dispatch(message.method, params, {
      env,
      origin: url.origin,
      modern: modern && MODERN_VERSIONS.includes(metaVersion),
    });
  } catch (error) {
    console.error('mcp', message.method, error);
    return rpcError(500, id, INTERNAL_ERROR, 'Internal error');
  }
  if (outcome.error) {
    const [status, code, text, data] = outcome.error;
    return rpcError(status, id, code, text, data);
  }

  const result =
    modern && MODERN_VERSIONS.includes(metaVersion)
      ? {
          resultType: 'complete',
          ...outcome.result,
          _meta: { [META_SERVER_INFO]: SERVER_INFO },
        }
      : outcome.result;
  return httpResponse(200, { jsonrpc: '2.0', id, result });
}
