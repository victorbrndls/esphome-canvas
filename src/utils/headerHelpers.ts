import { HaCatalogEntity } from '../data/mockEntities';
import { ResolvedTileSimState } from '../hooks/usePanelSimulation';
import {
  CanvasProject,
  HeaderApiStatusMode,
  HeaderClockFormat,
  HeaderDateFormat,
  HeaderEntityDisplay,
  HeaderEntityTapAction,
  HeaderItem,
  HeaderTitleMode,
  MAX_HEADER_ITEMS,
  generateId,
} from '../types/project';
import {
  extractEntityDomain,
  formatEntityTimestamp,
  formatSensorDisplayValue,
  getBinarySensorStateLabels,
  isEntityStateUnavailable,
  isStatelessActionEntity,
  resolveEntityTimestampMs,
} from './haEntityHelpers';

export interface ResolvedHeaderConfig {
  titleMode: HeaderTitleMode;
  customTitle: string;
  apiStatusMode: HeaderApiStatusMode;
  items: HeaderItem[];
}

export interface WifiSignalState {
  connected: boolean;
  bars: 0 | 1 | 2 | 3 | 4;
  iconId: string;
  percent: number;
  isWeak: boolean;
  dbm: number | null;
}

export type HeaderEntityItem = Extract<HeaderItem, { type: 'entity' }>;

export function resolveHeaderConfig(
  project?: Pick<CanvasProject, 'header'>
): ResolvedHeaderConfig {
  const raw = project?.header;
  if (!raw) {
    return {
      titleMode: 'project',
      customTitle: '',
      apiStatusMode: 'dot',
      items: [{ id: 'hdr-clock', type: 'clock', format: '24h' }],
    };
  }

  return {
    titleMode: raw.titleMode ?? 'project',
    customTitle: raw.customTitle ?? '',
    apiStatusMode: raw.apiStatusMode ?? 'dot',
    items: raw.items,
  };
}

export function resolveHeaderTitle(
  project: Pick<CanvasProject, 'name' | 'header' | 'pages'>,
  pageIndex = 0
): string | null {
  const config = resolveHeaderConfig(project);
  switch (config.titleMode) {
    case 'none':
      return null;
    case 'page':
      return project.pages[pageIndex]?.name?.trim() || project.name;
    case 'custom':
      return config.customTitle.trim() || project.name;
    case 'project':
    default:
      return project.name;
  }
}

export function getAllowedHeaderTapActions(
  entityId?: string
): Array<{ value: HeaderEntityTapAction; label: string }> {
  const domain = extractEntityDomain(entityId);
  switch (domain) {
    case 'light':
    case 'switch':
    case 'input_boolean':
    case 'fan':
    case 'cover':
      return [
        { value: 'none', label: 'Read-only' },
        { value: 'toggle', label: 'Tap to Toggle' },
      ];
    case 'scene':
    case 'script':
    case 'button':
    case 'input_button':
      return [
        { value: 'none', label: 'Read-only' },
        { value: 'trigger', label: 'Tap to Run' },
      ];
    case 'automation':
      return [
        { value: 'none', label: 'Read-only' },
        { value: 'toggle', label: 'Tap to Toggle' },
        { value: 'trigger', label: 'Tap to Run' },
      ];
    default:
      return [{ value: 'none', label: 'Read-only' }];
  }
}

export function normalizeHeaderEntityTapAction(
  entityId: string | undefined,
  requested?: HeaderEntityTapAction
): HeaderEntityTapAction {
  if (!requested || requested === 'none') {
    return 'none';
  }
  const allowed = getAllowedHeaderTapActions(entityId);
  return allowed.some((opt) => opt.value === requested) ? requested : 'none';
}

export function createHeaderEntityItem(entity: HaCatalogEntity): HeaderEntityItem {
  let tapAction: HeaderEntityTapAction = 'none';
  if (
    entity.domain === 'light' ||
    entity.domain === 'switch' ||
    entity.domain === 'input_boolean'
  ) {
    tapAction = 'toggle';
  } else if (
    entity.domain === 'scene' ||
    entity.domain === 'script' ||
    entity.domain === 'button'
  ) {
    tapAction = 'trigger';
  }

  return {
    id: generateId('hdr'),
    type: 'entity',
    entityId: entity.entityId,
    icon: entity.icon,
    ...(entity.domain === 'sensor' && entity.attributes.unitOfMeasurement
      ? { unit: entity.attributes.unitOfMeasurement }
      : {}),
    ...(entity.attributes.deviceClass
      ? { deviceClass: entity.attributes.deviceClass }
      : {}),
    display: 'icon_value',
    ...(tapAction !== 'none' ? { tapAction } : {}),
  };
}

/**
 * Inserts a new header item before trailing clock/sleep items so pinned chips
 * stay naturally ordered left-to-right.
 */
export function insertHeaderItemSmart(
  items: HeaderItem[],
  newItem: HeaderItem
): HeaderItem[] {
  if (items.length >= MAX_HEADER_ITEMS) {
    return items;
  }

  if (newItem.type === 'sleep') {
    return [...items, newItem];
  }

  if (newItem.type === 'clock') {
    const sleepIndex = items.findIndex((item) => item.type === 'sleep');
    if (sleepIndex === -1) {
      return [...items, newItem];
    }
    return [...items.slice(0, sleepIndex), newItem, ...items.slice(sleepIndex)];
  }

  const trailingIndex = items.findIndex(
    (item) => item.type === 'clock' || item.type === 'sleep'
  );
  if (trailingIndex === -1) {
    return [...items, newItem];
  }
  return [...items.slice(0, trailingIndex), newItem, ...items.slice(trailingIndex)];
}

export function resolveWifiSignalState(rssiDbm: number | null): WifiSignalState {
  if (rssiDbm === null || !Number.isFinite(rssiDbm)) {
    return {
      connected: false,
      bars: 0,
      iconId: 'mdi:wifi-strength-off',
      percent: 0,
      isWeak: true,
      dbm: null,
    };
  }

  const roundedDbm = Math.round(rssiDbm);
  const percent = Math.min(100, Math.max(0, Math.round(2 * (roundedDbm + 100))));
  let bars: 1 | 2 | 3 | 4 = 1;
  let iconId = 'mdi:wifi-strength-1';
  if (roundedDbm >= -55) {
    bars = 4;
    iconId = 'mdi:wifi-strength-4';
  } else if (roundedDbm >= -67) {
    bars = 3;
    iconId = 'mdi:wifi-strength-3';
  } else if (roundedDbm >= -78) {
    bars = 2;
    iconId = 'mdi:wifi-strength-2';
  }

  return {
    connected: true,
    bars,
    iconId,
    percent,
    isWeak: roundedDbm < -72,
    dbm: roundedDbm,
  };
}

export function getHeaderClockStrftime(format: HeaderClockFormat = '24h'): string {
  return format === '12h' ? '%I:%M %p' : '%H:%M';
}

export function formatHeaderClockPreview(format: HeaderClockFormat = '24h'): string {
  return format === '12h' ? '02:30 PM' : '14:30';
}

export function getHeaderDateStrftime(format: HeaderDateFormat = 'weekday_short'): string {
  switch (format) {
    case 'month_day':
      return '%b %d';
    case 'numeric':
      return '%d/%m';
    case 'weekday_short':
    default:
      return '%a %d %b';
  }
}

export function formatHeaderDatePreview(format: HeaderDateFormat = 'weekday_short'): string {
  switch (format) {
    case 'month_day':
      return 'Dec 09';
    case 'numeric':
      return '09/12';
    case 'weekday_short':
    default:
      return 'Wed 09 Dec';
  }
}

export function headerItemUsesTimestamp(item: HeaderItem): boolean {
  return (
    item.type === 'entity' &&
    (item.display === 'icon_timestamp' || item.display === 'timestamp')
  );
}

export function headerUsesHaTime(
  project: Pick<CanvasProject, 'showHeader' | 'header'>
): boolean {
  if (!project.showHeader) {
    return false;
  }
  const { items } = resolveHeaderConfig(project);
  return items.some(
    (item) =>
      item.type === 'clock' ||
      item.type === 'date' ||
      headerItemUsesTimestamp(item)
  );
}

export function headerHasSleepItem(
  project: Pick<CanvasProject, 'showHeader' | 'header'>
): boolean {
  if (!project.showHeader) {
    return false;
  }
  return resolveHeaderConfig(project).items.some((item) => item.type === 'sleep');
}

export function formatHeaderUnitSuffix(unit?: string): string {
  const trimmed = unit?.trim() ?? '';
  if (!trimmed) {
    return '';
  }
  if (
    trimmed.startsWith('°') ||
    trimmed === '%' ||
    trimmed.startsWith('%')
  ) {
    return trimmed;
  }
  return ` ${trimmed}`;
}

export function formatHeaderEntityText(
  item: HeaderEntityItem,
  entity: HaCatalogEntity | undefined,
  simState: ResolvedTileSimState | undefined,
  isSimulate: boolean
): string {
  const display: HeaderEntityDisplay = item.display ?? 'icon_value';
  if (display === 'icon') {
    return '';
  }

  const entityId = item.entityId?.trim();
  const unavailable = isSimulate
    ? Boolean(simState?.unavailable)
    : entity !== undefined && isEntityStateUnavailable(entity.state, entityId);

  if (unavailable) {
    return '—';
  }

  if (display === 'icon_timestamp' || display === 'timestamp') {
    const field = item.timestampField ?? 'last_changed';
    const ms = resolveEntityTimestampMs(entity, field, isSimulate ? simState : undefined);
    return formatEntityTimestamp(ms, item.timestampFormat ?? 'relative');
  }

  const domain = extractEntityDomain(entityId);
  if (domain === 'light') {
    const isOn = isSimulate ? Boolean(simState?.isOn) : (entity ? entity.state === 'on' : false);
    const hasBrightness =
      entity?.attributes.supportedColorModes?.some((m) => m !== 'onoff') ||
      typeof entity?.attributes.brightnessPercent === 'number';
    if (!isOn) {
      return 'OFF';
    }
    if (hasBrightness) {
      const pct = isSimulate
        ? (simState?.brightness ?? 75)
        : (entity?.attributes.brightnessPercent ?? 75);
      return `${pct}%`;
    }
    return 'ON';
  }

  if (domain === 'switch' || domain === 'input_boolean' || domain === 'automation') {
    const isOn = isSimulate ? Boolean(simState?.isOn) : (entity ? entity.state === 'on' : false);
    return isOn ? 'ON' : 'OFF';
  }

  if (domain === 'fan') {
    const isOn = isSimulate ? Boolean(simState?.isOn) : (entity ? entity.state === 'on' : false);
    if (!isOn) {
      return 'OFF';
    }
    const pct = isSimulate ? simState?.fanPercentage : entity?.attributes.percentage;
    return typeof pct === 'number' ? `${pct}%` : 'ON';
  }

  if (domain === 'lock') {
    const state = entity?.state?.toLowerCase();
    return state === 'unlocked' ? 'Unlocked' : state === 'jammed' ? 'Jammed' : 'Locked';
  }

  if (domain === 'climate') {
    const temp = isSimulate ? simState?.currentTemp : entity?.attributes.currentTemperature;
    const unitText = item.unit ?? entity?.attributes.unitOfMeasurement ?? '°C';
    return typeof temp === 'number' ? `${temp}${formatHeaderUnitSuffix(unitText)}` : (entity?.state ?? 'heat');
  }

  if (domain === 'media_player') {
    return entity?.state === 'playing' ? 'Play' : entity?.state === 'paused' ? 'Paused' : (entity?.state ?? 'Idle');
  }

  if (domain === 'cover') {
    const supportsPosition = Boolean(entity?.attributes.supportsPosition);
    if (supportsPosition) {
      const pos = isSimulate
        ? (simState?.coverPosition ?? 65)
        : (entity?.attributes.currentPosition ?? (entity?.state === 'closed' ? 0 : 65));
      return `${pos}%`;
    }
    const isClosed = isSimulate
      ? (simState?.coverPosition ?? 65) === 0
      : entity?.state === 'closed';
    return isClosed ? 'Closed' : 'Open';
  }

  if (isStatelessActionEntity(entityId) || domain === 'script') {
    if (domain === 'script') {
      const isOn = isSimulate ? Boolean(simState?.isOn) : entity?.state === 'on';
      return isOn ? 'On' : 'Run';
    }
    return 'Run';
  }

  if (domain === 'binary_sensor') {
    const deviceClass = item.deviceClass ?? entity?.attributes.deviceClass;
    const { onLabel, offLabel } = getBinarySensorStateLabels(deviceClass);
    const isOn = entity ? entity.state === 'on' : false;
    return isOn ? onLabel : offLabel;
  }

  const rawValue = isSimulate
    ? (simState?.sensorValue ?? '22.4')
    : entity
      ? formatSensorDisplayValue(entity.state, {
          entityId,
          deviceClass: item.deviceClass ?? entity.attributes.deviceClass,
          decimals: item.decimals,
        })
      : '22.4';
  if (rawValue === '—') {
    return '—';
  }
  const unitText = item.unit ?? entity?.attributes.unitOfMeasurement;
  return `${rawValue}${formatHeaderUnitSuffix(unitText)}`;
}
