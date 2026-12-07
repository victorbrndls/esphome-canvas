import { DragEvent, useMemo, useRef, useState } from 'react';
import {
  mdiAlertCircleOutline,
  mdiChip,
  mdiCursorDefaultClickOutline,
  mdiGestureTap,
  mdiRefresh,
  mdiWeatherNight,
  mdiWhiteBalanceSunny,
} from '@mdi/js';
import { getBoardPreset } from '../../data/boards';
import { HaCatalogEntity, PANEL_CONTROLS, findMockEntity } from '../../data/mockEntities';
import { CanvasMode, getSimBindingKey, usePanelSimulation } from '../../hooks/usePanelSimulation';
import {
  GEOMETRY_TOKENS,
  INTER_FONT_TOKENS,
  THEME_PALETTES,
  computeCanvasGeometry,
  fontTokenToCss,
} from '../../tokens/designTokens';
import { CanvasProject, ThemeMode, TileInstance } from '../../types/project';
import { GridRect, canPlaceTile } from '../../utils/gridLayout';
import {
  resolveCatalogDropSpan,
  resolveEntityTileBlueprint,
  resolvePanelControlBlueprint,
} from '../../utils/tileCatalog';
import { MdiIcon } from '../MdiIcon';
import { DimmerModal } from './DimmerModal';
import { TileCard } from './TileCard';
import { CanvasDragItem, DRAG_MIME_TYPE, isCanvasDragItem } from './dragTypes';

interface CanvasStageProps {
  project: CanvasProject;
  tiles: TileInstance[];
  entitiesById: ReadonlyMap<string, HaCatalogEntity>;
  selectedTileId: string | null;
  previewTheme: ThemeMode;
  mode?: CanvasMode;
  activeDrag: CanvasDragItem | null;
  onModeChange?: (mode: CanvasMode) => void;
  onPreviewThemeChange: (theme: ThemeMode) => void;
  onSelectTile: (tileId: string | null) => void;
  onStartDragTile: (dragItem: CanvasDragItem) => void;
  onEndDrag: () => void;
  onDropCatalogItem: (item: CanvasDragItem, cell: { col: number; row: number }) => void;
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
  tiles,
  entitiesById,
  selectedTileId,
  previewTheme,
  mode: controlledMode,
  activeDrag,
  onModeChange,
  onPreviewThemeChange,
  onSelectTile,
  onStartDragTile,
  onEndDrag,
  onDropCatalogItem,
  onMoveTile,
}: CanvasStageProps) {
  const board = getBoardPreset(project.boardId);
  const [dropPreview, setDropPreview] = useState<DropPreview | null>(null);
  const [uncontrolledMode, setUncontrolledMode] = useState<CanvasMode>('edit');
  const gridSurfaceRef = useRef<HTMLDivElement | null>(null);

  const mode = controlledMode ?? uncontrolledMode;
  const setMode = (nextMode: CanvasMode) => {
    setDropPreview(null);
    if (controlledMode === undefined) {
      setUncontrolledMode(nextMode);
    }
    onModeChange?.(nextMode);
  };

  const isDark = previewTheme === 'dark';
  const isSimulate = mode === 'simulate';
  const palette = THEME_PALETTES[previewTheme];
  const geometry = useMemo(
    () => computeCanvasGeometry(board, project.grid, project.showHeader),
    [board, project.grid, project.showHeader]
  );

  const simulation = usePanelSimulation({
    tiles,
    entitiesById,
    onToggleTheme: () => onPreviewThemeChange(isDark ? 'light' : 'dark'),
  });

  const faultTargetOptions = useMemo(() => {
    const seen = new Set<string>();
    const options: Array<{ key: string; label: string }> = [];
    for (const tile of tiles) {
      if (tile.type === 'theme_toggle') {
        continue;
      }
      const key = getSimBindingKey(tile);
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      options.push({ key, label: tile.label });
    }
    return options;
  }, [tiles]);

  const activeModalTile = isSimulate && simulation.activeDimmerModalTileId
    ? tiles.find((tile) => tile.id === simulation.activeDimmerModalTileId) ?? null
    : null;
  const activeModalEntity = activeModalTile?.entityId
    ? entitiesById.get(activeModalTile.entityId)
    : undefined;
  const activeModalSimState = activeModalTile
    ? simulation.getTileSimState(activeModalTile, activeModalEntity)
    : null;

  const computeDragFootprint = (
    dragItem: CanvasDragItem | null,
    cell: { col: number; row: number }
  ): DropPreview | null => {
    if (!dragItem || isSimulate) {
      return null;
    }

    if (dragItem.kind === 'canvas-tile') {
      const tile = tiles.find((item) => item.id === dragItem.tileId);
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
        valid: canPlaceTile(tiles, rect, project.grid, tile.id),
      };
    }

    if (dragItem.kind === 'catalog-control') {
      const control = PANEL_CONTROLS.find((item) => item.type === dragItem.controlType);
      if (!control) {
        return null;
      }
      const blueprint = resolvePanelControlBlueprint(control);
      const resolvedSpan = resolveCatalogDropSpan(blueprint, cell, tiles, project.grid);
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
    }

    const entity = entitiesById.get(dragItem.entityId) ?? findMockEntity(dragItem.entityId);
    if (!entity) {
      return null;
    }
    const blueprint = resolveEntityTileBlueprint(entity);
    const resolvedSpan = resolveCatalogDropSpan(blueprint, cell, tiles, project.grid);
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
      className="flex min-w-0 flex-1 flex-col items-center justify-center overflow-auto bg-[#0b0c0f] p-6"
      onClick={() => onSelectTile(null)}
    >
      {/* Stage Sub-toolbar */}
      <div
        className="mb-3 flex w-full max-w-[520px] flex-wrap items-center justify-between gap-2"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center gap-2 text-xs text-zinc-400">
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900/80 px-2.5 py-1 font-medium text-zinc-200">
            <MdiIcon path={mdiChip} size={14} className="text-amber-400" />
            {board.width}×{board.height}
          </span>
          <span className="rounded-lg border border-zinc-800 bg-zinc-900/80 px-2.5 py-1 font-medium text-zinc-300">
            {project.grid.cols}×{project.grid.rows} Grid
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Edit / Simulate Mode Switcher */}
          <div
            role="group"
            aria-label="Canvas interaction mode"
            className="flex items-center gap-1 rounded-xl border border-zinc-800 bg-zinc-900/90 p-1"
          >
            <button
              type="button"
              aria-pressed={!isSimulate}
              onClick={() => {
                simulation.closeDimmerModal();
                setMode('edit');
              }}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                !isSimulate
                  ? 'bg-amber-500/20 text-amber-300'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <MdiIcon path={mdiCursorDefaultClickOutline} size={13} />
              Edit
            </button>
            <button
              type="button"
              aria-pressed={isSimulate}
              onClick={() => setMode('simulate')}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                isSimulate
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <MdiIcon path={mdiGestureTap} size={13} />
              Simulate
            </button>
          </div>

          {/* Theme Switcher */}
          <div className="flex items-center gap-1 rounded-xl border border-zinc-800 bg-zinc-900/90 p-1">
            <button
              type="button"
              onClick={() => onPreviewThemeChange('dark')}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                isDark
                  ? 'bg-zinc-800 text-zinc-100'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <MdiIcon path={mdiWeatherNight} size={13} />
              Dark
            </button>
            <button
              type="button"
              onClick={() => onPreviewThemeChange('light')}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                !isDark
                  ? 'bg-zinc-100 text-zinc-900'
                  : 'text-zinc-400 hover:text-zinc-200'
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
          className="mb-3 flex w-full max-w-[520px] flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/25 bg-zinc-900/90 px-3 py-2 text-xs"
          onClick={(event) => event.stopPropagation()}
        >
          <div className="flex items-center gap-2">
            <MdiIcon path={mdiAlertCircleOutline} size={14} className="text-amber-400" />
            <label htmlFor="sim-unavailable-select" className="text-[11px] font-medium text-zinc-300">
              Unavailable Fault:
            </label>
            <select
              id="sim-unavailable-select"
              aria-label="Simulate unavailable fault"
              value={simulation.faultSelectionValue}
              onChange={(event) => simulation.setUnavailableFault(event.target.value)}
              className="rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1 text-[11px] text-zinc-200 outline-none focus:border-amber-500/70"
            >
              <option value="none">None (All online)</option>
              {faultTargetOptions.length > 0 && (
                <option value="all">All entity tiles</option>
              )}
              {faultTargetOptions.map((opt) => (
                <option key={opt.key} value={opt.key}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={simulation.resetSimulation}
            className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1 text-[11px] font-medium text-zinc-200 transition hover:border-zinc-600 hover:bg-zinc-800"
          >
            <MdiIcon path={mdiRefresh} size={13} />
            Reset
          </button>
        </div>
      )}

      {/* Hardware Bezel + Exact Board Viewport (480x480) */}
      <div
        className="rounded-[28px] border border-zinc-800 bg-zinc-900/90 p-4 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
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
            <header
              onClick={() => {
                if (!isSimulate) {
                  onSelectTile(null);
                }
              }}
              style={{
                height: geometry.headerHeight,
                paddingInline: GEOMETRY_TOKENS.headerPadXPx,
                backgroundColor: palette.headerBg,
                borderBottom: `${GEOMETRY_TOKENS.headerBorderBottomPx}px solid ${palette.headerBorder}`,
                color: palette.headerText,
              }}
              className="flex shrink-0 items-center justify-between"
            >
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className="shrink-0 rounded-full"
                  style={{
                    width: GEOMETRY_TOKENS.headerStatusDotPx,
                    height: GEOMETRY_TOKENS.headerStatusDotPx,
                    backgroundColor: palette.statusOnline,
                  }}
                />
                <span className="truncate" style={fontTokenToCss(INTER_FONT_TOKENS.labelWide)}>
                  {project.name}
                </span>
              </div>
              <span
                className="font-mono"
                style={{
                  ...fontTokenToCss(INTER_FONT_TOKENS.labelCompact),
                  color: palette.headerMutedText,
                }}
              >
                14:30
              </span>
            </header>
          )}

          {/* Snap-to-Grid Canvas Surface (Exact Integer Pixel Tracks) */}
          <div
            ref={gridSurfaceRef}
            onDragOver={handleGridDragOver}
            onDrop={handleGridDrop}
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
            {tiles.map((tile) => {
              const entity = tile.entityId ? entitiesById.get(tile.entityId) : undefined;
              const simState = simulation.getTileSimState(tile, entity);

              return (
                <TileCard
                  key={tile.id}
                  tile={tile}
                  entity={entity}
                  panelTheme={previewTheme}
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
                />
              );
            })}

            {/* Empty State Hint */}
            {tiles.length === 0 && !activeDrag && (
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
                    Drag entities or Panel Controls here
                  </p>
                  <p
                    className="mt-1"
                    style={{
                      ...fontTokenToCss(INTER_FONT_TOKENS.labelCompact),
                      color: palette.textMuted,
                    }}
                  >
                    Tiles snap to the {project.grid.cols}×{project.grid.rows} grid automatically.
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* 1x1 Dimmer Long-Press Modal Overlay */}
          {activeModalTile && activeModalSimState && (
            <DimmerModal
              tile={activeModalTile}
              panelTheme={previewTheme}
              isOn={activeModalSimState.isOn}
              brightness={activeModalSimState.brightness}
              onToggle={() => simulation.toggleTile(activeModalTile, activeModalEntity)}
              onBrightnessChange={(value) =>
                simulation.setBrightness(activeModalTile, activeModalEntity, value)
              }
              onClose={simulation.closeDimmerModal}
            />
          )}
        </div>
      </div>

      <p className="mt-3 text-[11px] text-zinc-500">
        {isSimulate
          ? 'Simulate mode: Tap to toggle · Hold 1×1 dimmers (400ms) for modal · Drag inline sliders'
          : 'Click empty space to edit Project Settings · Drag tiles to reposition · Resize in Inspector'}
      </p>
    </main>
  );
}
