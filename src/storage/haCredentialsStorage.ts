export const HA_URL_STORAGE_KEY = 'esphome-canvas:ha-url:v1';
export const HA_TOKEN_STORAGE_KEY = 'esphome-canvas:ha-token:v1';

export interface HaCredentials {
  url: string;
  token: string;
}

export type HaUrlValidationResult =
  | { ok: true; url: string }
  | { ok: false; error: string };

/**
 * Normalizes a user-supplied Home Assistant base URL by trimming whitespace,
 * converting ws:// or wss:// to http:// or https://, stripping trailing slashes,
 * and stripping accidental `/api`, `/api/states`, or `/api/websocket` suffixes.
 */
export function normalizeHaBaseUrl(rawUrl: string): string {
  let cleaned = rawUrl.trim().replace(/\/+$/, '');
  cleaned = cleaned.replace(/^ws:\/\//i, 'http://').replace(/^wss:\/\//i, 'https://');
  cleaned = cleaned.replace(/\/api(?:\/(?:states|websocket))?$/i, '');
  return cleaned.replace(/\/+$/, '');
}

/**
 * Converts a validated HTTP(S) Home Assistant base URL into its `/api/websocket` endpoint URL,
 * preserving any reverse-proxy base path.
 */
export function toHaWebSocketUrl(baseUrl: string): string {
  const parsed = new URL(baseUrl);
  parsed.protocol = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
  const cleanPath = parsed.pathname.replace(/\/+$/, '');
  return `${parsed.protocol}//${parsed.host}${cleanPath === '/' ? '' : cleanPath}/api/websocket`;
}

export function validateHaBaseUrl(rawUrl: string): HaUrlValidationResult {
  const normalized = normalizeHaBaseUrl(rawUrl);
  if (!normalized) {
    return { ok: false, error: 'Enter your Home Assistant URL (e.g. http://homeassistant.local:8123).' };
  }

  if (!/^https?:\/\//i.test(normalized)) {
    return {
      ok: false,
      error: 'Home Assistant URL must start with http://, https://, ws://, or wss://.',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    return {
      ok: false,
      error: 'Enter a valid URL such as http://homeassistant.local:8123.',
    };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return {
      ok: false,
      error: 'Only http:// and https:// Home Assistant URLs are supported.',
    };
  }

  if (!parsed.host) {
    return {
      ok: false,
      error: 'Home Assistant URL must include a hostname or IP address.',
    };
  }

  const cleanPath = parsed.pathname.replace(/\/+$/, '');
  const cleanUrl = `${parsed.origin}${cleanPath === '/' ? '' : cleanPath}`;
  return { ok: true, url: cleanUrl };
}

export function readHaCredentials(): HaCredentials | null {
  try {
    const rawUrl = localStorage.getItem(HA_URL_STORAGE_KEY);
    const rawToken = localStorage.getItem(HA_TOKEN_STORAGE_KEY);
    if (!rawUrl || !rawToken) {
      return null;
    }

    const urlResult = validateHaBaseUrl(rawUrl);
    const trimmedToken = rawToken.trim();
    if (!urlResult.ok || !trimmedToken) {
      return null;
    }

    return {
      url: urlResult.url,
      token: trimmedToken,
    };
  } catch {
    return null;
  }
}

export function saveHaCredentials(credentials: HaCredentials): HaCredentials {
  const urlResult = validateHaBaseUrl(credentials.url);
  if (!urlResult.ok) {
    throw new Error(urlResult.error);
  }

  const trimmedToken = credentials.token.trim();
  if (!trimmedToken) {
    throw new Error('Enter a Home Assistant long-lived access token.');
  }

  localStorage.setItem(HA_URL_STORAGE_KEY, urlResult.url);
  localStorage.setItem(HA_TOKEN_STORAGE_KEY, trimmedToken);

  return {
    url: urlResult.url,
    token: trimmedToken,
  };
}

export function clearHaCredentials(): void {
  try {
    localStorage.removeItem(HA_URL_STORAGE_KEY);
    localStorage.removeItem(HA_TOKEN_STORAGE_KEY);
  } catch {
    // Ignore storage removal errors in restricted browser contexts
  }
}

export function formatHaHostDisplay(url: string): string {
  try {
    const parsed = new URL(url);
    const path = parsed.pathname.replace(/\/+$/, '');
    return `${parsed.host}${path && path !== '/' ? path : ''}`;
  } catch {
    return url.replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  }
}
