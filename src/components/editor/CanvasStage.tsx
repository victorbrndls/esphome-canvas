import { DragEvent, useState } from 'react';
import { mdiChip, mdiWeatherNight, mdiWhiteBalanceSunny } from '@mdi/js';
import { getBoardPreset } from '../../data/boards';
import { HaCatalogEntity, findMockEntity, PANEL_CONTROLS } from '../../data/mockEntities';
import { CanvasProject, ThemeMode, TileInstance } from '../../types/project';
import { GridRect, canPlaceTile } from '../../utils/gridLayout';
import {
  resolveCatalogDropSpan,
  resolveEntityTileBlueprint,
  resolvePanelControlBlueprint,
} from '../../utils/tileCatalog';
import { MdiIcon } from '../MdiIcon';
import { CanvasDragItem, DRAG_MIME_TYPE } from './dragTypes';
import { TileCard } from './TileCard';

interface CanvasStageProps {
  project: CanvasProject;
  tiles: TileInstance[];
  entitiesById: ReadonlyMap<string, HaCatalogEntity>;
  selectedTileId: string | null;
  previewTheme: ThemeMode;
  activeDrag: CanvasDragItem | null;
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
    const raw = event.dataTransfer.getData(DRAG_MIME_TYPE);
    if (!raw) {
      return null;
    }
    return JSON.parse(raw) as CanvasDragItem;
  } catch {
    return null;
  }
}

export function CanvasStage({
  project,
  tiles,
  entitiesById,
  selectedTileId,
  previewTheme,
  activeDrag,
  onPreviewThemeChange,
  onSelectTile,
  onStartDragTile,
  onEndDrag,
  onDropCatalogItem,
  onMoveTile,
}: CanvasStageProps) {
  const board = getBoardPreset(project.boardId);
  const [dropPreview, setDropPreview] = useState<DropPreview | null>(null);

  const isDark = previewTheme === 'dark';

  const computeDragFootprint = (
    dragItem: CanvasDragItem | null,
    cell: { col: number; row: number }
  ): DropPreview | null => {
    if (!dragItem) {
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

  const handleCellDragOver = (event: DragEvent, col: number, row: number) => {
    event.preventDefault();
    const preview = computeDragFootprint(activeDrag, { col, row });
    event.dataTransfer.dropEffect = preview?.valid ? 'move' : 'none';
    setDropPreview(preview);
  };

  const handleCellDrop = (event: DragEvent, col: number, row: number) => {
    event.preventDefault();
    const item = parseDragData(event) ?? activeDrag;
    setDropPreview(null);
    onEndDrag();

    if (!item) {
      return;
    }

    if (item.kind === 'canvas-tile') {
      onMoveTile(item.tileId, col - item.grabOffsetCol, row - item.grabOffsetRow);
    } else {
      onDropCatalogItem(item, { col, row });
    }
  };

  const handleTileDragStart = (
    tile: TileInstance,
    grabOffsetCol: number,
    grabOffsetRow: number,
    event: DragEvent<HTMLDivElement>
  ) => {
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
        className="mb-4 flex w-full max-w-[520px] flex-wrap items-center justify-between gap-2"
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

        <div className="flex items-center gap-1 rounded-xl border border-zinc-800 bg-zinc-900/90 p-1">
          <span className="px-2 text-[11px] font-medium text-zinc-400">Preview:</span>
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

      {/* Hardware Bezel + Exact Board Viewport (480x480) */}
      <div
        className="rounded-[28px] border border-zinc-800 bg-zinc-900/90 p-4 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div
          style={{ width: board.width, height: board.height }}
          onDragLeave={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
              setDropPreview(null);
            }
          }}
          className={`relative flex flex-col overflow-hidden rounded-2xl border transition-colors ${
            isDark
              ? 'border-zinc-800 bg-[#101216] text-zinc-100'
              : 'border-zinc-300 bg-[#f3f4f6] text-zinc-900'
          }`}
        >
          {/* Optional Slim Top Header */}
          {project.showHeader && (
            <header
              onClick={() => onSelectTile(null)}
              className={`flex h-9 shrink-0 items-center justify-between border-b px-4 text-xs ${
                isDark
                  ? 'border-zinc-800/80 bg-[#14171c] text-zinc-200'
                  : 'border-zinc-200 bg-white/80 text-zinc-800'
              }`}
            >
              <div className="flex items-center gap-2 font-semibold">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                <span className="truncate">{project.name}</span>
              </div>
              <span className={`font-mono text-[11px] ${isDark ? 'text-zinc-400' : 'text-zinc-500'}`}>
                14:30
              </span>
            </header>
          )}

          {/* Snap-to-Grid Canvas Surface */}
          <div
            className="relative grid min-h-0 flex-1 gap-2.5 p-3"
            style={{
              gridTemplateColumns: `repeat(${project.grid.cols}, minmax(0, 1fr))`,
              gridTemplateRows: `repeat(${project.grid.rows}, minmax(0, 1fr))`,
            }}
          >
            {/* Background Grid Drop Slots */}
            {Array.from({ length: project.grid.rows }).map((_, row) =>
              Array.from({ length: project.grid.cols }).map((__, col) => {
                const highlighted = isCellInPreview(col, row);
                const highlightClass = highlighted
                  ? dropPreview?.valid
                    ? 'border-emerald-500/80 bg-emerald-500/15'
                    : 'border-rose-500/80 bg-rose-500/15'
                  : isDark
                    ? 'border-zinc-800/70 bg-zinc-900/35 hover:border-zinc-700'
                    : 'border-zinc-300/80 bg-zinc-200/45 hover:border-zinc-400';

                return (
                  <div
                    key={`slot-${row}-${col}`}
                    style={{
                      gridColumn: `${col + 1} / span 1`,
                      gridRow: `${row + 1} / span 1`,
                    }}
                    onClick={() => onSelectTile(null)}
                    onDragOver={(event) => handleCellDragOver(event, col, row)}
                    onDrop={(event) => handleCellDrop(event, col, row)}
                    className={`rounded-2xl border border-dashed transition-colors ${highlightClass}`}
                  />
                );
              })
            )}

            {/* Placed Tiles */}
            {tiles.map((tile) => (
              <TileCard
                key={tile.id}
                tile={tile}
                entity={tile.entityId ? entitiesById.get(tile.entityId) : undefined}
                panelTheme={previewTheme}
                isSelected={tile.id === selectedTileId}
                onSelect={onSelectTile}
                onDragStartTile={handleTileDragStart}
                onDragEndTile={() => {
                  setDropPreview(null);
                  onEndDrag();
                }}
              />
            ))}

            {/* Empty State Hint */}
            {tiles.length === 0 && !activeDrag && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-8 text-center">
                <div
                  className={`max-w-xs rounded-2xl border px-4 py-3 ${
                    isDark
                      ? 'border-zinc-800/90 bg-zinc-900/90 text-zinc-300'
                      : 'border-zinc-300 bg-white/90 text-zinc-700'
                  }`}
                >
                  <p className="text-xs font-semibold">Drag entities or Panel Controls here</p>
                  <p className="mt-1 text-[11px] opacity-75">
                    Tiles snap to the {project.grid.cols}×{project.grid.rows} grid automatically.
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      <p className="mt-3 text-[11px] text-zinc-500">
        Click empty space to edit Project Settings · Drag tiles to reposition · Resize in Inspector
      </p>
    </main>
  );
}
