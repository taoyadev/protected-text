const SITE_REGEX = /^[a-z0-9][a-z0-9-]{2,31}$/;

// Top-level paths the Worker or Next.js serve themselves. A note with one of
// these names could never be opened, so the UI and /api/create refuse them.
// (Names containing dots, like llms.txt, already fail SITE_REGEX.)
const RESERVED_SITE_NAMES = new Set(['api', 'mcp', 'pro']);

export function normalizeSiteName(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/--+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function isSiteNameValid(name: string): boolean {
  return SITE_REGEX.test(name) && !RESERVED_SITE_NAMES.has(name);
}

// Lowercase base32: 32 symbols divide 256 evenly, so byte % 32 has no bias.
const UNGUESSABLE_ALPHABET = 'abcdefghijklmnopqrstuvwxyz234567';

/**
 * A note name nobody can guess: "note-" plus 16 random base32 characters
 * (80 bits). Anyone who knows a name can fetch its ciphertext, so names for
 * private notes should not be dictionary words.
 */
export function generateUnguessableSiteName(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  let suffix = '';
  for (const byte of bytes) suffix += UNGUESSABLE_ALPHABET[byte % 32];
  return `note-${suffix}`;
}

export function generateSiteNameHint(): string {
  const nouns = [
    'rocket',
    'mars',
    'starship',
    'tesla',
    'cyber',
    'neural',
    'quantum',
    'photon',
    'electron',
    'neuron',
    'fusion',
    'phoenix',
    'dragon',
    'falcon',
    'raptor',
    'titan',
    'nexus',
    'vortex',
    'matrix',
    'prism',
    'zenith',
    'odyssey',
    'apex',
    'cipher',
    'enigma',
    'cosmos',
    'nebula',
    'galaxy',
  ];

  const adjectives = [
    'epic',
    'mega',
    'ultra',
    'hyper',
    'turbo',
    'alpha',
    'omega',
    'prime',
    'max',
    'super',
    'quantum',
    'atomic',
    'cosmic',
    'electric',
    'neon',
    'blazing',
    'radical',
    'savage',
    'legendary',
    'infinite',
    'stealth',
    'shadow',
    'crimson',
    'azure',
    'obsidian',
    'titanium',
    'diamond',
  ];

  const word = `${adjectives[Math.floor(Math.random() * adjectives.length)]}-${
    nouns[Math.floor(Math.random() * nouns.length)]
  }`;
  return word.slice(0, 32);
}
