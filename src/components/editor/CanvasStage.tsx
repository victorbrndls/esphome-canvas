import { DragEvent, PointerEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  mdiAlertCircleOutline,
  mdiCursorDefaultClickOutline,
  mdiGestureTap,
  mdiRefresh,
  mdiWeatherNight,
  mdiWhiteBalanceSunny,
} from '@mdi/js';
import { getBoardPreset } from '../../data/boards';
import { HaCatalogEntity, findMockEntity } from '../../data/mockEntities';
import {
  CanvasMode,
  SimWifiPreset,
  getSimBindingKey,
  getSimHeaderBindingKey,
  usePanelSimulation,
} from '../../hooks/usePanelSimulation';
import {
  GEOMETRY_TOKENS,
  INTER_FONT_TOKENS,
  THEME_PALETTES,
  computeCanvasGeometry,
  fontTokenToCss,
} from '../../tokens/designTokens';
import { CanvasProject, ThemeMode, TileInstance } from '../../types/project';
import { GridRect, canPlaceTile } from '../../utils/gridLayout';
import { resolveHeaderConfig } from '../../utils/headerHelpers';
import {
  lightSupportsColorTemp,
  lightSupportsRgb,
  resolveCatalogDropSpan,
  resolveEntityTileBlueprint,
} from '../../utils/tileCatalog';
import { MdiIcon } from '../MdiIcon';
import { DimmerModal } from './DimmerModal';
import { PageTabBar } from './PageTabBar';
import { PanelHeader } from './PanelHeader';
import { SafetyPinModal } from './SafetyPinModal';
import { ThermostatModal } from './ThermostatModal';
import { TileCard } from './TileCard';
import { CanvasDragItem, DRAG_MIME_TYPE, isCanvasDragItem } from './dragTypes';

interface CanvasStageProps {
  project: CanvasProject;
  activePageId?: string;
  tiles: TileInstance[];
  entitiesById: ReadonlyMap<string, HaCatalogEntity>;
  selectedTileId: string | null;
  isHeaderSelected?: boolean;
  theme: ThemeMode;
  mode?: CanvasMode;
  isLiveStreamActive?: boolean;
  activeDrag: CanvasDragItem | null;
  onSelectPage?: (pageId: string) => void;
  onAddPage?: () => void;
  onRenamePage?: (pageId: string, nextName: string) => void;
  onReorderPage?: (pageId: string, direction: -1 | 1) => void;
  onDuplicatePage?: (pageId: string) => void;
  onDeletePage?: (pageId: string) => void;
  onModeChange?: (mode: CanvasMode) => void;
  onThemeChange: (theme: ThemeMode) => void;
  onSelectTile: (tileId: string | null) => void;
  onSelectHeader?: () => void;
  onStartDragTile: (dragItem: CanvasDragItem) => void;
  onEndDrag: () => void;
  onDropCatalogItem: (item: CanvasDragItem, cell: { col: number; row: number }) => void;
  onDropCatalogEntityOnHeader?: (entityId: string) => void;
  onMoveTile: (tileId: string, col: number, row: number) => void;
}

interface DropPreview {
  rect: GridRect;
  valid: boolean;
}

function parseDragData(event: DragEvent): CanvasDragItem | null {
  try {
    const raw =
      event.dataTransfer.getData(DRAG_MIME_TYPE) || event.dataTransfer.getData('text/plain');
    if (!raw) {
      return null;
    }
    const parsed: unknown = JSON.parse(raw);
    return isCanvasDragItem(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function resolveNearestTrackIndex(
  coordPx: number,
  offsets: number[],
  sizes: number[]
): number {
  if (offsets.length === 0) {
    return 0;
  }

  let bestIndex = 0;
  let bestDistance = Number.POSITIVE_INFINITY;

  for (let i = 0; i < offsets.length; i += 1) {
    const start = offsets[i];
    const end = start + (sizes[i] ?? 0);
    const distance = coordPx < start ? start - coordPx : coordPx > end ? coordPx - end : 0;
    if (distance === 0) {
      return i;
    }
    if (distance < bestDistance) {
      bestDistance = distance;
      bestIndex = i;
    }
  }

  return bestIndex;
}

export function CanvasStage({
  project,
  activePageId,
  tiles,
  entitiesById,
  selectedTileId,
  isHeaderSelected = false,
  theme,
  mode: controlledMode,
  isLiveStreamActive = false,
  activeDrag,
  onSelectPage,
  onAddPage,
  onRenamePage,
  onReorderPage,
  onDuplicatePage,
  onDeletePage,
  onModeChange,
  onThemeChange,
  onSelectTile,
  onSelectHeader,
  onStartDragTile,
  onEndDrag,
  onDropCatalogItem,
  onDropCatalogEntityOnHeader,
  onMoveTile,
}: CanvasStageProps) {
  const board = getBoardPreset(project.boardId);
  const [dropPreview, setDropPreview] = useState<DropPreview | null>(null);
  const [uncontrolledMode, setUncontrolledMode] = useState<CanvasMode>('edit');
  const [uncontrolledPageId, setUncontrolledPageId] = useState<string>(
    () => project.pages[0]?.id ?? ''
  );
  const [stageContainerWidth, setStageContainerWidth] = useState<number>(0);
  const gridSurfaceRef = useRef<HTMLDivElement | null>(null);
  const bezelMeasureRef = useRef<HTMLDivElement | null>(null);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);

  const resolvedActivePageId = activePageId ?? uncontrolledPageId;
  const activePageIndex = Math.max(
    0,
    project.pages.findIndex((page) => page.id === resolvedActivePageId)
  );
  const activePage = project.pages[activePageIndex] ?? project.pages[0];
  const displayTiles = activePageId !== undefined ? tiles : (activePage?.tiles ?? tiles);

  const handleSelectPageById = (nextPageId: string) => {
    if (activePageId === undefined) {
      setUncontrolledPageId(nextPageId);
    }
    onSelectPage?.(nextPageId);
  };

  const handleSelectPageByIndex = (nextIndex: number) => {
    if (project.pages.length === 0) {
      return;
    }
    const wrapped = (nextIndex + project.pages.length) % project.pages.length;
    const target = project.pages[wrapped];
    if (target) {
      handleSelectPageById(target.id);
    }
  };

  const mode = controlledMode ?? uncontrolledMode;
  const setMode = (nextMode: CanvasMode) => {
    setDropPreview(null);
    if (controlledMode === undefined) {
      setUncontrolledMode(nextMode);
    }
    onModeChange?.(nextMode);
  };

  const isDark = theme === 'dark';
  const isSimulate = mode === 'simulate';
  const palette = THEME_PALETTES[theme];
  const headerConfig = useMemo(() => resolveHeaderConfig(project), [project]);
  const hasWifiHeaderItem =
    project.showHeader && headerConfig.items.some((item) => item.type === 'wifi');
  const geometry = useMemo(
    () => computeCanvasGeometry(board, project.grid, project.showHeader),
    [board, project.grid, project.showHeader]
  );

  useEffect(() => {
    const node = bezelMeasureRef.current;
    if (!node || typeof ResizeObserver === 'undefined') {
      return;
    }

    const updateWidth = () => {
      if (node.clientWidth > 0) {
        setStageContainerWidth(node.clientWidth);
      }
    };

    updateWidth();
    const observer = new ResizeObserver((entries) => {
      const entryWidth = entries[0]?.contentRect.width ?? node.clientWidth;
      if (entryWidth > 0) {
        setStageContainerWidth(entryWidth);
      }
    });
    observer.observe(node);

    return () => observer.disconnect();
  }, []);

  const bezelPadPx = 14;
  const bezelWidth = geometry.screenWidth + bezelPadPx * 2;
  const bezelHeight = geometry.screenHeight + bezelPadPx * 2;
  const bezelScale =
    stageContainerWidth > 0 ? Math.min(1, stageContainerWidth / bezelWidth) : 1;
  const scaledBezelWidth = Math.round(bezelWidth * bezelScale);
  const scaledBezelHeight = Math.round(bezelHeight * bezelScale);

  const allProjectTiles = useMemo(
    () => project.pages.flatMap((page) => page.tiles),
    [project.pages]
  );

  const simulation = usePanelSimulation({
    tiles: activePageId !== undefined ? allProjectTiles : displayTiles,
    headerItems: project.showHeader ? headerConfig.items : [],
    entitiesById,
  });

  const faultTargetOptions = useMemo(() => {
    const seen = new Set<string>();
    const options: Array<{ key: string; label: string }> = [];
    for (const tile of displayTiles) {
      const key = getSimBindingKey(tile);
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      options.push({ key, label: tile.label });
    }
    if (project.showHeader) {
      for (const item of headerConfig.items) {
        if (item.type !== 'entity') {
          continue;
        }
        const key = getSimHeaderBindingKey(item);
        if (seen.has(key)) {
          continue;
        }
        seen.add(key);
        const entity =
          (item.entityId ? entitiesById.get(item.entityId) : undefined) ??
          findMockEntity(item.entityId);
        options.push({
          key,
          label: `Header: ${entity?.friendlyName || item.entityId || 'Entity'}`,
        });
      }
    }
    return options;
  }, [displayTiles, entitiesById, headerConfig.items, project.showHeader]);

  const activeModalTile = isSimulate && simulation.activeDimmerModalTileId
    ? allProjectTiles.find((tile) => tile.id === simulation.activeDimmerModalTileId) ?? null
    : null;
  const activeModalEntity = activeModalTile?.entityId
    ? entitiesById.get(activeModalTile.entityId)
    : undefined;
  const activeModalSimState = activeModalTile
    ? simulation.getTileSimState(activeModalTile, activeModalEntity)
    : null;

  const activeClimateModalTile = isSimulate && simulation.activeClimateModalTileId
    ? allProjectTiles.find((tile) => tile.id === simulation.activeClimateModalTileId) ?? null
    : null;
  const activeClimateModalEntity = activeClimateModalTile?.entityId
    ? entitiesById.get(activeClimateModalTile.entityId)
    : undefined;
  const activeClimateModalSimState = activeClimateModalTile
    ? simulation.getTileSimState(activeClimateModalTile, activeClimateModalEntity)
    : null;

  const activePinModalTile = isSimulate && simulation.activePinModalTileId
    ? allProjectTiles.find((tile) => tile.id === simulation.activePinModalTileId) ?? null
    : null;
  const activePinModalEntity = activePinModalTile?.entityId
    ? entitiesById.get(activePinModalTile.entityId)
    : undefined;
  const hasAnyPinTile = allProjectTiles.some((tile) => tile.options?.safetyMode === 'pin');

  const computeDragFootprint = (
    dragItem: CanvasDragItem | null,
    cell: { col: number; row: number }
  ): DropPreview | null => {
    if (!dragItem || isSimulate) {
      return null;
    }

    if (dragItem.kind === 'canvas-tile') {
      const tile = displayTiles.find((item) => item.id === dragItem.tileId);
      if (!tile) {
        return null;
      }
      const targetCol = cell.col - dragItem.grabOffsetCol;
      const targetRow = cell.row - dragItem.grabOffsetRow;
      const rect: GridRect = {
        col: targetCol,
        row: targetRow,
        colSpan: tile.colSpan,
        rowSpan: tile.rowSpan,
      };
      return {
        rect,
        valid: canPlaceTile(displayTiles, rect, project.grid, tile.id),
      };
    }

    if (dragItem.kind === 'catalog-widget') {
      const span = { colSpan: 1 as const, rowSpan: 1 as const };
      const rect: GridRect = {
        col: cell.col,
        row: cell.row,
        colSpan: span.colSpan,
        rowSpan: span.rowSpan,
      };
      return {
        rect,
        valid: canPlaceTile(displayTiles, rect, project.grid),
      };
    }

    const entity = entitiesById.get(dragItem.entityId) ?? findMockEntity(dragItem.entityId);
    if (!entity) {
      return null;
    }
    const blueprint = resolveEntityTileBlueprint(entity);
    const resolvedSpan = resolveCatalogDropSpan(blueprint, cell, displayTiles, project.grid);
    const span = resolvedSpan ?? blueprint.preferredSpan;
    const rect: GridRect = {
      col: cell.col,
      row: cell.row,
      colSpan: span.colSpan,
      rowSpan: span.rowSpan,
    };
    return {
      rect,
      valid: resolvedSpan !== null,
    };
  };

  const resolveGridCellFromDragEvent = (
    event: DragEvent
  ): { col: number; row: number } | null => {
    const targetElement =
      event.target instanceof Element
        ? event.target
        : (event.target as Node | null)?.parentElement ?? null;
    const slotElement = targetElement?.closest?.('[data-grid-slot]') as HTMLElement | null;
    const slotAttr = slotElement?.getAttribute('data-grid-slot');
    if (slotAttr) {
      const [colStr, rowStr] = slotAttr.split(',');
      const col = Number.parseInt(colStr ?? '', 10);
      const row = Number.parseInt(rowStr ?? '', 10);
      if (!Number.isNaN(col) && !Number.isNaN(row)) {
        return { col, row };
      }
    }

    const gridEl = gridSurfaceRef.current;
    if (!gridEl) {
      return null;
    }
    const rect = gridEl.getBoundingClientRect();
    const scaleX = rect.width > 0 ? geometry.gridAreaWidth / rect.width : 1;
    const scaleY = rect.height > 0 ? geometry.gridAreaHeight / rect.height : 1;
    const relX = (event.clientX - rect.left) * scaleX;
    const relY = (event.clientY - rect.top) * scaleY;

    return {
      col: resolveNearestTrackIndex(relX, geometry.colOffsets, geometry.colWidths),
      row: resolveNearestTrackIndex(relY, geometry.rowOffsets, geometry.rowHeights),
    };
  };

  const handleGridDragOver = (event: DragEvent) => {
    if (isSimulate) {
      return;
    }
    const cell = resolveGridCellFromDragEvent(event);
    if (!cell) {
      return;
    }
    event.preventDefault();
    const preview = computeDragFootprint(activeDrag, cell);
    if (preview && !preview.valid) {
      event.dataTransfer.dropEffect = 'none';
    } else if (activeDrag?.kind === 'canvas-tile') {
      event.dataTransfer.dropEffect = 'move';
    } else {
      event.dataTransfer.dropEffect = 'copy';
    }
    setDropPreview(preview);
  };

  const handleGridDrop = (event: DragEvent) => {
    if (isSimulate) {
      return;
    }
    event.preventDefault();
    const cell = resolveGridCellFromDragEvent(event);
    const item = parseDragData(event) ?? activeDrag;
    setDropPreview(null);
    onEndDrag();

    if (!item || !cell) {
      return;
    }

    if (item.kind === 'canvas-tile') {
      onMoveTile(item.tileId, cell.col - item.grabOffsetCol, cell.row - item.grabOffsetRow);
    } else {
      onDropCatalogItem(item, cell);
    }
  };

  const handleTileDragStart = (
    tile: TileInstance,
    grabOffsetCol: number,
    grabOffsetRow: number,
    event: DragEvent<HTMLDivElement>
  ) => {
    if (isSimulate) {
      event.preventDefault();
      return;
    }
    const dragItem: CanvasDragItem = {
      kind: 'canvas-tile',
      tileId: tile.id,
      grabOffsetCol,
      grabOffsetRow,
    };
    event.dataTransfer.setData(DRAG_MIME_TYPE, JSON.stringify(dragItem));
    event.dataTransfer.effectAllowed = 'move';
    onStartDragTile(dragItem);
  };

  const isCellInPreview = (col: number, row: number): boolean => {
    if (!dropPreview) {
      return false;
    }
    const { rect } = dropPreview;
    return (
      col >= rect.col &&
      col < rect.col + rect.colSpan &&
      row >= rect.row &&
      row < rect.row + rect.rowSpan
    );
  };

  return (
    <main
      className="stitch-bench-grid relative flex min-w-0 flex-1 flex-col items-center justify-center overflow-auto rounded-[22px] border border-white/[0.07] bg-[#0c0e13] p-5"
      onClick={() => onSelectTile(null)}
    >
      {/* Stage Sub-toolbar */}
      <div
        className="mb-3.5 flex w-full max-w-[520px] flex-wrap items-center justify-between gap-2"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center gap-2 text-xs">
          <span className="stitch-mono inline-flex items-center gap-2 rounded-full border border-white/[0.1] bg-[#14171f]/90 px-3 py-1 text-[11px] uppercase tracking-[0.1em] text-[#f2f3f5]/82">
            <span className="h-1.5 w-1.5 rounded-full bg-[#7c74ff]" aria-hidden="true" />
            {board.width}×{board.height}
          </span>
          <span className="stitch-mono rounded-full border border-white/[0.1] bg-[#14171f]/90 px-3 py-1 text-[11px] uppercase tracking-[0.1em] text-[#f2f3f5]/70">
            {project.grid.cols}×{project.grid.rows} Grid
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Edit / Simulate Mode Switcher */}
          <div
            role="group"
            aria-label="Canvas interaction mode"
            className="inline-flex items-center gap-0.5 rounded-full border border-white/[0.1] bg-[#14171f] p-0.5"
          >
            <button
              type="button"
              aria-pressed={!isSimulate}
              onClick={() => {
                simulation.closeDimmerModal();
                simulation.wakePanel();
                setMode('edit');
              }}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition ${
                !isSimulate
                  ? 'bg-[#f2f3f5] text-[#07060c]'
                  : 'text-[#f2f3f5]/62 hover:text-[#f2f3f5]'
              }`}
            >
              <MdiIcon path={mdiCursorDefaultClickOutline} size={13} />
              Edit
            </button>
            <button
              type="button"
              aria-pressed={isSimulate}
              onClick={() => setMode('simulate')}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition ${
                isSimulate
                  ? 'bg-[#f2f3f5] text-[#07060c]'
                  : 'text-[#f2f3f5]/62 hover:text-[#f2f3f5]'
              }`}
            >
              {isSimulate && (
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
              )}
              <MdiIcon path={mdiGestureTap} size={13} />
              Simulate
            </button>
          </div>

          {/* Theme Switcher */}
          <div className="inline-flex items-center gap-0.5 rounded-full border border-white/[0.1] bg-[#14171f] p-0.5">
            <button
              type="button"
              onClick={() => onThemeChange('dark')}
              className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium transition ${
                isDark
                  ? 'bg-[#f2f3f5] text-[#07060c]'
                  : 'text-[#f2f3f5]/62 hover:text-[#f2f3f5]'
              }`}
            >
              <MdiIcon path={mdiWeatherNight} size={13} />
              Dark
            </button>
            <button
              type="button"
              onClick={() => onThemeChange('light')}
              className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium transition ${
                !isDark
                  ? 'bg-[#f2f3f5] text-[#07060c]'
                  : 'text-[#f2f3f5]/62 hover:text-[#f2f3f5]'
              }`}
            >
              <MdiIcon path={mdiWhiteBalanceSunny} size={13} />
              Light
            </button>
          </div>
        </div>
      </div>

      {/* Simulation Controls Strip */}
      {isSimulate && (
        <div
          className="mb-3 flex w-full max-w-[520px] flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/[0.1] bg-[#14171f]/95 px-3.5 py-2 text-xs"
          onClick={(event) => event.stopPropagation()}
        >
          <div className="flex items-center gap-2">
            <MdiIcon path={mdiAlertCircleOutline} size={14} className="text-[#7c74ff]" />
            <label htmlFor="sim-unavailable-select" className="text-[11px] font-medium text-[#f2f3f5]/80">
              Simulate offline:
            </label>
            <select
              id="sim-unavailable-select"
              aria-label="Simulate unavailable fault"
              value={simulation.faultSelectionValue}
              onChange={(event) => simulation.setUnavailableFault(event.target.value)}
              className="rounded-full border border-white/[0.12] bg-[#0b0c10] px-3 py-1 text-[11px] text-[#f2f3f5] outline-none transition focus:border-[#7c74ff]"
            >
              <option value="none">None</option>
              {faultTargetOptions.length > 0 && (
                <option value="all">All tiles</option>
              )}
              {faultTargetOptions.map((opt) => (
                <option key={opt.key} value={opt.key}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {hasWifiHeaderItem && (
            <div className="flex items-center gap-1.5">
              <label htmlFor="sim-wifi-select" className="text-[11px] font-medium text-[#f2f3f5]/80">
                Wi-Fi:
              </label>
              <select
                id="sim-wifi-select"
                aria-label="Simulate Wi-Fi signal"
                value={simulation.simWifiPreset}
                onChange={(event) =>
                  simulation.setSimWifiPreset(event.target.value as SimWifiPreset)
                }
                className="rounded-full border border-white/[0.12] bg-[#0b0c10] px-2.5 py-1 text-[11px] text-[#f2f3f5] outline-none transition focus:border-[#7c74ff]"
              >
                <option value="strong">Strong (-52 dBm)</option>
                <option value="weak">Weak (-78 dBm)</option>
                <option value="offline">Offline</option>
              </select>
            </div>
          )}

          <div className="flex items-center gap-2">
            {hasAnyPinTile && (
              <span className="stitch-mono rounded-full border border-white/[0.12] bg-[#0b0c10] px-2.5 py-1 text-[10px] text-[#f2f3f5]/75">
                PIN: 1234
              </span>
            )}
            {isLiveStreamActive && (
              <span
                title="Receiving live state updates from Home Assistant; interactions here remain local preview only"
                className="stitch-mono inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2.5 py-1 text-[10px] font-medium text-emerald-200"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
                Live HA stream · Read-only
              </span>
            )}
            <button
              type="button"
              onClick={simulation.resetSimulation}
              className="inline-flex items-center gap-1 rounded-full border border-white/[0.12] bg-[#1c202a] px-3 py-1 text-[11px] font-medium text-[#f2f3f5] transition hover:border-white/25 hover:bg-[#252a36]"
            >
              <MdiIcon path={mdiRefresh} size={13} />
              Reset
            </button>
          </div>
        </div>
      )}

      {/* Page Tab Bar */}
      {onAddPage && onRenamePage && onReorderPage && onDuplicatePage && onDeletePage && (
        <PageTabBar
          pages={project.pages}
          activePageId={activePage?.id ?? resolvedActivePageId}
          onSelectPage={handleSelectPageById}
          onAddPage={onAddPage}
          onRenamePage={onRenamePage}
          onReorderPage={onReorderPage}
          onDuplicatePage={onDuplicatePage}
          onDeletePage={onDeletePage}
        />
      )}

      {/* Hardware Bezel + Exact Board Viewport (480x480) */}
      <div
        ref={bezelMeasureRef}
        className="flex w-full justify-center"
        onClick={(event) => event.stopPropagation()}
      >
        <div
          style={{
            width: scaledBezelWidth,
            height: scaledBezelHeight,
          }}
          className="relative shrink-0"
        >
          <div
            style={{
              width: bezelWidth,
              height: bezelHeight,
              padding: bezelPadPx,
              transform: bezelScale < 1 ? `scale(${bezelScale})` : undefined,
              transformOrigin: 'top left',
            }}
            className="rounded-[28px] border border-white/[0.11] bg-[#16181f] shadow-[0_24px_60px_rgba(0,0,0,0.65)] ring-1 ring-black/60"
          >
            <div
              style={{
                width: geometry.screenWidth,
                height: geometry.screenHeight,
                borderRadius: GEOMETRY_TOKENS.screenRadiusPx,
                backgroundColor: palette.screenBg,
                borderColor: palette.screenBorder,
                borderWidth: GEOMETRY_TOKENS.tileBorderWidthPx,
                borderStyle: 'solid',
                color: palette.textPrimary,
              }}
              onDragLeave={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                  setDropPreview(null);
                }
              }}
              className="relative flex flex-col overflow-hidden transition-colors"
            >
          {/* Optional Slim Top Header */}
          {project.showHeader && (
            <PanelHeader
              project={project}
              pageIndex={activePageIndex}
              panelTheme={theme}
              mode={mode}
              entitiesById={entitiesById}
              simulation={simulation}
              isSelected={isHeaderSelected}
              activeDrag={activeDrag}
              onSelectHeader={onSelectHeader}
              onSelectPage={handleSelectPageByIndex}
              onDropCatalogEntity={onDropCatalogEntityOnHeader}
              onEndDrag={onEndDrag}
            />
          )}

          {/* Snap-to-Grid Canvas Surface (Exact Integer Pixel Tracks) */}
          <div
            ref={gridSurfaceRef}
            onDragOver={handleGridDragOver}
            onDrop={handleGridDrop}
            onPointerDownCapture={(event: PointerEvent<HTMLDivElement>) => {
              if (!isSimulate || project.pages.length <= 1) {
                return;
              }
              const target = event.target as Element | null;
              if (target?.closest('[role="slider"], [data-no-page-swipe="true"]')) {
                swipeStartRef.current = null;
                return;
              }
              swipeStartRef.current = { x: event.clientX, y: event.clientY };
            }}
            onPointerUpCapture={(event: PointerEvent<HTMLDivElement>) => {
              if (!isSimulate || !swipeStartRef.current || project.pages.length <= 1) {
                swipeStartRef.current = null;
                return;
              }
              const dx = event.clientX - swipeStartRef.current.x;
              const dy = event.clientY - swipeStartRef.current.y;
              swipeStartRef.current = null;
              if (Math.abs(dx) >= 48 && Math.abs(dx) > Math.abs(dy) * 1.5) {
                handleSelectPageByIndex(activePageIndex + (dx < 0 ? 1 : -1));
              }
            }}
            className="relative grid min-h-0 flex-1"
            style={{
              padding: geometry.gridPad,
              gap: geometry.gridGap,
              gridTemplateColumns: geometry.colWidths.map((w) => `${w}px`).join(' '),
              gridTemplateRows: geometry.rowHeights.map((h) => `${h}px`).join(' '),
            }}
          >
            {/* Background Grid Drop Slots (Edit mode only) */}
            {!isSimulate &&
              Array.from({ length: project.grid.rows }).map((_, row) =>
                Array.from({ length: project.grid.cols }).map((__, col) => {
                  const highlighted = isCellInPreview(col, row);
                  const highlightClass = highlighted
                    ? dropPreview?.valid
                      ? 'border-emerald-500/80 bg-emerald-500/15'
                      : 'border-rose-500/80 bg-rose-500/15'
                    : '';

                  return (
                    <div
                      key={`slot-${row}-${col}`}
                      data-grid-slot={`${col},${row}`}
                      style={{
                        gridColumn: `${col + 1} / span 1`,
                        gridRow: `${row + 1} / span 1`,
                        borderRadius: GEOMETRY_TOKENS.tileRadiusPx,
                        ...(highlighted
                          ? {}
                          : {
                              backgroundColor: palette.emptySlotBg,
                              borderColor: palette.emptySlotBorder,
                            }),
                      }}
                      onClick={() => onSelectTile(null)}
                      className={`border border-dashed transition-colors ${highlightClass}`}
                    />
                  );
                })
              )}

            {/* Placed Tiles */}
            {displayTiles.map((tile) => {
              const entity = tile.entityId ? entitiesById.get(tile.entityId) : undefined;
              const simState = simulation.getTileSimState(tile, entity);

              return (
                <TileCard
                  key={tile.id}
                  tile={tile}
                  entity={entity}
                  pages={project.pages}
                  panelTheme={theme}
                  mode={mode}
                  isSelected={tile.id === selectedTileId}
                  simState={simState}
                  onSelect={onSelectTile}
                  onDragStartTile={handleTileDragStart}
                  onDragEndTile={() => {
                    setDropPreview(null);
                    onEndDrag();
                  }}
                  onSimToggle={() => simulation.toggleTile(tile, entity)}
                  onSimOpenDimmerModal={() => simulation.openDimmerModal(tile, entity)}
                  onSimBrightnessChange={(value) => simulation.setBrightness(tile, entity, value)}
                  onSimCoverPositionChange={(value) =>
                    simulation.setCoverPosition(tile, entity, value)
                  }
                  onSimCoverCommand={(command) =>
                    simulation.runCoverCommand(tile, entity, command)
                  }
                  onSimAction={() => simulation.runAction(tile, entity)}
                  onSimOpenClimateModal={() => simulation.openClimateModal(tile, entity)}
                  onSimClimateStep={(delta) => simulation.stepClimateTargetTemp(tile, entity, delta)}
                  onSimClimateTempChange={(temp) =>
                    simulation.setClimateTargetTemp(tile, entity, temp)
                  }
                  onSimClimateModeChange={(nextMode) =>
                    simulation.setClimateHvacMode(tile, entity, nextMode)
                  }
                  onSimFanToggle={() => simulation.toggleFan(tile, entity)}
                  onSimFanSpeedChange={(pct) => simulation.setFanPercentage(tile, entity, pct)}
                  onSimFanOscillateToggle={() => simulation.toggleFanOscillate(tile, entity)}
                  onSimFanPresetCycle={() => simulation.cycleFanPreset(tile, entity)}
                  onSimLockToggle={() => simulation.toggleLock(tile, entity)}
                  onSimRequestPin={(command) => simulation.openPinModal(tile, entity, command)}
                  onSimMediaPlayPause={() => simulation.toggleMediaPlayPause(tile, entity)}
                  onSimMediaVolumeChange={(vol) => simulation.setMediaVolume(tile, entity, vol)}
                  onSimMediaMuteToggle={() => simulation.toggleMediaMute(tile, entity)}
                  onSimNavigatePage={(navTile) => {
                    const dir = navTile.options?.pageNavDirection ?? 'target';
                    if (dir === 'next') {
                      handleSelectPageByIndex(activePageIndex + 1);
                    } else if (dir === 'previous') {
                      handleSelectPageByIndex(activePageIndex - 1);
                    } else if (navTile.options?.targetPageId) {
                      const targetExists = project.pages.some(
                        (p) => p.id === navTile.options?.targetPageId
                      );
                      if (targetExists) {
                        handleSelectPageById(navTile.options.targetPageId);
                      }
                    } else {
                      handleSelectPageByIndex(activePageIndex + 1);
                    }
                  }}
                />
              );
            })}

            {/* Empty State Hint */}
            {displayTiles.length === 0 && !activeDrag && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-8 text-center">
                <div
                  className="max-w-xs border px-4 py-3"
                  style={{
                    borderRadius: GEOMETRY_TOKENS.tileRadiusPx,
                    backgroundColor: palette.tileBg,
                    borderColor: palette.tileBorder,
                    color: palette.textPrimary,
                  }}
                >
                  <p style={fontTokenToCss(INTER_FONT_TOKENS.labelWide)}>
                    Drag entities here
                  </p>
                  <p
                    className="mt-1"
                    style={{
                      ...fontTokenToCss(INTER_FONT_TOKENS.labelCompact),
                      color: palette.textMuted,
                    }}
                  >
                    Or click + in the sidebar to place on the {project.grid.cols}×{project.grid.rows} grid.
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* 1x1 & Color/RGB Dimmer Long-Press Modal Overlay */}
          {activeModalTile && activeModalSimState && (
            <DimmerModal
              tile={activeModalTile}
              panelTheme={theme}
              isOn={activeModalSimState.isOn}
              brightness={activeModalSimState.brightness}
              supportsColorTemp={lightSupportsColorTemp(activeModalEntity, activeModalTile)}
              supportsRgb={lightSupportsRgb(activeModalEntity, activeModalTile)}
              minKelvin={
                activeModalTile.options?.minKelvin ??
                activeModalEntity?.attributes.minKelvin ??
                2000
              }
              maxKelvin={
                activeModalTile.options?.maxKelvin ??
                activeModalEntity?.attributes.maxKelvin ??
                6500
              }
              colorTempKelvin={activeModalSimState.colorTempKelvin}
              rgbColor={activeModalSimState.rgbColor ?? undefined}
              onToggle={() => simulation.toggleTile(activeModalTile, activeModalEntity)}
              onBrightnessChange={(value) =>
                simulation.setBrightness(activeModalTile, activeModalEntity, value)
              }
              onColorTempChange={(kelvin) =>
                simulation.setColorTempKelvin(activeModalTile, activeModalEntity, kelvin)
              }
              onRgbColorSelect={(rgb) =>
                simulation.setLightRgbColor(activeModalTile, activeModalEntity, rgb)
              }
              onClose={simulation.closeDimmerModal}
            />
          )}

          {/* Thermostat Modal Overlay */}
          {activeClimateModalTile && activeClimateModalSimState && (
            <ThermostatModal
              tile={activeClimateModalTile}
              panelTheme={theme}
              hvacMode={activeClimateModalSimState.hvacMode}
              currentTemp={activeClimateModalSimState.currentTemp}
              targetTemp={activeClimateModalSimState.targetTemp}
              hvacModes={
                activeClimateModalTile.options?.hvacModes ??
                activeClimateModalEntity?.attributes.hvacModes ??
                ['heat', 'cool', 'auto', 'off']
              }
              onStepTemp={(delta) =>
                simulation.stepClimateTargetTemp(
                  activeClimateModalTile,
                  activeClimateModalEntity,
                  delta
                )
              }
              onTargetTempChange={(temp) =>
                simulation.setClimateTargetTemp(
                  activeClimateModalTile,
                  activeClimateModalEntity,
                  temp
                )
              }
              onHvacModeChange={(nextMode) =>
                simulation.setClimateHvacMode(
                  activeClimateModalTile,
                  activeClimateModalEntity,
                  nextMode
                )
              }
              onClose={simulation.closeClimateModal}
            />
          )}

          {/* Safety PIN Modal Overlay */}
          {activePinModalTile && simulation.pendingPinCommand && (
            <SafetyPinModal
              title={activePinModalTile.label}
              actionLabel={
                simulation.pendingPinCommand === 'toggle_lock'
                  ? 'Confirm lock action'
                  : simulation.pendingPinCommand === 'open'
                    ? 'Confirm open'
                    : 'Confirm close'
              }
              panelTheme={theme}
              onConfirm={() => {
                const cmd = simulation.pendingPinCommand;
                if (cmd === 'toggle_lock') {
                  simulation.toggleLock(activePinModalTile, activePinModalEntity);
                } else if (cmd) {
                  simulation.runCoverCommand(activePinModalTile, activePinModalEntity, cmd);
                }
                simulation.closePinModal();
              }}
              onClose={simulation.closePinModal}
            />
          )}

          {/* Simulated Backlight-Off Screen Sleep Veil (Tap to Wake) */}
          {isSimulate && simulation.isSleeping && (
            <button
              type="button"
              data-testid="panel-sleep-veil"
              aria-label="Screen asleep — tap to wake"
              onClick={simulation.wakePanel}
              className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-1.5 bg-[#050608]/92 text-center transition-opacity"
            >
              <span className="stitch-mono text-[11px] uppercase tracking-[0.14em] text-white/55">
                Backlight Off
              </span>
              <span className="text-xs text-white/40">Tap screen to wake</span>
            </button>
          )}
            </div>
          </div>
        </div>
      </div>

      <p className="stitch-mono mt-3.5 text-center text-[11px] text-[#f2f3f5]/48">
        {isSimulate
          ? 'Tap to toggle · Hold 1×1 dimmers for brightness · Drag sliders'
          : 'Drag tiles to move · Click empty space for project settings'}
      </p>
    </main>
  );
}
