import {
  DEFAULT_API_ENCRYPTION_SECRET_NAME,
  generateApiEncryptionKey,
  isValidBase64NoiseKey,
  normalizeNoiseKeyInput,
  sanitizeSecretName,
} from '../utils/encryptionKey';
import {
  DEFAULT_SUBNET_MASK,
  isValidIpv4,
  normalizeIpv4Input,
} from '../utils/networkConfig';

export const SCHEMA_VERSION = 1 as const;

export type ThemeMode = 'light' | 'dark';

export type ApiEncryptionMode = 'inline' | 'secret' | 'none';

export type WifiPowerSaveMode = 'none' | 'light' | 'high';
export type WifiIpMode = 'dhcp' | 'static';

export interface WifiManualIpConfig {
  staticIp: string;
  gateway: string;
  subnet: string;
  dns1?: string;
}

export type TileSizePreset = '1x1' | '2x1' | '2x2';

export type EntityTimestampField = 'last_changed' | 'last_updated' | 'last_reported';

export type TileSlotContent =
  | 'default'
  | 'state'
  | EntityTimestampField
  | 'none';

export type TimestampFormat = 'relative' | 'clock';

export const MAX_HEADER_ITEMS = 4 as const;
export const MAX_PANEL_PAGES = 8 as const;

export type PageNavDirection = 'target' | 'next' | 'previous';
export type SafetyConfirmMode = 'none' | 'hold' | 'pin';
export type SensorGaugeType = 'none' | 'bar' | 'arc';
export type ThresholdDirection = 'above' | 'below';

export type HeaderTitleMode = 'project' | 'page' | 'custom' | 'none';
export type HeaderApiStatusMode = 'dot' | 'warn_offline' | 'none';
export type HeaderClockFormat = '24h' | '12h';
export type HeaderDateFormat = 'weekday_short' | 'month_day' | 'numeric';
export type HeaderWifiDisplay = 'icon' | 'percent' | 'dbm';
export type HeaderWifiVisibility = 'always' | 'weak';
export type HeaderEntityDisplay =
  | 'icon_value'
  | 'value'
  | 'icon'
  | 'icon_timestamp'
  | 'timestamp';
export type HeaderEntityTapAction = 'none' | 'toggle' | 'trigger';

export type HeaderItem =
  | { id: string; type: 'clock'; format?: HeaderClockFormat }
  | { id: string; type: 'date'; format?: HeaderDateFormat; showIcon?: boolean }
  | {
      id: string;
      type: 'wifi';
      display?: HeaderWifiDisplay;
      visibility?: HeaderWifiVisibility;
    }
  | { id: string; type: 'sleep'; icon?: string }
  | {
      id: string;
      type: 'entity';
      entityId?: string;
      icon?: string;
      unit?: string;
      deviceClass?: string;
      decimals?: number;
      display?: HeaderEntityDisplay;
      timestampField?: EntityTimestampField;
      timestampFormat?: TimestampFormat;
      tapAction?: HeaderEntityTapAction;
    };

export interface HeaderConfig {
  titleMode?: HeaderTitleMode;
  customTitle?: string;
  apiStatusMode?: HeaderApiStatusMode;
  items: HeaderItem[];
}

export interface TileOptions {
  supportsPosition?: boolean;
  unit?: string;
  deviceClass?: string;
  decimals?: number;
  primaryContent?: TileSlotContent;
  subtitleContent?: TileSlotContent;
  badgeContent?: TileSlotContent;
  timestampFormat?: TimestampFormat;
  targetPageId?: string;
  pageNavDirection?: PageNavDirection;
  minTemp?: number;
  maxTemp?: number;
  tempStep?: number;
  hvacModes?: string[];
  supportsColorTemp?: boolean;
  supportsRgb?: boolean;
  minKelvin?: number;
  maxKelvin?: number;
  supportsSpeed?: boolean;
  supportsOscillate?: boolean;
  presetModes?: string[];
  safetyMode?: SafetyConfirmMode;
  gaugeType?: SensorGaugeType;
  gaugeMin?: number;
  gaugeMax?: number;
  thresholdDirection?: ThresholdDirection;
  warnThreshold?: number;
  critThreshold?: number;
  highlightActiveAlert?: boolean;
}

export type TileType =
  | 'toggle'
  | 'dimmer'
  | 'cover'
  | 'sensor'
  | 'action'
  | 'page_nav'
  | 'climate'
  | 'fan'
  | 'lock'
  | 'media';

export interface TileInstance {
  id: string;
  type: TileType;
  entityId?: string;
  label: string;
  icon: string;
  col: number;
  row: number;
  colSpan: 1 | 2;
  rowSpan: 1 | 2;
  options?: TileOptions;
}

export interface PanelPage {
  id: string;
  name: string;
  tiles: TileInstance[];
}

export interface CanvasProject {
  schemaVersion: typeof SCHEMA_VERSION;
  id: string;
  name: string;
  deviceName: string;
  boardId: string;
  grid: {
    cols: number;
    rows: number;
  };
  showHeader: boolean;
  header?: HeaderConfig;
  theme: ThemeMode;
  sleepTimeoutSeconds: number;
  apiEncryptionMode: ApiEncryptionMode;
  apiEncryptionKey: string;
  apiEncryptionSecretName: string;
  otaAllowPlaintextUpload?: boolean;
  wifiPowerSaveMode?: WifiPowerSaveMode;
  wifiFastConnect?: boolean;
  wifiIpMode?: WifiIpMode;
  wifiManualIp?: WifiManualIpConfig;
  pages: PanelPage[];
  createdAt: string;
  updatedAt: string;
}

export interface CreateNewProjectParams {
  name: string;
  deviceName?: string;
  boardId?: string;
  cols?: number;
  rows?: number;
  showHeader?: boolean;
  header?: HeaderConfig;
  theme?: ThemeMode;
  sleepTimeoutSeconds?: number;
  apiEncryptionMode?: ApiEncryptionMode;
  apiEncryptionKey?: string;
  apiEncryptionSecretName?: string;
  otaAllowPlaintextUpload?: boolean;
  wifiPowerSaveMode?: WifiPowerSaveMode;
  wifiFastConnect?: boolean;
  wifiIpMode?: WifiIpMode;
  wifiManualIp?: WifiManualIpConfig;
}

export type ValidationResult<T> =
  | { ok: true; project: T }
  | { ok: false; error: string };

const VALID_TILE_TYPES = new Set<TileType>([
  'toggle',
  'dimmer',
  'cover',
  'sensor',
  'action',
  'page_nav',
  'climate',
  'fan',
  'lock',
  'media',
]);

export function generateId(prefix = 'proj'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  const random = Math.random().toString(36).slice(2, 10);
  return `${prefix}-${Date.now().toString(36)}-${random}`;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function clampGridCount(value: number, fallback: number): number {
  if (!Number.isInteger(value) || value < 1 || value > 12) {
    return fallback;
  }
  return value;
}

export function slugifyDeviceName(value: string): string {
  const slug = value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 31)
    .replace(/-+$/g, '');
  return slug || 'esphome-panel';
}

function clampSleepTimeout(value: number, fallback: number): number {
  if (!Number.isInteger(value) || value < 0 || value > 3600) {
    return fallback;
  }
  return value;
}

function sanitizeWifiPowerSaveMode(raw: unknown): WifiPowerSaveMode {
  return raw === 'light' || raw === 'high' ? raw : 'none';
}

function sanitizeWifiIpMode(raw: unknown): WifiIpMode {
  return raw === 'static' ? 'static' : 'dhcp';
}

function sanitizeWifiManualIp(raw: unknown): WifiManualIpConfig | undefined {
  if (!isPlainRecord(raw)) {
    return undefined;
  }
  const staticIp =
    typeof raw.staticIp === 'string' && isValidIpv4(raw.staticIp)
      ? normalizeIpv4Input(raw.staticIp)
      : '';
  const gateway =
    typeof raw.gateway === 'string' && isValidIpv4(raw.gateway)
      ? normalizeIpv4Input(raw.gateway)
      : '';
  const subnet =
    typeof raw.subnet === 'string' && isValidIpv4(raw.subnet)
      ? normalizeIpv4Input(raw.subnet)
      : DEFAULT_SUBNET_MASK;
  const dns1 =
    typeof raw.dns1 === 'string' && isValidIpv4(raw.dns1)
      ? normalizeIpv4Input(raw.dns1)
      : undefined;

  return {
    staticIp,
    gateway,
    subnet,
    ...(dns1 ? { dns1 } : {}),
  };
}

function resolvePersistedManualIp(
  ipMode: WifiIpMode,
  rawManualIp: unknown
): WifiManualIpConfig | undefined {
  const sanitized = sanitizeWifiManualIp(rawManualIp);
  if (ipMode === 'static') {
    return (
      sanitized ?? {
        staticIp: '',
        gateway: '',
        subnet: DEFAULT_SUBNET_MASK,
      }
    );
  }
  if (
    sanitized &&
    (sanitized.staticIp !== '' ||
      sanitized.gateway !== '' ||
      sanitized.subnet !== DEFAULT_SUBNET_MASK ||
      Boolean(sanitized.dns1))
  ) {
    return sanitized;
  }
  return undefined;
}

export function createNewProject(params: CreateNewProjectParams): CanvasProject {
  const now = new Date().toISOString();
  const trimmedName = params.name.trim() || 'Untitled Panel';

  const apiEncryptionMode: ApiEncryptionMode =
    params.apiEncryptionMode === 'secret' || params.apiEncryptionMode === 'none'
      ? params.apiEncryptionMode
      : 'inline';
  const apiEncryptionKey =
    params.apiEncryptionKey && isValidBase64NoiseKey(params.apiEncryptionKey)
      ? normalizeNoiseKeyInput(params.apiEncryptionKey)
      : generateApiEncryptionKey();
  const apiEncryptionSecretName = sanitizeSecretName(
    params.apiEncryptionSecretName,
    DEFAULT_API_ENCRYPTION_SECRET_NAME
  );
  const wifiPowerSaveMode = sanitizeWifiPowerSaveMode(params.wifiPowerSaveMode);
  const wifiIpMode = sanitizeWifiIpMode(params.wifiIpMode);
  const wifiManualIp = resolvePersistedManualIp(wifiIpMode, params.wifiManualIp);
  const cleanHeader = params.header !== undefined ? sanitizeHeaderConfig(params.header) : undefined;

  return {
    schemaVersion: SCHEMA_VERSION,
    id: generateId('proj'),
    name: trimmedName,
    deviceName: slugifyDeviceName(params.deviceName?.trim() || trimmedName),
    boardId: params.boardId?.trim() || 'guition-esp32-4848s040c-i',
    grid: {
      cols: clampGridCount(params.cols ?? 4, 4),
      rows: clampGridCount(params.rows ?? 4, 4),
    },
    showHeader: params.showHeader ?? true,
    ...(cleanHeader ? { header: cleanHeader } : {}),
    theme: params.theme === 'light' ? 'light' : 'dark',
    sleepTimeoutSeconds: clampSleepTimeout(params.sleepTimeoutSeconds ?? 120, 120),
    apiEncryptionMode,
    apiEncryptionKey,
    apiEncryptionSecretName,
    ...(params.otaAllowPlaintextUpload ? { otaAllowPlaintextUpload: true } : {}),
    ...(wifiPowerSaveMode !== 'none' ? { wifiPowerSaveMode } : {}),
    ...(params.wifiFastConnect ? { wifiFastConnect: true } : {}),
    ...(wifiIpMode === 'static' ? { wifiIpMode } : {}),
    ...(wifiManualIp ? { wifiManualIp } : {}),
    pages: [
      {
        id: 'page-main',
        name: 'Main',
        tiles: [],
      },
    ],
    createdAt: now,
    updatedAt: now,
  };
}

const VALID_TILE_SLOT_CONTENTS = new Set<TileSlotContent>([
  'default',
  'state',
  'last_changed',
  'last_updated',
  'last_reported',
  'none',
]);

const VALID_HEADER_ENTITY_DISPLAYS = new Set<HeaderEntityDisplay>([
  'icon_value',
  'value',
  'icon',
  'icon_timestamp',
  'timestamp',
]);

const VALID_HEADER_TIMESTAMP_FIELDS = new Set<EntityTimestampField>([
  'last_changed',
  'last_updated',
  'last_reported',
]);

function sanitizeHeaderItem(raw: unknown, index: number): HeaderItem | null {
  if (!isPlainRecord(raw) || typeof raw.type !== 'string') {
    return null;
  }
  const id =
    typeof raw.id === 'string' && raw.id.trim()
      ? raw.id.trim()
      : `hdr-${raw.type}-${index + 1}`;

  switch (raw.type) {
    case 'clock':
      return {
        id,
        type: 'clock',
        ...(raw.format === '12h' ? { format: '12h' as const } : {}),
      };
    case 'date': {
      const format: HeaderDateFormat | undefined =
        raw.format === 'month_day' || raw.format === 'numeric' ? raw.format : undefined;
      return {
        id,
        type: 'date',
        ...(format ? { format } : {}),
        ...(raw.showIcon === true ? { showIcon: true } : {}),
      };
    }
    case 'wifi': {
      const display: HeaderWifiDisplay | undefined =
        raw.display === 'percent' || raw.display === 'dbm' ? raw.display : undefined;
      return {
        id,
        type: 'wifi',
        ...(display ? { display } : {}),
        ...(raw.visibility === 'weak' ? { visibility: 'weak' as const } : {}),
      };
    }
    case 'sleep':
      return {
        id,
        type: 'sleep',
        ...(typeof raw.icon === 'string' && raw.icon.trim() ? { icon: raw.icon.trim() } : {}),
      };
    case 'entity': {
      const display: HeaderEntityDisplay | undefined =
        typeof raw.display === 'string' &&
        VALID_HEADER_ENTITY_DISPLAYS.has(raw.display as HeaderEntityDisplay) &&
        raw.display !== 'icon_value'
          ? (raw.display as HeaderEntityDisplay)
          : undefined;
      const timestampField: EntityTimestampField | undefined =
        typeof raw.timestampField === 'string' &&
        VALID_HEADER_TIMESTAMP_FIELDS.has(raw.timestampField as EntityTimestampField) &&
        raw.timestampField !== 'last_changed'
          ? (raw.timestampField as EntityTimestampField)
          : undefined;
      const tapAction: HeaderEntityTapAction | undefined =
        raw.tapAction === 'toggle' || raw.tapAction === 'trigger' ? raw.tapAction : undefined;
      const decimals =
        typeof raw.decimals === 'number' &&
        Number.isInteger(raw.decimals) &&
        raw.decimals >= 0 &&
        raw.decimals <= 4
          ? raw.decimals
          : undefined;

      return {
        id,
        type: 'entity',
        ...(typeof raw.entityId === 'string' && raw.entityId.trim()
          ? { entityId: raw.entityId.trim() }
          : {}),
        ...(typeof raw.icon === 'string' && raw.icon.trim() ? { icon: raw.icon.trim() } : {}),
        ...(typeof raw.unit === 'string' && raw.unit.trim() ? { unit: raw.unit.trim() } : {}),
        ...(typeof raw.deviceClass === 'string' && raw.deviceClass.trim()
          ? { deviceClass: raw.deviceClass.trim().toLowerCase() }
          : {}),
        ...(decimals !== undefined ? { decimals } : {}),
        ...(display ? { display } : {}),
        ...(timestampField ? { timestampField } : {}),
        ...(raw.timestampFormat === 'clock' ? { timestampFormat: 'clock' as const } : {}),
        ...(tapAction ? { tapAction } : {}),
      };
    }
    default:
      return null;
  }
}

export function sanitizeHeaderConfig(raw: unknown): HeaderConfig | undefined {
  if (!isPlainRecord(raw)) {
    return undefined;
  }

  const titleMode: HeaderTitleMode | undefined =
    raw.titleMode === 'page' || raw.titleMode === 'custom' || raw.titleMode === 'none'
      ? raw.titleMode
      : undefined;
  const customTitle =
    typeof raw.customTitle === 'string' && raw.customTitle.trim()
      ? raw.customTitle.trim()
      : undefined;
  const apiStatusMode: HeaderApiStatusMode | undefined =
    raw.apiStatusMode === 'warn_offline' || raw.apiStatusMode === 'none'
      ? raw.apiStatusMode
      : undefined;

  const rawItems = Array.isArray(raw.items) ? raw.items : [];
  const items: HeaderItem[] = [];
  const seenSingletons = new Set<string>();
  const seenIds = new Set<string>();

  for (let i = 0; i < rawItems.length && items.length < MAX_HEADER_ITEMS; i += 1) {
    const cleanItem = sanitizeHeaderItem(rawItems[i], i);
    if (!cleanItem) {
      continue;
    }
    if (cleanItem.type !== 'entity') {
      if (seenSingletons.has(cleanItem.type)) {
        continue;
      }
      seenSingletons.add(cleanItem.type);
    }
    let uniqueId = cleanItem.id;
    let suffix = 2;
    while (seenIds.has(uniqueId)) {
      uniqueId = `${cleanItem.id}-${suffix}`;
      suffix += 1;
    }
    seenIds.add(uniqueId);
    items.push(uniqueId === cleanItem.id ? cleanItem : { ...cleanItem, id: uniqueId });
  }

  return {
    ...(titleMode ? { titleMode } : {}),
    ...(customTitle && titleMode === 'custom' ? { customTitle } : {}),
    ...(apiStatusMode ? { apiStatusMode } : {}),
    items,
  };
}

const VALID_HVAC_MODES = new Set([
  'heat',
  'cool',
  'auto',
  'heat_cool',
  'dry',
  'fan_only',
  'off',
]);

function sanitizeTileOptions(raw: unknown): TileOptions | undefined {
  if (!isPlainRecord(raw)) {
    return undefined;
  }
  const clean: TileOptions = {};
  if (typeof raw.supportsPosition === 'boolean') {
    clean.supportsPosition = raw.supportsPosition;
  }
  if (typeof raw.unit === 'string' && raw.unit.trim()) {
    clean.unit = raw.unit.trim();
  }
  if (typeof raw.deviceClass === 'string' && raw.deviceClass.trim()) {
    clean.deviceClass = raw.deviceClass.trim().toLowerCase();
  }
  if (
    typeof raw.decimals === 'number' &&
    Number.isInteger(raw.decimals) &&
    raw.decimals >= 0 &&
    raw.decimals <= 4
  ) {
    clean.decimals = raw.decimals;
  }
  if (
    typeof raw.primaryContent === 'string' &&
    VALID_TILE_SLOT_CONTENTS.has(raw.primaryContent as TileSlotContent) &&
    raw.primaryContent !== 'default'
  ) {
    clean.primaryContent = raw.primaryContent as TileSlotContent;
  }
  if (
    typeof raw.subtitleContent === 'string' &&
    VALID_TILE_SLOT_CONTENTS.has(raw.subtitleContent as TileSlotContent) &&
    raw.subtitleContent !== 'default'
  ) {
    clean.subtitleContent = raw.subtitleContent as TileSlotContent;
  }
  if (
    typeof raw.badgeContent === 'string' &&
    VALID_TILE_SLOT_CONTENTS.has(raw.badgeContent as TileSlotContent) &&
    raw.badgeContent !== 'default'
  ) {
    clean.badgeContent = raw.badgeContent as TileSlotContent;
  }
  if (raw.timestampFormat === 'clock') {
    clean.timestampFormat = 'clock';
  }
  if (typeof raw.targetPageId === 'string' && raw.targetPageId.trim()) {
    clean.targetPageId = raw.targetPageId.trim();
  }
  if (raw.pageNavDirection === 'next' || raw.pageNavDirection === 'previous') {
    clean.pageNavDirection = raw.pageNavDirection;
  }
  if (
    typeof raw.minTemp === 'number' &&
    Number.isFinite(raw.minTemp) &&
    raw.minTemp >= -50 &&
    raw.minTemp <= 100
  ) {
    clean.minTemp = raw.minTemp;
  }
  if (
    typeof raw.maxTemp === 'number' &&
    Number.isFinite(raw.maxTemp) &&
    raw.maxTemp >= -50 &&
    raw.maxTemp <= 100
  ) {
    clean.maxTemp = raw.maxTemp;
  }
  if (
    typeof raw.tempStep === 'number' &&
    Number.isFinite(raw.tempStep) &&
    raw.tempStep >= 0.1 &&
    raw.tempStep <= 5
  ) {
    clean.tempStep = raw.tempStep;
  }
  if (Array.isArray(raw.hvacModes)) {
    const cleanModes = Array.from(
      new Set(
        raw.hvacModes
          .filter((mode): mode is string => typeof mode === 'string')
          .map((mode) => mode.trim().toLowerCase())
          .filter((mode) => VALID_HVAC_MODES.has(mode))
      )
    );
    if (cleanModes.length > 0) {
      clean.hvacModes = cleanModes;
    }
  }
  if (typeof raw.supportsColorTemp === 'boolean') {
    clean.supportsColorTemp = raw.supportsColorTemp;
  }
  if (typeof raw.supportsRgb === 'boolean') {
    clean.supportsRgb = raw.supportsRgb;
  }
  if (
    typeof raw.minKelvin === 'number' &&
    Number.isInteger(raw.minKelvin) &&
    raw.minKelvin >= 1000 &&
    raw.minKelvin <= 12000
  ) {
    clean.minKelvin = raw.minKelvin;
  }
  if (
    typeof raw.maxKelvin === 'number' &&
    Number.isInteger(raw.maxKelvin) &&
    raw.maxKelvin >= 1000 &&
    raw.maxKelvin <= 12000
  ) {
    clean.maxKelvin = raw.maxKelvin;
  }
  if (typeof raw.supportsSpeed === 'boolean') {
    clean.supportsSpeed = raw.supportsSpeed;
  }
  if (typeof raw.supportsOscillate === 'boolean') {
    clean.supportsOscillate = raw.supportsOscillate;
  }
  if (Array.isArray(raw.presetModes)) {
    const cleanPresets = Array.from(
      new Set(
        raw.presetModes
          .filter((mode): mode is string => typeof mode === 'string' && mode.trim().length > 0)
          .map((mode) => mode.trim())
      )
    ).slice(0, 8);
    if (cleanPresets.length > 0) {
      clean.presetModes = cleanPresets;
    }
  }
  if (raw.safetyMode === 'none' || raw.safetyMode === 'hold' || raw.safetyMode === 'pin') {
    clean.safetyMode = raw.safetyMode;
  }
  if (raw.gaugeType === 'bar' || raw.gaugeType === 'arc') {
    clean.gaugeType = raw.gaugeType;
  }
  if (typeof raw.gaugeMin === 'number' && Number.isFinite(raw.gaugeMin)) {
    clean.gaugeMin = raw.gaugeMin;
  }
  if (typeof raw.gaugeMax === 'number' && Number.isFinite(raw.gaugeMax)) {
    clean.gaugeMax = raw.gaugeMax;
  }
  if (raw.thresholdDirection === 'above' || raw.thresholdDirection === 'below') {
    clean.thresholdDirection = raw.thresholdDirection;
  }
  if (typeof raw.warnThreshold === 'number' && Number.isFinite(raw.warnThreshold)) {
    clean.warnThreshold = raw.warnThreshold;
  }
  if (typeof raw.critThreshold === 'number' && Number.isFinite(raw.critThreshold)) {
    clean.critThreshold = raw.critThreshold;
  }
  if (typeof raw.highlightActiveAlert === 'boolean') {
    clean.highlightActiveAlert = raw.highlightActiveAlert;
  }
  return Object.keys(clean).length > 0 ? clean : undefined;
}

function sanitizeTile(raw: unknown, index: number): TileInstance | null {
  if (!isPlainRecord(raw)) {
    return null;
  }

  const type = raw.type;
  if (typeof type !== 'string' || !VALID_TILE_TYPES.has(type as TileType)) {
    return null;
  }

  const label = typeof raw.label === 'string' && raw.label.trim() ? raw.label.trim() : 'Tile';
  const icon = typeof raw.icon === 'string' && raw.icon.trim() ? raw.icon.trim() : 'mdi:circle-outline';
  const col = typeof raw.col === 'number' && Number.isInteger(raw.col) && raw.col >= 0 ? raw.col : 0;
  const row = typeof raw.row === 'number' && Number.isInteger(raw.row) && raw.row >= 0 ? raw.row : 0;
  const colSpan: 1 | 2 = raw.colSpan === 2 ? 2 : 1;
  // Only 1x1, 2x1, and 2x2 are supported; normalize 1x2 to 1x1
  const rowSpan: 1 | 2 = colSpan === 2 && raw.rowSpan === 2 ? 2 : 1;

  const tile: TileInstance = {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : `tile-${index + 1}`,
    type: type as TileType,
    label,
    icon,
    col,
    row,
    colSpan,
    rowSpan,
  };

  if (typeof raw.entityId === 'string' && raw.entityId.trim()) {
    tile.entityId = raw.entityId.trim();
  }

  const cleanOptions = sanitizeTileOptions(raw.options);
  if (cleanOptions) {
    tile.options = cleanOptions;
  }

  return tile;
}

/**
 * Validates raw parsed JSON into a clean CanvasProject.
 * Reconstructs only allowlisted schema fields so accidental credentials
 * (haUrl, haToken, HA_URL, HA_TOKEN, etc.) are permanently stripped.
 */
export function validateProjectData(raw: unknown): ValidationResult<CanvasProject> {
  if (!isPlainRecord(raw)) {
    return { ok: false, error: 'Project JSON must be an object.' };
  }

  if (raw.schemaVersion !== SCHEMA_VERSION) {
    return {
      ok: false,
      error:
        raw.schemaVersion === undefined
          ? 'Missing required "schemaVersion" field (expected 1).'
          : `Unsupported schemaVersion "${String(raw.schemaVersion)}" (expected 1).`,
    };
  }

  if (typeof raw.name !== 'string' || !raw.name.trim()) {
    return { ok: false, error: 'Project must include a non-empty "name".' };
  }

  if (typeof raw.boardId !== 'string' || !raw.boardId.trim()) {
    return { ok: false, error: 'Project must include a valid "boardId".' };
  }

  if (!isPlainRecord(raw.grid)) {
    return { ok: false, error: 'Project must include a "grid" object with cols and rows.' };
  }

  const cols = raw.grid.cols;
  const rows = raw.grid.rows;
  if (
    typeof cols !== 'number' ||
    !Number.isInteger(cols) ||
    cols < 1 ||
    cols > 12 ||
    typeof rows !== 'number' ||
    !Number.isInteger(rows) ||
    rows < 1 ||
    rows > 12
  ) {
    return { ok: false, error: 'Grid "cols" and "rows" must be integers between 1 and 12.' };
  }

  if (typeof raw.showHeader !== 'boolean') {
    return { ok: false, error: 'Project must include a boolean "showHeader" field.' };
  }

  const resolvedTheme = raw.theme ?? raw.initialTheme;
  if (resolvedTheme !== 'light' && resolvedTheme !== 'dark') {
    return { ok: false, error: 'Project "theme" must be "light" or "dark".' };
  }

  if (typeof raw.deviceName !== 'string' || !raw.deviceName.trim()) {
    return { ok: false, error: 'Project must include a non-empty "deviceName".' };
  }

  if (
    typeof raw.sleepTimeoutSeconds !== 'number' ||
    !Number.isInteger(raw.sleepTimeoutSeconds) ||
    raw.sleepTimeoutSeconds < 0 ||
    raw.sleepTimeoutSeconds > 3600
  ) {
    return {
      ok: false,
      error: 'Project "sleepTimeoutSeconds" must be an integer between 0 and 3600.',
    };
  }

  if (!Array.isArray(raw.pages) || raw.pages.length === 0) {
    return { ok: false, error: 'Project must include at least one page in "pages".' };
  }

  const cleanPages: PanelPage[] = [];
  for (let i = 0; i < raw.pages.length; i += 1) {
    const rawPage = raw.pages[i];
    if (!isPlainRecord(rawPage) || !Array.isArray(rawPage.tiles)) {
      return { ok: false, error: `Page at index ${i} must be an object with a "tiles" array.` };
    }

    const cleanTiles: TileInstance[] = [];
    for (let t = 0; t < rawPage.tiles.length; t += 1) {
      const rawTile = rawPage.tiles[t];
      if (isPlainRecord(rawTile) && rawTile.type === 'theme_toggle') {
        continue;
      }
      const sanitized = sanitizeTile(rawTile, t);
      if (!sanitized) {
        return {
          ok: false,
          error: `Invalid tile at page ${i + 1}, tile ${t + 1}.`,
        };
      }
      cleanTiles.push(sanitized);
    }

    cleanPages.push({
      id:
        typeof rawPage.id === 'string' && rawPage.id.trim()
          ? rawPage.id.trim()
          : `page-${i + 1}`,
      name:
        typeof rawPage.name === 'string' && rawPage.name.trim()
          ? rawPage.name.trim()
          : `Page ${i + 1}`,
      tiles: cleanTiles,
    });
  }

  const now = new Date().toISOString();
  const createdAt =
    typeof raw.createdAt === 'string' && !Number.isNaN(Date.parse(raw.createdAt))
      ? raw.createdAt
      : now;
  const updatedAt =
    typeof raw.updatedAt === 'string' && !Number.isNaN(Date.parse(raw.updatedAt))
      ? raw.updatedAt
      : createdAt;

  const apiEncryptionMode: ApiEncryptionMode =
    raw.apiEncryptionMode === 'inline' ||
    raw.apiEncryptionMode === 'secret' ||
    raw.apiEncryptionMode === 'none'
      ? raw.apiEncryptionMode
      : 'inline';
  const apiEncryptionKey =
    typeof raw.apiEncryptionKey === 'string' && isValidBase64NoiseKey(raw.apiEncryptionKey)
      ? normalizeNoiseKeyInput(raw.apiEncryptionKey)
      : generateApiEncryptionKey();
  const apiEncryptionSecretName = sanitizeSecretName(
    raw.apiEncryptionSecretName,
    DEFAULT_API_ENCRYPTION_SECRET_NAME
  );
  const wifiPowerSaveMode = sanitizeWifiPowerSaveMode(raw.wifiPowerSaveMode);
  const wifiIpMode = sanitizeWifiIpMode(raw.wifiIpMode);
  const wifiManualIp = resolvePersistedManualIp(wifiIpMode, raw.wifiManualIp);
  const cleanHeader = raw.header !== undefined ? sanitizeHeaderConfig(raw.header) : undefined;

  const project: CanvasProject = {
    schemaVersion: SCHEMA_VERSION,
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : generateId('proj'),
    name: raw.name.trim(),
    deviceName: slugifyDeviceName(raw.deviceName),
    boardId: raw.boardId.trim(),
    grid: { cols, rows },
    showHeader: raw.showHeader,
    ...(cleanHeader ? { header: cleanHeader } : {}),
    theme: resolvedTheme,
    sleepTimeoutSeconds: raw.sleepTimeoutSeconds,
    apiEncryptionMode,
    apiEncryptionKey,
    apiEncryptionSecretName,
    ...(raw.otaAllowPlaintextUpload === true ? { otaAllowPlaintextUpload: true } : {}),
    ...(wifiPowerSaveMode !== 'none' ? { wifiPowerSaveMode } : {}),
    ...(raw.wifiFastConnect === true ? { wifiFastConnect: true } : {}),
    ...(wifiIpMode === 'static' ? { wifiIpMode } : {}),
    ...(wifiManualIp ? { wifiManualIp } : {}),
    pages: cleanPages,
    createdAt,
    updatedAt,
  };

  return { ok: true, project };
}
