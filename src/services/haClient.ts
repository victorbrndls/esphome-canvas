import { hasMdiEntry, normalizeMdiIconId } from '../data/mdiIcons';
import {
  HA_ENTITY_DOMAINS,
  HaArea,
  HaCatalogEntity,
  HaEntityDomain,
} from '../data/mockEntities';
import { toHaWebSocketUrl, validateHaBaseUrl } from '../storage/haCredentialsStorage';
import { isDimmableLight } from '../utils/tileCatalog';

export const HA_COVER_SUPPORT_SET_POSITION = 4;
export const HA_LIGHT_LEGACY_SUPPORT_BRIGHTNESS = 1;
export const HA_FAN_SUPPORT_SET_SPEED = 1;
export const HA_FAN_SUPPORT_OSCILLATE = 2;
export const HA_FAN_SUPPORT_PRESET_MODE = 8;

const DEFAULT_CONNECT_TIMEOUT_MS = 12_000;
const DEFAULT_HEARTBEAT_INTERVAL_MS = 30_000;
const DEFAULT_RECONNECT_BASE_DELAY_MS = 1_000;
const DEFAULT_RECONNECT_MAX_DELAY_MS = 15_000;
const DEFAULT_STREAM_BATCH_MS = 50;

export type HaErrorKind =
  | 'invalid_url'
  | 'missing_token'
  | 'auth'
  | 'network'
  | 'mixed_content'
  | 'timeout'
  | 'invalid_payload';

export interface HaConnectionError {
  kind: HaErrorKind;
  title: string;
  detail: string;
  statusCode?: number;
}

export type FetchHaStatesResult =
  | {
      ok: true;
      url: string;
      entities: HaCatalogEntity[];
      areas: HaArea[];
      totalRawStates: number;
    }
  | {
      ok: false;
      error: HaConnectionError;
    };

export interface HaWebSocketSession {
  refresh: () => Promise<FetchHaStatesResult>;
  close: () => void;
}

export type ConnectHaWebSocketResult =
  | {
      ok: true;
      url: string;
      entities: HaCatalogEntity[];
      areas: HaArea[];
      totalRawStates: number;
      session: HaWebSocketSession;
    }
  | {
      ok: false;
      error: HaConnectionError;
    };

export interface HaWebSocketLike {
  readonly readyState: number;
  send: (data: string) => void;
  close: (code?: number, reason?: string) => void;
  onopen: ((event: unknown) => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onerror: ((event: unknown) => void) | null;
  onclose: ((event: { code?: number; reason?: string }) => void) | null;
  addEventListener?: (type: string, listener: (event: any) => void) => void;
  removeEventListener?: (type: string, listener: (event: any) => void) => void;
}

export interface ConnectHaWebSocketOptions {
  webSocketFactory?: (wsUrl: string) => HaWebSocketLike;
  timeoutMs?: number;
  signal?: AbortSignal;
  pageProtocol?: string;
  heartbeatIntervalMs?: number;
  reconnectBaseDelayMs?: number;
  reconnectMaxDelayMs?: number;
  streamBatchMs?: number;
  onEntitiesUpdated?: (entities: HaCatalogEntity[], areas: HaArea[]) => void;
  onReconnectingChange?: (isReconnecting: boolean) => void;
  onFatalError?: (error: HaConnectionError) => void;
}

export interface HaEntityRegistryMeta {
  areaId?: string;
  areaName?: string;
  isDiagnostic?: boolean;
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

function resolveBrowserProtocol(explicitProtocol?: string): string | undefined {
  if (explicitProtocol) {
    return explicitProtocol;
  }
  if (typeof window !== 'undefined' && window.location) {
    return window.location.protocol;
  }
  return undefined;
}

export const HA_STATES_JINJA_TEMPLATE = `{%- set ns = namespace(items=[]) -%}
{%- for d in ['light','switch','input_boolean','cover','climate','fan','lock','media_player','sensor','binary_sensor','button','automation','scene','script'] -%}
{%- for s in states[d] -%}
{%- set ns.items = ns.items + [{
  'entity_id': s.entity_id,
  'state': s.state,
  'area_id': area_id(s.entity_id),
  'area_name': area_name(s.entity_id),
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
    'color_temp_kelvin': s.attributes.color_temp_kelvin | default(none),
    'min_color_temp_kelvin': s.attributes.min_color_temp_kelvin | default(none),
    'max_color_temp_kelvin': s.attributes.max_color_temp_kelvin | default(none),
    'color_temp': s.attributes.color_temp | default(none),
    'min_mireds': s.attributes.min_mireds | default(none),
    'max_mireds': s.attributes.max_mireds | default(none),
    'rgb_color': s.attributes.rgb_color | default(none),
    'current_position': s.attributes.current_position | default(none),
    'hvac_modes': s.attributes.hvac_modes | default(none),
    'current_temperature': s.attributes.current_temperature | default(none),
    'temperature': s.attributes.temperature | default(none),
    'min_temp': s.attributes.min_temp | default(none),
    'max_temp': s.attributes.max_temp | default(none),
    'target_temp_step': s.attributes.target_temp_step | default(none),
    'hvac_action': s.attributes.hvac_action | default(none),
    'percentage': s.attributes.percentage | default(none),
    'oscillating': s.attributes.oscillating | default(none),
    'preset_mode': s.attributes.preset_mode | default(none),
    'preset_modes': s.attributes.preset_modes | default(none),
    'volume_level': s.attributes.volume_level | default(none),
    'is_volume_muted': s.attributes.is_volume_muted | default(none),
    'media_title': s.attributes.media_title | default(none),
    'media_artist': s.attributes.media_artist | default(none),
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
        'No supported entities found in this JSON snapshot. Supported domains: light, switch, input_boolean, cover, climate, fan, lock, media_player, sensor, binary_sensor, button, automation, scene, and script.',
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
    case 'climate':
      return 'mdi:thermostat';
    case 'fan':
      return 'mdi:fan';
    case 'lock':
      return 'mdi:lock';
    case 'media_player':
      if (dc === 'tv' || /\btv\b|television/.test(hint)) {
        return 'mdi:television';
      }
      return 'mdi:speaker';
    case 'sensor': {
      if (dc === 'battery') return 'mdi:battery';
      if (dc === 'carbon_dioxide') return 'mdi:molecule-co2';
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

export function normalizeHaAreas(raw: unknown): HaArea[] {
  if (!Array.isArray(raw)) {
    return [];
  }

  const deduped = new Map<string, HaArea>();
  for (const item of raw) {
    if (!isPlainRecord(item) || typeof item.area_id !== 'string') {
      continue;
    }
    const areaId = item.area_id.trim();
    if (!areaId) {
      continue;
    }
    const name =
      typeof item.name === 'string' && item.name.trim()
        ? item.name.trim()
        : humanizeObjectId(areaId);
    const rawIcon = typeof item.icon === 'string' && item.icon.trim() ? item.icon.trim() : undefined;
    const icon = rawIcon && hasMdiEntry(rawIcon) ? normalizeMdiIconId(rawIcon) : undefined;
    deduped.set(areaId, {
      areaId,
      name,
      ...(icon ? { icon } : {}),
    });
  }

  return Array.from(deduped.values()).sort(
    (a, b) =>
      a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) ||
      a.areaId.localeCompare(b.areaId)
  );
}

export function buildHaRegistryLookup(
  areasPayload: unknown,
  devicesPayload: unknown,
  entitiesPayload: unknown
): { areas: HaArea[]; entityRegistry: Map<string, HaEntityRegistryMeta> } {
  const areas = normalizeHaAreas(areasPayload);
  const areasById = new Map<string, HaArea>(areas.map((area) => [area.areaId, area]));

  const deviceAreaById = new Map<string, string>();
  if (Array.isArray(devicesPayload)) {
    for (const rawDevice of devicesPayload) {
      if (!isPlainRecord(rawDevice) || typeof rawDevice.id !== 'string') {
        continue;
      }
      const deviceId = rawDevice.id.trim();
      const areaId =
        typeof rawDevice.area_id === 'string' && rawDevice.area_id.trim()
          ? rawDevice.area_id.trim()
          : undefined;
      if (deviceId && areaId) {
        deviceAreaById.set(deviceId, areaId);
      }
    }
  }

  const entityRegistry = new Map<string, HaEntityRegistryMeta>();

  const registerEntity = (
    rawEntityId: unknown,
    rawDeviceId: unknown,
    rawAreaId: unknown,
    categoryValue: unknown,
    hiddenBy: unknown
  ) => {
    if (typeof rawEntityId !== 'string') {
      return;
    }
    const entityId = rawEntityId.trim();
    if (!entityId) {
      return;
    }

    const entityAreaId =
      typeof rawAreaId === 'string' && rawAreaId.trim() ? rawAreaId.trim() : undefined;
    const deviceId =
      typeof rawDeviceId === 'string' && rawDeviceId.trim() ? rawDeviceId.trim() : undefined;
    const resolvedAreaId = entityAreaId ?? (deviceId ? deviceAreaById.get(deviceId) : undefined);
    const resolvedAreaName = resolvedAreaId
      ? (areasById.get(resolvedAreaId)?.name ?? humanizeObjectId(resolvedAreaId))
      : undefined;

    const normalizedCategory =
      typeof categoryValue === 'string' ? categoryValue.trim().toLowerCase() : '';
    const isHidden =
      hiddenBy === true || (typeof hiddenBy === 'string' && hiddenBy.trim().length > 0);
    const isDiagnostic =
      normalizedCategory === 'config' || normalizedCategory === 'diagnostic' || isHidden;

    if (resolvedAreaId || isDiagnostic) {
      entityRegistry.set(entityId, {
        ...(resolvedAreaId ? { areaId: resolvedAreaId } : {}),
        ...(resolvedAreaName ? { areaName: resolvedAreaName } : {}),
        ...(isDiagnostic ? { isDiagnostic: true } : {}),
      });
    }
  };

  if (isPlainRecord(entitiesPayload) && Array.isArray(entitiesPayload.entities)) {
    const categories = isPlainRecord(entitiesPayload.entity_categories)
      ? entitiesPayload.entity_categories
      : {};
    for (const entry of entitiesPayload.entities) {
      if (!isPlainRecord(entry)) {
        continue;
      }
      const rawEc = entry.ec;
      const categoryValue =
        rawEc !== undefined && rawEc !== null
          ? (categories[String(rawEc)] ?? rawEc)
          : undefined;
      registerEntity(entry.ei, entry.di, entry.ai, categoryValue, entry.hb);
    }
  } else if (Array.isArray(entitiesPayload)) {
    for (const entry of entitiesPayload) {
      if (!isPlainRecord(entry)) {
        continue;
      }
      registerEntity(
        entry.entity_id,
        entry.device_id,
        entry.area_id,
        entry.entity_category,
        entry.hidden_by
      );
    }
  }

  return { areas, entityRegistry };
}

export function normalizeHaState(
  raw: unknown,
  entityRegistry?: ReadonlyMap<string, HaEntityRegistryMeta>
): HaCatalogEntity | null {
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

  const registryMeta = entityRegistry?.get(entityId);

  const normalizedAttrs: HaCatalogEntity['attributes'] = {};
  if (deviceClass) {
    normalizedAttrs.deviceClass = deviceClass;
  }
  if (isDiagnosticEntity(domain, objectId, state, attrs, deviceClass) || registryMeta?.isDiagnostic) {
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

    const miredToKelvin = (mired: unknown): number | undefined =>
      typeof mired === 'number' && Number.isFinite(mired) && mired > 0
        ? Math.round(1_000_000 / mired)
        : undefined;

    const colorTempKelvin =
      typeof attrs.color_temp_kelvin === 'number' && Number.isFinite(attrs.color_temp_kelvin)
        ? Math.round(attrs.color_temp_kelvin)
        : miredToKelvin(attrs.color_temp);
    if (colorTempKelvin !== undefined) {
      normalizedAttrs.colorTempKelvin = colorTempKelvin;
    }

    const minKelvin =
      typeof attrs.min_color_temp_kelvin === 'number' &&
      Number.isFinite(attrs.min_color_temp_kelvin)
        ? Math.round(attrs.min_color_temp_kelvin)
        : miredToKelvin(attrs.max_mireds);
    const maxKelvin =
      typeof attrs.max_color_temp_kelvin === 'number' &&
      Number.isFinite(attrs.max_color_temp_kelvin)
        ? Math.round(attrs.max_color_temp_kelvin)
        : miredToKelvin(attrs.min_mireds);
    if (minKelvin !== undefined) {
      normalizedAttrs.minKelvin = minKelvin;
    }
    if (maxKelvin !== undefined) {
      normalizedAttrs.maxKelvin = maxKelvin;
    }

    if (
      Array.isArray(attrs.rgb_color) &&
      attrs.rgb_color.length === 3 &&
      attrs.rgb_color.every((v) => typeof v === 'number' && Number.isFinite(v))
    ) {
      normalizedAttrs.rgbColor = [
        Math.min(255, Math.max(0, Math.round(attrs.rgb_color[0]))),
        Math.min(255, Math.max(0, Math.round(attrs.rgb_color[1]))),
        Math.min(255, Math.max(0, Math.round(attrs.rgb_color[2]))),
      ];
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
  } else if (domain === 'climate') {
    if (Array.isArray(attrs.hvac_modes)) {
      const hvacModes = attrs.hvac_modes
        .filter((m): m is string => typeof m === 'string' && m.trim().length > 0)
        .map((m) => m.trim().toLowerCase());
      if (hvacModes.length > 0) {
        normalizedAttrs.hvacModes = hvacModes;
      }
    }
    if (typeof attrs.current_temperature === 'number' && Number.isFinite(attrs.current_temperature)) {
      normalizedAttrs.currentTemperature = attrs.current_temperature;
    }
    if (typeof attrs.temperature === 'number' && Number.isFinite(attrs.temperature)) {
      normalizedAttrs.targetTemperature = attrs.temperature;
    }
    if (typeof attrs.min_temp === 'number' && Number.isFinite(attrs.min_temp)) {
      normalizedAttrs.minTemp = attrs.min_temp;
    }
    if (typeof attrs.max_temp === 'number' && Number.isFinite(attrs.max_temp)) {
      normalizedAttrs.maxTemp = attrs.max_temp;
    }
    if (typeof attrs.target_temp_step === 'number' && Number.isFinite(attrs.target_temp_step)) {
      normalizedAttrs.tempStep = attrs.target_temp_step;
    }
    if (typeof attrs.hvac_action === 'string' && attrs.hvac_action.trim()) {
      normalizedAttrs.hvacAction = attrs.hvac_action.trim().toLowerCase();
    }
    if (typeof attrs.unit_of_measurement === 'string' && attrs.unit_of_measurement.trim()) {
      normalizedAttrs.unitOfMeasurement = attrs.unit_of_measurement.trim();
    }
  } else if (domain === 'fan') {
    const hasPct = typeof attrs.percentage === 'number' && Number.isFinite(attrs.percentage);
    if (hasPct) {
      normalizedAttrs.percentage = Math.min(100, Math.max(0, Math.round(attrs.percentage as number)));
    }
    if (typeof attrs.oscillating === 'boolean') {
      normalizedAttrs.oscillating = attrs.oscillating;
    }
    if (typeof attrs.preset_mode === 'string' && attrs.preset_mode.trim()) {
      normalizedAttrs.presetMode = attrs.preset_mode.trim();
    }
    if (Array.isArray(attrs.preset_modes)) {
      const presetModes = attrs.preset_modes
        .filter((m): m is string => typeof m === 'string' && m.trim().length > 0)
        .map((m) => m.trim());
      if (presetModes.length > 0) {
        normalizedAttrs.presetModes = presetModes;
      }
    }
    if (typeof attrs.supported_features === 'number' && Number.isFinite(attrs.supported_features)) {
      const features = Math.trunc(attrs.supported_features);
      normalizedAttrs.supportsSpeed = (features & HA_FAN_SUPPORT_SET_SPEED) !== 0;
      normalizedAttrs.supportsOscillate = (features & HA_FAN_SUPPORT_OSCILLATE) !== 0;
    } else {
      normalizedAttrs.supportsSpeed = hasPct;
      normalizedAttrs.supportsOscillate = typeof attrs.oscillating === 'boolean';
    }
  } else if (domain === 'media_player') {
    if (typeof attrs.volume_level === 'number' && Number.isFinite(attrs.volume_level)) {
      normalizedAttrs.volumePercent = Math.min(
        100,
        Math.max(0, Math.round(attrs.volume_level * 100))
      );
    }
    if (typeof attrs.is_volume_muted === 'boolean') {
      normalizedAttrs.isVolumeMuted = attrs.is_volume_muted;
    }
    if (typeof attrs.media_title === 'string' && attrs.media_title.trim()) {
      normalizedAttrs.mediaTitle = attrs.media_title.trim();
    }
    if (typeof attrs.media_artist === 'string' && attrs.media_artist.trim()) {
      normalizedAttrs.mediaArtist = attrs.media_artist.trim();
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

  const inlineAreaId =
    typeof raw.area_id === 'string' && raw.area_id.trim() ? raw.area_id.trim() : undefined;
  const inlineAreaName =
    typeof raw.area_name === 'string' && raw.area_name.trim() ? raw.area_name.trim() : undefined;

  const areaId = registryMeta?.areaId ?? inlineAreaId;
  const areaName =
    registryMeta?.areaName ?? inlineAreaName ?? (areaId ? humanizeObjectId(areaId) : undefined);

  const lastChanged = normalizeIsoTimestamp(raw.last_changed);
  const lastUpdated = normalizeIsoTimestamp(raw.last_updated);
  const lastReported = normalizeIsoTimestamp(raw.last_reported);

  return {
    entityId,
    domain,
    friendlyName,
    icon,
    state,
    ...(areaId ? { areaId } : {}),
    ...(areaName ? { areaName } : {}),
    ...(lastChanged ? { lastChanged } : {}),
    ...(lastUpdated ? { lastUpdated } : {}),
    ...(lastReported ? { lastReported } : {}),
    attributes: normalizedAttrs,
  };
}

export function sortHaEntities(entities: Iterable<HaCatalogEntity>): HaCatalogEntity[] {
  return Array.from(entities).sort(
    (a, b) =>
      a.friendlyName.localeCompare(b.friendlyName, undefined, { sensitivity: 'base' }) ||
      a.entityId.localeCompare(b.entityId)
  );
}

export function normalizeHaStatesPayload(
  payload: unknown,
  entityRegistry?: ReadonlyMap<string, HaEntityRegistryMeta>
): { entities: HaCatalogEntity[]; totalRawStates: number } | null {
  if (!Array.isArray(payload)) {
    return null;
  }

  const deduped = new Map<string, HaCatalogEntity>();
  for (const item of payload) {
    const normalized = normalizeHaState(item, entityRegistry);
    if (normalized) {
      deduped.set(normalized.entityId, normalized);
    }
  }

  return {
    entities: sortHaEntities(deduped.values()),
    totalRawStates: payload.length,
  };
}

function defaultWebSocketFactory(wsUrl: string): HaWebSocketLike {
  if (typeof globalThis.WebSocket !== 'function') {
    throw new Error('WebSocket is not available in this browser environment.');
  }
  return new globalThis.WebSocket(wsUrl) as unknown as HaWebSocketLike;
}

function attachSocketHandlers(
  socket: HaWebSocketLike,
  handlers: {
    onOpen: () => void;
    onMessage: (data: unknown) => void;
    onError: () => void;
    onClose: () => void;
  }
): () => void {
  if (
    typeof socket.addEventListener === 'function' &&
    typeof socket.removeEventListener === 'function'
  ) {
    const handleMessage = (event: { data?: unknown }) => handlers.onMessage(event?.data);
    socket.addEventListener('open', handlers.onOpen);
    socket.addEventListener('message', handleMessage);
    socket.addEventListener('error', handlers.onError);
    socket.addEventListener('close', handlers.onClose);
    return () => {
      socket.removeEventListener?.('open', handlers.onOpen);
      socket.removeEventListener?.('message', handleMessage);
      socket.removeEventListener?.('error', handlers.onError);
      socket.removeEventListener?.('close', handlers.onClose);
    };
  }

  socket.onopen = () => handlers.onOpen();
  socket.onmessage = (event) => handlers.onMessage(event?.data);
  socket.onerror = () => handlers.onError();
  socket.onclose = () => handlers.onClose();
  return () => {
    socket.onopen = null;
    socket.onmessage = null;
    socket.onerror = null;
    socket.onclose = null;
  };
}

class HaWsCommandError extends Error {
  readonly code?: string;
  constructor(message: string, code?: string) {
    super(message);
    this.code = code;
  }
}

function buildAuthError(detail?: string): HaConnectionError {
  return {
    kind: 'auth',
    title: 'Authentication failed',
    detail:
      detail ||
      'Home Assistant rejected the access token. Create or copy a valid Long-Lived Access Token from Profile → Security → Long-lived access tokens.',
  };
}

function buildNetworkError(): HaConnectionError {
  return {
    kind: 'network',
    title: 'Could not connect to Home Assistant WebSocket',
    detail:
      'The browser could not connect to /api/websocket. Confirm the Home Assistant URL is online and reachable from this device, or use Entity Snapshot.',
  };
}

function buildTimeoutError(cancelled = false): HaConnectionError {
  return {
    kind: 'timeout',
    title: cancelled ? 'Connection cancelled' : 'Connection timed out',
    detail: cancelled
      ? 'The connection to Home Assistant was cancelled before completing.'
      : 'Home Assistant did not respond over /api/websocket in time. Confirm the instance is online and reachable from this browser.',
  };
}

export async function connectHaWebSocketSession(
  rawUrl: string,
  rawToken: string,
  options: ConnectHaWebSocketOptions = {}
): Promise<ConnectHaWebSocketResult> {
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

  const normalizedUrl = urlValidation.url;
  const pageProtocol = resolveBrowserProtocol(options.pageProtocol);
  if (pageProtocol === 'https:' && normalizedUrl.startsWith('http://')) {
    return {
      ok: false,
      error: {
        kind: 'mixed_content',
        title: 'Blocked by HTTPS mixed-content policy',
        detail:
          'This editor is running over HTTPS, so browsers block ws:// WebSocket connections to an http:// Home Assistant URL. Use an https:// Home Assistant URL (Nabu Casa, Cloudflare Tunnel, or a reverse proxy) or import an Entity Snapshot.',
      },
    };
  }

  if (options.signal?.aborted) {
    return { ok: false, error: buildTimeoutError(true) };
  }

  const wsUrl = toHaWebSocketUrl(normalizedUrl);
  const webSocketFactory = options.webSocketFactory ?? defaultWebSocketFactory;
  const timeoutMs = options.timeoutMs ?? DEFAULT_CONNECT_TIMEOUT_MS;
  const heartbeatIntervalMs = options.heartbeatIntervalMs ?? DEFAULT_HEARTBEAT_INTERVAL_MS;
  const reconnectBaseDelayMs = options.reconnectBaseDelayMs ?? DEFAULT_RECONNECT_BASE_DELAY_MS;
  const reconnectMaxDelayMs = options.reconnectMaxDelayMs ?? DEFAULT_RECONNECT_MAX_DELAY_MS;
  const streamBatchMs = options.streamBatchMs ?? DEFAULT_STREAM_BATCH_MS;

  let sessionClosed = false;
  let initialEstablished = false;
  let activeSocket: HaWebSocketLike | null = null;
  let activeAuthenticated = false;
  let detachActiveHandlers: (() => void) | null = null;
  let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let streamFlushTimer: ReturnType<typeof setTimeout> | null = null;
  let reconnectAttempt = 0;
  let nextMessageId = 1;

  let currentAreas: HaArea[] = [];
  let currentRegistry = new Map<string, HaEntityRegistryMeta>();
  let currentEntitiesMap = new Map<string, HaCatalogEntity>();
  const pendingStateUpdates = new Map<string, unknown | null>();

  interface PendingCommand {
    resolve: (result: unknown) => void;
    reject: (err: Error) => void;
    timer?: ReturnType<typeof setTimeout>;
  }
  const pendingCommands = new Map<number, PendingCommand>();

  const clearHeartbeat = () => {
    if (heartbeatTimer !== null) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
  };

  const clearReconnectTimer = () => {
    if (reconnectTimer !== null) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
  };

  const clearStreamTimer = () => {
    if (streamFlushTimer !== null) {
      clearTimeout(streamFlushTimer);
      streamFlushTimer = null;
    }
  };

  const rejectAllPendingCommands = (reason: string) => {
    for (const [id, pending] of pendingCommands.entries()) {
      if (pending.timer !== undefined) {
        clearTimeout(pending.timer);
      }
      pendingCommands.delete(id);
      pending.reject(new Error(reason));
    }
  };

  const flushPendingStateUpdates = () => {
    clearStreamTimer();
    if (pendingStateUpdates.size === 0 || sessionClosed) {
      pendingStateUpdates.clear();
      return;
    }

    let changed = false;
    for (const [entityId, rawState] of pendingStateUpdates.entries()) {
      if (rawState === null) {
        if (currentEntitiesMap.delete(entityId)) {
          changed = true;
        }
        continue;
      }

      const normalized = normalizeHaState(rawState, currentRegistry);
      if (normalized) {
        currentEntitiesMap.set(normalized.entityId, normalized);
        changed = true;
      }
    }
    pendingStateUpdates.clear();

    if (changed && !sessionClosed) {
      options.onEntitiesUpdated?.(sortHaEntities(currentEntitiesMap.values()), currentAreas);
    }
  };

  const queueStateChange = (data: unknown) => {
    if (!isPlainRecord(data) || typeof data.entity_id !== 'string') {
      return;
    }
    const entityId = data.entity_id.trim();
    const dotIndex = entityId.indexOf('.');
    if (dotIndex <= 0) {
      return;
    }
    const domain = entityId.slice(0, dotIndex).toLowerCase();
    if (!SUPPORTED_DOMAIN_SET.has(domain)) {
      return;
    }

    if (data.new_state === null) {
      pendingStateUpdates.set(entityId, null);
    } else if (isPlainRecord(data.new_state)) {
      pendingStateUpdates.set(entityId, data.new_state);
    } else {
      return;
    }

    if (streamBatchMs <= 0) {
      flushPendingStateUpdates();
      return;
    }

    if (streamFlushTimer === null) {
      streamFlushTimer = setTimeout(flushPendingStateUpdates, streamBatchMs);
    }
  };

  const sendCommand = (
    socket: HaWebSocketLike,
    payload: Record<string, unknown>
  ): Promise<unknown> => {
    const id = nextMessageId++;
    return new Promise((resolve, reject) => {
      const timer =
        timeoutMs > 0
          ? setTimeout(() => {
              pendingCommands.delete(id);
              reject(new HaWsCommandError('Home Assistant command timed out', 'timeout'));
            }, timeoutMs)
          : undefined;

      pendingCommands.set(id, { resolve, reject, timer });

      try {
        socket.send(JSON.stringify({ id, ...payload }));
      } catch (err) {
        if (timer !== undefined) {
          clearTimeout(timer);
        }
        pendingCommands.delete(id);
        reject(err instanceof Error ? err : new Error('Failed to send WebSocket message'));
      }
    });
  };

  const safeRegistryCommand = async (
    socket: HaWebSocketLike,
    type: string
  ): Promise<unknown> => {
    try {
      return await sendCommand(socket, { type });
    } catch {
      return [];
    }
  };

  const fetchEntityRegistry = async (socket: HaWebSocketLike): Promise<unknown> => {
    try {
      return await sendCommand(socket, { type: 'config/entity_registry/list_for_display' });
    } catch (err) {
      if (err instanceof HaWsCommandError && err.code === 'unknown_command') {
        return safeRegistryCommand(socket, 'config/entity_registry/list');
      }
      return [];
    }
  };

  const runBootstrap = async (
    socket: HaWebSocketLike,
    subscribeEvents: boolean
  ): Promise<{ entities: HaCatalogEntity[]; areas: HaArea[]; totalRawStates: number }> => {
    const statesPromise = sendCommand(socket, { type: 'get_states' });
    const areasPromise = safeRegistryCommand(socket, 'config/area_registry/list');
    const devicesPromise = safeRegistryCommand(socket, 'config/device_registry/list');
    const entitiesRegistryPromise = fetchEntityRegistry(socket);

    const [statesPayload, areasPayload, devicesPayload, entityRegistryPayload] =
      await Promise.all([
        statesPromise,
        areasPromise,
        devicesPromise,
        entitiesRegistryPromise,
        subscribeEvents
          ? sendCommand(socket, { type: 'subscribe_events', event_type: 'state_changed' }).catch(
              () => null
            )
          : Promise.resolve(null),
      ]);

    const { areas, entityRegistry } = buildHaRegistryLookup(
      areasPayload,
      devicesPayload,
      entityRegistryPayload
    );

    const normalized = normalizeHaStatesPayload(statesPayload, entityRegistry);
    if (!normalized) {
      throw new HaWsCommandError(
        'Expected an array of entity states from get_states.',
        'invalid_payload'
      );
    }

    currentAreas = areas;
    currentRegistry = entityRegistry;
    currentEntitiesMap = new Map(normalized.entities.map((e) => [e.entityId, e]));
    pendingStateUpdates.clear();
    clearStreamTimer();

    return {
      entities: normalized.entities,
      areas,
      totalRawStates: normalized.totalRawStates,
    };
  };

  const closeActiveSocket = () => {
    clearHeartbeat();
    activeAuthenticated = false;
    rejectAllPendingCommands('Socket closed');
    if (detachActiveHandlers) {
      detachActiveHandlers();
      detachActiveHandlers = null;
    }
    if (activeSocket) {
      try {
        activeSocket.close();
      } catch {
        // Ignore close errors
      }
      activeSocket = null;
    }
  };

  let inFlightConnect: Promise<ConnectHaWebSocketResult> | null = null;

  const openAndBootstrap = (attemptSignal?: AbortSignal): Promise<ConnectHaWebSocketResult> => {
    if (inFlightConnect) {
      return inFlightConnect;
    }

    const promise = new Promise<ConnectHaWebSocketResult>((resolve) => {
      let settled = false;
      let handshakeTimer: ReturnType<typeof setTimeout> | null = null;
      let timedOut = false;
      let cancelled = false;
      let socket: HaWebSocketLike;

      const finish = (result: ConnectHaWebSocketResult) => {
        if (settled) {
          return;
        }
        settled = true;
        if (handshakeTimer !== null) {
          clearTimeout(handshakeTimer);
          handshakeTimer = null;
        }
        if (attemptSignal) {
          attemptSignal.removeEventListener('abort', handleAbort);
        }
        inFlightConnect = null;
        resolve(result);
      };

      const handleAbort = () => {
        cancelled = true;
        closeActiveSocket();
        finish({ ok: false, error: buildTimeoutError(true) });
      };

      if (attemptSignal) {
        if (attemptSignal.aborted) {
          finish({ ok: false, error: buildTimeoutError(true) });
          return;
        }
        attemptSignal.addEventListener('abort', handleAbort, { once: true });
      }

      if (timeoutMs > 0) {
        handshakeTimer = setTimeout(() => {
          timedOut = true;
          closeActiveSocket();
          finish({ ok: false, error: buildTimeoutError(false) });
        }, timeoutMs);
      }

      try {
        socket = webSocketFactory(wsUrl);
      } catch {
        finish({ ok: false, error: buildNetworkError() });
        return;
      }

      activeSocket = socket;
      activeAuthenticated = false;

      const startHeartbeat = (targetSocket: HaWebSocketLike) => {
        clearHeartbeat();
        if (heartbeatIntervalMs <= 0) {
          return;
        }
        heartbeatTimer = setInterval(() => {
          if (sessionClosed || activeSocket !== targetSocket || !activeAuthenticated) {
            return;
          }
          void sendCommand(targetSocket, { type: 'ping' }).catch(() => {
            // Ignore ping errors; socket close handler drives reconnect
          });
        }, heartbeatIntervalMs);
      };

      const scheduleReconnect = () => {
        if (sessionClosed || !initialEstablished || reconnectTimer !== null) {
          return;
        }
        options.onReconnectingChange?.(true);
        const delay = Math.min(
          reconnectMaxDelayMs,
          reconnectBaseDelayMs * Math.pow(2, reconnectAttempt)
        );
        reconnectAttempt += 1;
        reconnectTimer = setTimeout(async () => {
          reconnectTimer = null;
          if (sessionClosed) {
            return;
          }
          const res = await openAndBootstrap();
          if (sessionClosed) {
            return;
          }
          if (res.ok) {
            reconnectAttempt = 0;
            options.onReconnectingChange?.(false);
            options.onEntitiesUpdated?.(res.entities, res.areas);
          } else if (res.error.kind === 'auth') {
            options.onReconnectingChange?.(false);
            session.close();
            options.onFatalError?.(res.error);
          } else {
            scheduleReconnect();
          }
        }, delay);
      };

      detachActiveHandlers = attachSocketHandlers(socket, {
        onOpen: () => {
          // Wait for Home Assistant's auth_required frame
        },
        onMessage: (rawData) => {
          if (typeof rawData !== 'string') {
            return;
          }
          let msg: unknown;
          try {
            msg = JSON.parse(rawData);
          } catch {
            return;
          }
          if (!isPlainRecord(msg) || typeof msg.type !== 'string') {
            return;
          }

          if (msg.type === 'auth_required') {
            try {
              socket.send(
                JSON.stringify({
                  type: 'auth',
                  access_token: trimmedToken,
                })
              );
            } catch {
              closeActiveSocket();
              finish({ ok: false, error: buildNetworkError() });
            }
            return;
          }

          if (msg.type === 'auth_invalid') {
            const detail =
              typeof msg.message === 'string' && msg.message.trim()
                ? msg.message.trim()
                : undefined;
            closeActiveSocket();
            finish({ ok: false, error: buildAuthError(detail) });
            return;
          }

          if (msg.type === 'auth_ok') {
            activeAuthenticated = true;
            void runBootstrap(socket, true)
              .then((boot) => {
                if (sessionClosed || activeSocket !== socket) {
                  finish({ ok: false, error: buildTimeoutError(true) });
                  return;
                }
                initialEstablished = true;
                startHeartbeat(socket);
                finish({
                  ok: true,
                  url: normalizedUrl,
                  entities: boot.entities,
                  areas: boot.areas,
                  totalRawStates: boot.totalRawStates,
                  session,
                });
              })
              .catch((err) => {
                closeActiveSocket();
                if (err instanceof HaWsCommandError && err.code === 'invalid_payload') {
                  finish({
                    ok: false,
                    error: {
                      kind: 'invalid_payload',
                      title: 'Unexpected Home Assistant response',
                      detail: err.message,
                    },
                  });
                } else if (err instanceof HaWsCommandError && err.code === 'timeout') {
                  finish({ ok: false, error: buildTimeoutError(false) });
                } else {
                  finish({ ok: false, error: buildNetworkError() });
                }
              });
            return;
          }

          if (msg.type === 'result' && typeof msg.id === 'number') {
            const pending = pendingCommands.get(msg.id);
            if (!pending) {
              return;
            }
            pendingCommands.delete(msg.id);
            if (pending.timer !== undefined) {
              clearTimeout(pending.timer);
            }
            if (msg.success === false) {
              const errObj = isPlainRecord(msg.error) ? msg.error : {};
              const code = typeof errObj.code === 'string' ? errObj.code : undefined;
              const message =
                typeof errObj.message === 'string' ? errObj.message : 'WebSocket command failed';
              pending.reject(new HaWsCommandError(message, code));
            } else {
              pending.resolve(msg.result);
            }
            return;
          }

          if (msg.type === 'event' && isPlainRecord(msg.event)) {
            if (msg.event.event_type === 'state_changed') {
              queueStateChange(msg.event.data);
            }
          }
        },
        onError: () => {
          if (!settled) {
            closeActiveSocket();
            finish({
              ok: false,
              error: timedOut
                ? buildTimeoutError(false)
                : cancelled
                  ? buildTimeoutError(true)
                  : buildNetworkError(),
            });
          }
        },
        onClose: () => {
          const wasAuthenticated = activeAuthenticated;
          closeActiveSocket();
          if (!settled) {
            finish({
              ok: false,
              error: timedOut
                ? buildTimeoutError(false)
                : cancelled
                  ? buildTimeoutError(true)
                  : buildNetworkError(),
            });
            return;
          }
          if (wasAuthenticated && initialEstablished && !sessionClosed) {
            scheduleReconnect();
          }
        },
      });
    });

    inFlightConnect = promise;
    return promise;
  };

  const session: HaWebSocketSession = {
    refresh: async (): Promise<FetchHaStatesResult> => {
      if (sessionClosed) {
        return {
          ok: false,
          error: {
            kind: 'network',
            title: 'Connection closed',
            detail: 'Reconnect to Home Assistant to refresh entities.',
          },
        };
      }

      if (activeSocket && activeAuthenticated && activeSocket.readyState === 1) {
        try {
          const boot = await runBootstrap(activeSocket, false);
          options.onEntitiesUpdated?.(boot.entities, boot.areas);
          return {
            ok: true,
            url: normalizedUrl,
            entities: boot.entities,
            areas: boot.areas,
            totalRawStates: boot.totalRawStates,
          };
        } catch (err) {
          closeActiveSocket();
          if (err instanceof HaWsCommandError && err.code === 'invalid_payload') {
            return {
              ok: false,
              error: {
                kind: 'invalid_payload',
                title: 'Unexpected Home Assistant response',
                detail: err.message,
              },
            };
          }
          if (err instanceof HaWsCommandError && err.code === 'timeout') {
            return { ok: false, error: buildTimeoutError(false) };
          }
          return { ok: false, error: buildNetworkError() };
        }
      }

      clearReconnectTimer();
      reconnectAttempt = 0;
      const res = await openAndBootstrap();
      if (res.ok) {
        options.onReconnectingChange?.(false);
        options.onEntitiesUpdated?.(res.entities, res.areas);
        return {
          ok: true,
          url: res.url,
          entities: res.entities,
          areas: res.areas,
          totalRawStates: res.totalRawStates,
        };
      }
      return { ok: false, error: res.error };
    },
    close: () => {
      if (sessionClosed) {
        return;
      }
      sessionClosed = true;
      clearReconnectTimer();
      clearStreamTimer();
      pendingStateUpdates.clear();
      closeActiveSocket();
    },
  };

  return openAndBootstrap(options.signal);
}
