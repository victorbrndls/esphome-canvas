import { useEffect, useMemo, useState } from 'react';
import {
  mdiCheck,
  mdiChevronLeft,
  mdiChevronRight,
  mdiCodeTags,
  mdiContentCopy,
  mdiDownload,
  mdiPlus,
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
  EntityTimestampField,
  HeaderApiStatusMode,
  HeaderClockFormat,
  HeaderConfig,
  HeaderDateFormat,
  HeaderEntityDisplay,
  HeaderEntityTapAction,
  HeaderItem,
  HeaderTitleMode,
  HeaderWifiDisplay,
  HeaderWifiVisibility,
  MAX_HEADER_ITEMS,
  SensorGaugeType,
  ThemeMode,
  ThresholdDirection,
  TileInstance,
  TileOptions,
  TileSizePreset,
  TileSlotContent,
  TimestampFormat,
  WifiIpMode,
  WifiManualIpConfig,
  WifiPowerSaveMode,
  generateId,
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
import { resolveEntityTileBlueprint } from '../../utils/tileCatalog';
import { downloadPanelYaml } from '../../utils/firmwareExport';
import { extractEntityDomain, tileUsesTimestamp } from '../../utils/haEntityHelpers';
import {
  createHeaderEntityItem,
  getAllowedHeaderTapActions,
  insertHeaderItemSmart,
  normalizeHeaderEntityTapAction,
  resolveHeaderConfig,
} from '../../utils/headerHelpers';
import { generatePanelYaml } from '../../utils/yamlGenerator';
import { MdiIcon } from '../MdiIcon';

type RightTab = 'inspector' | 'yaml';

interface RightSidebarProps {
  project: CanvasProject;
  tiles: TileInstance[];
  catalogEntities?: HaCatalogEntity[];
  selectedTile: TileInstance | null;
  isHeaderSelected?: boolean;
  onSelectTile: (tileId: string | null) => void;
  onSelectHeader?: (selected: boolean) => void;
  onUpdateTile: (tileId: string, updater: (tile: TileInstance) => TileInstance) => void;
  onDeleteTile: (tileId: string) => void;
  onUpdateProject: (updater: (project: CanvasProject) => CanvasProject) => void;
}

const SLEEP_TIMEOUT_PRESETS = [
  { label: 'Never', value: 0 },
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
  page_nav: 'Page Navigation',
  climate: 'Thermostat',
  fan: 'Fan',
  lock: 'Lock',
  media: 'Media Player',
};

export function RightSidebar({
  project,
  tiles,
  catalogEntities = MOCK_HA_ENTITIES,
  selectedTile,
  isHeaderSelected = false,
  onSelectTile,
  onSelectHeader,
  onUpdateTile,
  onDeleteTile,
  onUpdateProject,
}: RightSidebarProps) {
  const [activeTab, setActiveTab] = useState<RightTab>('inspector');
  const [showIconPicker, setShowIconPicker] = useState(false);
  const [headerIconPickerItemId, setHeaderIconPickerItemId] = useState<string | null>(null);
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
    setHeaderIconPickerItemId(null);
  }, [project.id]);

  const allProjectTiles = useMemo(
    () => project.pages.flatMap((page) => page.tiles),
    [project.pages]
  );
  const liveYaml = useMemo(() => generatePanelYaml(project), [project]);
  const { minCols, minRows } = useMemo(
    () => getMinimumGridForTiles(allProjectTiles),
    [allProjectTiles]
  );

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
        {tile.type !== 'page_nav' && (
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
                  } else {
                    const blueprint = resolveEntityTileBlueprint(matched);
                    if (blueprint.options) {
                      updated.options = {
                        ...blueprint.options,
                        ...prev.options,
                      };
                    }
                  }
                  return updated;
                });
              }}
              className="stitch-mono mt-1.5 w-full rounded-xl border border-white/[0.1] bg-[#0b0c10] px-3 py-2 text-xs text-[#f2f3f5] placeholder-[#f2f3f5]/35 outline-none transition focus:border-[#7c74ff] focus:ring-2 focus:ring-[#7c74ff]/20"
            />
          </div>
        )}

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
                      ? 'Not enough free space'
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
                ? 'Tap to toggle, hold for brightness.'
                : 'Includes an inline brightness slider.'}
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
              aria-label="Light control mode"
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
              aria-label="Automation mode"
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

          {tile.type === 'page_nav' && (
            <div className="space-y-3">
              <div>
                <label htmlFor="page-nav-direction-select" className="block text-[11px] text-[#f2f3f5]/60">
                  Navigation Action
                </label>
                <select
                  id="page-nav-direction-select"
                  value={tile.options?.pageNavDirection ?? 'target'}
                  onChange={(event) => {
                    const nextDir = event.target.value as 'target' | 'next' | 'previous';
                    updateTileOptionField('pageNavDirection', nextDir, 'target');
                  }}
                  className="mt-1 w-full rounded-xl border border-white/[0.1] bg-[#0b0c10] px-2.5 py-1.5 text-xs text-[#f2f3f5] outline-none transition focus:border-[#7c74ff]"
                >
                  <option value="target">Go to page</option>
                  <option value="next">Next page</option>
                  <option value="previous">Previous page</option>
                </select>
              </div>

              {(tile.options?.pageNavDirection ?? 'target') === 'target' && (
                <div>
                  <label htmlFor="page-nav-target-select" className="block text-[11px] text-[#f2f3f5]/60">
                    Target Page
                  </label>
                  <select
                    id="page-nav-target-select"
                    value={tile.options?.targetPageId ?? project.pages[0]?.id ?? ''}
                    onChange={(event) =>
                      updateTileOptionField('targetPageId', event.target.value || undefined)
                    }
                    className="mt-1 w-full rounded-xl border border-white/[0.1] bg-[#0b0c10] px-2.5 py-1.5 text-xs text-[#f2f3f5] outline-none transition focus:border-[#7c74ff]"
                  >
                    {project.pages.map((page, index) => (
                      <option key={page.id} value={page.id}>
                        {index + 1}. {page.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )}

          {tile.type === 'climate' && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="climate-unit-input" className="block text-[11px] text-[#f2f3f5]/60">
                    Unit
                  </label>
                  <input
                    id="climate-unit-input"
                    type="text"
                    value={tile.options?.unit ?? '°C'}
                    onChange={(event) =>
                      updateTileOptionField('unit', event.target.value.trim() || undefined)
                    }
                    className="mt-1 w-full rounded-xl border border-white/[0.1] bg-[#0b0c10] px-2.5 py-1.5 text-xs text-[#f2f3f5] outline-none transition focus:border-[#7c74ff]"
                  />
                </div>
                <div>
                  <label htmlFor="climate-step-select" className="block text-[11px] text-[#f2f3f5]/60">
                    Step
                  </label>
                  <select
                    id="climate-step-select"
                    value={String(tile.options?.tempStep ?? 0.5)}
                    onChange={(event) =>
                      updateTileOptionField('tempStep', Number.parseFloat(event.target.value), 0.5)
                    }
                    className="mt-1 w-full rounded-xl border border-white/[0.1] bg-[#0b0c10] px-2.5 py-1.5 text-xs text-[#f2f3f5] outline-none transition focus:border-[#7c74ff]"
                  >
                    <option value="0.5">0.5°</option>
                    <option value="1">1.0°</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="climate-min-input" className="block text-[11px] text-[#f2f3f5]/60">
                    Min Temp
                  </label>
                  <input
                    id="climate-min-input"
                    type="number"
                    value={tile.options?.minTemp ?? 16}
                    onChange={(event) => {
                      const val = Number.parseFloat(event.target.value);
                      if (Number.isFinite(val)) {
                        updateTileOptionField('minTemp', val);
                      }
                    }}
                    className="stitch-mono mt-1 w-full rounded-xl border border-white/[0.1] bg-[#0b0c10] px-2.5 py-1.5 text-xs text-[#f2f3f5] outline-none transition focus:border-[#7c74ff]"
                  />
                </div>
                <div>
                  <label htmlFor="climate-max-input" className="block text-[11px] text-[#f2f3f5]/60">
                    Max Temp
                  </label>
                  <input
                    id="climate-max-input"
                    type="number"
                    value={tile.options?.maxTemp ?? 30}
                    onChange={(event) => {
                      const val = Number.parseFloat(event.target.value);
                      if (Number.isFinite(val)) {
                        updateTileOptionField('maxTemp', val);
                      }
                    }}
                    className="stitch-mono mt-1 w-full rounded-xl border border-white/[0.1] bg-[#0b0c10] px-2.5 py-1.5 text-xs text-[#f2f3f5] outline-none transition focus:border-[#7c74ff]"
                  />
                </div>
              </div>
            </div>
          )}

          {tile.type === 'dimmer' && (
            <div className="space-y-2.5 border-t border-white/[0.08] pt-3">
              <label className="flex cursor-pointer items-center justify-between gap-2 text-xs text-[#f2f3f5]/85">
                <span>Color temperature (Kelvin)</span>
                <input
                  type="checkbox"
                  checked={Boolean(tile.options?.supportsColorTemp)}
                  onChange={(event) =>
                    onUpdateTile(tile.id, (prev) => ({
                      ...prev,
                      options: {
                        ...prev.options,
                        supportsColorTemp: event.target.checked || undefined,
                        ...(event.target.checked && prev.options?.minKelvin === undefined
                          ? { minKelvin: 2000, maxKelvin: 6500 }
                          : {}),
                      },
                    }))
                  }
                  className="h-4 w-4 accent-[#7c74ff]"
                />
              </label>

              {Boolean(tile.options?.supportsColorTemp) && (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label htmlFor="dimmer-min-kelvin" className="block text-[11px] text-[#f2f3f5]/60">
                      Min K
                    </label>
                    <input
                      id="dimmer-min-kelvin"
                      type="number"
                      step={100}
                      value={tile.options?.minKelvin ?? 2000}
                      onChange={(event) => {
                        const val = Number.parseInt(event.target.value, 10);
                        if (Number.isFinite(val)) {
                          updateTileOptionField('minKelvin', val);
                        }
                      }}
                      className="stitch-mono mt-1 w-full rounded-xl border border-white/[0.1] bg-[#0b0c10] px-2.5 py-1.5 text-xs text-[#f2f3f5] outline-none transition focus:border-[#7c74ff]"
                    />
                  </div>
                  <div>
                    <label htmlFor="dimmer-max-kelvin" className="block text-[11px] text-[#f2f3f5]/60">
                      Max K
                    </label>
                    <input
                      id="dimmer-max-kelvin"
                      type="number"
                      step={100}
                      value={tile.options?.maxKelvin ?? 6500}
                      onChange={(event) => {
                        const val = Number.parseInt(event.target.value, 10);
                        if (Number.isFinite(val)) {
                          updateTileOptionField('maxKelvin', val);
                        }
                      }}
                      className="stitch-mono mt-1 w-full rounded-xl border border-white/[0.1] bg-[#0b0c10] px-2.5 py-1.5 text-xs text-[#f2f3f5] outline-none transition focus:border-[#7c74ff]"
                    />
                  </div>
                </div>
              )}

              <label className="flex cursor-pointer items-center justify-between gap-2 text-xs text-[#f2f3f5]/85">
                <span>RGB color presets</span>
                <input
                  type="checkbox"
                  checked={Boolean(tile.options?.supportsRgb)}
                  onChange={(event) =>
                    onUpdateTile(tile.id, (prev) => ({
                      ...prev,
                      options: {
                        ...prev.options,
                        supportsRgb: event.target.checked || undefined,
                      },
                    }))
                  }
                  className="h-4 w-4 accent-[#7c74ff]"
                />
              </label>
            </div>
          )}

          {tile.type === 'cover' && (
            <div className="space-y-3">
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

              <div>
                <label htmlFor="cover-safety-select" className="block text-[11px] text-[#f2f3f5]/60">
                  Tap safety
                </label>
                <select
                  id="cover-safety-select"
                  value={tile.options?.safetyMode ?? 'none'}
                  onChange={(event) =>
                    updateTileOptionField(
                      'safetyMode',
                      event.target.value as 'none' | 'hold' | 'pin',
                      'none'
                    )
                  }
                  className="mt-1 w-full rounded-xl border border-white/[0.1] bg-[#0b0c10] px-2.5 py-1.5 text-xs text-[#f2f3f5] outline-none transition focus:border-[#7c74ff]"
                >
                  <option value="none">Immediate</option>
                  <option value="hold">Hold to confirm</option>
                  <option value="pin">PIN code</option>
                </select>
              </div>
            </div>
          )}

          {tile.type === 'lock' && (
            <div>
              <label htmlFor="lock-safety-select" className="block text-[11px] text-[#f2f3f5]/60">
                Tap safety
              </label>
              <select
                id="lock-safety-select"
                value={tile.options?.safetyMode ?? 'hold'}
                onChange={(event) =>
                  updateTileOptionField(
                    'safetyMode',
                    event.target.value as 'none' | 'hold' | 'pin'
                  )
                }
                className="mt-1 w-full rounded-xl border border-white/[0.1] bg-[#0b0c10] px-2.5 py-1.5 text-xs text-[#f2f3f5] outline-none transition focus:border-[#7c74ff]"
              >
                <option value="hold">Hold to confirm</option>
                <option value="pin">PIN code</option>
                <option value="none">Immediate</option>
              </select>
            </div>
          )}

          {tile.type === 'fan' && (
            <div className="space-y-2.5">
              <label className="flex cursor-pointer items-center justify-between gap-2 text-xs text-[#f2f3f5]/85">
                <span>Speed slider</span>
                <input
                  type="checkbox"
                  checked={tile.options?.supportsSpeed ?? true}
                  onChange={(event) =>
                    onUpdateTile(tile.id, (prev) => ({
                      ...prev,
                      options: {
                        ...prev.options,
                        supportsSpeed: event.target.checked,
                      },
                    }))
                  }
                  className="h-4 w-4 accent-[#7c74ff]"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between gap-2 text-xs text-[#f2f3f5]/85">
                <span>Oscillation toggle</span>
                <input
                  type="checkbox"
                  checked={Boolean(tile.options?.supportsOscillate)}
                  onChange={(event) =>
                    onUpdateTile(tile.id, (prev) => ({
                      ...prev,
                      options: {
                        ...prev.options,
                        supportsOscillate: event.target.checked || undefined,
                      },
                    }))
                  }
                  className="h-4 w-4 accent-[#7c74ff]"
                />
              </label>
              <div>
                <label htmlFor="fan-presets-input" className="block text-[11px] text-[#f2f3f5]/60">
                  Preset modes
                </label>
                <input
                  id="fan-presets-input"
                  type="text"
                  value={(tile.options?.presetModes ?? []).join(', ')}
                  placeholder="auto, sleep, nature"
                  onChange={(event) => {
                    const list = event.target.value
                      .split(',')
                      .map((item) => item.trim())
                      .filter(Boolean);
                    updateTileOptionField('presetModes', list.length > 0 ? list : undefined);
                  }}
                  className="mt-1 w-full rounded-xl border border-white/[0.1] bg-[#0b0c10] px-2.5 py-1.5 text-xs text-[#f2f3f5] placeholder-[#f2f3f5]/35 outline-none transition focus:border-[#7c74ff]"
                />
              </div>
            </div>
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

              <div className="space-y-2.5 border-t border-white/[0.08] pt-3">
                <div className="flex items-center justify-between">
                  <label htmlFor="sensor-gauge-select" className="text-[11px] font-medium text-[#f2f3f5]/75">
                    Gauge & Thresholds
                  </label>
                </div>

                <div>
                  <select
                    id="sensor-gauge-select"
                    aria-label="Gauge style"
                    value={tile.options?.gaugeType ?? 'none'}
                    onChange={(event) =>
                      updateTileOptionField(
                        'gaugeType',
                        event.target.value as SensorGaugeType,
                        'none'
                      )
                    }
                    className="w-full rounded-xl border border-white/[0.1] bg-[#0b0c10] px-2.5 py-1.5 text-xs text-[#f2f3f5] outline-none transition focus:border-[#7c74ff]"
                  >
                    <option value="none">None</option>
                    <option value="bar">Progress bar</option>
                    <option value="arc">Circular arc</option>
                  </select>
                </div>

                {(tile.options?.gaugeType ?? 'none') !== 'none' && (
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label htmlFor="sensor-gauge-min" className="block text-[11px] text-[#f2f3f5]/60">
                        Min
                      </label>
                      <input
                        id="sensor-gauge-min"
                        type="number"
                        value={tile.options?.gaugeMin ?? 0}
                        onChange={(event) => {
                          const val = Number.parseFloat(event.target.value);
                          if (Number.isFinite(val)) updateTileOptionField('gaugeMin', val);
                        }}
                        className="stitch-mono mt-1 w-full rounded-xl border border-white/[0.1] bg-[#0b0c10] px-2.5 py-1.5 text-xs text-[#f2f3f5] outline-none transition focus:border-[#7c74ff]"
                      />
                    </div>
                    <div>
                      <label htmlFor="sensor-gauge-max" className="block text-[11px] text-[#f2f3f5]/60">
                        Max
                      </label>
                      <input
                        id="sensor-gauge-max"
                        type="number"
                        value={tile.options?.gaugeMax ?? 100}
                        onChange={(event) => {
                          const val = Number.parseFloat(event.target.value);
                          if (Number.isFinite(val)) updateTileOptionField('gaugeMax', val);
                        }}
                        className="stitch-mono mt-1 w-full rounded-xl border border-white/[0.1] bg-[#0b0c10] px-2.5 py-1.5 text-xs text-[#f2f3f5] outline-none transition focus:border-[#7c74ff]"
                      />
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-1 rounded-full border border-white/[0.09] bg-[#0b0c10] p-0.5">
                  {(['above', 'below'] as ThresholdDirection[]).map((dir) => {
                    const active = (tile.options?.thresholdDirection ?? 'above') === dir;
                    return (
                      <button
                        key={dir}
                        type="button"
                        onClick={() => updateTileOptionField('thresholdDirection', dir, 'above')}
                        className={`rounded-full py-1 text-[11px] font-medium capitalize transition ${
                          active
                            ? 'bg-[#f2f3f5] text-[#07060c]'
                            : 'text-[#f2f3f5]/60 hover:text-[#f2f3f5]'
                        }`}
                      >
                        {dir}
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label htmlFor="sensor-warn-threshold" className="block text-[11px] text-[#f2f3f5]/60">
                      Warning
                    </label>
                    <input
                      id="sensor-warn-threshold"
                      type="number"
                      placeholder="—"
                      value={tile.options?.warnThreshold ?? ''}
                      onChange={(event) => {
                        const raw = event.target.value;
                        updateTileOptionField(
                          'warnThreshold',
                          raw === '' ? undefined : Number.parseFloat(raw)
                        );
                      }}
                      className="stitch-mono mt-1 w-full rounded-xl border border-white/[0.1] bg-[#0b0c10] px-2.5 py-1.5 text-xs text-[#f2f3f5] placeholder-[#f2f3f5]/35 outline-none transition focus:border-[#7c74ff]"
                    />
                  </div>
                  <div>
                    <label htmlFor="sensor-crit-threshold" className="block text-[11px] text-[#f2f3f5]/60">
                      Critical
                    </label>
                    <input
                      id="sensor-crit-threshold"
                      type="number"
                      placeholder="—"
                      value={tile.options?.critThreshold ?? ''}
                      onChange={(event) => {
                        const raw = event.target.value;
                        updateTileOptionField(
                          'critThreshold',
                          raw === '' ? undefined : Number.parseFloat(raw)
                        );
                      }}
                      className="stitch-mono mt-1 w-full rounded-xl border border-white/[0.1] bg-[#0b0c10] px-2.5 py-1.5 text-xs text-[#f2f3f5] placeholder-[#f2f3f5]/35 outline-none transition focus:border-[#7c74ff]"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateTile(tile.id, (prev) => ({
                        ...prev,
                        options: {
                          ...prev.options,
                          gaugeType: 'bar',
                          gaugeMin: 400,
                          gaugeMax: 2000,
                          thresholdDirection: 'above',
                          warnThreshold: 800,
                          critThreshold: 1000,
                        },
                      }))
                    }
                    className="rounded-full border border-white/[0.1] bg-[#0b0c10] px-2.5 py-1 text-[10px] text-[#f2f3f5]/80 transition hover:border-white/25 hover:text-white"
                  >
                    CO₂
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateTile(tile.id, (prev) => ({
                        ...prev,
                        options: {
                          ...prev.options,
                          gaugeType: 'bar',
                          gaugeMin: 0,
                          gaugeMax: 100,
                          thresholdDirection: 'below',
                          warnThreshold: 30,
                          critThreshold: 20,
                        },
                      }))
                    }
                    className="rounded-full border border-white/[0.1] bg-[#0b0c10] px-2.5 py-1 text-[10px] text-[#f2f3f5]/80 transition hover:border-white/25 hover:text-white"
                  >
                    Battery
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateTile(tile.id, (prev) => ({
                        ...prev,
                        options: {
                          ...prev.options,
                          thresholdDirection: 'above',
                          warnThreshold: 28,
                          critThreshold: 32,
                        },
                      }))
                    }
                    className="rounded-full border border-white/[0.1] bg-[#0b0c10] px-2.5 py-1 text-[10px] text-[#f2f3f5]/80 transition hover:border-white/25 hover:text-white"
                  >
                    Temp
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateTile(tile.id, (prev) => {
                        const next = { ...prev.options };
                        delete next.warnThreshold;
                        delete next.critThreshold;
                        delete next.thresholdDirection;
                        return { ...prev, options: Object.keys(next).length > 0 ? next : undefined };
                      })
                    }
                    className="rounded-full border border-white/[0.08] bg-[#0b0c10] px-2.5 py-1 text-[10px] text-[#f2f3f5]/55 transition hover:text-[#f2f3f5]"
                  >
                    Clear
                  </button>
                </div>
              </div>
            </div>
          )}

          {tile.type === 'sensor' && isBinarySensorTile && (
            <label className="flex cursor-pointer items-center justify-between gap-2 text-xs text-[#f2f3f5]/85">
              <span>Highlight card when active</span>
              <input
                type="checkbox"
                checked={Boolean(tile.options?.highlightActiveAlert)}
                onChange={(event) =>
                  updateTileOptionField(
                    'highlightActiveAlert',
                    event.target.checked || undefined
                  )
                }
                className="h-4 w-4 accent-[#7c74ff]"
              />
            </label>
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
                  Firmware tracks updates after boot using Home Assistant time.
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
        ? 'Invalid Static IP (e.g. 192.168.1.50).'
        : gatewayDraft !== null && gatewayDraft.trim() !== '' && !isValidIpv4(gatewayDraft)
          ? 'Invalid Gateway (e.g. 192.168.1.1).'
          : subnetDraft !== null && subnetDraft.trim() !== '' && !isValidIpv4(subnetDraft)
            ? 'Invalid Subnet Mask (e.g. 255.255.255.0).'
            : dns1Draft !== null && dns1Draft.trim() !== '' && !isValidIpv4(dns1Draft)
              ? 'Invalid Primary DNS (e.g. 192.168.1.1).'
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
                    Skips DHCP and uses this IP for OTA updates.
                  </p>
                ) : (
                  <p className="text-[10px] leading-relaxed text-[#f2f3f5]/48">
                    Enter Static IP, Gateway, and Subnet Mask to enable static IP.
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
                Skips full channel scans on boot. Best for single-router Wi-Fi; leave off on mesh
                networks.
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
                ? 'Keeps Wi-Fi awake while the screen sleeps for instant updates.'
                : 'Sleeps Wi-Fi between beacons. Can delay updates on wired panels.'}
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
                      'Must be a 32-byte Base64 key (44 characters ending in =).'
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
                  Encrypts Home Assistant API and OTA updates. Paste your existing key if already
                  paired.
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
                Uses{' '}
                <code className="stitch-mono text-[#f2f3f5]/72">
                  !secret {project.apiEncryptionSecretName}
                </code>{' '}
                in panel.yaml and writes the key to secrets.yaml.example.
              </p>
            </div>
          )}

          {project.apiEncryptionMode === 'none' && (
            <p className="mt-2 text-[10px] leading-relaxed text-[#f2f3f5]/48">
              Leaves API and OTA unencrypted.
            </p>
          )}

          {project.apiEncryptionMode !== 'none' && (
            <label
              htmlFor="settings-ota-plaintext-migration"
              className="mt-2.5 flex cursor-pointer items-start justify-between gap-3 rounded-xl border border-white/[0.1] bg-[#181b22] px-3 py-2.5 text-xs text-[#f2f3f5]"
            >
              <span>
                <span className="block font-medium text-[#f2f3f5]">
                  One-time plaintext OTA upgrade
                </span>
                <span className="mt-0.5 block text-[10px] leading-relaxed text-[#f2f3f5]/52">
                  Lets an unencrypted panel accept its first encrypted Wi-Fi update. Turn off after
                  flashing.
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
              Minimum {minCols}×{minRows} to fit placed tiles.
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
              onChange={(event) => {
                const checked = event.target.checked;
                if (!checked) {
                  onSelectHeader?.(false);
                }
                onUpdateProject((prev) => ({ ...prev, showHeader: checked }));
              }}
              className="h-4 w-4 accent-[#7c74ff]"
            />
          </label>
          {project.showHeader && (
            <button
              type="button"
              onClick={() => onSelectHeader?.(true)}
              className="mt-2 flex w-full items-center justify-between rounded-xl border border-white/[0.1] bg-[#191c24] px-3 py-2 text-xs font-medium text-[#f2f3f5]/88 transition hover:border-white/25 hover:bg-[#222631] hover:text-white"
            >
              <span>Configure header items</span>
              <span className="stitch-mono text-[10px] text-[#f2f3f5]/55">
                {resolveHeaderConfig(project).items.length}/{MAX_HEADER_ITEMS}
              </span>
            </button>
          )}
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

        {/* Screen Sleep Timeout */}
        <div>
          <label
            htmlFor="settings-sleep-preset"
            className="block text-xs font-medium text-[#f2f3f5]/82"
          >
            Screen Sleep Timeout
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

  const renderHeaderInspector = () => {
    const resolvedHeader = resolveHeaderConfig(project);
    const hasClock = resolvedHeader.items.some((item) => item.type === 'clock');
    const hasDate = resolvedHeader.items.some((item) => item.type === 'date');
    const hasWifi = resolvedHeader.items.some((item) => item.type === 'wifi');
    const hasSleep = resolvedHeader.items.some((item) => item.type === 'sleep');
    const isFull = resolvedHeader.items.length >= MAX_HEADER_ITEMS;

    const updateHeader = (updater: (current: HeaderConfig) => HeaderConfig) => {
      onUpdateProject((prev) => {
        const current = resolveHeaderConfig(prev);
        return {
          ...prev,
          header: updater(current),
        };
      });
    };

    const updateHeaderItem = (itemId: string, updater: (item: HeaderItem) => HeaderItem) => {
      updateHeader((current) => ({
        ...current,
        items: current.items.map((item) => (item.id === itemId ? updater(item) : item)),
      }));
    };

    const moveHeaderItem = (index: number, delta: -1 | 1) => {
      const targetIndex = index + delta;
      if (targetIndex < 0 || targetIndex >= resolvedHeader.items.length) {
        return;
      }
      updateHeader((current) => {
        const next = [...current.items];
        const [moved] = next.splice(index, 1);
        next.splice(targetIndex, 0, moved);
        return { ...current, items: next };
      });
    };

    const removeHeaderItem = (itemId: string) => {
      if (headerIconPickerItemId === itemId) {
        setHeaderIconPickerItemId(null);
      }
      updateHeader((current) => ({
        ...current,
        items: current.items.filter((item) => item.id !== itemId),
      }));
    };

    const addHeaderItem = (item: HeaderItem) => {
      updateHeader((current) => ({
        ...current,
        items: insertHeaderItemSmart(current.items, item),
      }));
    };

    const addDefaultEntityItem = () => {
      const preferred =
        catalogEntities.find((entity) => entity.domain === 'sensor') ?? catalogEntities[0];
      if (preferred) {
        addHeaderItem(createHeaderEntityItem(preferred));
        return;
      }
      addHeaderItem({
        id: generateId('hdr'),
        type: 'entity',
        entityId: 'sensor.living_room_temperature',
        icon: 'mdi:thermometer',
        unit: '°C',
        display: 'icon_value',
      });
    };

    const HEADER_ITEM_LABELS: Record<HeaderItem['type'], string> = {
      entity: 'HA Entity Chip',
      wifi: 'Wi-Fi Signal',
      date: 'Date',
      clock: 'Clock',
      sleep: 'Quick Sleep',
    };

    return (
      <div className="space-y-5">
        <div className="flex items-center justify-between border-b border-white/[0.08] pb-3.5">
          <div>
            <span className="stitch-mono inline-flex items-center rounded-full border border-white/[0.14] bg-[#191c24] px-2.5 py-0.5 text-[10px] uppercase tracking-[0.12em] text-[#f2f3f5]">
              Top Header Bar
            </span>
            <p className="stitch-mono mt-1.5 text-[11px] text-[#f2f3f5]/52">
              {resolvedHeader.items.length} / {MAX_HEADER_ITEMS} right-side items
            </p>
          </div>
          <button
            type="button"
            onClick={() => onSelectHeader?.(false)}
            className="rounded-full border border-white/[0.12] bg-[#191c24] px-3 py-1 text-[11px] font-medium text-[#f2f3f5]/85 transition hover:border-white/25 hover:bg-[#222631] hover:text-white"
          >
            Project Settings
          </button>
        </div>

        {/* Left Region */}
        <div className="space-y-3.5 rounded-[18px] border border-white/[0.08] bg-[#181b22]/85 p-3.5">
          <span className="stitch-mono block text-[11px] uppercase tracking-[0.12em] text-[#f2f3f5]/75">
            Left Region
          </span>

          <div>
            <label htmlFor="header-title-mode" className="block text-[11px] text-[#f2f3f5]/60">
              Title Display
            </label>
            <select
              id="header-title-mode"
              value={resolvedHeader.titleMode}
              onChange={(event) => {
                const nextMode = event.target.value as HeaderTitleMode;
                updateHeader((current) => ({
                  ...current,
                  titleMode: nextMode,
                }));
              }}
              className="mt-1 w-full rounded-xl border border-white/[0.1] bg-[#0b0c10] px-2.5 py-1.5 text-xs text-[#f2f3f5] outline-none transition focus:border-[#7c74ff]"
            >
              <option value="project">Project Name</option>
              <option value="page">Page Name</option>
              <option value="custom">Custom Text</option>
              <option value="none">Hidden</option>
            </select>

            {resolvedHeader.titleMode === 'custom' && (
              <input
                id="header-custom-title"
                type="text"
                aria-label="Custom header title"
                placeholder={project.name}
                value={resolvedHeader.customTitle}
                onChange={(event) =>
                  updateHeader((current) => ({
                    ...current,
                    customTitle: event.target.value,
                  }))
                }
                className="mt-2 w-full rounded-xl border border-white/[0.1] bg-[#0b0c10] px-3 py-1.5 text-xs text-[#f2f3f5] placeholder-[#f2f3f5]/35 outline-none transition focus:border-[#7c74ff]"
              />
            )}
          </div>

          <div>
            <span className="block text-[11px] text-[#f2f3f5]/60">HA Connection Indicator</span>
            <div
              role="group"
              aria-label="HA Connection Indicator"
              className="mt-1.5 grid grid-cols-3 gap-1 rounded-full border border-white/[0.09] bg-[#0b0c10] p-0.5"
            >
              {(
                [
                  { value: 'dot', label: 'Dot' },
                  { value: 'warn_offline', label: 'Warn' },
                  { value: 'none', label: 'Off' },
                ] as Array<{ value: HeaderApiStatusMode; label: string }>
              ).map((option) => {
                const active = resolvedHeader.apiStatusMode === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() =>
                      updateHeader((current) => ({
                        ...current,
                        apiStatusMode: option.value,
                      }))
                    }
                    className={`rounded-full py-1.5 text-xs font-medium transition ${
                      active
                        ? 'bg-[#f2f3f5] text-[#07060c]'
                        : 'text-[#f2f3f5]/60 hover:text-[#f2f3f5]'
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
            <p className="mt-1.5 text-[10px] leading-relaxed text-[#f2f3f5]/48">
              {resolvedHeader.apiStatusMode === 'warn_offline'
                ? 'Hides while Home Assistant is connected and shows an offline badge only if disconnected.'
                : resolvedHeader.apiStatusMode === 'dot'
                  ? 'Shows a steady status dot (green when connected to Home Assistant).'
                  : 'Omits the Home Assistant connection indicator from the header.'}
            </p>
          </div>
        </div>

        {/* Right-Side Items */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="stitch-mono text-[11px] uppercase tracking-[0.12em] text-[#f2f3f5]/75">
              Right-Side Items
            </span>
            <span className="text-[10px] text-[#f2f3f5]/48">Drag entities onto header too</span>
          </div>

          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              disabled={isFull}
              onClick={addDefaultEntityItem}
              className="inline-flex items-center gap-1 rounded-full border border-white/[0.12] bg-[#191c24] px-2.5 py-1 text-[11px] font-medium text-[#f2f3f5] transition hover:border-white/25 hover:bg-[#222631] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <MdiIcon path={mdiPlus} size={13} />
              Entity
            </button>
            <button
              type="button"
              disabled={isFull || hasWifi}
              onClick={() =>
                addHeaderItem({
                  id: generateId('hdr'),
                  type: 'wifi',
                  display: 'icon',
                  visibility: 'always',
                })
              }
              className="inline-flex items-center gap-1 rounded-full border border-white/[0.12] bg-[#191c24] px-2.5 py-1 text-[11px] font-medium text-[#f2f3f5] transition hover:border-white/25 hover:bg-[#222631] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <MdiIcon path={mdiPlus} size={13} />
              Wi-Fi
            </button>
            <button
              type="button"
              disabled={isFull || hasDate}
              onClick={() =>
                addHeaderItem({
                  id: generateId('hdr'),
                  type: 'date',
                  format: 'weekday_short',
                })
              }
              className="inline-flex items-center gap-1 rounded-full border border-white/[0.12] bg-[#191c24] px-2.5 py-1 text-[11px] font-medium text-[#f2f3f5] transition hover:border-white/25 hover:bg-[#222631] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <MdiIcon path={mdiPlus} size={13} />
              Date
            </button>
            <button
              type="button"
              disabled={isFull || hasClock}
              onClick={() =>
                addHeaderItem({
                  id: generateId('hdr'),
                  type: 'clock',
                  format: '24h',
                })
              }
              className="inline-flex items-center gap-1 rounded-full border border-white/[0.12] bg-[#191c24] px-2.5 py-1 text-[11px] font-medium text-[#f2f3f5] transition hover:border-white/25 hover:bg-[#222631] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <MdiIcon path={mdiPlus} size={13} />
              Clock
            </button>
            <button
              type="button"
              disabled={isFull || hasSleep}
              onClick={() =>
                addHeaderItem({
                  id: generateId('hdr'),
                  type: 'sleep',
                  icon: 'mdi:power-sleep',
                })
              }
              className="inline-flex items-center gap-1 rounded-full border border-white/[0.12] bg-[#191c24] px-2.5 py-1 text-[11px] font-medium text-[#f2f3f5] transition hover:border-white/25 hover:bg-[#222631] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <MdiIcon path={mdiPlus} size={13} />
              Sleep
            </button>
          </div>

          {resolvedHeader.items.length === 0 ? (
            <div className="rounded-[18px] border border-dashed border-white/[0.12] bg-[#181b22]/55 p-4 text-center text-[11px] text-[#f2f3f5]/52">
              No right-side items. Add a clock, Wi-Fi signal, sleep button, or pin a Home
              Assistant entity above.
            </div>
          ) : (
            <div className="space-y-2.5">
              {resolvedHeader.items.map((item, idx) => (
                <div
                  key={item.id}
                  data-header-inspector-item={item.id}
                  className="space-y-3 rounded-[18px] border border-white/[0.08] bg-[#181b22]/85 p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="stitch-mono text-[10px] uppercase tracking-[0.12em] text-[#f2f3f5]/78">
                      {HEADER_ITEM_LABELS[item.type]}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        aria-label={`Move ${HEADER_ITEM_LABELS[item.type]} left`}
                        onClick={() => moveHeaderItem(idx, -1)}
                        className="flex h-6 w-6 items-center justify-center rounded-full border border-white/[0.1] bg-[#191c24] text-[#f2f3f5]/75 transition hover:border-white/25 hover:text-white disabled:cursor-not-allowed disabled:opacity-30"
                      >
                        <MdiIcon path={mdiChevronLeft} size={14} />
                      </button>
                      <button
                        type="button"
                        disabled={idx === resolvedHeader.items.length - 1}
                        aria-label={`Move ${HEADER_ITEM_LABELS[item.type]} right`}
                        onClick={() => moveHeaderItem(idx, 1)}
                        className="flex h-6 w-6 items-center justify-center rounded-full border border-white/[0.1] bg-[#191c24] text-[#f2f3f5]/75 transition hover:border-white/25 hover:text-white disabled:cursor-not-allowed disabled:opacity-30"
                      >
                        <MdiIcon path={mdiChevronRight} size={14} />
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove ${HEADER_ITEM_LABELS[item.type]}`}
                        onClick={() => removeHeaderItem(item.id)}
                        className="flex h-6 w-6 items-center justify-center rounded-full border border-rose-400/25 bg-rose-500/10 text-rose-200 transition hover:border-rose-400/50 hover:bg-rose-500/20"
                      >
                        <MdiIcon path={mdiTrashCanOutline} size={13} />
                      </button>
                    </div>
                  </div>

                  {item.type === 'clock' && (
                    <div className="grid grid-cols-2 gap-1 rounded-full border border-white/[0.09] bg-[#0b0c10] p-0.5">
                      {(
                        [
                          { value: '24h', label: '24h (14:30)' },
                          { value: '12h', label: '12h (2:30 PM)' },
                        ] as Array<{ value: HeaderClockFormat; label: string }>
                      ).map((opt) => {
                        const active = (item.format ?? '24h') === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() =>
                              updateHeaderItem(item.id, (prev) =>
                                prev.type === 'clock'
                                  ? {
                                      ...prev,
                                      format: opt.value === '12h' ? '12h' : undefined,
                                    }
                                  : prev
                              )
                            }
                            className={`rounded-full py-1.5 text-[11px] font-medium transition ${
                              active
                                ? 'bg-[#f2f3f5] text-[#07060c]'
                                : 'text-[#f2f3f5]/60 hover:text-[#f2f3f5]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {item.type === 'date' && (
                    <div className="space-y-2.5">
                      <div>
                        <label
                          htmlFor={`header-date-format-${item.id}`}
                          className="block text-[11px] text-[#f2f3f5]/60"
                        >
                          Date Format
                        </label>
                        <select
                          id={`header-date-format-${item.id}`}
                          value={item.format ?? 'weekday_short'}
                          onChange={(event) => {
                            const fmt = event.target.value as HeaderDateFormat;
                            updateHeaderItem(item.id, (prev) =>
                              prev.type === 'date'
                                ? {
                                    ...prev,
                                    format: fmt === 'weekday_short' ? undefined : fmt,
                                  }
                                : prev
                            );
                          }}
                          className="mt-1 w-full rounded-xl border border-white/[0.1] bg-[#0b0c10] px-2.5 py-1.5 text-xs text-[#f2f3f5] outline-none transition focus:border-[#7c74ff]"
                        >
                          <option value="weekday_short">Wed 09 Dec</option>
                          <option value="month_day">Dec 09</option>
                          <option value="numeric">09/12</option>
                        </select>
                      </div>
                      <label className="flex cursor-pointer items-center justify-between text-xs text-[#f2f3f5]/82">
                        <span>Show calendar icon</span>
                        <input
                          type="checkbox"
                          checked={Boolean(item.showIcon)}
                          onChange={(event) =>
                            updateHeaderItem(item.id, (prev) =>
                              prev.type === 'date'
                                ? { ...prev, showIcon: event.target.checked ? true : undefined }
                                : prev
                            )
                          }
                          className="h-4 w-4 accent-[#7c74ff]"
                        />
                      </label>
                    </div>
                  )}

                  {item.type === 'wifi' && (
                    <div className="space-y-2.5">
                      <div>
                        <span className="block text-[11px] text-[#f2f3f5]/60">Readout</span>
                        <div className="mt-1 grid grid-cols-3 gap-1 rounded-full border border-white/[0.09] bg-[#0b0c10] p-0.5">
                          {(
                            [
                              { value: 'icon', label: 'Icon' },
                              { value: 'percent', label: '%' },
                              { value: 'dbm', label: 'dBm' },
                            ] as Array<{ value: HeaderWifiDisplay; label: string }>
                          ).map((opt) => {
                            const active = (item.display ?? 'icon') === opt.value;
                            return (
                              <button
                                key={opt.value}
                                type="button"
                                onClick={() =>
                                  updateHeaderItem(item.id, (prev) =>
                                    prev.type === 'wifi'
                                      ? {
                                          ...prev,
                                          display: opt.value === 'icon' ? undefined : opt.value,
                                        }
                                      : prev
                                  )
                                }
                                className={`rounded-full py-1 text-[11px] font-medium transition ${
                                  active
                                    ? 'bg-[#f2f3f5] text-[#07060c]'
                                    : 'text-[#f2f3f5]/60 hover:text-[#f2f3f5]'
                                }`}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div>
                        <span className="block text-[11px] text-[#f2f3f5]/60">Visibility</span>
                        <div className="mt-1 grid grid-cols-2 gap-1 rounded-full border border-white/[0.09] bg-[#0b0c10] p-0.5">
                          {(
                            [
                              { value: 'always', label: 'Always' },
                              { value: 'weak', label: 'Weak / Offline' },
                            ] as Array<{ value: HeaderWifiVisibility; label: string }>
                          ).map((opt) => {
                            const active = (item.visibility ?? 'always') === opt.value;
                            return (
                              <button
                                key={opt.value}
                                type="button"
                                onClick={() =>
                                  updateHeaderItem(item.id, (prev) =>
                                    prev.type === 'wifi'
                                      ? {
                                          ...prev,
                                          visibility: opt.value === 'weak' ? 'weak' : undefined,
                                        }
                                      : prev
                                  )
                                }
                                className={`rounded-full py-1 text-[11px] font-medium transition ${
                                  active
                                    ? 'bg-[#f2f3f5] text-[#07060c]'
                                    : 'text-[#f2f3f5]/60 hover:text-[#f2f3f5]'
                                }`}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}

                  {item.type === 'sleep' && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <label
                          htmlFor={`header-sleep-icon-${item.id}`}
                          className="block text-[11px] text-[#f2f3f5]/60"
                        >
                          MDI Icon
                        </label>
                        <button
                          type="button"
                          onClick={() =>
                            setHeaderIconPickerItemId((prev) =>
                              prev === item.id ? null : item.id
                            )
                          }
                          className="stitch-mono text-[10px] uppercase tracking-[0.1em] text-[#a5a0ff] transition hover:text-white"
                        >
                          {headerIconPickerItemId === item.id ? 'Hide Picker' : 'Browse Icons'}
                        </button>
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/[0.1] bg-[#191c24] text-[#f2f3f5]">
                          <MdiIcon
                            path={resolveMdiPath(item.icon || 'mdi:power-sleep')}
                            size={16}
                          />
                        </div>
                        <input
                          id={`header-sleep-icon-${item.id}`}
                          type="text"
                          value={item.icon ?? 'mdi:power-sleep'}
                          onChange={(event) =>
                            updateHeaderItem(item.id, (prev) =>
                              prev.type === 'sleep'
                                ? { ...prev, icon: event.target.value }
                                : prev
                            )
                          }
                          onBlur={(event) => {
                            if (!event.target.value.trim()) {
                              updateHeaderItem(item.id, (prev) =>
                                prev.type === 'sleep' ? { ...prev, icon: 'mdi:power-sleep' } : prev
                              );
                            }
                          }}
                          className="stitch-mono w-full rounded-xl border border-white/[0.1] bg-[#0b0c10] px-2.5 py-1.5 text-xs text-[#f2f3f5] outline-none transition focus:border-[#7c74ff]"
                        />
                      </div>
                      {headerIconPickerItemId === item.id && (
                        <div className="grid max-h-36 grid-cols-6 gap-1.5 overflow-y-auto rounded-2xl border border-white/[0.09] bg-[#191c24] p-2">
                          {CURATED_MDI_ICONS.map((entry) => (
                            <button
                              key={entry.id}
                              type="button"
                              title={`${entry.label} (${entry.id})`}
                              aria-label={entry.label}
                              onClick={() => {
                                updateHeaderItem(item.id, (prev) =>
                                  prev.type === 'sleep' ? { ...prev, icon: entry.id } : prev
                                );
                                setHeaderIconPickerItemId(null);
                              }}
                              className="flex h-8 items-center justify-center rounded-xl border border-white/[0.07] bg-[#0b0c10] text-[#f2f3f5]/75 transition hover:border-white/20 hover:text-white"
                            >
                              <MdiIcon path={entry.path} size={16} />
                            </button>
                          ))}
                        </div>
                      )}
                      <p className="text-[10px] leading-relaxed text-[#f2f3f5]/48">
                        Turns off the backlight and pauses LVGL on tap. Tap anywhere on the screen
                        to wake.
                      </p>
                    </div>
                  )}

                  {item.type === 'entity' && (() => {
                    const domain = extractEntityDomain(item.entityId);
                    const display = item.display ?? 'icon_value';
                    const showsValue = display === 'icon_value' || display === 'value';
                    const showsTimestamp =
                      display === 'icon_timestamp' || display === 'timestamp';
                    const allowedActions = getAllowedHeaderTapActions(item.entityId);
                    const currentAction = normalizeHeaderEntityTapAction(
                      item.entityId,
                      item.tapAction
                    );

                    return (
                      <div className="space-y-2.5">
                        <div>
                          <label
                            htmlFor={`header-entity-id-${item.id}`}
                            className="block text-[11px] text-[#f2f3f5]/60"
                          >
                            Entity ID
                          </label>
                          <input
                            id={`header-entity-id-${item.id}`}
                            type="text"
                            list="mock-ha-entities-datalist"
                            value={item.entityId ?? ''}
                            placeholder="e.g. sensor.living_room_temperature"
                            onChange={(event) => {
                              const nextEntityId = event.target.value;
                              const matched = catalogEntities.find(
                                (entity) => entity.entityId === nextEntityId.trim()
                              );
                              updateHeaderItem(item.id, (prev) => {
                                if (prev.type !== 'entity') {
                                  return prev;
                                }
                                if (!matched) {
                                  return {
                                    ...prev,
                                    entityId: nextEntityId || undefined,
                                    tapAction: normalizeHeaderEntityTapAction(
                                      nextEntityId,
                                      prev.tapAction
                                    ),
                                  };
                                }
                                const nextDefault = createHeaderEntityItem(matched);
                                return {
                                  ...prev,
                                  entityId: nextEntityId,
                                  icon: matched.icon,
                                  unit:
                                    matched.domain === 'sensor'
                                      ? matched.attributes.unitOfMeasurement
                                      : undefined,
                                  deviceClass: matched.attributes.deviceClass,
                                  tapAction: nextDefault.tapAction,
                                };
                              });
                            }}
                            className="stitch-mono mt-1 w-full rounded-xl border border-white/[0.1] bg-[#0b0c10] px-2.5 py-1.5 text-xs text-[#f2f3f5] placeholder-[#f2f3f5]/35 outline-none transition focus:border-[#7c74ff]"
                          />
                        </div>

                        <div>
                          <div className="flex items-center justify-between">
                            <label
                              htmlFor={`header-entity-icon-${item.id}`}
                              className="block text-[11px] text-[#f2f3f5]/60"
                            >
                              MDI Icon
                            </label>
                            <button
                              type="button"
                              onClick={() =>
                                setHeaderIconPickerItemId((prev) =>
                                  prev === item.id ? null : item.id
                                )
                              }
                              className="stitch-mono text-[10px] uppercase tracking-[0.1em] text-[#a5a0ff] transition hover:text-white"
                            >
                              {headerIconPickerItemId === item.id ? 'Hide Picker' : 'Browse Icons'}
                            </button>
                          </div>
                          <div className="mt-1 flex items-center gap-2">
                            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/[0.1] bg-[#191c24] text-[#f2f3f5]">
                              <MdiIcon
                                path={resolveMdiPath(item.icon || 'mdi:circle-outline')}
                                size={16}
                              />
                            </div>
                            <input
                              id={`header-entity-icon-${item.id}`}
                              type="text"
                              value={item.icon ?? ''}
                              placeholder="mdi:thermometer"
                              onChange={(event) =>
                                updateHeaderItem(item.id, (prev) =>
                                  prev.type === 'entity'
                                    ? { ...prev, icon: event.target.value }
                                    : prev
                                )
                              }
                              className="stitch-mono w-full rounded-xl border border-white/[0.1] bg-[#0b0c10] px-2.5 py-1.5 text-xs text-[#f2f3f5] outline-none transition focus:border-[#7c74ff]"
                            />
                          </div>
                          {headerIconPickerItemId === item.id && (
                            <div className="mt-2 grid max-h-36 grid-cols-6 gap-1.5 overflow-y-auto rounded-2xl border border-white/[0.09] bg-[#191c24] p-2">
                              {CURATED_MDI_ICONS.map((entry) => (
                                <button
                                  key={entry.id}
                                  type="button"
                                  title={`${entry.label} (${entry.id})`}
                                  aria-label={entry.label}
                                  onClick={() => {
                                    updateHeaderItem(item.id, (prev) =>
                                      prev.type === 'entity' ? { ...prev, icon: entry.id } : prev
                                    );
                                    setHeaderIconPickerItemId(null);
                                  }}
                                  className="flex h-8 items-center justify-center rounded-xl border border-white/[0.07] bg-[#0b0c10] text-[#f2f3f5]/75 transition hover:border-white/20 hover:text-white"
                                >
                                  <MdiIcon path={entry.path} size={16} />
                                </button>
                              ))}
                            </div>
                          )}
                        </div>

                        <div>
                          <label
                            htmlFor={`header-entity-display-${item.id}`}
                            className="block text-[11px] text-[#f2f3f5]/60"
                          >
                            Chip Display
                          </label>
                          <select
                            id={`header-entity-display-${item.id}`}
                            value={display}
                            onChange={(event) => {
                              const nextDisplay = event.target.value as HeaderEntityDisplay;
                              updateHeaderItem(item.id, (prev) =>
                                prev.type === 'entity'
                                  ? {
                                      ...prev,
                                      display:
                                        nextDisplay === 'icon_value' ? undefined : nextDisplay,
                                    }
                                  : prev
                              );
                            }}
                            className="mt-1 w-full rounded-xl border border-white/[0.1] bg-[#0b0c10] px-2.5 py-1.5 text-xs text-[#f2f3f5] outline-none transition focus:border-[#7c74ff]"
                          >
                            <option value="icon_value">Icon + Value</option>
                            <option value="value">Value only</option>
                            <option value="icon">Icon only</option>
                            <option value="icon_timestamp">Icon + Timestamp</option>
                            <option value="timestamp">Timestamp only</option>
                          </select>
                        </div>

                        {showsValue && domain === 'sensor' && (
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label
                                htmlFor={`header-entity-unit-${item.id}`}
                                className="block text-[11px] text-[#f2f3f5]/60"
                              >
                                Unit
                              </label>
                              <input
                                id={`header-entity-unit-${item.id}`}
                                type="text"
                                value={item.unit ?? ''}
                                placeholder="°C, %, W"
                                onChange={(event) =>
                                  updateHeaderItem(item.id, (prev) =>
                                    prev.type === 'entity'
                                      ? { ...prev, unit: event.target.value || undefined }
                                      : prev
                                  )
                                }
                                className="mt-1 w-full rounded-xl border border-white/[0.1] bg-[#0b0c10] px-2.5 py-1.5 text-xs text-[#f2f3f5] outline-none transition focus:border-[#7c74ff]"
                              />
                            </div>
                            <div>
                              <label
                                htmlFor={`header-entity-decimals-${item.id}`}
                                className="block text-[11px] text-[#f2f3f5]/60"
                              >
                                Decimals
                              </label>
                              <select
                                id={`header-entity-decimals-${item.id}`}
                                value={
                                  typeof item.decimals === 'number'
                                    ? String(item.decimals)
                                    : ''
                                }
                                onChange={(event) => {
                                  const raw = event.target.value;
                                  const decimals =
                                    raw === '' ? undefined : Number.parseInt(raw, 10);
                                  updateHeaderItem(item.id, (prev) =>
                                    prev.type === 'entity' ? { ...prev, decimals } : prev
                                  );
                                }}
                                className="mt-1 w-full rounded-xl border border-white/[0.1] bg-[#0b0c10] px-2.5 py-1.5 text-xs text-[#f2f3f5] outline-none transition focus:border-[#7c74ff]"
                              >
                                <option value="">Auto</option>
                                <option value="0">0</option>
                                <option value="1">1</option>
                                <option value="2">2</option>
                              </select>
                            </div>
                          </div>
                        )}

                        {showsTimestamp && (
                          <div className="space-y-2">
                            <div>
                              <label
                                htmlFor={`header-entity-ts-field-${item.id}`}
                                className="block text-[11px] text-[#f2f3f5]/60"
                              >
                                Timestamp Field
                              </label>
                              <select
                                id={`header-entity-ts-field-${item.id}`}
                                value={item.timestampField ?? 'last_changed'}
                                onChange={(event) => {
                                  const field = event.target.value as EntityTimestampField;
                                  updateHeaderItem(item.id, (prev) =>
                                    prev.type === 'entity'
                                      ? {
                                          ...prev,
                                          timestampField:
                                            field === 'last_changed' ? undefined : field,
                                        }
                                      : prev
                                  );
                                }}
                                className="mt-1 w-full rounded-xl border border-white/[0.1] bg-[#0b0c10] px-2.5 py-1.5 text-xs text-[#f2f3f5] outline-none transition focus:border-[#7c74ff]"
                              >
                                <option value="last_changed">Last changed</option>
                                <option value="last_updated">Last updated</option>
                                <option value="last_reported">Last reported</option>
                              </select>
                            </div>
                            <div className="grid grid-cols-2 gap-1 rounded-full border border-white/[0.09] bg-[#0b0c10] p-0.5">
                              {(
                                [
                                  { value: 'relative', label: 'Relative' },
                                  { value: 'clock', label: 'Clock' },
                                ] as Array<{ value: TimestampFormat; label: string }>
                              ).map((opt) => {
                                const active = (item.timestampFormat ?? 'relative') === opt.value;
                                return (
                                  <button
                                    key={opt.value}
                                    type="button"
                                    onClick={() =>
                                      updateHeaderItem(item.id, (prev) =>
                                        prev.type === 'entity'
                                          ? {
                                              ...prev,
                                              timestampFormat:
                                                opt.value === 'clock' ? 'clock' : undefined,
                                            }
                                          : prev
                                      )
                                    }
                                    className={`rounded-full py-1 text-[11px] font-medium transition ${
                                      active
                                        ? 'bg-[#f2f3f5] text-[#07060c]'
                                        : 'text-[#f2f3f5]/60 hover:text-[#f2f3f5]'
                                    }`}
                                  >
                                    {opt.label}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {allowedActions.length > 1 && (
                          <div>
                            <span className="block text-[11px] text-[#f2f3f5]/60">Tap Action</span>
                            <div
                              className={`mt-1 grid gap-1 rounded-full border border-white/[0.09] bg-[#0b0c10] p-0.5 ${
                                allowedActions.length === 3 ? 'grid-cols-3' : 'grid-cols-2'
                              }`}
                            >
                              {allowedActions.map((opt) => {
                                const active = currentAction === opt.value;
                                return (
                                  <button
                                    key={opt.value}
                                    type="button"
                                    onClick={() =>
                                      updateHeaderItem(item.id, (prev) =>
                                        prev.type === 'entity'
                                          ? {
                                              ...prev,
                                              tapAction:
                                                opt.value === 'none'
                                                  ? undefined
                                                  : (opt.value as HeaderEntityTapAction),
                                            }
                                          : prev
                                      )
                                    }
                                    className={`rounded-full py-1 text-[11px] font-medium transition ${
                                      active
                                        ? 'bg-[#f2f3f5] text-[#07060c]'
                                        : 'text-[#f2f3f5]/60 hover:text-[#f2f3f5]'
                                    }`}
                                  >
                                    {opt.label}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>
              ))}
            </div>
          )}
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
        <datalist id="mock-ha-entities-datalist">
          {catalogEntities.map((entity) => (
            <option key={entity.entityId} value={entity.entityId}>
              {entity.friendlyName}
            </option>
          ))}
        </datalist>
        {activeTab === 'inspector' ? (
          selectedTile ? (
            renderTileInspector(selectedTile)
          ) : isHeaderSelected && project.showHeader ? (
            renderHeaderInspector()
          ) : (
            renderProjectSettings()
          )
        ) : (
          <div className="flex h-full flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="stitch-mono text-xs font-medium text-[#f2f3f5]">panel.yaml</h3>
                <p className="text-[11px] text-[#f2f3f5]/55">
                  Read-only ESPHome preview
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
