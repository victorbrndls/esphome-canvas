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
} from '../../data/mockEntities';
import { HaCatalogState } from '../../hooks/useHaCatalog';
import {
  formatHaHostDisplay,
  readHaCredentials,
} from '../../storage/haCredentialsStorage';
import { formatSensorDisplayValue } from '../../utils/haEntityHelpers';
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

export function CatalogSidebar({
  haCatalog,
  onStartDrag,
  onEndDrag,
  onQuickAddEntity,
}: CatalogSidebarProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDomain, setSelectedDomain] = useState<DomainFilter>('all');
  const [hideDiagnostic, setHideDiagnostic] = useState(true);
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

  const domainCounts = useMemo(() => {
    const counts = new Map<HaEntityDomain, number>();
    for (const domain of HA_ENTITY_DOMAINS) {
      counts.set(domain, 0);
    }
    for (const entity of visiblePool) {
      counts.set(entity.domain, (counts.get(entity.domain) ?? 0) + 1);
    }
    return counts;
  }, [visiblePool]);

  const filteredEntities = useMemo(() => {
    const needle = searchQuery.trim().toLowerCase();
    return visiblePool.filter((entity) => {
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
  }, [visiblePool, searchQuery, selectedDomain]);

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
          ) : (
            <span className="stitch-mono shrink-0 rounded-full border border-white/[0.1] bg-[#191c24] px-2.5 py-0.5 text-[10px] text-[#f2f3f5]/70">
              Mock HA Catalog
            </span>
          )}
        </div>

        {/* Live HA Connection Bar / Inline Form */}
        <div className="mt-3 space-y-2">
          {showConnectForm ? (
            <form
              onSubmit={handleConnectSubmit}
              className="space-y-3 rounded-[18px] border border-white/[0.1] bg-[#191c24] p-3.5"
            >
              <div className="flex items-center justify-between">
                <span className="stitch-mono text-[11px] uppercase tracking-[0.12em] text-[#f2f3f5]/85">
                  Connect Home Assistant
                </span>
                <button
                  type="button"
                  onClick={() => setShowConnectForm(false)}
                  aria-label="Close Home Assistant connection form"
                  className="rounded-full p-1 text-[#f2f3f5]/50 transition hover:bg-white/[0.08] hover:text-[#f2f3f5]"
                >
                  <MdiIcon path={mdiClose} size={14} />
                </button>
              </div>

              <div>
                <label
                  htmlFor="sidebar-ha-url"
                  className="stitch-mono block text-[10px] uppercase tracking-[0.12em] text-[#f2f3f5]/60"
                >
                  HA_URL
                </label>
                <input
                  id="sidebar-ha-url"
                  type="url"
                  value={urlDraft}
                  onChange={(event) => setUrlDraft(event.target.value)}
                  placeholder="http://homeassistant.local:8123"
                  className="stitch-mono mt-1.5 w-full rounded-xl border border-white/[0.1] bg-[#0b0c10] px-3 py-1.5 text-xs text-[#f2f3f5] placeholder-[#f2f3f5]/32 outline-none transition focus:border-[#7c74ff] focus:ring-2 focus:ring-[#7c74ff]/20"
                />
              </div>

              <div>
                <label
                  htmlFor="sidebar-ha-token"
                  className="stitch-mono block text-[10px] uppercase tracking-[0.12em] text-[#f2f3f5]/60"
                >
                  HA_TOKEN (Long-Lived Access Token)
                </label>
                <div className="relative mt-1.5">
                  <input
                    id="sidebar-ha-token"
                    type={showToken ? 'text' : 'password'}
                    value={tokenDraft}
                    onChange={(event) => setTokenDraft(event.target.value)}
                    placeholder="Paste Bearer token..."
                    className="stitch-mono w-full rounded-xl border border-white/[0.1] bg-[#0b0c10] py-1.5 pr-8 pl-3 text-xs text-[#f2f3f5] placeholder-[#f2f3f5]/32 outline-none transition focus:border-[#7c74ff] focus:ring-2 focus:ring-[#7c74ff]/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowToken((prev) => !prev)}
                    aria-label={showToken ? 'Hide token' : 'Show token'}
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 text-[#f2f3f5]/50 transition hover:text-[#f2f3f5]"
                  >
                    <MdiIcon path={showToken ? mdiEyeOffOutline : mdiEyeOutline} size={14} />
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={() => setShowConnectForm(false)}
                  className="rounded-full border border-white/[0.12] bg-transparent px-3 py-1 text-[11px] font-medium text-[#f2f3f5]/72 transition hover:border-white/25 hover:text-[#f2f3f5]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isConnecting}
                  className="inline-flex items-center gap-1 rounded-full bg-[#f2f3f5] px-3.5 py-1 text-[11px] font-medium text-[#07060c] transition hover:bg-white disabled:opacity-50"
                >
                  <MdiIcon path={mdiLinkVariant} size={13} />
                  {isConnecting ? 'Connecting...' : 'Connect'}
                </button>
              </div>
            </form>
          ) : isLive && haCatalog.haUrl ? (
            <div className="flex items-center justify-between gap-2 rounded-2xl border border-emerald-400/25 bg-emerald-400/[0.07] px-3 py-2 text-[11px] text-emerald-100">
              <div className="flex min-w-0 items-center gap-1.5">
                <MdiIcon
                  path={mdiCheckCircleOutline}
                  size={14}
                  className="shrink-0 text-emerald-400"
                />
                <span className="stitch-mono truncate text-[10px]" title={haCatalog.haUrl}>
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
                  onClick={openConnectForm}
                  title="Edit Home Assistant credentials"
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
                onClick={openConnectForm}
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
            All ({visiblePool.length})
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
                {isLive && haCatalog.entities.length === 0
                  ? 'No supported entities found in Home Assistant'
                  : 'No matching entities'}
              </p>
              <p className="mt-1 text-[11px] text-[#f2f3f5]/50">
                {isLive && haCatalog.entities.length === 0
                  ? 'Supports light, switch, input_boolean, cover, sensor, binary_sensor, button, automation, scene, and script.'
                  : hideDiagnostic && diagnosticCount > 0
                    ? 'Try another keyword, clear the domain filter, or show hidden config/diagnostic entities.'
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
    </aside>
  );
}
