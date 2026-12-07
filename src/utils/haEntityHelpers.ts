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
