import { useEffect, useMemo, useState } from 'react';
import {
  mdiCheck,
  mdiCodeTags,
  mdiContentCopy,
  mdiDownload,
  mdiRefresh,
  mdiTrashCanOutline,
  mdiTuneVariant,
  mdiWeatherNight,
  mdiWhiteBalanceSunny,
} from '@mdi/js';
import { CURATED_MDI_ICONS, resolveMdiPath } from '../../data/mdiIcons';
import { HaCatalogEntity, MOCK_HA_ENTITIES } from '../../data/mockEntities';
import {
  ApiEncryptionMode,
  CanvasProject,
  ThemeMode,
  TileInstance,
  TileOptions,
  TileSizePreset,
  TileSlotContent,
  TimestampFormat,
  WifiIpMode,
  WifiManualIpConfig,
  WifiPowerSaveMode,
  slugifyDeviceName,
} from '../../types/project';
import {
  generateApiEncryptionKey,
  isValidBase64NoiseKey,
  normalizeNoiseKeyInput,
  parseSecretNameInput,
  sanitizeSecretName,
} from '../../utils/encryptionKey';
import {
  DEFAULT_SUBNET_MASK,
  hasCompleteManualIp,
  isValidIpv4,
  normalizeIpv4Input,
  suggestGatewayFromIp,
} from '../../utils/networkConfig';
import {
  TILE_SIZE_OPTIONS,
  getMinimumGridForTiles,
  getTileSizePreset,
  resolveResizePlacement,
} from '../../utils/gridLayout';
import { downloadPanelYaml } from '../../utils/firmwareExport';
import { tileUsesTimestamp } from '../../utils/haEntityHelpers';
import { generatePanelYaml } from '../../utils/yamlGenerator';
import { MdiIcon } from '../MdiIcon';

type RightTab = 'inspector' | 'yaml';

interface RightSidebarProps {
  project: CanvasProject;
  tiles: TileInstance[];
  catalogEntities?: HaCatalogEntity[];
  selectedTile: TileInstance | null;
  onSelectTile: (tileId: string | null) => void;
  onUpdateTile: (tileId: string, updater: (tile: TileInstance) => TileInstance) => void;
  onDeleteTile: (tileId: string) => void;
  onUpdateProject: (updater: (project: CanvasProject) => CanvasProject) => void;
}

const SLEEP_TIMEOUT_PRESETS = [
  { label: 'Off (Never sleep)', value: 0 },
  { label: '30 seconds', value: 30 },
  { label: '1 minute', value: 60 },
  { label: '2 minutes', value: 120 },
  { label: '5 minutes', value: 300 },
  { label: '10 minutes', value: 600 },
];

const TILE_TYPE_LABELS: Record<TileInstance['type'], string> = {
  toggle: 'Toggle Tile',
  dimmer: 'Dimmable Light',
  cover: 'Blind / Cover',
  sensor: 'Sensor',
  action: 'Action / Trigger',
};

export function RightSidebar({
  project,
  tiles,
  catalogEntities = MOCK_HA_ENTITIES,
  selectedTile,
  onSelectTile,
  onUpdateTile,
  onDeleteTile,
  onUpdateProject,
}: RightSidebarProps) {
  const [activeTab, setActiveTab] = useState<RightTab>('inspector');
  const [showIconPicker, setShowIconPicker] = useState(false);
  const [copiedYaml, setCopiedYaml] = useState(false);
  const [projectNameDraft, setProjectNameDraft] = useState<string | null>(null);
  const [deviceDraft, setDeviceDraft] = useState<string | null>(null);
  const [encryptionKeyDraft, setEncryptionKeyDraft] = useState<string | null>(null);
  const [encryptionKeyError, setEncryptionKeyError] = useState<string | null>(null);
  const [secretNameDraft, setSecretNameDraft] = useState<string | null>(null);
  const [copiedEncryptionKey, setCopiedEncryptionKey] = useState(false);
  const [staticIpDraft, setStaticIpDraft] = useState<string | null>(null);
  const [gatewayDraft, setGatewayDraft] = useState<string | null>(null);
  const [subnetDraft, setSubnetDraft] = useState<string | null>(null);
  const [dns1Draft, setDns1Draft] = useState<string | null>(null);

  useEffect(() => {
    setProjectNameDraft(null);
    setDeviceDraft(null);
    setEncryptionKeyDraft(null);
    setEncryptionKeyError(null);
    setSecretNameDraft(null);
    setCopiedEncryptionKey(false);
    setStaticIpDraft(null);
    setGatewayDraft(null);
    setSubnetDraft(null);
    setDns1Draft(null);
  }, [project.id]);

  const liveYaml = useMemo(() => generatePanelYaml(project), [project]);
  const { minCols, minRows } = useMemo(() => getMinimumGridForTiles(tiles), [tiles]);

  const handleCopyYaml = async () => {
    try {
      await navigator.clipboard.writeText(liveYaml);
      setCopiedYaml(true);
      window.setTimeout(() => setCopiedYaml(false), 1800);
    } catch {
      // Clipboard API unavailable in restricted contexts
    }
  };

  const handleCopyEncryptionKey = async () => {
    try {
      await navigator.clipboard.writeText(project.apiEncryptionKey);
      setCopiedEncryptionKey(true);
      window.setTimeout(() => setCopiedEncryptionKey(false), 1800);
    } catch {
      // Clipboard API unavailable in restricted contexts
    }
  };

  const renderTileInspector = (tile: TileInstance) => {
    const currentPreset = getTileSizePreset(tile);
    const isLightTile =
      tile.type === 'toggle' ||
      tile.type === 'dimmer' ||
      (tile.entityId?.startsWith('light.') ?? false);
    const canSwitchLightMode =
      tile.type === 'dimmer' ||
      (tile.type === 'toggle' && (!tile.entityId || tile.entityId.startsWith('light.')));
    const canSwitchAutomationMode =
      (tile.type === 'toggle' || tile.type === 'action') &&
      (tile.entityId?.startsWith('automation.') ?? false);
    const isBinarySensorTile =
      tile.type === 'sensor' && (tile.entityId?.startsWith('binary_sensor.') ?? false);
    const usesTimestamp = tileUsesTimestamp(tile);
    const activeTimeFormat: TimestampFormat = tile.options?.timestampFormat ?? 'relative';

    const updateTileOptionField = <K extends keyof TileOptions>(
      key: K,
      value: TileOptions[K] | 'default' | undefined,
      defaultSentinel?: unknown
    ) => {
      onUpdateTile(tile.id, (prev) => {
        const nextOptions: TileOptions = { ...prev.options };
        if (value === undefined || value === 'default' || value === defaultSentinel) {
          delete nextOptions[key];
        } else {
          nextOptions[key] = value as TileOptions[K];
        }
        return {
          ...prev,
          options: Object.keys(nextOptions).length > 0 ? nextOptions : undefined,
        };
      });
    };

    const nonSensorBadgeDefaultLabel =
      tile.type === 'toggle'
        ? 'State (ON / OFF)'
        : tile.type === 'dimmer'
          ? 'Brightness (75% / OFF)'
          : tile.type === 'cover'
            ? 'Position (Default)'
            : 'Action (Run)';

    const nonSensorSubtitleDefaultLabel =
      tile.type === 'toggle' || tile.type === 'dimmer'
        ? 'Tap hint (Default)'
        : tile.type === 'cover'
          ? 'Position / Controls (Default)'
          : 'Domain (Scene / Script / Button)';

    return (
      <div className="space-y-5">
        <div className="flex items-center justify-between border-b border-white/[0.08] pb-3.5">
          <div>
            <span className="stitch-mono inline-flex items-center rounded-full border border-white/[0.14] bg-[#191c24] px-2.5 py-0.5 text-[10px] uppercase tracking-[0.12em] text-[#f2f3f5]">
              {TILE_TYPE_LABELS[tile.type]}
            </span>
            <p className="stitch-mono mt-1.5 text-[11px] text-[#f2f3f5]/52">
              Slot ({tile.col}, {tile.row}) · {tile.colSpan}×{tile.rowSpan}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onSelectTile(null)}
            className="rounded-full border border-white/[0.12] bg-[#191c24] px-3 py-1 text-[11px] font-medium text-[#f2f3f5]/85 transition hover:border-white/25 hover:bg-[#222631] hover:text-white"
          >
            Project Settings
          </button>
        </div>

        {/* Label */}
        <div>
          <label htmlFor="tile-label-input" className="block text-xs font-medium text-[#f2f3f5]/82">
            Label
          </label>
          <input
            id="tile-label-input"
            type="text"
            value={tile.label}
            onChange={(event) =>
              onUpdateTile(tile.id, (prev) => ({ ...prev, label: event.target.value }))
            }
            onBlur={(event) => {
              const trimmed = event.target.value.trim();
              if (!trimmed) {
                onUpdateTile(tile.id, (prev) => ({ ...prev, label: 'Tile' }));
              }
            }}
            className="mt-1.5 w-full rounded-xl border border-white/[0.1] bg-[#0b0c10] px-3 py-2 text-xs text-[#f2f3f5] outline-none transition focus:border-[#7c74ff] focus:ring-2 focus:ring-[#7c74ff]/20"
          />
        </div>

        {/* Entity ID */}
        <div>
          <label htmlFor="tile-entity-input" className="block text-xs font-medium text-[#f2f3f5]/82">
            Entity ID
          </label>
          <input
            id="tile-entity-input"
            type="text"
            list="mock-ha-entities-datalist"
            value={tile.entityId ?? ''}
            placeholder="e.g. light.living_room_ceiling"
            onChange={(event) => {
              const nextEntityId = event.target.value;
              const matched = catalogEntities.find((entity) => entity.entityId === nextEntityId.trim());
              onUpdateTile(tile.id, (prev) => {
                const updated: TileInstance = {
                  ...prev,
                  entityId: nextEntityId || undefined,
                };
                if (!matched) {
                  return updated;
                }
                if (prev.type === 'sensor') {
                  const nextUnit =
                    matched.domain === 'binary_sensor'
                      ? undefined
                      : matched.attributes.unitOfMeasurement;
                  const nextDeviceClass = matched.attributes.deviceClass;
                  const nextOptions = {
                    ...prev.options,
                    unit: nextUnit,
                    deviceClass: nextDeviceClass,
                  };
                  if (nextOptions.unit === undefined) delete nextOptions.unit;
                  if (nextOptions.deviceClass === undefined) delete nextOptions.deviceClass;
                  updated.options =
                    Object.keys(nextOptions).length > 0 ? nextOptions : undefined;
                } else if (prev.type === 'cover') {
                  updated.options = {
                    ...prev.options,
                    supportsPosition: Boolean(matched.attributes.supportsPosition),
                  };
                }
                return updated;
              });
            }}
            className="stitch-mono mt-1.5 w-full rounded-xl border border-white/[0.1] bg-[#0b0c10] px-3 py-2 text-xs text-[#f2f3f5] placeholder-[#f2f3f5]/35 outline-none transition focus:border-[#7c74ff] focus:ring-2 focus:ring-[#7c74ff]/20"
          />
          <datalist id="mock-ha-entities-datalist">
            {catalogEntities.map((entity) => (
              <option key={entity.entityId} value={entity.entityId}>
                {entity.friendlyName}
              </option>
            ))}
          </datalist>
        </div>

        {/* MDI Icon */}
        <div>
          <div className="flex items-center justify-between">
            <label htmlFor="tile-icon-input" className="block text-xs font-medium text-[#f2f3f5]/82">
              MDI Icon
            </label>
            <button
              type="button"
              onClick={() => setShowIconPicker((prev) => !prev)}
              className="stitch-mono text-[10px] uppercase tracking-[0.1em] text-[#a5a0ff] transition hover:text-white"
            >
              {showIconPicker ? 'Hide Picker' : 'Browse Icons'}
            </button>
          </div>
          <div className="mt-1.5 flex items-center gap-2">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/[0.1] bg-[#191c24] text-[#f2f3f5]">
              <MdiIcon path={resolveMdiPath(tile.icon)} size={19} />
            </div>
            <input
              id="tile-icon-input"
              type="text"
              value={tile.icon}
              onChange={(event) =>
                onUpdateTile(tile.id, (prev) => ({ ...prev, icon: event.target.value }))
              }
              onBlur={(event) => {
                if (!event.target.value.trim()) {
                  onUpdateTile(tile.id, (prev) => ({ ...prev, icon: 'mdi:circle-outline' }));
                }
              }}
              placeholder="mdi:lightbulb"
              className="stitch-mono w-full rounded-xl border border-white/[0.1] bg-[#0b0c10] px-3 py-2 text-xs text-[#f2f3f5] outline-none transition focus:border-[#7c74ff] focus:ring-2 focus:ring-[#7c74ff]/20"
            />
          </div>

          {showIconPicker && (
            <div className="mt-2 grid max-h-40 grid-cols-6 gap-1.5 overflow-y-auto rounded-2xl border border-white/[0.09] bg-[#191c24] p-2">
              {CURATED_MDI_ICONS.map((entry) => {
                const isActive = tile.icon.trim().toLowerCase() === entry.id;
                return (
                  <button
                    key={entry.id}
                    type="button"
                    title={`${entry.label} (${entry.id})`}
                    aria-label={entry.label}
                    onClick={() => {
                      onUpdateTile(tile.id, (prev) => ({ ...prev, icon: entry.id }));
                      setShowIconPicker(false);
                    }}
                    className={`flex h-9 items-center justify-center rounded-xl border transition ${
                      isActive
                        ? 'border-[#7c74ff] bg-[#7c74ff]/20 text-white'
                        : 'border-white/[0.07] bg-[#0b0c10] text-[#f2f3f5]/75 hover:border-white/20 hover:text-white'
                    }`}
                  >
                    <MdiIcon path={entry.path} size={18} />
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Size Selector (1x1, 2x1, 2x2) with overlap protection */}
        <div>
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#f2f3f5]/82">Tile Size</span>
            <span className="stitch-mono text-[10px] uppercase tracking-[0.12em] text-[#f2f3f5]/45">
              GRID SPAN
            </span>
          </div>
          <div className="mt-1.5 grid grid-cols-3 gap-2">
            {TILE_SIZE_OPTIONS.map((option) => {
              const isCurrent = currentPreset === option.preset;
              const placement = resolveResizePlacement(
                tiles,
                tile,
                option.preset as TileSizePreset,
                project.grid
              );
              const isDisabled = !isCurrent && placement === null;

              return (
                <button
                  key={option.preset}
                  type="button"
                  disabled={isDisabled}
                  title={
                    isDisabled
                      ? 'Not enough free grid cells without overlapping another tile'
                      : `Resize to ${option.label}`
                  }
                  onClick={() => {
                    if (!placement) {
                      return;
                    }
                    onUpdateTile(tile.id, (prev) => ({
                      ...prev,
                      col: placement.col,
                      row: placement.row,
                      colSpan: placement.colSpan,
                      rowSpan: placement.rowSpan,
                    }));
                  }}
                  className={`flex flex-col items-center rounded-2xl border px-2 py-2.5 text-center transition ${
                    isCurrent
                      ? 'border-[#f2f3f5] bg-[#f2f3f5] text-[#07060c]'
                      : isDisabled
                        ? 'cursor-not-allowed border-white/[0.05] bg-[#0b0c10]/60 text-[#f2f3f5]/28'
                        : 'border-white/[0.1] bg-[#191c24] text-[#f2f3f5]/82 hover:border-white/25 hover:text-white'
                  }`}
                >
                  <span className="text-xs font-medium">{option.label}</span>
                  <span className="mt-0.5 text-[10px] opacity-75">
                    {isDisabled ? 'Blocked' : option.subtitle}
                  </span>
                </button>
              );
            })}
          </div>
          {tile.type === 'dimmer' && (
            <p className="mt-2 text-[11px] leading-relaxed text-[#f2f3f5]/58">
              {currentPreset === '1x1'
                ? '1×1 dimmers tap to toggle and long-press for the dimmer modal.'
                : '2×1 / 2×2 dimmers automatically show an inline brightness slider.'}
            </p>
          )}
        </div>

        {/* Tile Options */}
        <div className="space-y-3.5 rounded-[18px] border border-white/[0.08] bg-[#181b22]/85 p-3.5">
          <div className="flex items-center justify-between">
            <span className="stitch-mono text-[11px] uppercase tracking-[0.12em] text-[#f2f3f5]/75">
              Tile Options
            </span>
          </div>

          {isLightTile && canSwitchLightMode && (
            <div>
              <span className="block text-[11px] text-[#f2f3f5]/60">Light Control Mode</span>
              <div
              role="group"
              aria-label="IP Assignment"
              className="mt-1.5 grid grid-cols-2 gap-1 rounded-full border border-white/[0.09] bg-[#0b0c10] p-0.5"
            >
                <button
                  type="button"
                  onClick={() => onUpdateTile(tile.id, (prev) => ({ ...prev, type: 'toggle' }))}
                  className={`rounded-full py-1.5 text-xs font-medium transition ${
                    tile.type === 'toggle'
                      ? 'bg-[#f2f3f5] text-[#07060c]'
                      : 'text-[#f2f3f5]/60 hover:text-[#f2f3f5]'
                  }`}
                >
                  Toggle
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateTile(tile.id, (prev) => ({ ...prev, type: 'dimmer' }))}
                  className={`rounded-full py-1.5 text-xs font-medium transition ${
                    tile.type === 'dimmer'
                      ? 'bg-[#f2f3f5] text-[#07060c]'
                      : 'text-[#f2f3f5]/60 hover:text-[#f2f3f5]'
                  }`}
                >
                  Dimmable
                </button>
              </div>
            </div>
          )}

          {canSwitchAutomationMode && (
            <div>
              <span className="block text-[11px] text-[#f2f3f5]/60">Automation Mode</span>
              <div
              role="group"
              aria-label="IP Assignment"
              className="mt-1.5 grid grid-cols-2 gap-1 rounded-full border border-white/[0.09] bg-[#0b0c10] p-0.5"
            >
                <button
                  type="button"
                  onClick={() => onUpdateTile(tile.id, (prev) => ({ ...prev, type: 'toggle' }))}
                  className={`rounded-full py-1.5 text-xs font-medium transition ${
                    tile.type === 'toggle'
                      ? 'bg-[#f2f3f5] text-[#07060c]'
                      : 'text-[#f2f3f5]/60 hover:text-[#f2f3f5]'
                  }`}
                >
                  Toggle On/Off
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateTile(tile.id, (prev) => ({ ...prev, type: 'action' }))}
                  className={`rounded-full py-1.5 text-xs font-medium transition ${
                    tile.type === 'action'
                      ? 'bg-[#f2f3f5] text-[#07060c]'
                      : 'text-[#f2f3f5]/60 hover:text-[#f2f3f5]'
                  }`}
                >
                  Trigger Run
                </button>
              </div>
            </div>
          )}

          {tile.type === 'cover' && (
            <label className="flex cursor-pointer items-center justify-between gap-2 text-xs text-[#f2f3f5]/85">
              <span>Positioned blind (0–100% slider)</span>
              <input
                type="checkbox"
                checked={Boolean(tile.options?.supportsPosition)}
                onChange={(event) =>
                  onUpdateTile(tile.id, (prev) => ({
                    ...prev,
                    options: {
                      ...prev.options,
                      supportsPosition: event.target.checked,
                    },
                  }))
                }
                className="h-4 w-4 accent-[#7c74ff]"
              />
            </label>
          )}

          {tile.type === 'sensor' && !isBinarySensorTile && (
            <div className="space-y-3">
              <div>
                <label htmlFor="sensor-unit-input" className="block text-[11px] text-[#f2f3f5]/60">
                  Unit of measurement
                </label>
                <input
                  id="sensor-unit-input"
                  type="text"
                  value={tile.options?.unit ?? ''}
                  placeholder="e.g. °C, %, W"
                  onChange={(event) => {
                    const unitValue = event.target.value;
                    onUpdateTile(tile.id, (prev) => ({
                      ...prev,
                      options: {
                        ...prev.options,
                        unit: unitValue || undefined,
                      },
                    }));
                  }}
                  className="mt-1 w-full rounded-xl border border-white/[0.1] bg-[#0b0c10] px-2.5 py-1.5 text-xs text-[#f2f3f5] placeholder-[#f2f3f5]/35 outline-none transition focus:border-[#7c74ff]"
                />
              </div>

              <div>
                <label htmlFor="sensor-decimals-select" className="block text-[11px] text-[#f2f3f5]/60">
                  Decimal places
                </label>
                <select
                  id="sensor-decimals-select"
                  value={
                    typeof tile.options?.decimals === 'number'
                      ? String(tile.options.decimals)
                      : ''
                  }
                  onChange={(event) => {
                    const raw = event.target.value;
                    const decimals = raw === '' ? undefined : Number.parseInt(raw, 10);
                    onUpdateTile(tile.id, (prev) => {
                      const nextOptions = { ...prev.options, decimals };
                      if (decimals === undefined) {
                        delete nextOptions.decimals;
                      }
                      return {
                        ...prev,
                        options: Object.keys(nextOptions).length > 0 ? nextOptions : undefined,
                      };
                    });
                  }}
                  className="mt-1 w-full rounded-xl border border-white/[0.1] bg-[#0b0c10] px-2.5 py-1.5 text-xs text-[#f2f3f5] outline-none transition focus:border-[#7c74ff]"
                >
                  <option value="">Auto (max 2)</option>
                  <option value="0">0</option>
                  <option value="1">1</option>
                  <option value="2">2</option>
                  <option value="3">3</option>
                </select>
              </div>
            </div>
          )}

          {/* Display Content */}
          <div className="space-y-2.5 border-t border-white/[0.08] pt-3">
            <span className="stitch-mono block text-[10px] uppercase tracking-[0.12em] text-[#f2f3f5]/68">
              Display Content
            </span>

            {tile.type === 'sensor' ? (
              <>
                <div>
                  <label
                    htmlFor="tile-primary-content-select"
                    className="block text-[11px] text-[#f2f3f5]/60"
                  >
                    Primary value
                  </label>
                  <select
                    id="tile-primary-content-select"
                    value={tile.options?.primaryContent ?? 'default'}
                    onChange={(event) =>
                      updateTileOptionField(
                        'primaryContent',
                        event.target.value as TileSlotContent,
                        'default'
                      )
                    }
                    className="mt-1 w-full rounded-xl border border-white/[0.1] bg-[#0b0c10] px-2.5 py-1.5 text-xs text-[#f2f3f5] outline-none transition focus:border-[#7c74ff]"
                  >
                    <option value="default">State (Default)</option>
                    <option value="last_changed">Last changed</option>
                    <option value="last_updated">Last updated</option>
                    <option value="last_reported">Last reported</option>
                    <option value="none">Hidden</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="tile-badge-content-select"
                    className="block text-[11px] text-[#f2f3f5]/60"
                  >
                    Top-right label
                  </label>
                  <select
                    id="tile-badge-content-select"
                    value={tile.options?.badgeContent ?? 'default'}
                    onChange={(event) =>
                      updateTileOptionField(
                        'badgeContent',
                        event.target.value as TileSlotContent,
                        'default'
                      )
                    }
                    className="mt-1 w-full rounded-xl border border-white/[0.1] bg-[#0b0c10] px-2.5 py-1.5 text-xs text-[#f2f3f5] outline-none transition focus:border-[#7c74ff]"
                  >
                    <option value="default">Category (SENSOR / BINARY)</option>
                    <option value="state">State</option>
                    <option value="last_changed">Last changed</option>
                    <option value="last_updated">Last updated</option>
                    <option value="last_reported">Last reported</option>
                    <option value="none">Hidden</option>
                  </select>
                </div>
              </>
            ) : (
              <>
                <div>
                  <label
                    htmlFor="tile-badge-content-select"
                    className="block text-[11px] text-[#f2f3f5]/60"
                  >
                    Top-right badge
                  </label>
                  <select
                    id="tile-badge-content-select"
                    value={tile.options?.badgeContent ?? 'default'}
                    onChange={(event) =>
                      updateTileOptionField(
                        'badgeContent',
                        event.target.value as TileSlotContent,
                        'default'
                      )
                    }
                    className="mt-1 w-full rounded-xl border border-white/[0.1] bg-[#0b0c10] px-2.5 py-1.5 text-xs text-[#f2f3f5] outline-none transition focus:border-[#7c74ff]"
                  >
                    <option value="default">{nonSensorBadgeDefaultLabel}</option>
                    {(tile.type === 'cover' || tile.type === 'action') && (
                      <option value="state">State</option>
                    )}
                    <option value="last_changed">Last changed</option>
                    <option value="last_updated">Last updated</option>
                    <option value="last_reported">Last reported</option>
                    <option value="none">Hidden</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="tile-subtitle-content-select"
                    className="block text-[11px] text-[#f2f3f5]/60"
                  >
                    Subtitle
                  </label>
                  <select
                    id="tile-subtitle-content-select"
                    value={tile.options?.subtitleContent ?? 'default'}
                    onChange={(event) =>
                      updateTileOptionField(
                        'subtitleContent',
                        event.target.value as TileSlotContent,
                        'default'
                      )
                    }
                    className="mt-1 w-full rounded-xl border border-white/[0.1] bg-[#0b0c10] px-2.5 py-1.5 text-xs text-[#f2f3f5] outline-none transition focus:border-[#7c74ff]"
                  >
                    <option value="default">{nonSensorSubtitleDefaultLabel}</option>
                    <option value="state">State</option>
                    <option value="last_changed">Last changed</option>
                    <option value="last_updated">Last updated</option>
                    <option value="last_reported">Last reported</option>
                    <option value="none">Hidden</option>
                  </select>
                </div>
              </>
            )}

            {usesTimestamp && (
              <div className="space-y-1.5 pt-1">
                <span className="block text-[11px] text-[#f2f3f5]/60">Time format</span>
                <div className="grid grid-cols-2 gap-1 rounded-full border border-white/[0.09] bg-[#0b0c10] p-0.5">
                  <button
                    type="button"
                    onClick={() => updateTileOptionField('timestampFormat', 'relative', 'relative')}
                    className={`rounded-full py-1.5 text-xs font-medium transition ${
                      activeTimeFormat === 'relative'
                        ? 'bg-[#f2f3f5] text-[#07060c]'
                        : 'text-[#f2f3f5]/60 hover:text-[#f2f3f5]'
                    }`}
                  >
                    Relative (5m ago)
                  </button>
                  <button
                    type="button"
                    onClick={() => updateTileOptionField('timestampFormat', 'clock', 'relative')}
                    className={`rounded-full py-1.5 text-xs font-medium transition ${
                      activeTimeFormat === 'clock'
                        ? 'bg-[#f2f3f5] text-[#07060c]'
                        : 'text-[#f2f3f5]/60 hover:text-[#f2f3f5]'
                    }`}
                  >
                    Clock (14:30)
                  </button>
                </div>
                <p className="text-[11px] leading-relaxed text-[#f2f3f5]/48">
                  Preview uses live Home Assistant timestamps; panel firmware tracks state updates
                  via ha_time.
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Delete Tile */}
        <div className="border-t border-white/[0.08] pt-3.5">
          <button
            type="button"
            onClick={() => onDeleteTile(tile.id)}
            className="flex w-full items-center justify-center gap-2 rounded-full border border-rose-400/30 bg-rose-500/10 px-4 py-2 text-xs font-medium text-rose-200 transition hover:border-rose-400/50 hover:bg-rose-500/20"
          >
            <MdiIcon path={mdiTrashCanOutline} size={16} />
            Delete Tile
          </button>
        </div>
      </div>
    );
  };

  const renderProjectSettings = () => {
    const isPresetTimeout = SLEEP_TIMEOUT_PRESETS.some(
      (preset) => preset.value === project.sleepTimeoutSeconds
    );
    const wifiIpMode: WifiIpMode = project.wifiIpMode === 'static' ? 'static' : 'dhcp';
    const wifiPowerSaveMode: WifiPowerSaveMode = project.wifiPowerSaveMode ?? 'none';
    const currentManualIp: WifiManualIpConfig = project.wifiManualIp ?? {
      staticIp: '',
      gateway: '',
      subnet: DEFAULT_SUBNET_MASK,
    };
    const staticIpValue = staticIpDraft ?? currentManualIp.staticIp;
    const gatewayValue = gatewayDraft ?? currentManualIp.gateway;
    const subnetValue = subnetDraft ?? currentManualIp.subnet;
    const dns1Value = dns1Draft ?? currentManualIp.dns1 ?? '';
    const activeStaticIp =
      wifiIpMode === 'static' &&
      currentManualIp.staticIp &&
      isValidIpv4(currentManualIp.staticIp)
        ? currentManualIp.staticIp
        : null;

    const updateManualIp = (updater: (prev: WifiManualIpConfig) => WifiManualIpConfig) => {
      onUpdateProject((prev) => {
        const base: WifiManualIpConfig = prev.wifiManualIp ?? {
          staticIp: '',
          gateway: '',
          subnet: DEFAULT_SUBNET_MASK,
        };
        const next = updater(base);
        return {
          ...prev,
          wifiIpMode: 'static',
          wifiManualIp: next,
        };
      });
    };

    const invalidNetworkField =
      staticIpDraft !== null && staticIpDraft.trim() !== '' && !isValidIpv4(staticIpDraft)
        ? 'Static IP must be a valid IPv4 address (e.g. 192.168.1.50).'
        : gatewayDraft !== null && gatewayDraft.trim() !== '' && !isValidIpv4(gatewayDraft)
          ? 'Gateway must be a valid IPv4 address (e.g. 192.168.1.1).'
          : subnetDraft !== null && subnetDraft.trim() !== '' && !isValidIpv4(subnetDraft)
            ? 'Subnet mask must be a valid IPv4 address (e.g. 255.255.255.0).'
            : dns1Draft !== null && dns1Draft.trim() !== '' && !isValidIpv4(dns1Draft)
              ? 'Primary DNS must be a valid IPv4 address (e.g. 192.168.1.1).'
              : null;

    return (
      <div className="space-y-5">
        <div className="border-b border-white/[0.08] pb-3.5">
          <span className="stitch-mono block text-[10px] uppercase tracking-[0.14em] text-[#f2f3f5]/55">
            BOARD &amp; WORKSPACE
          </span>
          <h3 className="mt-1 text-base font-normal tracking-[-0.015em] text-[#f2f3f5]">
            Project Settings
          </h3>
          <p className="mt-0.5 text-[11px] text-[#f2f3f5]/58">
            Select a tile on the canvas to edit its properties.
          </p>
        </div>

        {/* Project Name */}
        <div>
          <label
            htmlFor="settings-project-name"
            className="block text-xs font-medium text-[#f2f3f5]/82"
          >
            Project Name
          </label>
          <input
            id="settings-project-name"
            type="text"
            value={projectNameDraft ?? project.name}
            onChange={(event) => {
              const nextName = event.target.value;
              setProjectNameDraft(nextName);
              if (nextName.trim()) {
                onUpdateProject((prev) => ({ ...prev, name: nextName }));
              }
            }}
            onBlur={(event) => {
              const trimmed = event.target.value.trim();
              setProjectNameDraft(null);
              if (!trimmed) {
                onUpdateProject((prev) => ({ ...prev, name: 'Untitled Panel' }));
              } else if (trimmed !== project.name) {
                onUpdateProject((prev) => ({ ...prev, name: trimmed }));
              }
            }}
            className="mt-1.5 w-full rounded-xl border border-white/[0.1] bg-[#0b0c10] px-3 py-2 text-xs text-[#f2f3f5] outline-none transition focus:border-[#7c74ff] focus:ring-2 focus:ring-[#7c74ff]/20"
          />
        </div>

        {/* Device Name */}
        <div>
          <label
            htmlFor="settings-device-name"
            className="block text-xs font-medium text-[#f2f3f5]/82"
          >
            Device Name (ESPHome)
          </label>
          <input
            id="settings-device-name"
            type="text"
            value={deviceDraft ?? project.deviceName}
            onChange={(event) => setDeviceDraft(event.target.value)}
            onBlur={() => {
              if (deviceDraft !== null) {
                const slug = slugifyDeviceName(deviceDraft);
                setDeviceDraft(null);
                onUpdateProject((prev) => ({ ...prev, deviceName: slug }));
              }
            }}
            className="stitch-mono mt-1.5 w-full rounded-xl border border-white/[0.1] bg-[#0b0c10] px-3 py-2 text-xs text-[#f2f3f5] outline-none transition focus:border-[#7c74ff] focus:ring-2 focus:ring-[#7c74ff]/20"
          />
          <p className="stitch-mono mt-1.5 text-[10px] text-[#f2f3f5]/48">
            Host: {slugifyDeviceName(deviceDraft ?? project.deviceName)}.local
            {activeStaticIp ? ` · ${activeStaticIp}` : ''}
          </p>
        </div>

        {/* Wi-Fi & Network */}
        <div className="space-y-3">
          <span className="block text-xs font-medium text-[#f2f3f5]/82">Wi-Fi &amp; Network</span>

          <div>
            <span className="block text-[11px] text-[#f2f3f5]/65">IP Assignment</span>
            <div
              role="group"
              aria-label="IP Assignment"
              className="mt-1.5 grid grid-cols-2 gap-1 rounded-full border border-white/[0.09] bg-[#0b0c10] p-0.5"
            >
              {(
                [
                  { mode: 'dhcp', label: 'DHCP' },
                  { mode: 'static', label: 'Static IP' },
                ] as Array<{ mode: WifiIpMode; label: string }>
              ).map(({ mode, label }) => {
                const active = wifiIpMode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => {
                      setStaticIpDraft(null);
                      setGatewayDraft(null);
                      setSubnetDraft(null);
                      setDns1Draft(null);
                      onUpdateProject((prev) => ({
                        ...prev,
                        wifiIpMode: mode === 'static' ? 'static' : undefined,
                        ...(mode === 'static' && !prev.wifiManualIp
                          ? {
                              wifiManualIp: {
                                staticIp: '',
                                gateway: '',
                                subnet: DEFAULT_SUBNET_MASK,
                              },
                            }
                          : {}),
                      }));
                    }}
                    className={`rounded-full py-1.5 text-xs font-medium transition ${
                      active
                        ? 'bg-[#f2f3f5] text-[#07060c]'
                        : 'text-[#f2f3f5]/60 hover:text-[#f2f3f5]'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            {wifiIpMode === 'static' && (
              <div className="mt-2.5 space-y-2.5">
                <div>
                  <label
                    htmlFor="settings-wifi-static-ip"
                    className="block text-[11px] text-[#f2f3f5]/65"
                  >
                    Static IP
                  </label>
                  <input
                    id="settings-wifi-static-ip"
                    type="text"
                    value={staticIpValue}
                    placeholder="192.168.1.50"
                    onChange={(event) => {
                      const rawVal = event.target.value;
                      setStaticIpDraft(rawVal);
                      if (rawVal.trim() === '') {
                        updateManualIp((prev) => ({ ...prev, staticIp: '' }));
                      } else if (isValidIpv4(rawVal)) {
                        const normalized = normalizeIpv4Input(rawVal);
                        updateManualIp((prev) => ({ ...prev, staticIp: normalized }));
                      }
                    }}
                    onBlur={() => {
                      if (staticIpDraft === null) {
                        return;
                      }
                      if (staticIpDraft.trim() === '') {
                        setStaticIpDraft(null);
                        updateManualIp((prev) => ({ ...prev, staticIp: '' }));
                        return;
                      }
                      if (isValidIpv4(staticIpDraft)) {
                        const normalized = normalizeIpv4Input(staticIpDraft);
                        const suggested =
                          gatewayValue.trim() === '' ? suggestGatewayFromIp(normalized) : null;
                        setStaticIpDraft(null);
                        if (suggested) {
                          setGatewayDraft(null);
                        }
                        updateManualIp((prev) => ({
                          ...prev,
                          staticIp: normalized,
                          ...(suggested && prev.gateway === '' ? { gateway: suggested } : {}),
                        }));
                      }
                    }}
                    className="stitch-mono mt-1 w-full rounded-xl border border-white/[0.1] bg-[#0b0c10] px-3 py-2 text-xs text-[#f2f3f5] placeholder-[#f2f3f5]/35 outline-none transition focus:border-[#7c74ff] focus:ring-2 focus:ring-[#7c74ff]/20"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label
                      htmlFor="settings-wifi-gateway"
                      className="block text-[11px] text-[#f2f3f5]/65"
                    >
                      Gateway
                    </label>
                    <input
                      id="settings-wifi-gateway"
                      type="text"
                      value={gatewayValue}
                      placeholder={suggestGatewayFromIp(staticIpValue) ?? '192.168.1.1'}
                      onChange={(event) => {
                        const rawVal = event.target.value;
                        setGatewayDraft(rawVal);
                        if (rawVal.trim() === '') {
                          updateManualIp((prev) => ({ ...prev, gateway: '' }));
                        } else if (isValidIpv4(rawVal)) {
                          const normalized = normalizeIpv4Input(rawVal);
                          updateManualIp((prev) => ({ ...prev, gateway: normalized }));
                        }
                      }}
                      onBlur={() => {
                        if (gatewayDraft === null) {
                          return;
                        }
                        if (gatewayDraft.trim() === '') {
                          setGatewayDraft(null);
                          updateManualIp((prev) => ({ ...prev, gateway: '' }));
                          return;
                        }
                        if (isValidIpv4(gatewayDraft)) {
                          const normalized = normalizeIpv4Input(gatewayDraft);
                          setGatewayDraft(null);
                          updateManualIp((prev) => ({ ...prev, gateway: normalized }));
                        }
                      }}
                      className="stitch-mono mt-1 w-full rounded-xl border border-white/[0.1] bg-[#0b0c10] px-3 py-2 text-xs text-[#f2f3f5] placeholder-[#f2f3f5]/35 outline-none transition focus:border-[#7c74ff] focus:ring-2 focus:ring-[#7c74ff]/20"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="settings-wifi-subnet"
                      className="block text-[11px] text-[#f2f3f5]/65"
                    >
                      Subnet Mask
                    </label>
                    <input
                      id="settings-wifi-subnet"
                      type="text"
                      value={subnetValue}
                      placeholder={DEFAULT_SUBNET_MASK}
                      onChange={(event) => {
                        const rawVal = event.target.value;
                        setSubnetDraft(rawVal);
                        if (isValidIpv4(rawVal)) {
                          const normalized = normalizeIpv4Input(rawVal);
                          updateManualIp((prev) => ({ ...prev, subnet: normalized }));
                        }
                      }}
                      onBlur={() => {
                        if (subnetDraft === null) {
                          return;
                        }
                        if (subnetDraft.trim() === '') {
                          setSubnetDraft(null);
                          updateManualIp((prev) => ({ ...prev, subnet: DEFAULT_SUBNET_MASK }));
                          return;
                        }
                        if (isValidIpv4(subnetDraft)) {
                          const normalized = normalizeIpv4Input(subnetDraft);
                          setSubnetDraft(null);
                          updateManualIp((prev) => ({ ...prev, subnet: normalized }));
                        }
                      }}
                      className="stitch-mono mt-1 w-full rounded-xl border border-white/[0.1] bg-[#0b0c10] px-3 py-2 text-xs text-[#f2f3f5] placeholder-[#f2f3f5]/35 outline-none transition focus:border-[#7c74ff] focus:ring-2 focus:ring-[#7c74ff]/20"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="settings-wifi-dns1"
                    className="block text-[11px] text-[#f2f3f5]/65"
                  >
                    Primary DNS (Optional)
                  </label>
                  <input
                    id="settings-wifi-dns1"
                    type="text"
                    value={dns1Value}
                    placeholder="192.168.1.1"
                    onChange={(event) => {
                      const rawVal = event.target.value;
                      setDns1Draft(rawVal);
                      if (rawVal.trim() === '') {
                        updateManualIp((prev) => {
                          const { dns1: _omitDns, ...rest } = prev;
                          return rest;
                        });
                      } else if (isValidIpv4(rawVal)) {
                        const normalized = normalizeIpv4Input(rawVal);
                        updateManualIp((prev) => ({ ...prev, dns1: normalized }));
                      }
                    }}
                    onBlur={() => {
                      if (dns1Draft === null) {
                        return;
                      }
                      if (dns1Draft.trim() === '') {
                        setDns1Draft(null);
                        updateManualIp((prev) => {
                          const { dns1: _omitDns, ...rest } = prev;
                          return rest;
                        });
                        return;
                      }
                      if (isValidIpv4(dns1Draft)) {
                        const normalized = normalizeIpv4Input(dns1Draft);
                        setDns1Draft(null);
                        updateManualIp((prev) => ({ ...prev, dns1: normalized }));
                      }
                    }}
                    className="stitch-mono mt-1 w-full rounded-xl border border-white/[0.1] bg-[#0b0c10] px-3 py-2 text-xs text-[#f2f3f5] placeholder-[#f2f3f5]/35 outline-none transition focus:border-[#7c74ff] focus:ring-2 focus:ring-[#7c74ff]/20"
                  />
                </div>

                {invalidNetworkField ? (
                  <p className="text-[11px] text-rose-300">{invalidNetworkField}</p>
                ) : hasCompleteManualIp(project.wifiManualIp) ? (
                  <p className="text-[10px] leading-relaxed text-[#f2f3f5]/48">
                    Writes <code className="stitch-mono">manual_ip</code> to panel.yaml to skip DHCP
                    on connect and target this IP directly for OTA updates.
                  </p>
                ) : (
                  <p className="text-[10px] leading-relaxed text-[#f2f3f5]/48">
                    Enter a valid Static IP, Gateway, and Subnet Mask to emit{' '}
                    <code className="stitch-mono">manual_ip</code> in panel.yaml.
                  </p>
                )}
              </div>
            )}
          </div>

          <label
            htmlFor="settings-wifi-fast-connect"
            className="flex cursor-pointer items-start justify-between gap-3 rounded-xl border border-white/[0.1] bg-[#181b22] px-3 py-2.5 text-xs text-[#f2f3f5]"
          >
            <span>
              <span className="block font-medium text-[#f2f3f5]">Fast Wi-Fi connect</span>
              <span className="mt-0.5 block text-[10px] leading-relaxed text-[#f2f3f5]/52">
                Adds <code className="stitch-mono">fast_connect: true</code> to skip full channel
                scans on boot or reconnect. Best for single-router networks; leave off on multi-AP
                mesh Wi-Fi.
              </span>
            </span>
            <input
              id="settings-wifi-fast-connect"
              type="checkbox"
              checked={Boolean(project.wifiFastConnect)}
              onChange={(event) =>
                onUpdateProject((prev) => ({
                  ...prev,
                  wifiFastConnect: event.target.checked ? true : undefined,
                }))
              }
              className="mt-0.5 h-4 w-4 shrink-0 accent-[#7c74ff]"
            />
          </label>

          <div>
            <span className="block text-[11px] text-[#f2f3f5]/65">Wi-Fi Power Save</span>
            <div
              role="group"
              aria-label="Wi-Fi Power Save"
              className="mt-1.5 grid grid-cols-3 gap-1 rounded-full border border-white/[0.09] bg-[#0b0c10] p-0.5"
            >
              {(
                [
                  { mode: 'none', label: 'None' },
                  { mode: 'light', label: 'Light' },
                  { mode: 'high', label: 'High' },
                ] as Array<{ mode: WifiPowerSaveMode; label: string }>
              ).map(({ mode, label }) => {
                const active = wifiPowerSaveMode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() =>
                      onUpdateProject((prev) => ({
                        ...prev,
                        wifiPowerSaveMode: mode === 'none' ? undefined : mode,
                      }))
                    }
                    className={`rounded-full py-1.5 text-xs font-medium transition ${
                      active
                        ? 'bg-[#f2f3f5] text-[#07060c]'
                        : 'text-[#f2f3f5]/60 hover:text-[#f2f3f5]'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
            <p className="mt-1.5 text-[10px] leading-relaxed text-[#f2f3f5]/48">
              {wifiPowerSaveMode === 'none'
                ? 'Keeps Wi-Fi awake while the screen backlight is off so Home Assistant updates and tap-to-wake stay instant.'
                : 'Allows ESP32 Wi-Fi modem sleep between beacons. Can add wake-up delay or API timeouts on mains-powered panels.'}
            </p>
          </div>
        </div>

        {/* API & OTA Encryption */}
        <div>
          <span className="block text-xs font-medium text-[#f2f3f5]/82">
            API &amp; OTA Encryption
          </span>
          <div className="mt-1.5 grid grid-cols-3 gap-1 rounded-full border border-white/[0.09] bg-[#0b0c10] p-0.5">
            {(
              [
                { mode: 'inline', label: 'Inline Key' },
                { mode: 'secret', label: '!secret' },
                { mode: 'none', label: 'Off' },
              ] as Array<{ mode: ApiEncryptionMode; label: string }>
            ).map(({ mode, label }) => {
              const active = project.apiEncryptionMode === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  onClick={() => {
                    setEncryptionKeyDraft(null);
                    setEncryptionKeyError(null);
                    setSecretNameDraft(null);
                    onUpdateProject((prev) => ({
                      ...prev,
                      apiEncryptionMode: mode,
                      ...(mode === 'none' ? { otaAllowPlaintextUpload: undefined } : {}),
                    }));
                  }}
                  className={`rounded-full py-1.5 text-xs font-medium transition ${
                    active
                      ? 'bg-[#f2f3f5] text-[#07060c]'
                      : 'text-[#f2f3f5]/60 hover:text-[#f2f3f5]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          {project.apiEncryptionMode === 'inline' && (
            <div className="mt-2.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="settings-encryption-key"
                  className="text-[11px] text-[#f2f3f5]/65"
                >
                  Noise Key (32-byte Base64)
                </label>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleCopyEncryptionKey}
                    className="inline-flex items-center gap-1 rounded-full border border-white/[0.12] bg-[#191c24] px-2.5 py-1 text-[10px] font-medium text-[#f2f3f5]/85 transition hover:border-white/25 hover:bg-[#222631] hover:text-white"
                  >
                    <MdiIcon path={copiedEncryptionKey ? mdiCheck : mdiContentCopy} size={12} />
                    {copiedEncryptionKey ? 'Copied' : 'Copy'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const nextKey = generateApiEncryptionKey();
                      setEncryptionKeyDraft(null);
                      setEncryptionKeyError(null);
                      onUpdateProject((prev) => ({ ...prev, apiEncryptionKey: nextKey }));
                    }}
                    className="inline-flex items-center gap-1 rounded-full border border-white/[0.12] bg-[#191c24] px-2.5 py-1 text-[10px] font-medium text-[#f2f3f5]/85 transition hover:border-white/25 hover:bg-[#222631] hover:text-white"
                  >
                    <MdiIcon path={mdiRefresh} size={12} />
                    Regenerate
                  </button>
                </div>
              </div>

              <input
                id="settings-encryption-key"
                type="text"
                value={encryptionKeyDraft ?? project.apiEncryptionKey}
                onChange={(event) => {
                  const rawVal = event.target.value;
                  if (/^!secret\s+/i.test(rawVal.trim())) {
                    const parsedSecret = parseSecretNameInput(rawVal);
                    if (parsedSecret) {
                      setEncryptionKeyDraft(null);
                      setEncryptionKeyError(null);
                      setSecretNameDraft(null);
                      onUpdateProject((prev) => ({
                        ...prev,
                        apiEncryptionMode: 'secret',
                        apiEncryptionSecretName: parsedSecret,
                      }));
                      return;
                    }
                  }

                  if (isValidBase64NoiseKey(rawVal)) {
                    const normalized = normalizeNoiseKeyInput(rawVal);
                    setEncryptionKeyDraft(normalized);
                    setEncryptionKeyError(null);
                    onUpdateProject((prev) => ({ ...prev, apiEncryptionKey: normalized }));
                  } else {
                    setEncryptionKeyDraft(rawVal);
                    setEncryptionKeyError(
                      'Enter a valid 32-byte Base64 key (44 characters ending in =).'
                    );
                  }
                }}
                onBlur={() => {
                  if (encryptionKeyDraft === null) {
                    return;
                  }
                  if (!encryptionKeyDraft.trim()) {
                    setEncryptionKeyDraft(null);
                    setEncryptionKeyError(null);
                    return;
                  }
                  if (isValidBase64NoiseKey(encryptionKeyDraft)) {
                    const normalized = normalizeNoiseKeyInput(encryptionKeyDraft);
                    setEncryptionKeyDraft(null);
                    setEncryptionKeyError(null);
                    onUpdateProject((prev) => ({ ...prev, apiEncryptionKey: normalized }));
                  }
                }}
                className="stitch-mono mt-1.5 w-full rounded-xl border border-white/[0.1] bg-[#0b0c10] px-3 py-2 text-xs text-[#f2f3f5] outline-none transition focus:border-[#7c74ff] focus:ring-2 focus:ring-[#7c74ff]/20"
              />
              {encryptionKeyError ? (
                <p className="mt-1.5 text-[11px] text-rose-300">{encryptionKeyError}</p>
              ) : (
                <p className="mt-1.5 text-[10px] leading-relaxed text-[#f2f3f5]/48">
                  Secures Home Assistant Native API and Wi-Fi OTA updates with one key. Paste your
                  existing key if this panel is already paired.
                </p>
              )}
            </div>
          )}

          {project.apiEncryptionMode === 'secret' && (
            <div className="mt-2.5">
              <label
                htmlFor="settings-encryption-secret"
                className="block text-[11px] text-[#f2f3f5]/65"
              >
                Secret Name (secrets.yaml)
              </label>
              <input
                id="settings-encryption-secret"
                type="text"
                value={secretNameDraft ?? project.apiEncryptionSecretName}
                onChange={(event) => {
                  const nextVal = event.target.value;
                  setSecretNameDraft(nextVal);
                  const parsed = parseSecretNameInput(nextVal);
                  if (parsed) {
                    onUpdateProject((prev) => ({ ...prev, apiEncryptionSecretName: parsed }));
                  }
                }}
                onBlur={() => {
                  const sanitized = sanitizeSecretName(
                    secretNameDraft ?? project.apiEncryptionSecretName
                  );
                  setSecretNameDraft(null);
                  onUpdateProject((prev) => ({ ...prev, apiEncryptionSecretName: sanitized }));
                }}
                className="stitch-mono mt-1.5 w-full rounded-xl border border-white/[0.1] bg-[#0b0c10] px-3 py-2 text-xs text-[#f2f3f5] outline-none transition focus:border-[#7c74ff] focus:ring-2 focus:ring-[#7c74ff]/20"
              />
              <p className="mt-1.5 text-[10px] leading-relaxed text-[#f2f3f5]/48">
                References{' '}
                <code className="stitch-mono text-[#f2f3f5]/72">
                  !secret {project.apiEncryptionSecretName}
                </code>{' '}
                in panel.yaml and writes a generated key to secrets.yaml.example in the ZIP export.
              </p>
            </div>
          )}

          {project.apiEncryptionMode === 'none' && (
            <p className="mt-2 text-[10px] leading-relaxed text-[#f2f3f5]/48">
              Leaves Native API and OTA unencrypted. Home Assistant will ask to confirm unencrypted
              connections if this panel previously used a key.
            </p>
          )}

          {project.apiEncryptionMode !== 'none' && (
            <label
              htmlFor="settings-ota-plaintext-migration"
              className="mt-2.5 flex cursor-pointer items-start justify-between gap-3 rounded-xl border border-white/[0.1] bg-[#181b22] px-3 py-2.5 text-xs text-[#f2f3f5]"
            >
              <span>
                <span className="block font-medium text-[#f2f3f5]">
                  Allow one-time plaintext OTA migration
                </span>
                <span className="mt-0.5 block text-[10px] leading-relaxed text-[#f2f3f5]/52">
                  Adds <code className="stitch-mono">allow_plaintext_upload: true</code> so an
                  unencrypted panel can receive its first encrypted OTA update over Wi-Fi. Turn off
                  after flashing.
                </span>
              </span>
              <input
                id="settings-ota-plaintext-migration"
                type="checkbox"
                checked={Boolean(project.otaAllowPlaintextUpload)}
                onChange={(event) =>
                  onUpdateProject((prev) => ({
                    ...prev,
                    otaAllowPlaintextUpload: event.target.checked ? true : undefined,
                  }))
                }
                className="mt-0.5 h-4 w-4 shrink-0 accent-[#7c74ff]"
              />
            </label>
          )}
        </div>

        {/* Grid Size */}
        <div>
          <span className="block text-xs font-medium text-[#f2f3f5]/82">Grid Size</span>
          <div className="mt-1.5 grid grid-cols-2 gap-2.5">
            <div>
              <label htmlFor="settings-grid-cols" className="block text-[11px] text-[#f2f3f5]/60">
                Columns (min {minCols})
              </label>
              <input
                id="settings-grid-cols"
                type="number"
                min={minCols}
                max={12}
                value={project.grid.cols}
                onChange={(event) => {
                  const parsed = Number.parseInt(event.target.value, 10);
                  if (Number.isNaN(parsed)) return;
                  const clamped = Math.min(12, Math.max(minCols, parsed));
                  onUpdateProject((prev) => ({
                    ...prev,
                    grid: { ...prev.grid, cols: clamped },
                  }));
                }}
                className="stitch-mono mt-1 w-full rounded-xl border border-white/[0.1] bg-[#0b0c10] px-3 py-2 text-xs text-[#f2f3f5] outline-none transition focus:border-[#7c74ff]"
              />
            </div>
            <div>
              <label htmlFor="settings-grid-rows" className="block text-[11px] text-[#f2f3f5]/60">
                Rows (min {minRows})
              </label>
              <input
                id="settings-grid-rows"
                type="number"
                min={minRows}
                max={12}
                value={project.grid.rows}
                onChange={(event) => {
                  const parsed = Number.parseInt(event.target.value, 10);
                  if (Number.isNaN(parsed)) return;
                  const clamped = Math.min(12, Math.max(minRows, parsed));
                  onUpdateProject((prev) => ({
                    ...prev,
                    grid: { ...prev.grid, rows: clamped },
                  }));
                }}
                className="stitch-mono mt-1 w-full rounded-xl border border-white/[0.1] bg-[#0b0c10] px-3 py-2 text-xs text-[#f2f3f5] outline-none transition focus:border-[#7c74ff]"
              />
            </div>
          </div>
          {(minCols > 1 || minRows > 1) && (
            <p className="mt-1.5 text-[10px] text-[#f2f3f5]/48">
              Minimum size is locked to {minCols}×{minRows} so placed tiles stay inside the grid.
            </p>
          )}
        </div>

        {/* Top Header */}
        <div>
          <span className="block text-xs font-medium text-[#f2f3f5]/82">Top Header</span>
          <label className="mt-1.5 flex cursor-pointer items-center justify-between rounded-xl border border-white/[0.1] bg-[#181b22] px-3 py-2.5 text-xs text-[#f2f3f5]">
            <span>Show slim top header bar</span>
            <input
              type="checkbox"
              checked={project.showHeader}
              onChange={(event) =>
                onUpdateProject((prev) => ({ ...prev, showHeader: event.target.checked }))
              }
              className="h-4 w-4 accent-[#7c74ff]"
            />
          </label>
        </div>

        {/* Panel Theme */}
        <div>
          <span className="block text-xs font-medium text-[#f2f3f5]/82">Panel Theme</span>
          <div className="mt-1.5 grid grid-cols-2 gap-1 rounded-full border border-white/[0.09] bg-[#0b0c10] p-0.5">
            {(['dark', 'light'] as ThemeMode[]).map((mode) => {
              const active = project.theme === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  onClick={() => onUpdateProject((prev) => ({ ...prev, theme: mode }))}
                  className={`flex items-center justify-center gap-1.5 rounded-full py-1.5 text-xs font-medium transition ${
                    active
                      ? 'bg-[#f2f3f5] text-[#07060c]'
                      : 'text-[#f2f3f5]/60 hover:text-[#f2f3f5]'
                  }`}
                >
                  <MdiIcon
                    path={mode === 'dark' ? mdiWeatherNight : mdiWhiteBalanceSunny}
                    size={14}
                  />
                  {mode === 'dark' ? 'Dark' : 'Light'}
                </button>
              );
            })}
          </div>
        </div>

        {/* Idle Auto-Dim / Sleep Timeout */}
        <div>
          <label
            htmlFor="settings-sleep-preset"
            className="block text-xs font-medium text-[#f2f3f5]/82"
          >
            Idle Auto-Dim / Sleep Timeout
          </label>
          <select
            id="settings-sleep-preset"
            value={isPresetTimeout ? String(project.sleepTimeoutSeconds) : 'custom'}
            onChange={(event) => {
              if (event.target.value === 'custom') {
                return;
              }
              const seconds = Number.parseInt(event.target.value, 10);
              onUpdateProject((prev) => ({ ...prev, sleepTimeoutSeconds: seconds }));
            }}
            className="mt-1.5 w-full rounded-xl border border-white/[0.1] bg-[#0b0c10] px-3 py-2 text-xs text-[#f2f3f5] outline-none transition focus:border-[#7c74ff]"
          >
            {SLEEP_TIMEOUT_PRESETS.map((preset) => (
              <option key={preset.value} value={preset.value}>
                {preset.label}
              </option>
            ))}
            {!isPresetTimeout && (
              <option value="custom">Custom ({project.sleepTimeoutSeconds}s)</option>
            )}
          </select>

          <div className="mt-2 flex items-center gap-2">
            <label htmlFor="settings-sleep-seconds" className="text-[11px] text-[#f2f3f5]/60">
              Seconds (0–3600):
            </label>
            <input
              id="settings-sleep-seconds"
              type="number"
              min={0}
              max={3600}
              value={project.sleepTimeoutSeconds}
              onChange={(event) => {
                const parsed = Number.parseInt(event.target.value, 10);
                if (Number.isNaN(parsed)) return;
                const clamped = Math.min(3600, Math.max(0, parsed));
                onUpdateProject((prev) => ({ ...prev, sleepTimeoutSeconds: clamped }));
              }}
              className="stitch-mono w-24 rounded-xl border border-white/[0.1] bg-[#0b0c10] px-2.5 py-1 text-xs text-[#f2f3f5] outline-none transition focus:border-[#7c74ff]"
            />
          </div>
        </div>
      </div>
    );
  };

  return (
    <aside className="flex w-96 shrink-0 flex-col rounded-[22px] border border-white/[0.09] bg-[#12141a]">
      {/* Tabs */}
      <div className="border-b border-white/[0.08] p-3">
        <div className="grid grid-cols-2 gap-1 rounded-full border border-white/[0.09] bg-[#0b0c10] p-1">
          <button
            type="button"
            onClick={() => setActiveTab('inspector')}
            className={`flex items-center justify-center gap-1.5 rounded-full py-1.5 text-xs font-medium transition ${
              activeTab === 'inspector'
                ? 'bg-[#f2f3f5] text-[#07060c]'
                : 'text-[#f2f3f5]/60 hover:text-[#f2f3f5]'
            }`}
          >
            <MdiIcon path={mdiTuneVariant} size={15} />
            Inspector
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('yaml')}
            className={`flex items-center justify-center gap-1.5 rounded-full py-1.5 text-xs font-medium transition ${
              activeTab === 'yaml'
                ? 'bg-[#f2f3f5] text-[#07060c]'
                : 'text-[#f2f3f5]/60 hover:text-[#f2f3f5]'
            }`}
          >
            <MdiIcon path={mdiCodeTags} size={15} />
            Live YAML
          </button>
        </div>
      </div>

      {/* Tab Body */}
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        {activeTab === 'inspector' ? (
          selectedTile ? (
            renderTileInspector(selectedTile)
          ) : (
            renderProjectSettings()
          )
        ) : (
          <div className="flex h-full flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="stitch-mono text-xs font-medium text-[#f2f3f5]">panel.yaml</h3>
                <p className="text-[11px] text-[#f2f3f5]/55">
                  Read-only live preview · Compilable ESPHome + LVGL
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => downloadPanelYaml(project)}
                  title="Download standalone panel.yaml"
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.12] bg-[#191c24] px-3 py-1.5 text-xs font-medium text-[#f2f3f5] transition hover:border-white/25 hover:bg-[#222631]"
                >
                  <MdiIcon path={mdiDownload} size={14} />
                  Download
                </button>
                <button
                  type="button"
                  onClick={handleCopyYaml}
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.12] bg-[#191c24] px-3 py-1.5 text-xs font-medium text-[#f2f3f5] transition hover:border-white/25 hover:bg-[#222631]"
                >
                  <MdiIcon path={copiedYaml ? mdiCheck : mdiContentCopy} size={14} />
                  {copiedYaml ? 'Copied' : 'Copy'}
                </button>
              </div>
            </div>

            <pre className="stitch-mono min-h-0 flex-1 overflow-auto rounded-[16px] border border-white/10 bg-[#08090c] p-3.5 text-[11px] leading-relaxed text-[#d9f7f3] select-all">
              <code>{liveYaml}</code>
            </pre>
          </div>
        )}
      </div>
    </aside>
  );
}
