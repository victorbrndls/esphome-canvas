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

export type CanvasMode = 'edit' | 'simulate';
export type CoverCommand = 'open' | 'stop' | 'close';
export type SimWifiPreset = 'strong' | 'weak' | 'offline';
export type HeaderEntityItem = Extract<HeaderItem, { type: 'entity' }>;

export interface ResolvedTileSimState {
  isOn: boolean;
  brightness: number;
  coverPosition: number;
  coverCommand: CoverCommand | null;
  sensorValue: string;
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
  coverPosition?: number;
  coverCommand?: CoverCommand | null;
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
    coverPosition: baseCoverPosition,
    coverCommand: null,
    sensorValue,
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

  // Close the dimmer modal if the underlying tile is deleted or resized out of 1x1
  useEffect(() => {
    if (!activeDimmerModalTileId) {
      return;
    }
    const target = tiles.find((tile) => tile.id === activeDimmerModalTileId);
    if (!target || target.type !== 'dimmer' || target.colSpan !== 1 || target.rowSpan !== 1) {
      setActiveDimmerModalTileId(null);
    }
  }, [tiles, activeDimmerModalTileId]);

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
        coverPosition,
        coverCommand,
        sensorValue: unavailable ? '—' : baseline.sensorValue,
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
      return;
    }
    setAllUnavailable(false);
    setUnavailableKeys(new Set([selection]));
    setActiveDimmerModalTileId(null);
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
        coverPosition,
        coverCommand,
        sensorValue: unavailable ? '—' : baseline.sensorValue,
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
    setCoverPosition,
    runCoverCommand,
    runAction,
    activeDimmerModalTileId,
    openDimmerModal,
    closeDimmerModal,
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
