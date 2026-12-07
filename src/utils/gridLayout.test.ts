import { describe, expect, it } from 'vitest';
import { TileInstance } from '../types/project';
import {
  canPlaceTile,
  findFirstAvailableSlot,
  getMinimumGridForTiles,
  resolveResizePlacement,
} from './gridLayout';

function makeTile(
  id: string,
  col: number,
  row: number,
  colSpan: 1 | 2 = 1,
  rowSpan: 1 | 2 = 1
): TileInstance {
  return {
    id,
    type: 'toggle',
    label: id,
    icon: 'mdi:lightbulb',
    col,
    row,
    colSpan,
    rowSpan,
  };
}

describe('gridLayout utilities', () => {
  const grid = { cols: 4, rows: 4 };

  it('checks bounds and tile overlaps accurately', () => {
    const tiles = [makeTile('a', 1, 0, 2, 1)];

    expect(canPlaceTile(tiles, { col: 0, row: 0, colSpan: 1, rowSpan: 1 }, grid)).toBe(true);
    expect(canPlaceTile(tiles, { col: 3, row: 0, colSpan: 1, rowSpan: 1 }, grid)).toBe(true);

    // Overlaps tile 'a' at (1,0)-(2,0)
    expect(canPlaceTile(tiles, { col: 0, row: 0, colSpan: 2, rowSpan: 1 }, grid)).toBe(false);
    expect(canPlaceTile(tiles, { col: 2, row: 0, colSpan: 2, rowSpan: 1 }, grid)).toBe(false);

    // Allowed when ignoring itself
    expect(canPlaceTile(tiles, { col: 1, row: 0, colSpan: 2, rowSpan: 2 }, grid, 'a')).toBe(true);

    // Out of bounds
    expect(canPlaceTile(tiles, { col: 3, row: 0, colSpan: 2, rowSpan: 1 }, grid)).toBe(false);
    expect(canPlaceTile(tiles, { col: 0, row: 3, colSpan: 2, rowSpan: 2 }, grid)).toBe(false);
  });

  it('finds the first available slot in row-major order', () => {
    const tiles = [
      makeTile('a', 0, 0, 2, 1),
      makeTile('b', 2, 0, 1, 1),
    ];

    expect(findFirstAvailableSlot(tiles, { colSpan: 1, rowSpan: 1 }, grid)).toEqual({
      col: 3,
      row: 0,
    });
    expect(findFirstAvailableSlot(tiles, { colSpan: 2, rowSpan: 1 }, grid)).toEqual({
      col: 0,
      row: 1,
    });
  });

  it('nudges edge tiles when resizing to 2x1 or 2x2 if adjacent cells are free', () => {
    const rightEdgeTile = makeTile('edge', 3, 3, 1, 1);
    const tiles = [rightEdgeTile];

    // Right edge tile nudges left to col=2 for 2x1
    expect(resolveResizePlacement(tiles, rightEdgeTile, '2x1', grid)).toEqual({
      col: 2,
      row: 3,
      colSpan: 2,
      rowSpan: 1,
    });

    // Bottom-right tile nudges up+left to (2,2) for 2x2
    expect(resolveResizePlacement(tiles, rightEdgeTile, '2x2', grid)).toEqual({
      col: 2,
      row: 2,
      colSpan: 2,
      rowSpan: 2,
    });
  });

  it('rejects resize when blocked by neighboring tiles', () => {
    const target = makeTile('target', 1, 0, 1, 1);
    const tiles = [
      makeTile('left', 0, 0, 1, 1),
      target,
      makeTile('right', 2, 0, 1, 1),
      makeTile('below', 1, 1, 1, 1),
    ];

    expect(resolveResizePlacement(tiles, target, '2x1', grid)).toBeNull();
    expect(resolveResizePlacement(tiles, target, '2x2', grid)).toBeNull();
    expect(resolveResizePlacement(tiles, target, '1x1', grid)).toEqual({
      col: 1,
      row: 0,
      colSpan: 1,
      rowSpan: 1,
    });
  });

  it('computes minimum grid dimensions required for placed tiles', () => {
    expect(getMinimumGridForTiles([])).toEqual({ minCols: 1, minRows: 1 });
    expect(
      getMinimumGridForTiles([
        makeTile('a', 0, 0, 1, 1),
        makeTile('b', 2, 1, 2, 2),
      ])
    ).toEqual({ minCols: 4, minRows: 3 });
  });
});
