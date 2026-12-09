import type { HaCatalogEntity } from '../data/mockEntities';
import type {
  EntityTimestampField,
  TileInstance,
  TileOptions,
  TileSlotContent,
  TimestampFormat,
} from '../types/project';

export type SensorThresholdLevel = 'normal' | 'warn' | 'crit';

const STATELESS_ACTION_DOMAINS = new Set(['scene', 'button', 'input_button']);

const BINARY_SENSOR_LABELS: Record<string, { onLabel: string; offLabel: string }> = {
  door: { onLabel: 'Open', offLabel: 'Closed' },
  window: { onLabel: 'Open', offLabel: 'Closed' },
  garage_door: { onLabel: 'Open', offLabel: 'Closed' },
  opening: { onLabel: 'Open', offLabel: 'Closed' },
  lock: { onLabel: 'Unlocked', offLabel: 'Locked' },
  motion: { onLabel: 'Detected', offLabel: 'Clear' },
  occupancy: { onLabel: 'Detected', offLabel: 'Clear' },
  presence: { onLabel: 'Detected', offLabel: 'Clear' },
  moving: { onLabel: 'Detected', offLabel: 'Clear' },
  vibration: { onLabel: 'Detected', offLabel: 'Clear' },
  sound: { onLabel: 'Detected', offLabel: 'Clear' },
  smoke: { onLabel: 'Detected', offLabel: 'Clear' },
  gas: { onLabel: 'Detected', offLabel: 'Clear' },
  moisture: { onLabel: 'Detected', offLabel: 'Clear' },
  connectivity: { onLabel: 'Online', offLabel: 'Offline' },
  plug: { onLabel: 'Online', offLabel: 'Offline' },
  battery: { onLabel: 'Low', offLabel: 'OK' },
  tamper: { onLabel: 'Alert', offLabel: 'OK' },
  problem: { onLabel: 'Alert', offLabel: 'OK' },
  safety: { onLabel: 'Alert', offLabel: 'OK' },
};

const ISO_TIMESTAMP_PATTERN = /^\d{4}-\d{2}-\d{2}T(\d{2}:\d{2})/;
const NUMERIC_STATE_PATTERN = /^-?\d+(\.\d+)?$/;

/**
 * Extracts the lowercase Home Assistant domain prefix from an entity ID.
 */
export function extractEntityDomain(entityId?: string): string {
  if (!entityId) {
    return '';
  }
  const trimmed = entityId.trim();
  const dotIndex = trimmed.indexOf('.');
  if (dotIndex <= 0) {
    return '';
  }
  return trimmed.slice(0, dotIndex).toLowerCase();
}

/**
 * Returns true for stateless action domains whose resting HA state is often "unknown".
 */
export function isStatelessActionEntity(entityId?: string): boolean {
  return STATELESS_ACTION_DOMAINS.has(extractEntityDomain(entityId));
}

/**
 * Determines whether a Home Assistant entity state should disable the tile.
 */
export function isEntityStateUnavailable(state: string | undefined, entityId?: string): boolean {
  const trimmed = state?.trim();
  if (!trimmed || trimmed === 'unavailable') {
    return true;
  }
  if (trimmed === 'unknown') {
    return !isStatelessActionEntity(entityId);
  }
  return false;
}

/**
 * Resolves the Home Assistant service call and subtitle label for an action tile.
 */
export function resolveActionTarget(entityId?: string): { service: string; subtitle: string } {
  switch (extractEntityDomain(entityId)) {
    case 'button':
      return { service: 'button.press', subtitle: 'Button' };
    case 'input_button':
      return { service: 'input_button.press', subtitle: 'Button' };
    case 'automation':
      return { service: 'automation.trigger', subtitle: 'Automation' };
    case 'script':
      return { service: 'script.turn_on', subtitle: 'Script' };
    default:
      return { service: 'scene.turn_on', subtitle: 'Scene' };
  }
}

/**
 * Resolves human-readable "on" and "off" labels for a binary_sensor device class.
 */
export function getBinarySensorStateLabels(deviceClass?: string): {
  onLabel: string;
  offLabel: string;
} {
  const normalized = deviceClass?.trim().toLowerCase() ?? '';
  return BINARY_SENSOR_LABELS[normalized] ?? { onLabel: 'On', offLabel: 'Off' };
}

/**
 * Formats sensor and binary_sensor state strings for compact tile display.
 */
export function formatSensorDisplayValue(
  rawState: string,
  opts?: { entityId?: string; deviceClass?: string; decimals?: number }
): string {
  const trimmed = rawState.trim();
  if (!trimmed || trimmed === 'unavailable' || trimmed === 'unknown') {
    return '—';
  }

  if (extractEntityDomain(opts?.entityId) === 'binary_sensor') {
    const { onLabel, offLabel } = getBinarySensorStateLabels(opts?.deviceClass);
    if (trimmed === 'on') return onLabel;
    if (trimmed === 'off') return offLabel;
    return trimmed;
  }

  const normalizedDeviceClass = opts?.deviceClass?.trim().toLowerCase();
  const isoMatch = ISO_TIMESTAMP_PATTERN.exec(trimmed);
  if (normalizedDeviceClass === 'timestamp' || isoMatch) {
    if (isoMatch) {
      return isoMatch[1];
    }
  }

  if (NUMERIC_STATE_PATTERN.test(trimmed)) {
    const num = Number(trimmed);
    if (Number.isFinite(num)) {
      if (typeof opts?.decimals === 'number') {
        return num.toFixed(opts.decimals);
      }
      const dotIndex = trimmed.indexOf('.');
      if (dotIndex !== -1 && trimmed.length - dotIndex - 1 > 2) {
        return Number(num.toFixed(2)).toString();
      }
    }
  }

  return trimmed;
}

/**
 * Returns true if a tile slot content value selects an entity timestamp field.
 */
export function isTimestampSlotContent(content?: TileSlotContent): content is EntityTimestampField {
  return (
    content === 'last_changed' ||
    content === 'last_updated' ||
    content === 'last_reported'
  );
}

/**
 * Returns true when any configurable slot on the tile renders an entity timestamp.
 */
export function tileUsesTimestamp(tile: TileInstance): boolean {
  if (tile.type === 'sensor') {
    return (
      isTimestampSlotContent(tile.options?.primaryContent) ||
      isTimestampSlotContent(tile.options?.badgeContent)
    );
  }
  return (
    isTimestampSlotContent(tile.options?.subtitleContent) ||
    isTimestampSlotContent(tile.options?.badgeContent)
  );
}

/**
 * Resolves the Unix epoch milliseconds for a tile's selected timestamp field,
 * preferring live simulation overrides when present.
 */
export function resolveEntityTimestampMs(
  entity: Pick<HaCatalogEntity, 'lastChanged' | 'lastUpdated' | 'lastReported'> | undefined,
  field: EntityTimestampField,
  overrides?: {
    lastChangedMs?: number | null;
    lastUpdatedMs?: number | null;
    lastReportedMs?: number | null;
  }
): number | null {
  const override =
    field === 'last_changed'
      ? overrides?.lastChangedMs
      : field === 'last_updated'
        ? overrides?.lastUpdatedMs
        : overrides?.lastReportedMs;
  if (typeof override === 'number' && Number.isFinite(override)) {
    return override;
  }

  const iso =
    field === 'last_changed'
      ? entity?.lastChanged
      : field === 'last_updated'
        ? (entity?.lastUpdated ?? entity?.lastChanged)
        : (entity?.lastReported ?? entity?.lastUpdated ?? entity?.lastChanged);
  if (!iso) {
    return null;
  }
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? null : ms;
}

/**
 * Formats an epoch timestamp (ms) into either a relative duration ("5m ago")
 * or a local 24-hour clock string ("14:30").
 */
export function formatEntityTimestamp(
  timestampMs: number | null | undefined,
  format: TimestampFormat = 'relative',
  nowMs: number = Date.now()
): string {
  if (timestampMs == null || !Number.isFinite(timestampMs) || timestampMs <= 0) {
    return '—';
  }
  if (format === 'clock') {
    const d = new Date(timestampMs);
    const hours = String(d.getHours()).padStart(2, '0');
    const minutes = String(d.getMinutes()).padStart(2, '0');
    return `${hours}:${minutes}`;
  }
  const diffSec = Math.max(0, Math.floor((nowMs - timestampMs) / 1000));
  if (diffSec < 60) {
    return 'Just now';
  }
  if (diffSec < 3600) {
    return `${Math.floor(diffSec / 60)}m ago`;
  }
  if (diffSec < 86400) {
    return `${Math.floor(diffSec / 3600)}h ago`;
  }
  return `${Math.floor(diffSec / 86400)}d ago`;
}

/**
 * Evaluates a numeric sensor reading against optional warning and critical thresholds.
 */
export function evaluateSensorThreshold(
  numericValue: number | null,
  options?: Pick<TileOptions, 'thresholdDirection' | 'warnThreshold' | 'critThreshold'>
): SensorThresholdLevel {
  if (numericValue === null || !Number.isFinite(numericValue)) {
    return 'normal';
  }
  const direction = options?.thresholdDirection ?? 'above';
  const warn = options?.warnThreshold;
  const crit = options?.critThreshold;

  if (direction === 'below') {
    if (typeof crit === 'number' && Number.isFinite(crit) && numericValue <= crit) {
      return 'crit';
    }
    if (typeof warn === 'number' && Number.isFinite(warn) && numericValue <= warn) {
      return 'warn';
    }
    return 'normal';
  }

  if (typeof crit === 'number' && Number.isFinite(crit) && numericValue >= crit) {
    return 'crit';
  }
  if (typeof warn === 'number' && Number.isFinite(warn) && numericValue >= warn) {
    return 'warn';
  }
  return 'normal';
}
