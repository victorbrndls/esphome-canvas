import { useCallback, useEffect, useRef, useState } from 'react';
import { HaCatalogEntity, findMockEntity } from '../data/mockEntities';
import { INTERACTION_TOKENS } from '../tokens/designTokens';
import { HeaderItem, TileInstance } from '../types/project';
import {
  formatSensorDisplayValue,
  isEntityStateUnavailable,
  resolveEntityTimestampMs,
  tileUsesTimestamp,
} from '../utils/haEntityHelpers';
import { headerItemUsesTimestamp } from '../utils/headerHelpers';
import { lightSupportsColorTemp, lightSupportsRgb } from '../utils/tileCatalog';

export type CanvasMode = 'edit' | 'simulate';
export type CoverCommand = 'open' | 'stop' | 'close';
export type SimWifiPreset = 'strong' | 'weak' | 'offline';
export type HeaderEntityItem = Extract<HeaderItem, { type: 'entity' }>;

export interface ResolvedTileSimState {
  isOn: boolean;
  brightness: number;
  colorTempKelvin: number;
  rgbColor: [number, number, number] | null;
  coverPosition: number;
  coverCommand: CoverCommand | null;
  sensorValue: string;
  hvacMode: string;
  currentTemp: number;
  targetTemp: number;
  fanPercentage: number;
  fanOscillating: boolean;
  fanPresetMode: string | null;
  lockState: 'locked' | 'unlocked' | 'jammed';
  mediaPlaying: boolean;
  mediaVolume: number;
  mediaMuted: boolean;
  mediaTitle: string;
  mediaArtist: string;
  unavailable: boolean;
  isActionFeedbackActive: boolean;
  lastChangedMs: number | null;
  lastUpdatedMs: number | null;
  lastReportedMs: number | null;
}

interface SimEntryOverride {
  sourceEntity?: HaCatalogEntity;
  isOn?: boolean;
  brightness?: number;
  lastNonZeroBrightness?: number;
  colorTempKelvin?: number;
  rgbColor?: [number, number, number] | null;
  coverPosition?: number;
  coverCommand?: CoverCommand | null;
  hvacMode?: string;
  targetTemp?: number;
  fanPercentage?: number;
  lastNonZeroFanPercentage?: number;
  fanOscillating?: boolean;
  fanPresetMode?: string | null;
  lockState?: 'locked' | 'unlocked' | 'jammed';
  mediaPlaying?: boolean;
  mediaVolume?: number;
  mediaMuted?: boolean;
  actionFeedbackUntil?: number;
  lastChangedMs?: number;
  lastUpdatedMs?: number;
  lastReportedMs?: number;
}

function resolveActiveOverride(
  override: SimEntryOverride | undefined,
  resolvedEntity: HaCatalogEntity | undefined
): SimEntryOverride | undefined {
  if (!override) {
    return undefined;
  }
  if ('sourceEntity' in override && override.sourceEntity !== resolvedEntity) {
    return undefined;
  }
  return override;
}

interface UsePanelSimulationOptions {
  tiles: TileInstance[];
  headerItems?: HeaderItem[];
  entitiesById: ReadonlyMap<string, HaCatalogEntity>;
}

function clampPercent(value: number): number {
  return Math.min(100, Math.max(0, Math.round(value)));
}

export function getSimBindingKey(tile: TileInstance): string {
  const trimmedEntityId = tile.entityId?.trim();
  return trimmedEntityId ? trimmedEntityId : `tile:${tile.id}`;
}

export function getSimHeaderBindingKey(item: HeaderEntityItem): string {
  const trimmedEntityId = item.entityId?.trim();
  return trimmedEntityId ? trimmedEntityId : `header:${item.id}`;
}

function resolveBaselineForEntity(
  entityId: string | undefined,
  entity: HaCatalogEntity | undefined,
  options?: { deviceClass?: string; decimals?: number }
): Omit<ResolvedTileSimState, 'isActionFeedbackActive'> & { lastNonZeroBrightness: number } {
  const resolvedEntity = entity ?? findMockEntity(entityId);
  const effectiveEntityId = entityId ?? resolvedEntity?.entityId;
  const naturalUnavailable =
    resolvedEntity !== undefined &&
    isEntityStateUnavailable(resolvedEntity.state, effectiveEntityId);

  const baseIsOn = resolvedEntity ? resolvedEntity.state === 'on' : true;

  const rawBrightness = resolvedEntity?.attributes.brightnessPercent;
  const baseNonZeroBrightness =
    typeof rawBrightness === 'number' && rawBrightness > 0 ? clampPercent(rawBrightness) : 75;
  const baseBrightness = baseIsOn ? baseNonZeroBrightness : 0;

  const rawPosition = resolvedEntity?.attributes.currentPosition;
  const baseCoverPosition =
    typeof rawPosition === 'number'
      ? clampPercent(rawPosition)
      : resolvedEntity?.state === 'closed'
        ? 0
        : 65;

  const sensorValue = resolvedEntity
    ? formatSensorDisplayValue(resolvedEntity.state, {
        entityId: effectiveEntityId,
        deviceClass: options?.deviceClass ?? resolvedEntity.attributes.deviceClass,
        decimals: options?.decimals,
      })
    : '22.4';

  return {
    isOn: baseIsOn,
    brightness: baseBrightness,
    lastNonZeroBrightness: baseNonZeroBrightness,
    colorTempKelvin: resolvedEntity?.attributes.colorTempKelvin ?? 3200,
    rgbColor: resolvedEntity?.attributes.rgbColor ?? null,
    coverPosition: baseCoverPosition,
    coverCommand: null,
    sensorValue,
    hvacMode: resolvedEntity?.domain === 'climate' ? resolvedEntity.state.toLowerCase() : 'heat',
    currentTemp: resolvedEntity?.attributes.currentTemperature ?? 22.4,
    targetTemp: resolvedEntity?.attributes.targetTemperature ?? 21.0,
    fanPercentage:
      typeof resolvedEntity?.attributes.percentage === 'number'
        ? clampPercent(resolvedEntity.attributes.percentage)
        : baseIsOn
          ? 66
          : 0,
    fanOscillating: Boolean(resolvedEntity?.attributes.oscillating),
    fanPresetMode:
      resolvedEntity?.attributes.presetMode ?? resolvedEntity?.attributes.presetModes?.[0] ?? null,
    lockState:
      resolvedEntity?.state === 'unlocked'
        ? 'unlocked'
        : resolvedEntity?.state === 'jammed'
          ? 'jammed'
          : 'locked',
    mediaPlaying: resolvedEntity?.state === 'playing',
    mediaVolume:
      typeof resolvedEntity?.attributes.volumePercent === 'number'
        ? clampPercent(resolvedEntity.attributes.volumePercent)
        : 45,
    mediaMuted: Boolean(resolvedEntity?.attributes.isVolumeMuted),
    mediaTitle: resolvedEntity?.attributes.mediaTitle ?? 'Not Playing',
    mediaArtist: resolvedEntity?.attributes.mediaArtist ?? '',
    unavailable: naturalUnavailable,
    lastChangedMs: resolveEntityTimestampMs(resolvedEntity, 'last_changed'),
    lastUpdatedMs: resolveEntityTimestampMs(resolvedEntity, 'last_updated'),
    lastReportedMs: resolveEntityTimestampMs(resolvedEntity, 'last_reported'),
  };
}

function resolveBaselineState(
  tile: TileInstance,
  entity?: HaCatalogEntity
): Omit<ResolvedTileSimState, 'isActionFeedbackActive'> & { lastNonZeroBrightness: number } {
  return resolveBaselineForEntity(tile.entityId, entity, {
    deviceClass: tile.options?.deviceClass,
    decimals: tile.options?.decimals,
  });
}

export function usePanelSimulation({
  tiles,
  headerItems = [],
  entitiesById,
}: UsePanelSimulationOptions) {
  const [overrides, setOverrides] = useState<Record<string, SimEntryOverride>>({});
  const [unavailableKeys, setUnavailableKeys] = useState<ReadonlySet<string>>(() => new Set());
  const [allUnavailable, setAllUnavailable] = useState(false);
  const [activeDimmerModalTileId, setActiveDimmerModalTileId] = useState<string | null>(null);
  const [activeClimateModalTileId, setActiveClimateModalTileId] = useState<string | null>(null);
  const [activePinModalTileId, setActivePinModalTileId] = useState<string | null>(null);
  const [pendingPinCommand, setPendingPinCommand] = useState<CoverCommand | 'toggle_lock' | null>(
    null
  );
  const [isSleeping, setIsSleeping] = useState(false);
  const [simWifiPreset, setSimWifiPreset] = useState<SimWifiPreset>('strong');
  const [, setActionTick] = useState(0);
  const actionTimersRef = useRef<number[]>([]);

  useEffect(() => {
    return () => {
      for (const timerId of actionTimersRef.current) {
        window.clearTimeout(timerId);
      }
      actionTimersRef.current = [];
    };
  }, []);

  const hasTimestampTiles =
    tiles.some(tileUsesTimestamp) || headerItems.some(headerItemUsesTimestamp);
  useEffect(() => {
    if (!hasTimestampTiles) {
      return;
    }
    const intervalId = window.setInterval(() => {
      setActionTick((tick) => tick + 1);
    }, 30_000);
    return () => window.clearInterval(intervalId);
  }, [hasTimestampTiles]);

  // Close open modals if the underlying tile is deleted or no longer eligible
  useEffect(() => {
    if (activeDimmerModalTileId) {
      const target = tiles.find((tile) => tile.id === activeDimmerModalTileId);
      const entity = target?.entityId ? entitiesById.get(target.entityId) : undefined;
      const supportsExtendedLight =
        Boolean(target) &&
        (lightSupportsColorTemp(entity, target) || lightSupportsRgb(entity, target));
      const isCompactDimmer = Boolean(target && target.colSpan === 1 && target.rowSpan === 1);
      if (!target || target.type !== 'dimmer' || (!isCompactDimmer && !supportsExtendedLight)) {
        setActiveDimmerModalTileId(null);
      }
    }
    if (activeClimateModalTileId) {
      const target = tiles.find((tile) => tile.id === activeClimateModalTileId);
      if (!target || target.type !== 'climate') {
        setActiveClimateModalTileId(null);
      }
    }
    if (activePinModalTileId) {
      const target = tiles.find((tile) => tile.id === activePinModalTileId);
      if (!target || (target.type !== 'lock' && target.type !== 'cover')) {
        setActivePinModalTileId(null);
        setPendingPinCommand(null);
      }
    }
  }, [tiles, entitiesById, activeDimmerModalTileId, activeClimateModalTileId, activePinModalTileId]);

  const getTileSimState = useCallback(
    (tile: TileInstance, entity?: HaCatalogEntity): ResolvedTileSimState => {
      const key = getSimBindingKey(tile);
      const resolvedEntity =
        entity ?? (tile.entityId ? entitiesById.get(tile.entityId) : undefined);
      const baseline = resolveBaselineState(tile, resolvedEntity);
      const override = resolveActiveOverride(overrides[key], resolvedEntity);

      const isFaultInjected = allUnavailable || unavailableKeys.has(key);
      const unavailable = baseline.unavailable || isFaultInjected;

      const isOn = override?.isOn ?? baseline.isOn;
      const brightness = isOn ? (override?.brightness ?? baseline.brightness) : 0;
      const coverPosition = override?.coverPosition ?? baseline.coverPosition;
      const coverCommand =
        override?.coverCommand !== undefined ? override.coverCommand : baseline.coverCommand;
      const isActionFeedbackActive =
        !unavailable &&
        override?.actionFeedbackUntil !== undefined &&
        override.actionFeedbackUntil > Date.now();

      return {
        isOn,
        brightness,
        colorTempKelvin: override?.colorTempKelvin ?? baseline.colorTempKelvin,
        rgbColor: override?.rgbColor !== undefined ? override.rgbColor : baseline.rgbColor,
        coverPosition,
        coverCommand,
        sensorValue: unavailable ? '—' : baseline.sensorValue,
        hvacMode: override?.hvacMode ?? baseline.hvacMode,
        currentTemp: baseline.currentTemp,
        targetTemp: override?.targetTemp ?? baseline.targetTemp,
        fanPercentage: isOn ? (override?.fanPercentage ?? baseline.fanPercentage) : 0,
        fanOscillating: override?.fanOscillating ?? baseline.fanOscillating,
        fanPresetMode:
          override?.fanPresetMode !== undefined
            ? override.fanPresetMode
            : baseline.fanPresetMode,
        lockState: override?.lockState ?? baseline.lockState,
        mediaPlaying: override?.mediaPlaying ?? baseline.mediaPlaying,
        mediaVolume: override?.mediaVolume ?? baseline.mediaVolume,
        mediaMuted: override?.mediaMuted ?? baseline.mediaMuted,
        mediaTitle: baseline.mediaTitle,
        mediaArtist: baseline.mediaArtist,
        unavailable,
        isActionFeedbackActive,
        lastChangedMs: override?.lastChangedMs ?? baseline.lastChangedMs,
        lastUpdatedMs: override?.lastUpdatedMs ?? baseline.lastUpdatedMs,
        lastReportedMs: override?.lastReportedMs ?? baseline.lastReportedMs,
      };
    },
    [allUnavailable, entitiesById, overrides, unavailableKeys]
  );

  const toggleTile = useCallback(
    (tile: TileInstance, entity?: HaCatalogEntity) => {
      const state = getTileSimState(tile, entity);
      if (state.unavailable) {
        return;
      }

      const key = getSimBindingKey(tile);
      const resolvedEntity =
        entity ?? (tile.entityId ? entitiesById.get(tile.entityId) : undefined);
      const baseline = resolveBaselineState(tile, resolvedEntity);
      const now = Date.now();

      setOverrides((prev) => {
        const current = resolveActiveOverride(prev[key], resolvedEntity);
        const currentIsOn = current?.isOn ?? baseline.isOn;
        const nextIsOn = !currentIsOn;
        const rememberedBrightness =
          current?.lastNonZeroBrightness ?? baseline.lastNonZeroBrightness;

        if (tile.type === 'dimmer') {
          return {
            ...prev,
            [key]: {
              ...current,
              sourceEntity: resolvedEntity,
              isOn: nextIsOn,
              brightness: nextIsOn ? (rememberedBrightness > 0 ? rememberedBrightness : 75) : 0,
              lastNonZeroBrightness:
                current?.brightness && current.brightness > 0
                  ? current.brightness
                  : rememberedBrightness,
              lastChangedMs: now,
              lastUpdatedMs: now,
              lastReportedMs: now,
            },
          };
        }

        return {
          ...prev,
          [key]: {
            ...current,
            sourceEntity: resolvedEntity,
            isOn: nextIsOn,
            lastChangedMs: now,
            lastUpdatedMs: now,
            lastReportedMs: now,
          },
        };
      });
    },
    [entitiesById, getTileSimState]
  );

  const setBrightness = useCallback(
    (tile: TileInstance, entity: HaCatalogEntity | undefined, nextBrightness: number) => {
      const state = getTileSimState(tile, entity);
      if (state.unavailable) {
        return;
      }
      const key = getSimBindingKey(tile);
      const resolvedEntity =
        entity ?? (tile.entityId ? entitiesById.get(tile.entityId) : undefined);
      const clamped = clampPercent(nextBrightness);
      const now = Date.now();
      const onStateChanged = (clamped > 0) !== state.isOn;

      setOverrides((prev) => {
        const current = resolveActiveOverride(prev[key], resolvedEntity);
        return {
          ...prev,
          [key]: {
            ...current,
            sourceEntity: resolvedEntity,
            isOn: clamped > 0,
            brightness: clamped,
            lastNonZeroBrightness:
              clamped > 0
                ? clamped
                : (current?.lastNonZeroBrightness ??
                  (state.brightness > 0 ? state.brightness : 75)),
            ...(onStateChanged ? { lastChangedMs: now } : {}),
            lastUpdatedMs: now,
            lastReportedMs: now,
          },
        };
      });
    },
    [entitiesById, getTileSimState]
  );

  const setCoverPosition = useCallback(
    (tile: TileInstance, entity: HaCatalogEntity | undefined, nextPosition: number) => {
      const state = getTileSimState(tile, entity);
      if (state.unavailable) {
        return;
      }
      const key = getSimBindingKey(tile);
      const resolvedEntity =
        entity ?? (tile.entityId ? entitiesById.get(tile.entityId) : undefined);
      const clamped = clampPercent(nextPosition);
      const now = Date.now();
      const openStateChanged = (clamped > 0) !== (state.coverPosition > 0);

      setOverrides((prev) => {
        const current = resolveActiveOverride(prev[key], resolvedEntity);
        return {
          ...prev,
          [key]: {
            ...current,
            sourceEntity: resolvedEntity,
            coverPosition: clamped,
            coverCommand: null,
            ...(openStateChanged ? { lastChangedMs: now } : {}),
            lastUpdatedMs: now,
            lastReportedMs: now,
          },
        };
      });
    },
    [entitiesById, getTileSimState]
  );

  const runCoverCommand = useCallback(
    (tile: TileInstance, entity: HaCatalogEntity | undefined, command: CoverCommand) => {
      const state = getTileSimState(tile, entity);
      if (state.unavailable) {
        return;
      }
      const key = getSimBindingKey(tile);
      const resolvedEntity =
        entity ?? (tile.entityId ? entitiesById.get(tile.entityId) : undefined);
      const now = Date.now();

      setOverrides((prev) => {
        const current = resolveActiveOverride(prev[key], resolvedEntity);
        const nextPosition =
          command === 'open'
            ? 100
            : command === 'close'
              ? 0
              : (current?.coverPosition ?? state.coverPosition);
        return {
          ...prev,
          [key]: {
            ...current,
            sourceEntity: resolvedEntity,
            coverPosition: nextPosition,
            coverCommand: command,
            ...(command === 'open' || command === 'close' ? { lastChangedMs: now } : {}),
            lastUpdatedMs: now,
            lastReportedMs: now,
          },
        };
      });
    },
    [entitiesById, getTileSimState]
  );

  const runAction = useCallback(
    (tile: TileInstance, entity?: HaCatalogEntity) => {
      const state = getTileSimState(tile, entity);
      if (state.unavailable) {
        return;
      }
      const key = getSimBindingKey(tile);
      const resolvedEntity =
        entity ?? (tile.entityId ? entitiesById.get(tile.entityId) : undefined);
      const now = Date.now();
      const expiresAt = now + INTERACTION_TOKENS.actionFeedbackMs;

      setOverrides((prev) => {
        const current = resolveActiveOverride(prev[key], resolvedEntity);
        return {
          ...prev,
          [key]: {
            ...current,
            sourceEntity: resolvedEntity,
            actionFeedbackUntil: expiresAt,
            lastChangedMs: now,
            lastUpdatedMs: now,
            lastReportedMs: now,
          },
        };
      });

      const timerId = window.setTimeout(() => {
        setActionTick((tick) => tick + 1);
      }, INTERACTION_TOKENS.actionFeedbackMs + 20);
      actionTimersRef.current.push(timerId);
    },
    [entitiesById, getTileSimState]
  );

  const openDimmerModal = useCallback(
    (tile: TileInstance, entity?: HaCatalogEntity) => {
      const state = getTileSimState(tile, entity);
      if (state.unavailable) {
        return;
      }
      setActiveDimmerModalTileId(tile.id);
    },
    [getTileSimState]
  );

  const closeDimmerModal = useCallback(() => {
    setActiveDimmerModalTileId(null);
  }, []);

  const setColorTempKelvin = useCallback(
    (tile: TileInstance, entity: HaCatalogEntity | undefined, kelvin: number) => {
      const state = getTileSimState(tile, entity);
      if (state.unavailable) {
        return;
      }
      const key = getSimBindingKey(tile);
      const resolvedEntity =
        entity ?? (tile.entityId ? entitiesById.get(tile.entityId) : undefined);
      const minK = tile.options?.minKelvin ?? resolvedEntity?.attributes.minKelvin ?? 2000;
      const maxK = tile.options?.maxKelvin ?? resolvedEntity?.attributes.maxKelvin ?? 6500;
      const clampedK = Math.min(maxK, Math.max(minK, Math.round(kelvin)));
      const now = Date.now();
      setOverrides((prev) => {
        const current = resolveActiveOverride(prev[key], resolvedEntity);
        return {
          ...prev,
          [key]: {
            ...current,
            sourceEntity: resolvedEntity,
            isOn: true,
            colorTempKelvin: clampedK,
            lastUpdatedMs: now,
            lastReportedMs: now,
          },
        };
      });
    },
    [entitiesById, getTileSimState]
  );

  const setLightRgbColor = useCallback(
    (tile: TileInstance, entity: HaCatalogEntity | undefined, rgb: [number, number, number]) => {
      const state = getTileSimState(tile, entity);
      if (state.unavailable) {
        return;
      }
      const key = getSimBindingKey(tile);
      const resolvedEntity =
        entity ?? (tile.entityId ? entitiesById.get(tile.entityId) : undefined);
      const now = Date.now();
      setOverrides((prev) => {
        const current = resolveActiveOverride(prev[key], resolvedEntity);
        return {
          ...prev,
          [key]: {
            ...current,
            sourceEntity: resolvedEntity,
            isOn: true,
            rgbColor: rgb,
            lastUpdatedMs: now,
            lastReportedMs: now,
          },
        };
      });
    },
    [entitiesById, getTileSimState]
  );

  const setClimateTargetTemp = useCallback(
    (tile: TileInstance, entity: HaCatalogEntity | undefined, nextTemp: number) => {
      const state = getTileSimState(tile, entity);
      if (state.unavailable) {
        return;
      }
      const key = getSimBindingKey(tile);
      const resolvedEntity =
        entity ?? (tile.entityId ? entitiesById.get(tile.entityId) : undefined);
      const minT = tile.options?.minTemp ?? resolvedEntity?.attributes.minTemp ?? 16;
      const maxT = tile.options?.maxTemp ?? resolvedEntity?.attributes.maxTemp ?? 30;
      const step = tile.options?.tempStep ?? resolvedEntity?.attributes.tempStep ?? 0.5;
      const snapped =
        Math.round((Math.min(maxT, Math.max(minT, nextTemp)) - minT) / step) * step + minT;
      const finalTemp = Math.min(maxT, Math.max(minT, Number(snapped.toFixed(1))));
      const now = Date.now();
      setOverrides((prev) => {
        const current = resolveActiveOverride(prev[key], resolvedEntity);
        return {
          ...prev,
          [key]: {
            ...current,
            sourceEntity: resolvedEntity,
            targetTemp: finalTemp,
            lastUpdatedMs: now,
            lastReportedMs: now,
          },
        };
      });
    },
    [entitiesById, getTileSimState]
  );

  const stepClimateTargetTemp = useCallback(
    (tile: TileInstance, entity: HaCatalogEntity | undefined, delta: number) => {
      const state = getTileSimState(tile, entity);
      setClimateTargetTemp(tile, entity, state.targetTemp + delta);
    },
    [getTileSimState, setClimateTargetTemp]
  );

  const setClimateHvacMode = useCallback(
    (tile: TileInstance, entity: HaCatalogEntity | undefined, nextMode: string) => {
      const state = getTileSimState(tile, entity);
      if (state.unavailable) {
        return;
      }
      const key = getSimBindingKey(tile);
      const resolvedEntity =
        entity ?? (tile.entityId ? entitiesById.get(tile.entityId) : undefined);
      const now = Date.now();
      setOverrides((prev) => {
        const current = resolveActiveOverride(prev[key], resolvedEntity);
        return {
          ...prev,
          [key]: {
            ...current,
            sourceEntity: resolvedEntity,
            hvacMode: nextMode,
            lastChangedMs: now,
            lastUpdatedMs: now,
            lastReportedMs: now,
          },
        };
      });
    },
    [entitiesById, getTileSimState]
  );

  const openClimateModal = useCallback(
    (tile: TileInstance, entity?: HaCatalogEntity) => {
      const state = getTileSimState(tile, entity);
      if (state.unavailable) {
        return;
      }
      setActiveClimateModalTileId(tile.id);
    },
    [getTileSimState]
  );

  const closeClimateModal = useCallback(() => {
    setActiveClimateModalTileId(null);
  }, []);

  const toggleFan = useCallback(
    (tile: TileInstance, entity?: HaCatalogEntity) => {
      const state = getTileSimState(tile, entity);
      if (state.unavailable) {
        return;
      }
      const key = getSimBindingKey(tile);
      const resolvedEntity =
        entity ?? (tile.entityId ? entitiesById.get(tile.entityId) : undefined);
      const now = Date.now();
      setOverrides((prev) => {
        const current = resolveActiveOverride(prev[key], resolvedEntity);
        const nextIsOn = !state.isOn;
        const remembered = current?.lastNonZeroFanPercentage ?? (state.fanPercentage > 0 ? state.fanPercentage : 66);
        return {
          ...prev,
          [key]: {
            ...current,
            sourceEntity: resolvedEntity,
            isOn: nextIsOn,
            fanPercentage: nextIsOn ? remembered : 0,
            lastNonZeroFanPercentage: state.fanPercentage > 0 ? state.fanPercentage : remembered,
            lastChangedMs: now,
            lastUpdatedMs: now,
            lastReportedMs: now,
          },
        };
      });
    },
    [entitiesById, getTileSimState]
  );

  const setFanPercentage = useCallback(
    (tile: TileInstance, entity: HaCatalogEntity | undefined, nextPct: number) => {
      const state = getTileSimState(tile, entity);
      if (state.unavailable) {
        return;
      }
      const key = getSimBindingKey(tile);
      const resolvedEntity =
        entity ?? (tile.entityId ? entitiesById.get(tile.entityId) : undefined);
      const clamped = clampPercent(nextPct);
      const now = Date.now();
      setOverrides((prev) => {
        const current = resolveActiveOverride(prev[key], resolvedEntity);
        return {
          ...prev,
          [key]: {
            ...current,
            sourceEntity: resolvedEntity,
            isOn: clamped > 0,
            fanPercentage: clamped,
            lastNonZeroFanPercentage: clamped > 0 ? clamped : (current?.lastNonZeroFanPercentage ?? 66),
            lastUpdatedMs: now,
            lastReportedMs: now,
          },
        };
      });
    },
    [entitiesById, getTileSimState]
  );

  const toggleFanOscillate = useCallback(
    (tile: TileInstance, entity?: HaCatalogEntity) => {
      const state = getTileSimState(tile, entity);
      if (state.unavailable) {
        return;
      }
      const key = getSimBindingKey(tile);
      const resolvedEntity =
        entity ?? (tile.entityId ? entitiesById.get(tile.entityId) : undefined);
      const now = Date.now();
      setOverrides((prev) => {
        const current = resolveActiveOverride(prev[key], resolvedEntity);
        return {
          ...prev,
          [key]: {
            ...current,
            sourceEntity: resolvedEntity,
            fanOscillating: !state.fanOscillating,
            lastUpdatedMs: now,
            lastReportedMs: now,
          },
        };
      });
    },
    [entitiesById, getTileSimState]
  );

  const cycleFanPreset = useCallback(
    (tile: TileInstance, entity?: HaCatalogEntity) => {
      const state = getTileSimState(tile, entity);
      if (state.unavailable) {
        return;
      }
      const resolvedEntity =
        entity ?? (tile.entityId ? entitiesById.get(tile.entityId) : undefined);
      const presets = tile.options?.presetModes ?? resolvedEntity?.attributes.presetModes ?? [];
      if (presets.length === 0) {
        return;
      }
      const currentIdx = state.fanPresetMode ? presets.indexOf(state.fanPresetMode) : -1;
      const nextPreset = presets[(currentIdx + 1) % presets.length];
      const key = getSimBindingKey(tile);
      const now = Date.now();
      setOverrides((prev) => {
        const current = resolveActiveOverride(prev[key], resolvedEntity);
        return {
          ...prev,
          [key]: {
            ...current,
            sourceEntity: resolvedEntity,
            isOn: true,
            fanPresetMode: nextPreset,
            lastUpdatedMs: now,
            lastReportedMs: now,
          },
        };
      });
    },
    [entitiesById, getTileSimState]
  );

  const toggleLock = useCallback(
    (tile: TileInstance, entity?: HaCatalogEntity) => {
      const state = getTileSimState(tile, entity);
      if (state.unavailable) {
        return;
      }
      const key = getSimBindingKey(tile);
      const resolvedEntity =
        entity ?? (tile.entityId ? entitiesById.get(tile.entityId) : undefined);
      const nextLockState = state.lockState === 'locked' ? 'unlocked' : 'locked';
      const now = Date.now();
      setOverrides((prev) => {
        const current = resolveActiveOverride(prev[key], resolvedEntity);
        return {
          ...prev,
          [key]: {
            ...current,
            sourceEntity: resolvedEntity,
            lockState: nextLockState,
            lastChangedMs: now,
            lastUpdatedMs: now,
            lastReportedMs: now,
          },
        };
      });
    },
    [entitiesById, getTileSimState]
  );

  const openPinModal = useCallback(
    (tile: TileInstance, entity: HaCatalogEntity | undefined, command: CoverCommand | 'toggle_lock') => {
      const state = getTileSimState(tile, entity);
      if (state.unavailable) {
        return;
      }
      setActivePinModalTileId(tile.id);
      setPendingPinCommand(command);
    },
    [getTileSimState]
  );

  const closePinModal = useCallback(() => {
    setActivePinModalTileId(null);
    setPendingPinCommand(null);
  }, []);

  const toggleMediaPlayPause = useCallback(
    (tile: TileInstance, entity?: HaCatalogEntity) => {
      const state = getTileSimState(tile, entity);
      if (state.unavailable) {
        return;
      }
      const key = getSimBindingKey(tile);
      const resolvedEntity =
        entity ?? (tile.entityId ? entitiesById.get(tile.entityId) : undefined);
      const now = Date.now();
      setOverrides((prev) => {
        const current = resolveActiveOverride(prev[key], resolvedEntity);
        return {
          ...prev,
          [key]: {
            ...current,
            sourceEntity: resolvedEntity,
            mediaPlaying: !state.mediaPlaying,
            lastChangedMs: now,
            lastUpdatedMs: now,
            lastReportedMs: now,
          },
        };
      });
    },
    [entitiesById, getTileSimState]
  );

  const setMediaVolume = useCallback(
    (tile: TileInstance, entity: HaCatalogEntity | undefined, nextVol: number) => {
      const state = getTileSimState(tile, entity);
      if (state.unavailable) {
        return;
      }
      const key = getSimBindingKey(tile);
      const resolvedEntity =
        entity ?? (tile.entityId ? entitiesById.get(tile.entityId) : undefined);
      const clamped = clampPercent(nextVol);
      const now = Date.now();
      setOverrides((prev) => {
        const current = resolveActiveOverride(prev[key], resolvedEntity);
        return {
          ...prev,
          [key]: {
            ...current,
            sourceEntity: resolvedEntity,
            mediaVolume: clamped,
            mediaMuted: clamped === 0,
            lastUpdatedMs: now,
            lastReportedMs: now,
          },
        };
      });
    },
    [entitiesById, getTileSimState]
  );

  const toggleMediaMute = useCallback(
    (tile: TileInstance, entity?: HaCatalogEntity) => {
      const state = getTileSimState(tile, entity);
      if (state.unavailable) {
        return;
      }
      const key = getSimBindingKey(tile);
      const resolvedEntity =
        entity ?? (tile.entityId ? entitiesById.get(tile.entityId) : undefined);
      const now = Date.now();
      setOverrides((prev) => {
        const current = resolveActiveOverride(prev[key], resolvedEntity);
        return {
          ...prev,
          [key]: {
            ...current,
            sourceEntity: resolvedEntity,
            mediaMuted: !state.mediaMuted,
            lastUpdatedMs: now,
            lastReportedMs: now,
          },
        };
      });
    },
    [entitiesById, getTileSimState]
  );

  const setUnavailableFault = useCallback((selection: string) => {
    if (selection === 'none') {
      setAllUnavailable(false);
      setUnavailableKeys(new Set());
      return;
    }
    if (selection === 'all') {
      setAllUnavailable(true);
      setUnavailableKeys(new Set());
      setActiveDimmerModalTileId(null);
      setActiveClimateModalTileId(null);
      setActivePinModalTileId(null);
      setPendingPinCommand(null);
      return;
    }
    setAllUnavailable(false);
    setUnavailableKeys(new Set([selection]));
    setActiveDimmerModalTileId(null);
    setActiveClimateModalTileId(null);
    setActivePinModalTileId(null);
    setPendingPinCommand(null);
  }, []);

  const faultSelectionValue = allUnavailable
    ? 'all'
    : unavailableKeys.size === 1
      ? Array.from(unavailableKeys)[0]
      : 'none';

  const getHeaderEntitySimState = useCallback(
    (item: HeaderEntityItem, entity?: HaCatalogEntity): ResolvedTileSimState => {
      const key = getSimHeaderBindingKey(item);
      const resolvedEntity =
        entity ?? (item.entityId ? entitiesById.get(item.entityId) : undefined);
      const baseline = resolveBaselineForEntity(item.entityId, resolvedEntity, {
        deviceClass: item.deviceClass,
        decimals: item.decimals,
      });
      const override = overrides[key];

      const isFaultInjected = allUnavailable || unavailableKeys.has(key);
      const unavailable = baseline.unavailable || isFaultInjected;

      const isOn = override?.isOn ?? baseline.isOn;
      const brightness = isOn ? (override?.brightness ?? baseline.brightness) : 0;
      const coverPosition = override?.coverPosition ?? baseline.coverPosition;
      const coverCommand =
        override?.coverCommand !== undefined ? override.coverCommand : baseline.coverCommand;
      const isActionFeedbackActive =
        !unavailable &&
        override?.actionFeedbackUntil !== undefined &&
        override.actionFeedbackUntil > Date.now();

      return {
        isOn,
        brightness,
        colorTempKelvin: override?.colorTempKelvin ?? baseline.colorTempKelvin,
        rgbColor: override?.rgbColor !== undefined ? override.rgbColor : baseline.rgbColor,
        coverPosition,
        coverCommand,
        sensorValue: unavailable ? '—' : baseline.sensorValue,
        hvacMode: override?.hvacMode ?? baseline.hvacMode,
        currentTemp: baseline.currentTemp,
        targetTemp: override?.targetTemp ?? baseline.targetTemp,
        fanPercentage: isOn ? (override?.fanPercentage ?? baseline.fanPercentage) : 0,
        fanOscillating: override?.fanOscillating ?? baseline.fanOscillating,
        fanPresetMode:
          override?.fanPresetMode !== undefined
            ? override.fanPresetMode
            : baseline.fanPresetMode,
        lockState: override?.lockState ?? baseline.lockState,
        mediaPlaying: override?.mediaPlaying ?? baseline.mediaPlaying,
        mediaVolume: override?.mediaVolume ?? baseline.mediaVolume,
        mediaMuted: override?.mediaMuted ?? baseline.mediaMuted,
        mediaTitle: baseline.mediaTitle,
        mediaArtist: baseline.mediaArtist,
        unavailable,
        isActionFeedbackActive,
        lastChangedMs: override?.lastChangedMs ?? baseline.lastChangedMs,
        lastUpdatedMs: override?.lastUpdatedMs ?? baseline.lastUpdatedMs,
        lastReportedMs: override?.lastReportedMs ?? baseline.lastReportedMs,
      };
    },
    [allUnavailable, entitiesById, overrides, unavailableKeys]
  );

  const toggleHeaderEntity = useCallback(
    (item: HeaderEntityItem, entity?: HaCatalogEntity) => {
      const state = getHeaderEntitySimState(item, entity);
      if (state.unavailable) {
        return;
      }

      const key = getSimHeaderBindingKey(item);
      const resolvedEntity =
        entity ?? (item.entityId ? entitiesById.get(item.entityId) : undefined);
      const baseline = resolveBaselineForEntity(item.entityId, resolvedEntity, {
        deviceClass: item.deviceClass,
        decimals: item.decimals,
      });
      const now = Date.now();
      const domain = item.entityId?.trim().split('.')[0]?.toLowerCase() ?? '';

      setOverrides((prev) => {
        const current = prev[key];
        if (domain === 'cover') {
          const currentPos = current?.coverPosition ?? baseline.coverPosition;
          const nextPos = currentPos > 0 ? 0 : 100;
          return {
            ...prev,
            [key]: {
              ...current,
              coverPosition: nextPos,
              coverCommand: nextPos === 100 ? 'open' : 'close',
              lastChangedMs: now,
              lastUpdatedMs: now,
              lastReportedMs: now,
            },
          };
        }

        const currentIsOn = current?.isOn ?? baseline.isOn;
        const nextIsOn = !currentIsOn;
        const rememberedBrightness =
          current?.lastNonZeroBrightness ?? baseline.lastNonZeroBrightness;

        if (domain === 'light') {
          return {
            ...prev,
            [key]: {
              ...current,
              isOn: nextIsOn,
              brightness: nextIsOn ? (rememberedBrightness > 0 ? rememberedBrightness : 75) : 0,
              lastNonZeroBrightness:
                current?.brightness && current.brightness > 0
                  ? current.brightness
                  : rememberedBrightness,
              lastChangedMs: now,
              lastUpdatedMs: now,
              lastReportedMs: now,
            },
          };
        }

        return {
          ...prev,
          [key]: {
            ...current,
            isOn: nextIsOn,
            lastChangedMs: now,
            lastUpdatedMs: now,
            lastReportedMs: now,
          },
        };
      });
    },
    [entitiesById, getHeaderEntitySimState]
  );

  const triggerHeaderEntity = useCallback(
    (item: HeaderEntityItem, entity?: HaCatalogEntity) => {
      const state = getHeaderEntitySimState(item, entity);
      if (state.unavailable) {
        return;
      }
      const key = getSimHeaderBindingKey(item);
      const now = Date.now();
      const expiresAt = now + INTERACTION_TOKENS.actionFeedbackMs;

      setOverrides((prev) => ({
        ...prev,
        [key]: {
          ...prev[key],
          actionFeedbackUntil: expiresAt,
          lastChangedMs: now,
          lastUpdatedMs: now,
          lastReportedMs: now,
        },
      }));

      const timerId = window.setTimeout(() => {
        setActionTick((tick) => tick + 1);
      }, INTERACTION_TOKENS.actionFeedbackMs + 20);
      actionTimersRef.current.push(timerId);
    },
    [getHeaderEntitySimState]
  );

  const sleepPanel = useCallback(() => {
    setActiveDimmerModalTileId(null);
    setActiveClimateModalTileId(null);
    setActivePinModalTileId(null);
    setPendingPinCommand(null);
    setIsSleeping(true);
  }, []);

  const wakePanel = useCallback(() => {
    setIsSleeping(false);
  }, []);

  const resetSimulation = useCallback(() => {
    setOverrides({});
    setUnavailableKeys(new Set());
    setAllUnavailable(false);
    setActiveDimmerModalTileId(null);
    setActiveClimateModalTileId(null);
    setActivePinModalTileId(null);
    setPendingPinCommand(null);
    setIsSleeping(false);
    setSimWifiPreset('strong');
  }, []);

  return {
    getTileSimState,
    getHeaderEntitySimState,
    toggleTile,
    toggleHeaderEntity,
    triggerHeaderEntity,
    setBrightness,
    setColorTempKelvin,
    setLightRgbColor,
    setCoverPosition,
    runCoverCommand,
    runAction,
    setClimateTargetTemp,
    stepClimateTargetTemp,
    setClimateHvacMode,
    toggleFan,
    setFanPercentage,
    toggleFanOscillate,
    cycleFanPreset,
    toggleLock,
    toggleMediaPlayPause,
    setMediaVolume,
    toggleMediaMute,
    activeDimmerModalTileId,
    openDimmerModal,
    closeDimmerModal,
    activeClimateModalTileId,
    openClimateModal,
    closeClimateModal,
    activePinModalTileId,
    pendingPinCommand,
    openPinModal,
    closePinModal,
    isSleeping,
    sleepPanel,
    wakePanel,
    simWifiPreset,
    setSimWifiPreset,
    faultSelectionValue,
    setUnavailableFault,
    resetSimulation,
  };
}
