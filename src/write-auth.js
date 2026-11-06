import { timingSafeEqual } from 'node:crypto';

function decodeBase64(value, bytes) {
  if (
    typeof value !== 'string' ||
    value.length !== Math.ceil(bytes / 3) * 4 ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(value)
  )
    return null;
  try {
    const decoded = atob(value);
    if (decoded.length !== bytes || btoa(decoded) !== value) return null;
    return Uint8Array.from(decoded, (char) => char.charCodeAt(0));
  } catch {
    return null;
  }
}

export function validateWriteProtection(value) {
  if (
    !value ||
    value.scheme !== 1 ||
    !decodeBase64(value.salt, 16) ||
    !decodeBase64(value.verifier, 32)
  )
    return 'Invalid writeProtection: require scheme 1, a 16-byte salt and a 32-byte verifier (canonical base64)';
  return null;
}

/** Only a key whose hash matches the stored verifier can authorize a write. */
export async function verifyWriteKey(key, verifier) {
  const input = decodeBase64(key, 32);
  const expected = decodeBase64(verifier, 32);
  if (!input || !expected) return false;
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', input));
  return timingSafeEqual(digest, expected);
}
