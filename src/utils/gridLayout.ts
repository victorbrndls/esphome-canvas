import { TileInstance, TileSizePreset } from '../types/project';

export interface GridRect {
  col: number;
  row: number;
  colSpan: 1 | 2;
  rowSpan: 1 | 2;
}

export interface GridSize {
  cols: number;
  rows: number;
}

export interface TileSizeOption {
  preset: TileSizePreset;
  label: string;
  subtitle: string;
  colSpan: 1 | 2;
  rowSpan: 1 | 2;
}

export const TILE_SIZE_OPTIONS: TileSizeOption[] = [
  { preset: '1x1', label: '1×1', subtitle: 'Compact', colSpan: 1, rowSpan: 1 },
  { preset: '2x1', label: '2×1', subtitle: 'Wide', colSpan: 2, rowSpan: 1 },
  { preset: '2x2', label: '2×2', subtitle: 'Large', colSpan: 2, rowSpan: 2 },
];

export function getTileSizePreset(span: { colSpan: 1 | 2; rowSpan: 1 | 2 }): TileSizePreset {
  if (span.colSpan === 2 && span.rowSpan === 2) {
    return '2x2';
  }
  if (span.colSpan === 2) {
    return '2x1';
  }
  return '1x1';
}

export function spanFromPreset(preset: TileSizePreset): { colSpan: 1 | 2; rowSpan: 1 | 2 } {
  switch (preset) {
    case '2x2':
      return { colSpan: 2, rowSpan: 2 };
    case '2x1':
      return { colSpan: 2, rowSpan: 1 };
    case '1x1':
    default:
      return { colSpan: 1, rowSpan: 1 };
  }
}

export function rectsOverlap(a: GridRect, b: GridRect): boolean {
  return (
    a.col < b.col + b.colSpan &&
    a.col + a.colSpan > b.col &&
    a.row < b.row + b.rowSpan &&
    a.row + a.rowSpan > b.row
  );
}

export function isWithinGrid(rect: GridRect, grid: GridSize): boolean {
  return (
    rect.col >= 0 &&
    rect.row >= 0 &&
    rect.col + rect.colSpan <= grid.cols &&
    rect.row + rect.rowSpan <= grid.rows
  );
}

export function canPlaceTile(
  tiles: TileInstance[],
  candidate: GridRect,
  grid: GridSize,
  ignoreTileId?: string
): boolean {
  if (!isWithinGrid(candidate, grid)) {
    return false;
  }

  return !tiles.some((existing) => {
    if (ignoreTileId && existing.id === ignoreTileId) {
      return false;
    }
    return rectsOverlap(candidate, existing);
  });
}

export function findFirstAvailableSlot(
  tiles: TileInstance[],
  span: { colSpan: 1 | 2; rowSpan: 1 | 2 },
  grid: GridSize
): { col: number; row: number } | null {
  for (let row = 0; row <= grid.rows - span.rowSpan; row += 1) {
    for (let col = 0; col <= grid.cols - span.colSpan; col += 1) {
      if (canPlaceTile(tiles, { col, row, ...span }, grid)) {
        return { col, row };
      }
    }
  }
  return null;
}

/**
 * Computes a collision-free placement when resizing a tile to a target preset.
 * Tries the current anchor first, then nudges left/up by 1 cell if expanding at a grid edge.
 */
export function resolveResizePlacement(
  tiles: TileInstance[],
  tile: TileInstance,
  targetPreset: TileSizePreset,
  grid: GridSize
): GridRect | null {
  const span = spanFromPreset(targetPreset);
  const rawAnchors: Array<{ col: number; row: number }> = [
    { col: tile.col, row: tile.row },
    { col: tile.col - 1, row: tile.row },
    { col: tile.col, row: tile.row - 1 },
    { col: tile.col - 1, row: tile.row - 1 },
  ];

  const seen = new Set<string>();
  for (const anchor of rawAnchors) {
    if (anchor.col < 0 || anchor.row < 0) {
      continue;
    }
    const key = `${anchor.col},${anchor.row}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);

    const candidate: GridRect = {
      col: anchor.col,
      row: anchor.row,
      colSpan: span.colSpan,
      rowSpan: span.rowSpan,
    };
    if (canPlaceTile(tiles, candidate, grid, tile.id)) {
      return candidate;
    }
  }

  return null;
}

export function getMinimumGridForTiles(tiles: TileInstance[]): {
  minCols: number;
  minRows: number;
} {
  if (tiles.length === 0) {
    return { minCols: 1, minRows: 1 };
  }

  let minCols = 1;
  let minRows = 1;
  for (const tile of tiles) {
    minCols = Math.max(minCols, tile.col + tile.colSpan);
    minRows = Math.max(minRows, tile.row + tile.rowSpan);
  }
  return { minCols, minRows };
}
