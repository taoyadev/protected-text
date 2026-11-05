import { describe, expect, it } from 'vitest';
import { decryptContent, encryptContent } from '@/lib/crypto';

/**
 * Notes created by the interim "CloudNote" UI (public/note.js, live on
 * protected-text.com between the 2026-11-05 cutover and this restore) must
 * still open in the restored editor.
 *
 * This reproduces that UI's encryption exactly — PBKDF2-SHA256, 100,000
 * iterations, a 16-byte salt, AES-256-GCM with a 12-byte IV, base64 fields —
 * and then decrypts it with lib/crypto.ts. It fails if either side's crypto
 * parameters drift, which would make stored notes unreadable.
 */
const KDF_ITERATIONS = 100_000;

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function deriveKeyLikeCloudNote(password: string, salt: Uint8Array) {
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations: KDF_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

async function encryptLikeCloudNote(plaintext: string, password: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKeyLikeCloudNote(password, salt);
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    new TextEncoder().encode(plaintext),
  );

  return {
    encrypted: bytesToBase64(new Uint8Array(ciphertext)),
    iv: bytesToBase64(iv),
    salt: bytesToBase64(salt),
    version: 1,
  };
}

describe('CloudNote (public/note.js) <-> lib/crypto.ts compatibility', () => {
  it('decrypts a note written by the CloudNote UI', async () => {
    const plaintext = 'line one\nline two — unicode ✓\ttab';
    const password = 'correct horse battery staple';

    const payload = await encryptLikeCloudNote(plaintext, password);
    await expect(decryptContent(payload, password)).resolves.toBe(plaintext);
  });

  it('decrypts an empty note', async () => {
    const payload = await encryptLikeCloudNote('', 'pw');
    await expect(decryptContent(payload, 'pw')).resolves.toBe('');
  });

  it('rejects the wrong password instead of returning garbage', async () => {
    const payload = await encryptLikeCloudNote('secret', 'right-password');
    await expect(decryptContent(payload, 'wrong-password')).rejects.toThrow();
  });

  it('uses the same field encoding in both directions', async () => {
    const ours = await encryptContent('round trip', 'pw');
    const theirs = await encryptLikeCloudNote('round trip', 'pw');

    // 16-byte salt and 12-byte IV, base64-encoded, on both sides.
    expect(base64ToBytes(ours.salt)).toHaveLength(16);
    expect(base64ToBytes(theirs.salt)).toHaveLength(16);
    expect(base64ToBytes(ours.iv)).toHaveLength(12);
    expect(base64ToBytes(theirs.iv)).toHaveLength(12);

    // And a payload from lib/crypto.ts decrypts with the CloudNote routine.
    const key = await deriveKeyLikeCloudNote(
      'pw',
      base64ToBytes(ours.salt) as unknown as Uint8Array,
    );
    const decrypted = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: base64ToBytes(ours.iv) as BufferSource },
      key,
      base64ToBytes(ours.encrypted) as BufferSource,
    );
    expect(new TextDecoder().decode(decrypted)).toBe('round trip');
  });
});
