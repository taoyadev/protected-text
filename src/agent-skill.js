/**
 * The agent guide, published as an Agent Skill (SKILL.md) and reused by
 * llms-full.txt and the MCP server's resource.
 *
 * It is the contract for anything that writes notes without the web UI, so
 * the encryption table must match lib/crypto.ts exactly. tests/agent.test.ts
 * runs the JavaScript block below against lib/crypto.ts in both directions.
 */
export const SKILL_NAME = 'protected-text';
export const SKILL_PATH = `/.well-known/agent-skills/${SKILL_NAME}/SKILL.md`;
export const SKILL_DESCRIPTION =
  'Create and read end-to-end encrypted notes on Protected Text. Use when a user wants to store or share text privately behind a password, or gives you a Protected Text note link and its password.';

export const MAX_ENCRYPTED_BASE64 = 800_000;

export function skillMarkdown(origin) {
  return `---
name: ${SKILL_NAME}
description: ${SKILL_DESCRIPTION}
---

# Protected Text: encrypted notes for agents

Protected Text (${origin}) stores notes that are encrypted before they leave
the writer's device. The server stores ciphertext and write-verifier metadata,
and cannot read note content.
Agents work the same way: encrypt and decrypt in your own code, and never send
a password or plaintext to any server, including this one.

## Encryption format

Every note uses exactly these parameters. A note encrypted any other way will
not open in the browser.

| Part | Value |
| --- | --- |
| Key | PBKDF2-HMAC-SHA256 over the UTF-8 password, 100,000 iterations, 32-byte key |
| Salt | 16 random bytes, new for every note |
| Cipher | AES-256-GCM, no additional data |
| IV | 12 random bytes, new for every note |
| \`encrypted\` | ciphertext followed by the 16-byte GCM tag (what Web Crypto returns) |
| Encoding | standard base64 with padding for \`encrypted\`, \`iv\` and \`salt\` |
| Plaintext | UTF-8 text |

## Create a note

1. Pick a name: 3-32 characters from \`a-z\`, \`0-9\` and \`-\`, starting with a
   letter or digit. \`api\`, \`mcp\` and \`pro\` are reserved. Anyone who knows a
   name can download its ciphertext and try passwords offline, so for a private
   note use a random name (\`note-\` plus 16 random base32 characters, as in the
   examples) and a long password.
2. Encrypt the text and derive independent write-protection metadata with the code below.
3. \`POST ${origin}/api/create\` with JSON
   \`{"siteName": "...", "encrypted": "...", "iv": "...", "salt": "...", "writeProtection": {"scheme": 1, "salt": "...", "verifier": "..."}}\`.
   - \`201\`: \`{"ok": true, "siteName": "...", "url": "...", "updatedAt": <ms>}\`
   - \`409\`: the name is taken. Nothing was changed; pick another name.
   - \`400\`: \`{"message": "..."}\` names the malformed field.
4. Give the user the note URL and the password. They open the URL in a browser
   and type the password, and the page decrypts the note locally.

The agent API only creates notes. It never changes or deletes an existing
note; the user does that in the browser editor.

New notes require write protection. Scheme 1 derives a separate 32-byte write
key with PBKDF2-SHA256, 100,000 iterations, using the UTF-8 prefix
\`protected-text/write-v1\`, a zero byte, and an independent random 16-byte salt.
Store only SHA-256 of that key as the verifier. The browser derives the write
key after unlocking and uses it to authorize saves and deletes. Never reuse or
send the AES content key. Older unbound notes keep their legacy write behavior;
this change does not assign them an owner.

## Read a note

1. \`POST ${origin}/api/load\` with \`{"siteName": "..."}\`. The response is
   \`{"payload": {"encrypted": "...", "iv": "...", "salt": "...", "version": 1}, "updatedAt": <ms>}\`,
   or \`{"payload": null}\` when no note has that name.
2. Decrypt with the note password. A wrong password makes the AES-GCM tag
   check fail. Passwords cannot be recovered or reset.

\`POST ${origin}/api/versions\` with \`{"siteName": "..."}\` returns up to 10
earlier versions, newest first, in the same format plus \`timestamp\`.
\`GET ${origin}/api/check?site=<name>\` returns \`{"exists": true}\` or
\`{"exists": false}\` without reading the note.

Limits: \`encrypted\` is at most ${MAX_ENCRYPTED_BASE64.toLocaleString('en-US')} base64 characters (about
600 KB of text). Send a \`User-Agent\` header that names your agent: some
default library user agents (for example Python-urllib) are blocked.

## JavaScript (Node 18+, Deno, Bun, browsers, Workers)

\`\`\`js
const ITERATIONS = 100000;

function toBase64(bytes) {
  let binary = '';
  for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64(text) {
  return Uint8Array.from(atob(text), (char) => char.charCodeAt(0));
}

async function deriveKey(password, salt) {
  const base = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: ITERATIONS, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

async function encryptNote(text, password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(password, salt);
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    new TextEncoder().encode(text),
  );
  const writeSalt = crypto.getRandomValues(new Uint8Array(16));
  const prefix = new TextEncoder().encode('protected-text/write-v1\\0');
  const kdfSalt = new Uint8Array(prefix.length + writeSalt.length);
  kdfSalt.set(prefix);
  kdfSalt.set(writeSalt, prefix.length);
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(password),
    'PBKDF2', false, ['deriveBits']);
  const writeKey = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: kdfSalt,
    iterations: 100000, hash: 'SHA-256' }, material, 256);
  const verifier = await crypto.subtle.digest('SHA-256', writeKey);
  return { encrypted: toBase64(encrypted), iv: toBase64(iv), salt: toBase64(salt),
    writeProtection: { scheme: 1, salt: toBase64(writeSalt), verifier: toBase64(verifier) } };
}

async function decryptNote(payload, password) {
  const key = await deriveKey(password, fromBase64(payload.salt));
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: fromBase64(payload.iv) },
    key,
    fromBase64(payload.encrypted),
  );
  return new TextDecoder().decode(plain);
}
\`\`\`

\`\`\`js
const alphabet = 'abcdefghijklmnopqrstuvwxyz234567';
const siteName =
  'note-' +
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => alphabet[b % 32]).join('');

const response = await fetch('${origin}/api/create', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'User-Agent': 'my-agent/1.0' },
  body: JSON.stringify({ siteName, ...(await encryptNote('my text', 'a long password')) }),
});
console.log(response.status, await response.json()); // 201 { ok: true, url: ... }

const loaded = await fetch('${origin}/api/load', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'User-Agent': 'my-agent/1.0' },
  body: JSON.stringify({ siteName }),
}).then((r) => r.json());
console.log(await decryptNote(loaded.payload, 'a long password')); // my text
\`\`\`

## Python (\`pip install cryptography\`)

\`\`\`python
import base64, hashlib, json, os, secrets, urllib.request

from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC

ORIGIN = "${origin}"
HEADERS = {"Content-Type": "application/json", "User-Agent": "my-agent/1.0"}


def _key(password: str, salt: bytes) -> bytes:
    kdf = PBKDF2HMAC(algorithm=hashes.SHA256(), length=32, salt=salt, iterations=100_000)
    return kdf.derive(password.encode("utf-8"))


def encrypt_note(text: str, password: str) -> dict:
    salt, iv = os.urandom(16), os.urandom(12)
    encrypted = AESGCM(_key(password, salt)).encrypt(iv, text.encode("utf-8"), None)
    b64 = lambda data: base64.b64encode(data).decode("ascii")
    write_salt = os.urandom(16)
    write_key = _key(password, b"protected-text/write-v1\\x00" + write_salt)
    return {"encrypted": b64(encrypted), "iv": b64(iv), "salt": b64(salt),
            "writeProtection": {"scheme": 1, "salt": b64(write_salt),
                                "verifier": b64(hashlib.sha256(write_key).digest())}}


def decrypt_note(payload: dict, password: str) -> str:
    raw = lambda field: base64.b64decode(payload[field])
    plain = AESGCM(_key(password, raw("salt"))).decrypt(raw("iv"), raw("encrypted"), None)
    return plain.decode("utf-8")


def post(path: str, body: dict) -> dict:
    request = urllib.request.Request(ORIGIN + path, json.dumps(body).encode(), HEADERS)
    with urllib.request.urlopen(request) as response:
        return json.load(response)


name = "note-" + "".join(secrets.choice("abcdefghijklmnopqrstuvwxyz234567") for _ in range(16))
print(post("/api/create", {"siteName": name, **encrypt_note("my text", "a long password")}))
print(decrypt_note(post("/api/load", {"siteName": name})["payload"], "a long password"))
\`\`\`

## Other interfaces

- MCP server: \`${origin}/mcp\` (Streamable HTTP, no authentication). Tools:
  \`generate_note_name\`, \`check_note\`, \`get_encrypted_note\`,
  \`list_note_versions\`, \`create_encrypted_note\`. They move ciphertext only,
  so you still encrypt and decrypt with the code above.
- OpenAPI description: ${origin}/openapi.json
- In a browser, Protected Text pages register WebMCP tools
  (\`document.modelContext\`): \`open_protected_note\` and
  \`generate_private_note_name\` on every page, plus \`read_open_note\` and
  \`write_open_note\` once the user has unlocked a note. Those run inside the
  user's page, where the note is already decrypted.
`;
}
