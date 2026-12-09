import {
  DragEvent,
  KeyboardEvent,
  PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  mdiCheckCircleOutline,
  mdiChevronDown,
  mdiChevronRight,
  mdiClose,
  mdiDatabaseOutline,
  mdiLinkOff,
  mdiLinkVariant,
  mdiMagnify,
  mdiPencilOutline,
  mdiPlus,
  mdiRefresh,
  mdiViewGridOutline,
} from '@mdi/js';
import { resolveMdiPath } from '../../data/mdiIcons';
import {
  DOMAIN_DISPLAY_LABELS,
  HA_ENTITY_DOMAINS,
  HaArea,
  HaCatalogEntity,
  HaEntityDomain,
} from '../../data/mockEntities';
import { HaCatalogState } from '../../hooks/useHaCatalog';
import { formatHaHostDisplay } from '../../storage/haCredentialsStorage';
import { formatSensorDisplayValue } from '../../utils/haEntityHelpers';
import { resolveEntityTileBlueprint } from '../../utils/tileCatalog';
import { HaConnectionErrorCard } from '../HaConnectionErrorCard';
import { HaConnectionModal } from '../HaConnectionModal';
import { HaConnectionMethod } from '../HaConnectionPicker';
import { MdiIcon } from '../MdiIcon';
import { CanvasDragItem, CatalogWidgetType, DRAG_MIME_TYPE } from './dragTypes';

export const LEFT_SIDEBAR_WIDTH_STORAGE_KEY = 'esphome-canvas:left-sidebar-width:v1';
export const DEFAULT_LEFT_SIDEBAR_WIDTH = 320;
export const MIN_LEFT_SIDEBAR_WIDTH = 240;
export const MAX_LEFT_SIDEBAR_WIDTH = 600;

function clampSidebarWidth(width: number): number {
  return Math.min(MAX_LEFT_SIDEBAR_WIDTH, Math.max(MIN_LEFT_SIDEBAR_WIDTH, Math.round(width)));
}

function readInitialSidebarWidth(): number {
  try {
    const raw = localStorage.getItem(LEFT_SIDEBAR_WIDTH_STORAGE_KEY);
    if (!raw) {
      return DEFAULT_LEFT_SIDEBAR_WIDTH;
    }
    const parsed = Number.parseFloat(raw);
    return Number.isFinite(parsed) ? clampSidebarWidth(parsed) : DEFAULT_LEFT_SIDEBAR_WIDTH;
  } catch {
    return DEFAULT_LEFT_SIDEBAR_WIDTH;
  }
}

interface CatalogSidebarProps {
  haCatalog: HaCatalogState;
  onStartDrag: (item: CanvasDragItem) => void;
  onEndDrag: () => void;
  onQuickAddEntity: (entity: HaCatalogEntity) => void;
  onQuickAddWidget?: (widgetType: CatalogWidgetType) => void;
}

type DomainFilter = 'all' | HaEntityDomain;

function formatEntityStatePreview(entity: HaCatalogEntity): string {
  if (entity.domain === 'light' && typeof entity.attributes.brightnessPercent === 'number') {
    return `${entity.state} · ${entity.attributes.brightnessPercent}%`;
  }
  if (entity.domain === 'cover') {
    return entity.attributes.supportsPosition && typeof entity.attributes.currentPosition === 'number'
      ? `${entity.state} · ${entity.attributes.currentPosition}%`
      : entity.state;
  }
  if (entity.domain === 'binary_sensor') {
    const formatted = formatSensorDisplayValue(entity.state, {
      entityId: entity.entityId,
      deviceClass: entity.attributes.deviceClass,
    });
    return formatted === '—' ? entity.state : formatted;
  }
  if (entity.domain === 'sensor') {
    const formatted = formatSensorDisplayValue(entity.state, {
      entityId: entity.entityId,
      deviceClass: entity.attributes.deviceClass,
    });
    const displayValue = formatted === '—' ? entity.state : formatted;
    return entity.attributes.unitOfMeasurement
      ? `${displayValue} ${entity.attributes.unitOfMeasurement}`
      : displayValue;
  }
  return entity.state;
}

const UNASSIGNED_ROOM_KEY = '__unassigned__';

interface RoomSection {
  key: string;
  name: string;
  icon?: string;
  entities: HaCatalogEntity[];
}

export function CatalogSidebar({
  haCatalog,
  onStartDrag,
  onEndDrag,
  onQuickAddEntity,
  onQuickAddWidget,
}: CatalogSidebarProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedRoom, setSelectedRoom] = useState<string>('all');
  const [selectedDomain, setSelectedDomain] = useState<DomainFilter>('all');
  const [hideDiagnostic, setHideDiagnostic] = useState(true);
  const [collapsedRooms, setCollapsedRooms] = useState<ReadonlySet<string>>(() => new Set());
  const [isConnectionModalOpen, setIsConnectionModalOpen] = useState(false);
  const [connectionModalMethod, setConnectionModalMethod] = useState<
    HaConnectionMethod | undefined
  >(undefined);
  const [sidebarWidth, setSidebarWidth] = useState<number>(readInitialSidebarWidth);
  const [isResizing, setIsResizing] = useState(false);
  const resizeStartRef = useRef<{ startX: number; startWidth: number } | null>(null);

  const updateSidebarWidth = useCallback((nextWidth: number) => {
    const clamped = clampSidebarWidth(nextWidth);
    setSidebarWidth(clamped);
    try {
      localStorage.setItem(LEFT_SIDEBAR_WIDTH_STORAGE_KEY, String(clamped));
    } catch {
      // Ignore storage write errors in restricted browser contexts
    }
  }, []);

  useEffect(() => {
    if (!isResizing) {
      return;
    }

    const previousCursor = document.body.style.cursor;
    const previousUserSelect = document.body.style.userSelect;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    const handlePointerMove = (event: globalThis.PointerEvent) => {
      if (!resizeStartRef.current) {
        return;
      }
      const deltaX = event.clientX - resizeStartRef.current.startX;
      updateSidebarWidth(resizeStartRef.current.startWidth + deltaX);
    };

    const handlePointerEnd = () => {
      resizeStartRef.current = null;
      setIsResizing(false);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerEnd);
    window.addEventListener('pointercancel', handlePointerEnd);

    return () => {
      document.body.style.cursor = previousCursor;
      document.body.style.userSelect = previousUserSelect;
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerEnd);
      window.removeEventListener('pointercancel', handlePointerEnd);
    };
  }, [isResizing, updateSidebarWidth]);

  const handleResizePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) {
      return;
    }
    event.preventDefault();
    resizeStartRef.current = { startX: event.clientX, startWidth: sidebarWidth };
    setIsResizing(true);
  };

  const handleResizeKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 32 : 16;
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      updateSidebarWidth(sidebarWidth - step);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      updateSidebarWidth(sidebarWidth + step);
    } else if (event.key === 'Home') {
      event.preventDefault();
      updateSidebarWidth(MIN_LEFT_SIDEBAR_WIDTH);
    } else if (event.key === 'End') {
      event.preventDefault();
      updateSidebarWidth(MAX_LEFT_SIDEBAR_WIDTH);
    }
  };

  const isConnecting = haCatalog.status === 'connecting';
  const isLive = haCatalog.mode === 'live';
  const isSnapshot = haCatalog.mode === 'snapshot';
  const hasCustomCatalog = isLive || isSnapshot;

  const openConnectionModal = (method?: HaConnectionMethod) => {
    setConnectionModalMethod(method);
    setIsConnectionModalOpen(true);
  };

  const handleDisconnect = () => {
    setIsConnectionModalOpen(false);
    haCatalog.disconnect();
  };

  const diagnosticCount = useMemo(
    () => haCatalog.entities.filter((entity) => entity.attributes.isDiagnostic).length,
    [haCatalog.entities]
  );

  const visiblePool = useMemo(
    () =>
      hideDiagnostic
        ? haCatalog.entities.filter((entity) => !entity.attributes.isDiagnostic)
        : haCatalog.entities,
    [haCatalog.entities, hideDiagnostic]
  );

  const catalogAreas = useMemo<HaArea[]>(() => {
    const byId = new Map<string, HaArea>(haCatalog.areas.map((area) => [area.areaId, area]));
    for (const entity of haCatalog.entities) {
      if (entity.areaId && entity.areaName && !byId.has(entity.areaId)) {
        byId.set(entity.areaId, {
          areaId: entity.areaId,
          name: entity.areaName,
        });
      }
    }
    return Array.from(byId.values()).sort(
      (a, b) =>
        a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) ||
        a.areaId.localeCompare(b.areaId)
    );
  }, [haCatalog.areas, haCatalog.entities]);

  const hasAreas = catalogAreas.length > 0;

  useEffect(() => {
    if (selectedRoom === 'all') {
      return;
    }
    if (!hasAreas) {
      setSelectedRoom('all');
      return;
    }
    if (
      selectedRoom !== UNASSIGNED_ROOM_KEY &&
      !catalogAreas.some((area) => area.areaId === selectedRoom)
    ) {
      setSelectedRoom('all');
    }
  }, [catalogAreas, hasAreas, selectedRoom]);

  const { roomCounts, unassignedCount } = useMemo(() => {
    const counts = new Map<string, number>();
    let unassigned = 0;
    for (const entity of visiblePool) {
      if (entity.areaId) {
        counts.set(entity.areaId, (counts.get(entity.areaId) ?? 0) + 1);
      } else {
        unassigned += 1;
      }
    }
    return { roomCounts: counts, unassignedCount: unassigned };
  }, [visiblePool]);

  const roomFilteredPool = useMemo(() => {
    if (!hasAreas || selectedRoom === 'all') {
      return visiblePool;
    }
    if (selectedRoom === UNASSIGNED_ROOM_KEY) {
      return visiblePool.filter((entity) => !entity.areaId);
    }
    return visiblePool.filter((entity) => entity.areaId === selectedRoom);
  }, [hasAreas, selectedRoom, visiblePool]);

  const domainCounts = useMemo(() => {
    const counts = new Map<HaEntityDomain, number>();
    for (const domain of HA_ENTITY_DOMAINS) {
      counts.set(domain, 0);
    }
    for (const entity of roomFilteredPool) {
      counts.set(entity.domain, (counts.get(entity.domain) ?? 0) + 1);
    }
    return counts;
  }, [roomFilteredPool]);

  const filteredEntities = useMemo(() => {
    const needle = searchQuery.trim().toLowerCase();
    return roomFilteredPool.filter((entity) => {
      if (selectedDomain !== 'all' && entity.domain !== selectedDomain) {
        return false;
      }
      if (!needle) {
        return true;
      }
      return (
        entity.friendlyName.toLowerCase().includes(needle) ||
        entity.entityId.toLowerCase().includes(needle) ||
        (entity.areaName?.toLowerCase().includes(needle) ?? false)
      );
    });
  }, [roomFilteredPool, searchQuery, selectedDomain]);

  const roomSections = useMemo<RoomSection[]>(() => {
    if (!hasAreas || filteredEntities.length === 0) {
      return [];
    }
    const grouped = new Map<string, HaCatalogEntity[]>();
    const unassigned: HaCatalogEntity[] = [];

    for (const entity of filteredEntities) {
      if (entity.areaId) {
        const list = grouped.get(entity.areaId);
        if (list) {
          list.push(entity);
        } else {
          grouped.set(entity.areaId, [entity]);
        }
      } else {
        unassigned.push(entity);
      }
    }

    const sections: RoomSection[] = [];
    for (const area of catalogAreas) {
      const entities = grouped.get(area.areaId);
      if (entities && entities.length > 0) {
        sections.push({
          key: area.areaId,
          name: area.name,
          icon: area.icon,
          entities,
        });
      }
    }

    if (unassigned.length > 0) {
      sections.push({
        key: UNASSIGNED_ROOM_KEY,
        name: 'Unassigned',
        entities: unassigned,
      });
    }

    return sections;
  }, [catalogAreas, filteredEntities, hasAreas]);

  const isSearching = searchQuery.trim().length > 0;
  const visibleSectionKeys = useMemo(
    () => roomSections.map((section) => section.key),
    [roomSections]
  );
  const allVisibleCollapsed =
    visibleSectionKeys.length > 0 &&
    visibleSectionKeys.every((key) => collapsedRooms.has(key));

  const toggleRoomCollapse = (roomKey: string) => {
    setCollapsedRooms((prev) => {
      const next = new Set(prev);
      if (next.has(roomKey)) {
        next.delete(roomKey);
      } else {
        next.add(roomKey);
      }
      return next;
    });
  };

  const toggleCollapseAllRooms = () => {
    setCollapsedRooms((prev) => {
      const next = new Set(prev);
      if (allVisibleCollapsed) {
        for (const key of visibleSectionKeys) {
          next.delete(key);
        }
      } else {
        for (const key of visibleSectionKeys) {
          next.add(key);
        }
      }
      return next;
    });
  };

  const handleDragStart = (event: DragEvent, item: CanvasDragItem) => {
    const payload = JSON.stringify(item);
    event.dataTransfer.setData(DRAG_MIME_TYPE, payload);
    event.dataTransfer.setData('text/plain', payload);
    event.dataTransfer.effectAllowed = 'copyMove';
    onStartDrag(item);
  };

  const renderEntityCard = (entity: HaCatalogEntity) => {
    const blueprint = resolveEntityTileBlueprint(entity);
    const dragItem: CanvasDragItem = {
      kind: 'catalog-entity',
      entityId: entity.entityId,
    };

    return (
      <div
        key={entity.entityId}
        draggable
        onDragStart={(event) => handleDragStart(event, dragItem)}
        onDragEnd={onEndDrag}
        className="group flex cursor-grab select-none items-center justify-between gap-2 rounded-[16px] border border-white/[0.08] bg-[#181b22] px-3 py-2.5 transition hover:border-white/[0.18] hover:bg-[#1e222b] active:cursor-grabbing"
      >
        <div className="flex min-w-0 items-start gap-2.5">
          <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/[0.08] bg-[#0e1015] text-[#f2f3f5]/80 transition group-hover:border-[#7c74ff]/45 group-hover:text-white">
            <MdiIcon path={resolveMdiPath(entity.icon)} size={17} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-xs font-medium text-[#f2f3f5]">
                {entity.friendlyName}
              </span>
              <span className="stitch-mono shrink-0 rounded-full border border-white/[0.1] bg-white/[0.04] px-2 py-0.5 text-[9px] uppercase tracking-[0.08em] text-[#f2f3f5]/72">
                {blueprint.badgeLabel}
              </span>
            </div>
            <div className="stitch-mono mt-0.5 truncate text-[10px] text-[#f2f3f5]/45">
              {entity.entityId}
            </div>
            <div className="mt-1 truncate text-[10px] text-[#f2f3f5]/52">
              State:{' '}
              <span className="text-[#f2f3f5]/78">{formatEntityStatePreview(entity)}</span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onQuickAddEntity(entity)}
          title={`Add ${entity.friendlyName} to canvas`}
          aria-label={`Add ${entity.friendlyName} to canvas`}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-white/[0.1] bg-[#0e1015] text-[#f2f3f5]/70 transition hover:border-[#f2f3f5] hover:bg-[#f2f3f5] hover:text-[#07060c]"
        >
          <MdiIcon path={mdiPlus} size={15} />
        </button>
      </div>
    );
  };

  return (
    <aside
      style={{ width: sidebarWidth }}
      className="relative flex shrink-0 flex-col rounded-[22px] border border-white/[0.09] bg-[#12141a]"
    >
      {/* Entities Section */}
      <div className="flex min-h-0 flex-1 flex-col p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="stitch-mono text-[11px] font-normal uppercase tracking-[0.14em] text-[#f2f3f5]/76">
            Entities
          </h2>
          {isLive ? (
            <span className="stitch-mono inline-flex shrink-0 items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-400/10 px-2.5 py-0.5 text-[10px] font-medium text-emerald-300">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              Live HA ({haCatalog.entities.length})
            </span>
          ) : isSnapshot ? (
            <span className="stitch-mono inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#7c74ff]/40 bg-[#7c74ff]/12 px-2.5 py-0.5 text-[10px] font-medium text-[#dbd8ff]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#7c74ff]" />
              HA Snapshot ({haCatalog.entities.length})
            </span>
          ) : (
            <span className="stitch-mono shrink-0 rounded-full border border-white/[0.1] bg-[#191c24] px-2.5 py-0.5 text-[10px] text-[#f2f3f5]/70">
              Mock HA Catalog
            </span>
          )}
        </div>

        {/* Home Assistant Connection Status Bar */}
        <div className="mt-3 space-y-2">
          {isLive && haCatalog.haUrl ? (
            <div className="flex items-center justify-between gap-2 rounded-2xl border border-emerald-400/25 bg-emerald-400/[0.07] px-3 py-2 text-[11px] text-emerald-100">
              <div className="flex min-w-0 items-center gap-1.5">
                {haCatalog.isReconnecting ? (
                  <MdiIcon
                    path={mdiRefresh}
                    size={14}
                    className="shrink-0 animate-spin text-amber-300"
                  />
                ) : (
                  <MdiIcon
                    path={mdiCheckCircleOutline}
                    size={14}
                    className="shrink-0 text-emerald-400"
                  />
                )}
                <span className="stitch-mono truncate text-[10px]" title={haCatalog.haUrl}>
                  {haCatalog.isReconnecting
                    ? 'Reconnecting...'
                    : formatHaHostDisplay(haCatalog.haUrl)}
                </span>
              </div>

              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  disabled={isConnecting}
                  onClick={() => void haCatalog.refresh()}
                  title="Refresh live Home Assistant entities"
                  aria-label="Refresh Home Assistant entities"
                  className="rounded-full border border-emerald-400/30 bg-[#0b0c10]/70 p-1 text-emerald-200 transition hover:bg-[#191c24] disabled:opacity-50"
                >
                  <MdiIcon
                    path={mdiRefresh}
                    size={13}
                    className={isConnecting ? 'animate-spin' : undefined}
                  />
                </button>
                <button
                  type="button"
                  onClick={() => openConnectionModal('live')}
                  title="Edit Home Assistant connection"
                  aria-label="Edit Home Assistant credentials"
                  className="rounded-full border border-white/[0.12] bg-[#0b0c10]/70 p-1 text-[#f2f3f5]/75 transition hover:border-white/25 hover:text-[#f2f3f5]"
                >
                  <MdiIcon path={mdiPencilOutline} size={13} />
                </button>
                <button
                  type="button"
                  onClick={handleDisconnect}
                  title="Disconnect Home Assistant and clear browser credentials"
                  aria-label="Disconnect Home Assistant"
                  className="rounded-full border border-white/[0.12] bg-[#0b0c10]/70 px-2 py-0.5 text-[10px] font-medium text-[#f2f3f5]/75 transition hover:border-rose-400/40 hover:bg-rose-500/15 hover:text-rose-200"
                >
                  Disconnect
                </button>
              </div>
            </div>
          ) : isSnapshot ? (
            <div className="flex items-center justify-between gap-2 rounded-2xl border border-[#7c74ff]/30 bg-[#7c74ff]/[0.08] px-3 py-2 text-[11px] text-[#e6e4ff]">
              <div className="flex min-w-0 items-center gap-1.5">
                <MdiIcon
                  path={mdiDatabaseOutline}
                  size={14}
                  className="shrink-0 text-[#9c96ff]"
                />
                <span className="stitch-mono truncate text-[10px]">
                  Entity snapshot
                </span>
              </div>

              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => openConnectionModal('snapshot')}
                  title="Update entity snapshot or switch connection method"
                  aria-label="Update Home Assistant snapshot"
                  className="rounded-full border border-white/[0.14] bg-[#0b0c10]/70 px-2 py-0.5 text-[10px] font-medium text-[#f2f3f5]/85 transition hover:border-white/25 hover:text-[#f2f3f5]"
                >
                  Update
                </button>
                <button
                  type="button"
                  onClick={handleDisconnect}
                  title="Clear snapshot and restore mock catalog"
                  aria-label="Disconnect Home Assistant"
                  className="rounded-full border border-white/[0.12] bg-[#0b0c10]/70 px-2 py-0.5 text-[10px] font-medium text-[#f2f3f5]/75 transition hover:border-rose-400/40 hover:bg-rose-500/15 hover:text-rose-200"
                >
                  Disconnect
                </button>
              </div>
            </div>
          ) : isConnecting ? (
            <div className="flex items-center justify-between gap-2 rounded-2xl border border-white/[0.09] bg-[#191c24] px-3 py-2 text-[11px] text-[#f2f3f5]/80">
              <div className="flex min-w-0 items-center gap-1.5">
                <MdiIcon path={mdiRefresh} size={14} className="shrink-0 animate-spin text-[#7c74ff]" />
                <span className="truncate">Connecting to Home Assistant...</span>
              </div>
              <button
                type="button"
                onClick={handleDisconnect}
                className="inline-flex shrink-0 items-center gap-1 rounded-full border border-white/[0.12] bg-[#0b0c10] px-2.5 py-0.5 text-[10px] font-medium text-[#f2f3f5]/75 transition hover:text-[#f2f3f5]"
              >
                <MdiIcon path={mdiLinkOff} size={12} />
                Disconnect
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2 rounded-2xl border border-white/[0.09] bg-[#191c24]/75 px-3 py-2 text-[11px] text-[#f2f3f5]/65">
              <div className="flex min-w-0 items-center gap-1.5">
                <MdiIcon path={mdiLinkVariant} size={14} className="shrink-0 text-[#f2f3f5]/45" />
                <span className="truncate">Offline mock catalog</span>
              </div>
              <button
                type="button"
                onClick={() => openConnectionModal()}
                className="shrink-0 rounded-full border border-white/[0.16] bg-[#222631] px-2.5 py-0.5 text-[10px] font-medium text-[#f2f3f5] transition hover:border-white/30 hover:bg-[#f2f3f5] hover:text-[#07060c]"
              >
                Connect HA
              </button>
            </div>
          )}

          {haCatalog.status === 'error' && haCatalog.error && (
            <HaConnectionErrorCard
              compact
              error={haCatalog.error}
              isRetrying={isConnecting}
              onRetry={() => void haCatalog.refresh()}
              onEdit={() => openConnectionModal('live')}
              onUseSnapshot={() => openConnectionModal('snapshot')}
              onDisconnect={handleDisconnect}
            />
          )}
        </div>

        {/* Panel Widgets Strip */}
        {onQuickAddWidget && (
          <div className="mt-3">
            <div
              draggable
              onDragStart={(event) =>
                handleDragStart(event, { kind: 'catalog-widget', widgetType: 'page_nav' })
              }
              onDragEnd={onEndDrag}
              className="group flex cursor-grab select-none items-center justify-between gap-2 rounded-[16px] border border-white/[0.08] bg-[#181b22] px-3 py-2 transition hover:border-white/[0.18] hover:bg-[#1e222b] active:cursor-grabbing"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-[#0e1015] text-[#f2f3f5]/80">
                  <MdiIcon path={mdiViewGridOutline} size={15} />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-xs font-medium text-[#f2f3f5]">
                      Page Navigation
                    </span>
                    <span className="stitch-mono shrink-0 rounded-full border border-white/[0.1] bg-white/[0.04] px-1.5 py-0 text-[9px] uppercase tracking-[0.08em] text-[#f2f3f5]/72">
                      Widget
                    </span>
                  </div>
                  <div className="truncate text-[10px] text-[#f2f3f5]/52">
                    Switch panel pages on tap
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onQuickAddWidget('page_nav')}
                title="Add Page Navigation tile"
                aria-label="Add Page Navigation tile"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-white/[0.1] bg-[#0e1015] text-[#f2f3f5]/70 transition hover:border-[#f2f3f5] hover:bg-[#f2f3f5] hover:text-[#07060c]"
              >
                <MdiIcon path={mdiPlus} size={15} />
              </button>
            </div>
          </div>
        )}

        {/* Search */}
        <div className="relative mt-3">
          <MdiIcon
            path={mdiMagnify}
            size={16}
            className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-[#f2f3f5]/42"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="Search name or entity_id..."
            aria-label="Search entities"
            className="w-full rounded-full border border-white/[0.1] bg-[#0b0c10] py-2 pr-8 pl-9 text-xs text-[#f2f3f5] placeholder-[#f2f3f5]/38 outline-none transition focus:border-[#7c74ff] focus:ring-2 focus:ring-[#7c74ff]/20"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear entity search"
              className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-full p-0.5 text-[#f2f3f5]/50 transition hover:bg-white/[0.08] hover:text-[#f2f3f5]"
            >
              <MdiIcon path={mdiClose} size={14} />
            </button>
          )}
        </div>

        {/* Room Filter & Collapse Controls */}
        {hasAreas && (
          <div className="mt-2.5 flex items-center gap-1.5">
            <select
              aria-label="Filter by room"
              value={selectedRoom}
              onChange={(event) => setSelectedRoom(event.target.value)}
              className="min-w-0 flex-1 rounded-full border border-white/[0.1] bg-[#0b0c10] px-3 py-1.5 text-[11px] text-[#f2f3f5] outline-none transition focus:border-[#7c74ff]"
            >
              <option value="all">All rooms ({visiblePool.length})</option>
              {catalogAreas.map((area) => (
                <option key={area.areaId} value={area.areaId}>
                  {area.name} ({roomCounts.get(area.areaId) ?? 0})
                </option>
              ))}
              {unassignedCount > 0 && (
                <option value={UNASSIGNED_ROOM_KEY}>Unassigned ({unassignedCount})</option>
              )}
            </select>

            <button
              type="button"
              disabled={isSearching || visibleSectionKeys.length === 0}
              onClick={toggleCollapseAllRooms}
              className="stitch-mono shrink-0 rounded-full border border-white/[0.09] bg-[#191c24] px-2.5 py-1.5 text-[10px] text-[#f2f3f5]/72 transition hover:border-white/[0.18] hover:text-[#f2f3f5] disabled:opacity-45"
            >
              {allVisibleCollapsed ? 'Expand all' : 'Collapse all'}
            </button>
          </div>
        )}

        {/* Domain Filter Pills */}
        <div className="mt-2.5 flex flex-wrap gap-1.5" role="group" aria-label="Filter by domain">
          <button
            type="button"
            onClick={() => setSelectedDomain('all')}
            className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
              selectedDomain === 'all'
                ? 'bg-[#f2f3f5] text-[#07060c]'
                : 'border border-white/[0.08] bg-[#191c24] text-[#f2f3f5]/62 hover:border-white/[0.18] hover:text-[#f2f3f5]'
            }`}
          >
            All ({roomFilteredPool.length})
          </button>
          {HA_ENTITY_DOMAINS.map((domain) => {
            const isSelected = selectedDomain === domain;
            const count = domainCounts.get(domain) ?? 0;
            return (
              <button
                key={domain}
                type="button"
                onClick={() => setSelectedDomain(domain)}
                className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                  isSelected
                    ? 'bg-[#f2f3f5] text-[#07060c]'
                    : 'border border-white/[0.08] bg-[#191c24] text-[#f2f3f5]/62 hover:border-white/[0.18] hover:text-[#f2f3f5]'
                }`}
              >
                {DOMAIN_DISPLAY_LABELS[domain]} ({count})
              </button>
            );
          })}
        </div>

        {diagnosticCount > 0 && (
          <div className="mt-2 flex items-center justify-between gap-2">
            <button
              type="button"
              aria-label="Toggle diagnostic and config entities"
              onClick={() => setHideDiagnostic((prev) => !prev)}
              className="stitch-mono w-full rounded-full border border-white/[0.09] bg-[#191c24]/70 px-3 py-1 text-left text-[10px] text-[#f2f3f5]/62 transition hover:border-white/[0.18] hover:text-[#f2f3f5]"
            >
              {hideDiagnostic
                ? `Config/diag hidden (${diagnosticCount}) · Show`
                : `Hide config/diag (${diagnosticCount})`}
            </button>
          </div>
        )}

        {/* Entity List */}
        <div className="mt-3 min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
          {filteredEntities.length === 0 ? (
            <div className="rounded-[18px] border border-dashed border-white/[0.12] bg-[#0b0c10]/60 px-4 py-8 text-center">
              <p className="text-xs font-medium text-[#f2f3f5]/85">
                {hasCustomCatalog && haCatalog.entities.length === 0
                  ? 'No supported entities found in Home Assistant'
                  : 'No matching entities'}
              </p>
              <p className="mt-1 text-[11px] text-[#f2f3f5]/50">
                {hasCustomCatalog && haCatalog.entities.length === 0
                  ? 'Supports light, switch, input_boolean, cover, climate, fan, lock, media_player, sensor, binary_sensor, button, automation, scene, and script.'
                  : hideDiagnostic && diagnosticCount > 0
                    ? 'Try another search, clear filters, or show hidden entities.'
                    : 'Try another search or clear filters.'}
              </p>
            </div>
          ) : !hasAreas ? (
            filteredEntities.map(renderEntityCard)
          ) : (
            roomSections.map((section) => {
              const isExpanded = isSearching || !collapsedRooms.has(section.key);
              return (
                <section key={section.key} className="space-y-1.5">
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    onClick={() => toggleRoomCollapse(section.key)}
                    className="flex w-full items-center justify-between gap-2 rounded-xl px-2 py-1.5 text-left transition hover:bg-white/[0.04]"
                  >
                    <span className="flex min-w-0 items-center gap-1.5">
                      <MdiIcon
                        path={isExpanded ? mdiChevronDown : mdiChevronRight}
                        size={14}
                        className="shrink-0 text-[#f2f3f5]/55"
                      />
                      {section.icon && (
                        <MdiIcon
                          path={resolveMdiPath(section.icon)}
                          size={13}
                          className="shrink-0 text-[#f2f3f5]/60"
                        />
                      )}
                      <span className="stitch-mono truncate text-[10px] font-medium uppercase tracking-[0.12em] text-[#f2f3f5]/78">
                        {section.name}
                      </span>
                    </span>
                    <span className="stitch-mono shrink-0 rounded-full border border-white/[0.08] bg-[#191c24] px-2 py-0.5 text-[10px] text-[#f2f3f5]/65">
                      {section.entities.length}
                    </span>
                  </button>

                  {isExpanded && (
                    <div className="space-y-2">{section.entities.map(renderEntityCard)}</div>
                  )}
                </section>
              );
            })
          )}
        </div>
      </div>

      {/* Right-Edge Resize Handle */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize catalog sidebar"
        aria-valuemin={MIN_LEFT_SIDEBAR_WIDTH}
        aria-valuemax={MAX_LEFT_SIDEBAR_WIDTH}
        aria-valuenow={sidebarWidth}
        tabIndex={0}
        title="Drag to resize · Double-click to reset"
        onPointerDown={handleResizePointerDown}
        onDoubleClick={() => updateSidebarWidth(DEFAULT_LEFT_SIDEBAR_WIDTH)}
        onKeyDown={handleResizeKeyDown}
        className="group absolute inset-y-4 -right-2 z-20 flex w-3 cursor-col-resize touch-none items-center justify-center outline-none"
      >
        <div
          className={`h-12 w-1 rounded-full transition-colors ${
            isResizing
              ? 'bg-[#7c74ff]'
              : 'bg-white/10 group-hover:bg-[#7c74ff]/80 group-focus-visible:bg-[#7c74ff]'
          }`}
        />
      </div>

      <HaConnectionModal
        isOpen={isConnectionModalOpen}
        haCatalog={haCatalog}
        appearance="dark"
        initialMethod={connectionModalMethod}
        onClose={() => setIsConnectionModalOpen(false)}
      />
    </aside>
  );
}
