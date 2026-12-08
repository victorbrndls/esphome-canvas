import { hasMdiEntry, normalizeMdiIconId } from '../data/mdiIcons';
import {
  HA_ENTITY_DOMAINS,
  HaCatalogEntity,
  HaEntityDomain,
} from '../data/mockEntities';
import { validateHaBaseUrl } from '../storage/haCredentialsStorage';
import { isDimmableLight } from '../utils/tileCatalog';

export const HA_COVER_SUPPORT_SET_POSITION = 4;
export const HA_LIGHT_LEGACY_SUPPORT_BRIGHTNESS = 1;

const DEFAULT_FETCH_TIMEOUT_MS = 12000;

export type HaErrorKind =
  | 'invalid_url'
  | 'missing_token'
  | 'auth'
  | 'cors_or_network'
  | 'mixed_content'
  | 'timeout'
  | 'http_error'
  | 'invalid_payload';

export interface HaConnectionError {
  kind: HaErrorKind;
  title: string;
  detail: string;
  statusCode?: number;
  corsOriginSnippet?: string;
}

export type FetchHaStatesResult =
  | {
      ok: true;
      url: string;
      entities: HaCatalogEntity[];
      totalRawStates: number;
    }
  | {
      ok: false;
      error: HaConnectionError;
    };

export interface FetchHaStatesOptions {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  signal?: AbortSignal;
  pageOrigin?: string;
  pageProtocol?: string;
}

const SUPPORTED_DOMAIN_SET = new Set<string>(HA_ENTITY_DOMAINS);

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizeIsoTimestamp(value: unknown): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const trimmed = value.trim();
  if (!trimmed || Number.isNaN(Date.parse(trimmed))) {
    return undefined;
  }
  return trimmed;
}

function resolveBrowserOrigin(explicitOrigin?: string): string {
  const candidate =
    explicitOrigin ??
    (typeof window !== 'undefined' && window.location ? window.location.origin : undefined);

  if (!candidate || candidate === 'null') {
    return 'http://localhost:5173';
  }
  return candidate;
}

function resolveBrowserProtocol(explicitProtocol?: string): string | undefined {
  if (explicitProtocol) {
    return explicitProtocol;
  }
  if (typeof window !== 'undefined' && window.location) {
    return window.location.protocol;
  }
  return undefined;
}

export function buildCorsYamlSnippet(origin?: string): string {
  const resolvedOrigin = resolveBrowserOrigin(origin);
  return `http:\n  cors_allowed_origins:\n    - ${resolvedOrigin}`;
}

export const HA_STATES_JINJA_TEMPLATE = `{%- set ns = namespace(items=[]) -%}
{%- for d in ['light','switch','input_boolean','cover','sensor','binary_sensor','button','automation','scene','script'] -%}
{%- for s in states[d] -%}
{%- set ns.items = ns.items + [{
  'entity_id': s.entity_id,
  'state': s.state,
  'last_changed': s.last_changed.isoformat(),
  'last_updated': s.last_updated.isoformat(),
  'attributes': {
    'friendly_name': s.attributes.friendly_name | default(none),
    'device_class': s.attributes.device_class | default(none),
    'icon': s.attributes.icon | default(none),
    'unit_of_measurement': s.attributes.unit_of_measurement | default(none),
    'supported_color_modes': (s.attributes.supported_color_modes | map('string') | list) if s.attributes.supported_color_modes is defined and s.attributes.supported_color_modes is not none else none,
    'supported_features': s.attributes.supported_features | default(none),
    'brightness': s.attributes.brightness | default(none),
    'current_position': s.attributes.current_position | default(none),
    'restored': s.attributes.restored | default(none)
  }
}] -%}
{%- endfor -%}
{%- endfor -%}
{{ ns.items | to_json }}`;

export function buildCurlStatesSnippet(rawUrl?: string): string {
  const validation = validateHaBaseUrl(rawUrl ?? '');
  const baseUrl = validation.ok ? validation.url : 'http://homeassistant.local:8123';
  const endpoint = `${baseUrl}/api/states`;
  return `curl -sS -H "Authorization: Bearer <YOUR_HA_TOKEN>" "${endpoint}" > ha-states.json`;
}

export type ParseHaSnapshotResult =
  | {
      ok: true;
      entities: HaCatalogEntity[];
      totalRawStates: number;
    }
  | {
      ok: false;
      error: string;
    };

export function parseHaStatesSnapshotJson(rawText: string): ParseHaSnapshotResult {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return {
      ok: false,
      error: 'Paste the JSON output from Home Assistant or upload a .json file.',
    };
  }

  const fenceMatch = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  const unwrapped = (fenceMatch ? fenceMatch[1] : trimmed).trim();

  if (!unwrapped) {
    return {
      ok: false,
      error: 'Paste the JSON output from Home Assistant or upload a .json file.',
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(unwrapped);
  } catch {
    if (unwrapped.includes('{%') || unwrapped.includes('{{')) {
      return {
        ok: false,
        error:
          'It looks like you pasted the Jinja2 template itself. Paste it into Home Assistant → Developer Tools → Template first, then copy the rendered JSON array on the right.',
      };
    }

    return {
      ok: false,
      error:
        'Invalid JSON. Copy the full JSON array (starting with [ and ending with ]) from Home Assistant.',
    };
  }

  const arrayPayload = Array.isArray(parsed)
    ? parsed
    : isPlainRecord(parsed) && Array.isArray(parsed.states)
      ? parsed.states
      : isPlainRecord(parsed) && Array.isArray(parsed.entities)
        ? parsed.entities
        : null;

  if (!arrayPayload) {
    return {
      ok: false,
      error:
        'Expected a JSON array of Home Assistant entity states (from Developer Tools → Template or /api/states).',
    };
  }

  const normalized = normalizeHaStatesPayload(arrayPayload);
  if (!normalized) {
    return {
      ok: false,
      error:
        'Expected a JSON array of Home Assistant entity states (from Developer Tools → Template or /api/states).',
    };
  }

  if (normalized.entities.length === 0) {
    return {
      ok: false,
      error:
        'No supported entities found in this JSON snapshot. Supported domains: light, switch, input_boolean, cover, sensor, binary_sensor, button, automation, scene, and script.',
    };
  }

  return {
    ok: true,
    entities: normalized.entities,
    totalRawStates: normalized.totalRawStates,
  };
}

function humanizeObjectId(objectId: string): string {
  const words = objectId
    .split(/[_-]+/)
    .map((part) => part.trim())
    .filter(Boolean);

  if (words.length === 0) {
    return objectId;
  }

  return words
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

function isDiagnosticEntity(
  domain: HaEntityDomain,
  objectId: string,
  state: string,
  attrs: Record<string, unknown>,
  deviceClass?: string
): boolean {
  if (attrs.restored === true && state === 'unavailable') {
    return true;
  }
  if (domain === 'button') {
    return deviceClass === 'identify' || /_identify$/i.test(objectId);
  }
  if (domain === 'switch') {
    return /(_child_lock|_backlight_mode|_do_not_disturb|_indicator|_permit_join)$/i.test(
      objectId
    );
  }
  if (domain === 'binary_sensor') {
    return (
      deviceClass === 'tamper' ||
      deviceClass === 'battery' ||
      /(_tamper|_battery_low)$/i.test(objectId)
    );
  }
  if (domain === 'sensor') {
    return /_linkquality$/i.test(objectId);
  }
  return false;
}

function inferDefaultIcon(
  domain: HaEntityDomain,
  deviceClass: string | undefined,
  friendlyName: string,
  objectId: string,
  isDimmerLight: boolean,
  unitOfMeasurement?: string
): string {
  const dc = deviceClass ?? '';
  const hint = `${friendlyName} ${objectId}`.toLowerCase();

  switch (domain) {
    case 'light':
      if (hint.includes('led strip') || hint.includes('strip')) {
        return 'mdi:led-strip-variant';
      }
      if (hint.includes('ceiling')) {
        return 'mdi:ceiling-light';
      }
      if (hint.includes('floor')) {
        return 'mdi:floor-lamp';
      }
      if (hint.includes('lamp')) {
        return 'mdi:lamp';
      }
      return isDimmerLight ? 'mdi:brightness-6' : 'mdi:lightbulb';
    case 'switch':
      if (dc === 'outlet' || /\b(plug|socket|outlet|tomada)\b/.test(hint)) {
        return 'mdi:power-plug-outline';
      }
      if (/child_lock/.test(hint)) {
        return 'mdi:account-lock';
      }
      return 'mdi:toggle-switch-outline';
    case 'input_boolean':
      return 'mdi:toggle-switch-outline';
    case 'cover':
      if (dc === 'curtain' || hint.includes('curtain') || hint.includes('cortina')) {
        return 'mdi:curtains';
      }
      if (dc === 'shutter' || hint.includes('shutter') || hint.includes('persiana')) {
        return 'mdi:window-shutter';
      }
      if (dc === 'garage' || hint.includes('garage') || hint.includes('garagem')) {
        return 'mdi:garage-variant';
      }
      if (
        dc === 'door' ||
        dc === 'gate' ||
        /\b(door|gate|portao|portão)\b/.test(hint)
      ) {
        return 'mdi:door-open';
      }
      return 'mdi:blinds';
    case 'sensor': {
      if (dc === 'battery') return 'mdi:battery';
      if (dc === 'temperature') return 'mdi:thermometer';
      if (dc === 'humidity') return 'mdi:water-percent';
      if (dc === 'power' || dc === 'energy') return 'mdi:flash-outline';
      if (dc === 'voltage') return 'mdi:sine-wave';
      if (dc === 'current') return 'mdi:current-ac';
      if (dc === 'illuminance') return 'mdi:brightness-5';
      if (dc === 'monetary') return 'mdi:cash';
      if (dc === 'data_size') return 'mdi:database-outline';
      if (dc === 'timestamp' || dc === 'duration') return 'mdi:clock-outline';

      const normalizedUnit = unitOfMeasurement?.trim().toLowerCase() ?? '';
      if (normalizedUnit === '°c' || normalizedUnit === '°f' || normalizedUnit === 'k') {
        return 'mdi:thermometer';
      }
      if (
        normalizedUnit === 'w' ||
        normalizedUnit === 'kw' ||
        normalizedUnit === 'wh' ||
        normalizedUnit === 'kwh'
      ) {
        return 'mdi:flash-outline';
      }
      if (normalizedUnit === 'v' || normalizedUnit === 'mv') {
        return 'mdi:sine-wave';
      }
      if (normalizedUnit === 'a' || normalizedUnit === 'ma') {
        return 'mdi:current-ac';
      }
      if (normalizedUnit === 'lx') {
        return 'mdi:brightness-5';
      }
      if (
        normalizedUnit === 'brl' ||
        normalizedUnit === 'usd' ||
        normalizedUnit === 'eur' ||
        normalizedUnit === 'r$'
      ) {
        return 'mdi:cash';
      }
      if (
        normalizedUnit === 'b' ||
        normalizedUnit === 'kb' ||
        normalizedUnit === 'mb' ||
        normalizedUnit === 'gb' ||
        normalizedUnit === 'kib' ||
        normalizedUnit === 'mib' ||
        normalizedUnit === 'gib'
      ) {
        return 'mdi:database-outline';
      }
      if (normalizedUnit === '%') {
        if (/\bbattery\b/.test(hint)) return 'mdi:battery';
        if (/\bcpu\b/.test(hint)) return 'mdi:cpu-64-bit';
        if (/\bmemory\b|\bram\b/.test(hint)) return 'mdi:memory';
        if (/\bdisk\b/.test(hint)) return 'mdi:server-network';
        return 'mdi:water-percent';
      }
      return 'mdi:circle-outline';
    }
    case 'binary_sensor':
      if (dc === 'door' || dc === 'window' || dc === 'opening') return 'mdi:door-open';
      if (dc === 'garage_door') return 'mdi:garage-variant';
      if (dc === 'motion' || dc === 'occupancy' || dc === 'presence') {
        return 'mdi:motion-sensor';
      }
      if (dc === 'vibration') return 'mdi:vibrate';
      if (dc === 'connectivity') return 'mdi:lan-connect';
      if (dc === 'battery') return 'mdi:battery-alert-variant-outline';
      if (dc === 'tamper' || dc === 'safety' || dc === 'problem') {
        return 'mdi:shield-alert-outline';
      }
      if (dc === 'lock') return 'mdi:account-lock';
      if (dc === 'power' || dc === 'plug') return 'mdi:flash-outline';
      return 'mdi:bell-outline';
    case 'button':
      if (dc === 'restart' || /\brestart\b/.test(hint)) return 'mdi:restart';
      return 'mdi:gesture-tap-button';
    case 'automation':
      return 'mdi:robot-outline';
    case 'scene':
      return 'mdi:palette-outline';
    case 'script':
      return 'mdi:script-text-outline';
  }
}

export function normalizeHaState(raw: unknown): HaCatalogEntity | null {
  if (!isPlainRecord(raw)) {
    return null;
  }

  if (typeof raw.entity_id !== 'string') {
    return null;
  }

  const entityId = raw.entity_id.trim();
  const dotIndex = entityId.indexOf('.');
  if (dotIndex <= 0 || dotIndex === entityId.length - 1) {
    return null;
  }

  const rawDomain = entityId.slice(0, dotIndex).toLowerCase();
  const objectId = entityId.slice(dotIndex + 1);
  if (!SUPPORTED_DOMAIN_SET.has(rawDomain)) {
    return null;
  }

  const domain = rawDomain as HaEntityDomain;
  const attrs = isPlainRecord(raw.attributes) ? raw.attributes : {};
  const state =
    typeof raw.state === 'string' && raw.state.trim() ? raw.state.trim() : 'unknown';

  const friendlyName =
    typeof attrs.friendly_name === 'string' && attrs.friendly_name.trim()
      ? attrs.friendly_name.trim()
      : humanizeObjectId(objectId);

  const deviceClass =
    typeof attrs.device_class === 'string' && attrs.device_class.trim()
      ? attrs.device_class.trim().toLowerCase()
      : undefined;

  const normalizedAttrs: HaCatalogEntity['attributes'] = {};
  if (deviceClass) {
    normalizedAttrs.deviceClass = deviceClass;
  }
  if (isDiagnosticEntity(domain, objectId, state, attrs, deviceClass)) {
    normalizedAttrs.isDiagnostic = true;
  }

  if (domain === 'light') {
    if (Array.isArray(attrs.supported_color_modes)) {
      const colorModes = attrs.supported_color_modes
        .filter((mode): mode is string => typeof mode === 'string' && mode.trim().length > 0)
        .map((mode) => mode.trim().toLowerCase());
      if (colorModes.length > 0) {
        normalizedAttrs.supportedColorModes = colorModes;
      }
    } else if (
      typeof attrs.supported_features === 'number' &&
      Number.isFinite(attrs.supported_features) &&
      (Math.trunc(attrs.supported_features) & HA_LIGHT_LEGACY_SUPPORT_BRIGHTNESS) !== 0
    ) {
      normalizedAttrs.supportedColorModes = ['brightness'];
    }

    if (typeof attrs.brightness === 'number' && Number.isFinite(attrs.brightness)) {
      const clampedBrightness = Math.min(255, Math.max(0, attrs.brightness));
      normalizedAttrs.brightnessPercent = Math.round((clampedBrightness / 255) * 100);
    }
  } else if (domain === 'cover') {
    const hasCurrentPosition =
      typeof attrs.current_position === 'number' && Number.isFinite(attrs.current_position);

    if (typeof attrs.supported_features === 'number' && Number.isFinite(attrs.supported_features)) {
      normalizedAttrs.supportsPosition =
        (Math.trunc(attrs.supported_features) & HA_COVER_SUPPORT_SET_POSITION) !== 0;
    } else {
      normalizedAttrs.supportsPosition = hasCurrentPosition;
    }

    if (hasCurrentPosition) {
      const clampedPosition = Math.min(100, Math.max(0, attrs.current_position as number));
      normalizedAttrs.currentPosition = Math.round(clampedPosition);
    }
  } else if (domain === 'sensor') {
    if (typeof attrs.unit_of_measurement === 'string' && attrs.unit_of_measurement.trim()) {
      normalizedAttrs.unitOfMeasurement = attrs.unit_of_measurement.trim();
    }
  }

  const rawExplicitIcon =
    typeof attrs.icon === 'string' && attrs.icon.trim() ? attrs.icon.trim() : undefined;
  const explicitIcon =
    rawExplicitIcon &&
    rawExplicitIcon.toLowerCase() !== 'mdi:dots-square' &&
    hasMdiEntry(rawExplicitIcon)
      ? normalizeMdiIconId(rawExplicitIcon)
      : undefined;

  const tempEntityForDimmerCheck: HaCatalogEntity = {
    entityId,
    domain,
    friendlyName,
    icon: explicitIcon ?? '',
    state,
    attributes: normalizedAttrs,
  };

  const icon =
    explicitIcon ??
    inferDefaultIcon(
      domain,
      deviceClass,
      friendlyName,
      objectId,
      domain === 'light' && isDimmableLight(tempEntityForDimmerCheck),
      normalizedAttrs.unitOfMeasurement
    );

  const lastChanged = normalizeIsoTimestamp(raw.last_changed);
  const lastUpdated = normalizeIsoTimestamp(raw.last_updated);
  const lastReported = normalizeIsoTimestamp(raw.last_reported);

  return {
    entityId,
    domain,
    friendlyName,
    icon,
    state,
    ...(lastChanged ? { lastChanged } : {}),
    ...(lastUpdated ? { lastUpdated } : {}),
    ...(lastReported ? { lastReported } : {}),
    attributes: normalizedAttrs,
  };
}

export function normalizeHaStatesPayload(
  payload: unknown
): { entities: HaCatalogEntity[]; totalRawStates: number } | null {
  if (!Array.isArray(payload)) {
    return null;
  }

  const deduped = new Map<string, HaCatalogEntity>();
  for (const item of payload) {
    const normalized = normalizeHaState(item);
    if (normalized) {
      deduped.set(normalized.entityId, normalized);
    }
  }

  const entities = Array.from(deduped.values()).sort(
    (a, b) =>
      a.friendlyName.localeCompare(b.friendlyName, undefined, { sensitivity: 'base' }) ||
      a.entityId.localeCompare(b.entityId)
  );

  return {
    entities,
    totalRawStates: payload.length,
  };
}

export async function fetchHaStates(
  rawUrl: string,
  rawToken: string,
  options: FetchHaStatesOptions = {}
): Promise<FetchHaStatesResult> {
  const urlValidation = validateHaBaseUrl(rawUrl);
  if (!urlValidation.ok) {
    return {
      ok: false,
      error: {
        kind: 'invalid_url',
        title: 'Invalid Home Assistant URL',
        detail: urlValidation.error,
      },
    };
  }

  const trimmedToken = rawToken.trim();
  if (!trimmedToken) {
    return {
      ok: false,
      error: {
        kind: 'missing_token',
        title: 'Access token required',
        detail:
          'Enter a Home Assistant Long-Lived Access Token from Profile → Security → Long-lived access tokens.',
      },
    };
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_FETCH_TIMEOUT_MS;
  const normalizedUrl = urlValidation.url;
  const endpoint = `${normalizedUrl}/api/states`;

  const controller = new AbortController();
  let timedOut = false;

  const onExternalAbort = () => {
    controller.abort();
  };

  if (options.signal) {
    if (options.signal.aborted) {
      controller.abort();
    } else {
      options.signal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const timeoutHandle =
    timeoutMs > 0
      ? setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, timeoutMs)
      : undefined;

  try {
    const response = await fetchImpl(endpoint, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${trimmedToken}`,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });

    if (response.status === 401 || response.status === 403) {
      return {
        ok: false,
        error: {
          kind: 'auth',
          statusCode: response.status,
          title: `Authentication failed (HTTP ${response.status})`,
          detail:
            'Home Assistant rejected the Bearer token. Create or copy a valid Long-Lived Access Token from your Home Assistant Profile → Security → Long-lived access tokens.',
        },
      };
    }

    if (!response.ok) {
      return {
        ok: false,
        error: {
          kind: 'http_error',
          statusCode: response.status,
          title: `Home Assistant returned HTTP ${response.status}`,
          detail: `GET /api/states responded with status ${response.status}${response.statusText ? ` (${response.statusText})` : ''}. Verify that your URL points to the Home Assistant web interface.`,
        },
      };
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      return {
        ok: false,
        error: {
          kind: 'invalid_payload',
          title: 'Unexpected response from Home Assistant',
          detail:
            'The server did not return valid JSON from /api/states. Make sure the URL points directly to Home Assistant rather than an HTML login proxy.',
        },
      };
    }

    const normalized = normalizeHaStatesPayload(payload);
    if (!normalized) {
      return {
        ok: false,
        error: {
          kind: 'invalid_payload',
          title: 'Unexpected /api/states format',
          detail: 'Expected a JSON array of Home Assistant state objects from /api/states.',
        },
      };
    }

    return {
      ok: true,
      url: normalizedUrl,
      entities: normalized.entities,
      totalRawStates: normalized.totalRawStates,
    };
  } catch (err) {
    if (timedOut) {
      return {
        ok: false,
        error: {
          kind: 'timeout',
          title: 'Connection timed out',
          detail:
            'Home Assistant did not respond in time. Confirm the instance is online and reachable from this browser.',
        },
      };
    }

    if (err instanceof DOMException && err.name === 'AbortError') {
      return {
        ok: false,
        error: {
          kind: 'timeout',
          title: 'Connection cancelled',
          detail: 'The request to Home Assistant was cancelled before completing.',
        },
      };
    }

    const pageProtocol = resolveBrowserProtocol(options.pageProtocol);
    const corsSnippet = buildCorsYamlSnippet(options.pageOrigin);

    if (pageProtocol === 'https:' && normalizedUrl.startsWith('http://')) {
      return {
        ok: false,
        error: {
          kind: 'mixed_content',
          title: 'Blocked by HTTPS mixed-content policy',
          detail:
            'This editor is running over HTTPS, so browsers block requests to an http:// Home Assistant URL. Use an https:// Home Assistant URL (such as Nabu Casa or a reverse proxy) or open the editor over HTTP, and allow this origin under http.cors_allowed_origins.',
          corsOriginSnippet: corsSnippet,
        },
      };
    }

    return {
      ok: false,
      error: {
        kind: 'cors_or_network',
        title: 'Could not reach Home Assistant (CORS or network error)',
        detail:
          'The browser could not complete GET /api/states. Confirm Home Assistant is reachable and add this editor origin to http.cors_allowed_origins in Home Assistant configuration.yaml, then restart Home Assistant.',
        corsOriginSnippet: corsSnippet,
      },
    };
  } finally {
    if (timeoutHandle !== undefined) {
      clearTimeout(timeoutHandle);
    }
    if (options.signal) {
      options.signal.removeEventListener('abort', onExternalAbort);
    }
  }
}
