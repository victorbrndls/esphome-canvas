import {
  DragEvent,
  FormEvent,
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
  mdiClose,
  mdiEyeOffOutline,
  mdiEyeOutline,
  mdiLinkOff,
  mdiLinkVariant,
  mdiMagnify,
  mdiPencilOutline,
  mdiPlus,
  mdiRefresh,
} from '@mdi/js';
import { resolveMdiPath } from '../../data/mdiIcons';
import {
  DOMAIN_DISPLAY_LABELS,
  HA_ENTITY_DOMAINS,
  HaCatalogEntity,
  HaEntityDomain,
  PANEL_CONTROLS,
  PanelControlDefinition,
} from '../../data/mockEntities';
import { HaCatalogState } from '../../hooks/useHaCatalog';
import {
  formatHaHostDisplay,
  readHaCredentials,
} from '../../storage/haCredentialsStorage';
import { resolveEntityTileBlueprint } from '../../utils/tileCatalog';
import { HaConnectionErrorCard } from '../HaConnectionErrorCard';
import { MdiIcon } from '../MdiIcon';
import { CanvasDragItem, DRAG_MIME_TYPE } from './dragTypes';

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
  onQuickAddControl: (control: PanelControlDefinition) => void;
  onQuickAddEntity: (entity: HaCatalogEntity) => void;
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
  if (entity.domain === 'sensor' && entity.attributes.unitOfMeasurement) {
    return `${entity.state} ${entity.attributes.unitOfMeasurement}`;
  }
  return entity.state;
}

export function CatalogSidebar({
  haCatalog,
  onStartDrag,
  onEndDrag,
  onQuickAddControl,
  onQuickAddEntity,
}: CatalogSidebarProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDomain, setSelectedDomain] = useState<DomainFilter>('all');
  const [showConnectForm, setShowConnectForm] = useState(false);
  const [urlDraft, setUrlDraft] = useState('');
  const [tokenDraft, setTokenDraft] = useState('');
  const [showToken, setShowToken] = useState(false);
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

  const openConnectForm = () => {
    const saved = readHaCredentials();
    setUrlDraft(haCatalog.haUrl ?? saved?.url ?? '');
    setTokenDraft(saved?.token ?? '');
    setShowToken(false);
    setShowConnectForm(true);
  };

  const handleConnectSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const result = await haCatalog.connect(urlDraft, tokenDraft);
    if (result.ok) {
      setShowConnectForm(false);
      setTokenDraft('');
    }
  };

  const handleDisconnect = () => {
    setShowConnectForm(false);
    setTokenDraft('');
    haCatalog.disconnect();
  };

  const domainCounts = useMemo(() => {
    const counts = new Map<HaEntityDomain, number>();
    for (const domain of HA_ENTITY_DOMAINS) {
      counts.set(domain, 0);
    }
    for (const entity of haCatalog.entities) {
      counts.set(entity.domain, (counts.get(entity.domain) ?? 0) + 1);
    }
    return counts;
  }, [haCatalog.entities]);

  const filteredEntities = useMemo(() => {
    const needle = searchQuery.trim().toLowerCase();
    return haCatalog.entities.filter((entity) => {
      if (selectedDomain !== 'all' && entity.domain !== selectedDomain) {
        return false;
      }
      if (!needle) {
        return true;
      }
      return (
        entity.friendlyName.toLowerCase().includes(needle) ||
        entity.entityId.toLowerCase().includes(needle)
      );
    });
  }, [haCatalog.entities, searchQuery, selectedDomain]);

  const handleDragStart = (event: DragEvent, item: CanvasDragItem) => {
    const payload = JSON.stringify(item);
    event.dataTransfer.setData(DRAG_MIME_TYPE, payload);
    event.dataTransfer.setData('text/plain', payload);
    event.dataTransfer.effectAllowed = 'copyMove';
    onStartDrag(item);
  };

  return (
    <aside
      style={{ width: sidebarWidth }}
      className="relative flex shrink-0 flex-col border-r border-zinc-800/90 bg-zinc-950/90"
    >
      {/* Panel Controls Section */}
      <div className="border-b border-zinc-800/80 p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Panel Controls
          </h2>
          <span className="rounded-md bg-zinc-900 px-1.5 py-0.5 text-[10px] font-medium text-zinc-400">
            Built-in
          </span>
        </div>

        <div className="mt-2.5 space-y-2">
          {PANEL_CONTROLS.map((control) => {
            const dragItem: CanvasDragItem = {
              kind: 'catalog-control',
              controlType: control.type,
            };
            return (
              <div
                key={control.type}
                draggable
                onDragStart={(event) => handleDragStart(event, dragItem)}
                onDragEnd={onEndDrag}
                className="group flex cursor-grab select-none items-center justify-between gap-2.5 rounded-xl border border-zinc-800 bg-zinc-900/70 px-3 py-2.5 transition hover:border-amber-500/40 hover:bg-zinc-900 active:cursor-grabbing"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-400">
                    <MdiIcon path={resolveMdiPath(control.icon)} size={17} />
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold text-zinc-100">
                      Theme Toggle
                    </div>
                    <div className="truncate text-[11px] text-zinc-400">
                      {control.description}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onQuickAddControl(control)}
                  title="Add Theme Toggle to canvas"
                  aria-label="Add Theme Toggle to canvas"
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-zinc-700/80 bg-zinc-800/80 text-zinc-300 transition hover:border-amber-500/50 hover:bg-amber-500 hover:text-zinc-950"
                >
                  <MdiIcon path={mdiPlus} size={15} />
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Entities Section */}
      <div className="flex min-h-0 flex-1 flex-col p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Entities
          </h2>
          {isLive ? (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              Live HA ({haCatalog.entities.length})
            </span>
          ) : (
            <span className="shrink-0 rounded-full border border-zinc-700/80 bg-zinc-900 px-2 py-0.5 text-[10px] font-medium text-zinc-300">
              Mock HA Catalog
            </span>
          )}
        </div>

        {/* Live HA Connection Bar / Inline Form */}
        <div className="mt-2.5 space-y-2">
          {showConnectForm ? (
            <form
              onSubmit={handleConnectSubmit}
              className="space-y-2.5 rounded-xl border border-zinc-800 bg-zinc-900/70 p-3"
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-zinc-200">
                  Connect Home Assistant
                </span>
                <button
                  type="button"
                  onClick={() => setShowConnectForm(false)}
                  aria-label="Close Home Assistant connection form"
                  className="rounded p-0.5 text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200"
                >
                  <MdiIcon path={mdiClose} size={14} />
                </button>
              </div>

              <div>
                <label htmlFor="sidebar-ha-url" className="block text-[10px] font-medium text-zinc-400">
                  HA_URL
                </label>
                <input
                  id="sidebar-ha-url"
                  type="url"
                  value={urlDraft}
                  onChange={(event) => setUrlDraft(event.target.value)}
                  placeholder="http://homeassistant.local:8123"
                  className="mt-1 w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100 placeholder-zinc-600 outline-none focus:border-amber-500/70"
                />
              </div>

              <div>
                <label htmlFor="sidebar-ha-token" className="block text-[10px] font-medium text-zinc-400">
                  HA_TOKEN (Long-Lived Access Token)
                </label>
                <div className="relative mt-1">
                  <input
                    id="sidebar-ha-token"
                    type={showToken ? 'text' : 'password'}
                    value={tokenDraft}
                    onChange={(event) => setTokenDraft(event.target.value)}
                    placeholder="Paste Bearer token..."
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-950 py-1.5 pr-8 pl-2.5 text-xs text-zinc-100 placeholder-zinc-600 outline-none focus:border-amber-500/70"
                  />
                  <button
                    type="button"
                    onClick={() => setShowToken((prev) => !prev)}
                    aria-label={showToken ? 'Hide token' : 'Show token'}
                    className="absolute top-1/2 right-2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300"
                  >
                    <MdiIcon path={showToken ? mdiEyeOffOutline : mdiEyeOutline} size={14} />
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={() => setShowConnectForm(false)}
                  className="rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1 text-[11px] font-medium text-zinc-400 hover:text-zinc-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isConnecting}
                  className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-3 py-1 text-[11px] font-semibold text-zinc-950 transition hover:bg-amber-400 disabled:opacity-50"
                >
                  <MdiIcon path={mdiLinkVariant} size={13} />
                  {isConnecting ? 'Connecting...' : 'Connect'}
                </button>
              </div>
            </form>
          ) : isLive && haCatalog.haUrl ? (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-2 text-[11px] text-emerald-100">
              <div className="flex min-w-0 items-center gap-1.5">
                <MdiIcon
                  path={mdiCheckCircleOutline}
                  size={14}
                  className="shrink-0 text-emerald-400"
                />
                <span className="truncate font-mono text-[10px]" title={haCatalog.haUrl}>
                  {formatHaHostDisplay(haCatalog.haUrl)}
                </span>
              </div>

              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  disabled={isConnecting}
                  onClick={() => void haCatalog.refresh()}
                  title="Refresh live Home Assistant entities"
                  aria-label="Refresh Home Assistant entities"
                  className="rounded-md border border-emerald-500/30 bg-zinc-950/60 p-1 text-emerald-200 transition hover:bg-zinc-900 disabled:opacity-50"
                >
                  <MdiIcon
                    path={mdiRefresh}
                    size={13}
                    className={isConnecting ? 'animate-spin' : undefined}
                  />
                </button>
                <button
                  type="button"
                  onClick={openConnectForm}
                  title="Edit Home Assistant credentials"
                  aria-label="Edit Home Assistant credentials"
                  className="rounded-md border border-zinc-700/80 bg-zinc-950/60 p-1 text-zinc-300 transition hover:bg-zinc-900 hover:text-zinc-100"
                >
                  <MdiIcon path={mdiPencilOutline} size={13} />
                </button>
                <button
                  type="button"
                  onClick={handleDisconnect}
                  title="Disconnect Home Assistant and clear browser credentials"
                  aria-label="Disconnect Home Assistant"
                  className="rounded-md border border-zinc-700/80 bg-zinc-950/60 px-1.5 py-0.5 text-[10px] font-medium text-zinc-300 transition hover:border-rose-500/40 hover:bg-rose-500/15 hover:text-rose-200"
                >
                  Disconnect
                </button>
              </div>
            </div>
          ) : isConnecting ? (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-900/60 px-2.5 py-2 text-[11px] text-zinc-300">
              <div className="flex min-w-0 items-center gap-1.5">
                <MdiIcon path={mdiRefresh} size={14} className="shrink-0 animate-spin text-amber-400" />
                <span className="truncate">Connecting to Home Assistant...</span>
              </div>
              <button
                type="button"
                onClick={handleDisconnect}
                className="inline-flex shrink-0 items-center gap-1 rounded-md border border-zinc-700 bg-zinc-950 px-2 py-0.5 text-[10px] font-medium text-zinc-300 hover:text-zinc-100"
              >
                <MdiIcon path={mdiLinkOff} size={12} />
                Disconnect
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-dashed border-zinc-800 bg-zinc-900/40 px-2.5 py-2 text-[11px] text-zinc-400">
              <div className="flex min-w-0 items-center gap-1.5">
                <MdiIcon path={mdiLinkVariant} size={14} className="shrink-0 text-zinc-500" />
                <span className="truncate">Offline mock catalog</span>
              </div>
              <button
                type="button"
                onClick={openConnectForm}
                className="shrink-0 rounded-md border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300 transition hover:bg-amber-500 hover:text-zinc-950"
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
              onEdit={showConnectForm ? undefined : openConnectForm}
              onDisconnect={handleDisconnect}
            />
          )}
        </div>

        {/* Search */}
        <div className="relative mt-3">
          <MdiIcon
            path={mdiMagnify}
            size={16}
            className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-zinc-500"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="Search name or entity_id..."
            aria-label="Search entities"
            className="w-full rounded-xl border border-zinc-800 bg-zinc-900/90 py-2 pr-8 pl-9 text-xs text-zinc-100 placeholder-zinc-500 outline-none transition focus:border-amber-500/70 focus:ring-2 focus:ring-amber-500/15"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear entity search"
              className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200"
            >
              <MdiIcon path={mdiClose} size={14} />
            </button>
          )}
        </div>

        {/* Domain Filter Pills */}
        <div className="mt-2.5 flex flex-wrap gap-1.5" role="group" aria-label="Filter by domain">
          <button
            type="button"
            onClick={() => setSelectedDomain('all')}
            className={`rounded-lg px-2 py-1 text-[11px] font-medium transition ${
              selectedDomain === 'all'
                ? 'bg-amber-500 text-zinc-950'
                : 'bg-zinc-900 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200'
            }`}
          >
            All ({haCatalog.entities.length})
          </button>
          {HA_ENTITY_DOMAINS.map((domain) => {
            const isSelected = selectedDomain === domain;
            const count = domainCounts.get(domain) ?? 0;
            return (
              <button
                key={domain}
                type="button"
                onClick={() => setSelectedDomain(domain)}
                className={`rounded-lg px-2 py-1 text-[11px] font-medium transition ${
                  isSelected
                    ? 'bg-amber-500 text-zinc-950'
                    : 'bg-zinc-900 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200'
                }`}
              >
                {DOMAIN_DISPLAY_LABELS[domain]} ({count})
              </button>
            );
          })}
        </div>

        {/* Entity List */}
        <div className="mt-3 min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
          {filteredEntities.length === 0 ? (
            <div className="rounded-xl border border-dashed border-zinc-800 bg-zinc-900/30 px-4 py-8 text-center">
              <p className="text-xs font-medium text-zinc-300">
                {isLive && haCatalog.entities.length === 0
                  ? 'No supported entities found in Home Assistant'
                  : 'No matching entities'}
              </p>
              <p className="mt-1 text-[11px] text-zinc-500">
                {isLive && haCatalog.entities.length === 0
                  ? 'Supports light, switch, input_boolean, cover, sensor, scene, and script.'
                  : 'Try another keyword or clear the domain filter.'}
              </p>
            </div>
          ) : (
            filteredEntities.map((entity) => {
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
                  className="group flex cursor-grab select-none items-center justify-between gap-2 rounded-xl border border-zinc-800/90 bg-zinc-900/60 px-3 py-2.5 transition hover:border-zinc-700 hover:bg-zinc-900 active:cursor-grabbing"
                >
                  <div className="flex min-w-0 items-start gap-2.5">
                    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-300 group-hover:text-amber-400">
                      <MdiIcon path={resolveMdiPath(entity.icon)} size={17} />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-xs font-medium text-zinc-100">
                          {entity.friendlyName}
                        </span>
                        <span className="shrink-0 rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] font-medium text-zinc-300">
                          {blueprint.badgeLabel}
                        </span>
                      </div>
                      <div className="mt-0.5 truncate font-mono text-[10px] text-zinc-500">
                        {entity.entityId}
                      </div>
                      <div className="mt-1 truncate text-[10px] text-zinc-400">
                        State: <span className="text-zinc-300">{formatEntityStatePreview(entity)}</span>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onQuickAddEntity(entity)}
                    title={`Add ${entity.friendlyName} to canvas`}
                    aria-label={`Add ${entity.friendlyName} to canvas`}
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-400 transition hover:border-amber-500/50 hover:bg-amber-500 hover:text-zinc-950"
                  >
                    <MdiIcon path={mdiPlus} size={15} />
                  </button>
                </div>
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
        className="group absolute inset-y-0 -right-1 z-20 flex w-2 cursor-col-resize touch-none items-stretch justify-center outline-none"
      >
        <div
          className={`w-0.5 transition-colors ${
            isResizing
              ? 'bg-amber-400'
              : 'bg-transparent group-hover:bg-amber-500/70 group-focus-visible:bg-amber-400'
          }`}
        />
      </div>
    </aside>
  );
}
