export interface WriteParameters {
  salt: string;
  scheme: 1;
}

export interface WriteProtection extends WriteParameters {
  verifier: string;
}

export interface WriteAccess {
  key: string;
  protection: WriteProtection;
}

function base64(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes));
}

/** A separate credential; never reuse the AES content key or content salt. */
export async function deriveWriteAccess(
  password: string,
  parameters?: WriteParameters,
): Promise<WriteAccess> {
  if (parameters && parameters.scheme !== 1)
    throw new Error('Unsupported write-protection scheme');
  const salt = parameters
    ? Uint8Array.from(atob(parameters.salt), (char) => char.charCodeAt(0))
    : crypto.getRandomValues(new Uint8Array(16));
  if (salt.length !== 16) throw new Error('Invalid write-protection salt');
  const domain = new TextEncoder().encode('protected-text/write-v1\0');
  const kdfSalt = new Uint8Array(domain.length + salt.length);
  kdfSalt.set(domain);
  kdfSalt.set(salt, domain.length);
  const material = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const key = new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt: kdfSalt, iterations: 100000, hash: 'SHA-256' },
      material,
      256,
    ),
  );
  const verifier = new Uint8Array(await crypto.subtle.digest('SHA-256', key));
  return {
    key: base64(key),
    protection: { scheme: 1, salt: base64(salt), verifier: base64(verifier) },
  };
}
