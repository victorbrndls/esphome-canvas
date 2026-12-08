export const DEFAULT_API_ENCRYPTION_SECRET_NAME = 'api_encryption_key';

/**
 * Generates a cryptographically random 32-byte Base64-encoded Noise PSK.
 */
export function generateApiEncryptionKey(): string {
  const bytes = new Uint8Array(32);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }

  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

/**
 * Normalizes a pasted Noise key by trimming whitespace, stripping an optional
 * `key:` YAML prefix, and removing matching surrounding single or double quotes.
 */
export function normalizeNoiseKeyInput(raw: string): string {
  let cleaned = raw.trim().replace(/^key\s*:\s*/i, '').trim();
  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'"))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  return cleaned;
}

/**
 * Validates that a string is a 32-byte Base64-encoded ESPHome Noise key.
 */
export function isValidBase64NoiseKey(raw: string): boolean {
  const normalized = normalizeNoiseKeyInput(raw);
  if (!/^[A-Za-z0-9+/]{43}=$/.test(normalized)) {
    return false;
  }
  try {
    return atob(normalized).length === 32;
  } catch {
    return false;
  }
}

/**
 * Parses a user-entered secret name (optionally prefixed with `!secret `) into a valid identifier.
 */
export function parseSecretNameInput(raw: string): string | null {
  const cleaned = raw.trim().replace(/^!secret\s+/i, '').trim();
  return /^[a-zA-Z0-9_]+$/.test(cleaned) ? cleaned : null;
}

/**
 * Sanitizes an arbitrary secret name value into a valid YAML `!secret` identifier.
 */
export function sanitizeSecretName(
  raw: unknown,
  fallback = DEFAULT_API_ENCRYPTION_SECRET_NAME
): string {
  if (typeof raw !== 'string') {
    return fallback;
  }
  const parsed = parseSecretNameInput(raw);
  if (parsed) {
    return parsed;
  }
  const cleaned = raw
    .trim()
    .replace(/^!secret\s+/i, '')
    .replace(/[^a-zA-Z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return /^[a-zA-Z0-9_]+$/.test(cleaned) ? cleaned : fallback;
}
