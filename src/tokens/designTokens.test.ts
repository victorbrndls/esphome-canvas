import { describe, expect, it } from 'vitest';
import {
  CURATED_MDI_ICONS,
  collectProjectMdiGlyphs,
  formatLvglGlyph,
  resolveMdiCodepoint,
} from '../data/mdiIcons';
import { TileInstance } from '../types/project';
import {
  GEOMETRY_TOKENS,
  INTER_FONT_TOKENS,
  MDI_FONT_TOKENS,
  THEME_PALETTES,
  computeCanvasGeometry,
  computeTileRect,
  toLvglHex,
} from './designTokens';

describe('shared design tokens & pixel geometry', () => {
  it('computes exact integer cells for 480x480 4x4 with and without header', () => {
    const withHeader = computeCanvasGeometry({ width: 480, height: 480 }, { cols: 4, rows: 4 }, true);
    expect(withHeader.headerHeight).toBe(36);
    expect(withHeader.gridAreaHeight).toBe(444);
    expect(withHeader.colWidths).toEqual([108, 108, 108, 108]);
    expect(withHeader.rowHeights).toEqual([99, 99, 99, 99]);

    const rect1x1 = computeTileRect(withHeader, { col: 0, row: 0, colSpan: 1, rowSpan: 1 });
    expect(rect1x1).toEqual({
      x: 12,
      y: 12,
      width: 108,
      height: 99,
      screenX: 12,
      screenY: 48,
    });

    const rect2x1 = computeTileRect(withHeader, { col: 1, row: 0, colSpan: 2, rowSpan: 1 });
    expect(rect2x1).toEqual({
      x: 128,
      y: 12,
      width: 224,
      height: 99,
      screenX: 128,
      screenY: 48,
    });

    const rect2x2 = computeTileRect(withHeader, { col: 2, row: 2, colSpan: 2, rowSpan: 2 });
    expect(rect2x2).toEqual({
      x: 244,
      y: 226,
      width: 224,
      height: 206,
      screenX: 244,
      screenY: 262,
    });

    const withoutHeader = computeCanvasGeometry(
      { width: 480, height: 480 },
      { cols: 4, rows: 4 },
      false
    );
    expect(withoutHeader.headerHeight).toBe(0);
    expect(withoutHeader.colWidths).toEqual([108, 108, 108, 108]);
    expect(withoutHeader.rowHeights).toEqual([108, 108, 108, 108]);
  });

  it('distributes custom non-divisible grids deterministically to exact total pixels', () => {
    const geom3x3 = computeCanvasGeometry({ width: 480, height: 480 }, { cols: 3, rows: 3 }, true);
    const totalW3 =
      geom3x3.colWidths.reduce((a, b) => a + b, 0) +
      (3 - 1) * GEOMETRY_TOKENS.gridGapPx +
      2 * GEOMETRY_TOKENS.gridPadPx;
    const totalH3 =
      geom3x3.rowHeights.reduce((a, b) => a + b, 0) +
      (3 - 1) * GEOMETRY_TOKENS.gridGapPx +
      2 * GEOMETRY_TOKENS.gridPadPx;
    expect(totalW3).toBe(480);
    expect(totalH3).toBe(444);

    const geom5x4 = computeCanvasGeometry({ width: 480, height: 480 }, { cols: 5, rows: 4 }, false);
    const totalW5 =
      geom5x4.colWidths.reduce((a, b) => a + b, 0) +
      (5 - 1) * GEOMETRY_TOKENS.gridGapPx +
      2 * GEOMETRY_TOKENS.gridPadPx;
    expect(totalW5).toBe(480);
    expect(geom5x4.colWidths.every((w) => Number.isInteger(w) && w > 0)).toBe(true);
  });

  it('defines complete Light/Dark matte hex palettes, Inter font tokens, and MDI sizes', () => {
    const hexPattern = /^#[0-9A-F]{6}$/i;
    for (const theme of ['dark', 'light'] as const) {
      const palette = THEME_PALETTES[theme];
      expect(palette.screenBg).toMatch(hexPattern);
      expect(palette.tileBg).toMatch(hexPattern);
      expect(palette.tileActiveBg).toMatch(hexPattern);
      expect(palette.tilePressedBg).toMatch(hexPattern);
      expect(palette.tileUnavailableBg).toMatch(hexPattern);
      expect(toLvglHex(palette.tileBg)).toMatch(/^0x[0-9A-F]{6}$/);
      expect(palette.amber.solid).toMatch(hexPattern);
      expect(palette.sky.solid).toMatch(hexPattern);
      expect(palette.indigo.solid).toMatch(hexPattern);
    }

    expect(INTER_FONT_TOKENS.caption.sizePx).toBe(10);
    expect(INTER_FONT_TOKENS.labelCompact.sizePx).toBe(11);
    expect(INTER_FONT_TOKENS.labelWide.sizePx).toBe(12);
    expect(INTER_FONT_TOKENS.modalTitle.sizePx).toBe(14);
    expect(INTER_FONT_TOKENS.sensorValue.sizePx).toBe(20);
    expect(INTER_FONT_TOKENS.modalValue.sizePx).toBe(24);
    expect(MDI_FONT_TOKENS.md.sizePx).toBe(17);
  });

  it('maps every curated MDI icon to a unique Plane 15 Unicode codepoint and LVGL glyph escape', () => {
    const seen = new Set<number>();
    for (const entry of CURATED_MDI_ICONS) {
      expect(entry.codepoint).toBeGreaterThanOrEqual(0xf0000);
      expect(entry.codepoint).toBeLessThanOrEqual(0xfffff);
      expect(seen.has(entry.codepoint)).toBe(false);
      seen.add(entry.codepoint);

      const glyph = formatLvglGlyph(entry.codepoint);
      expect(glyph).toMatch(/^\\U000F[0-9A-F]{4}$/);
      expect(resolveMdiCodepoint(entry.id)).toBe(entry.codepoint);
    }

    const sampleTiles: TileInstance[] = [
      {
        id: 't1',
        type: 'dimmer',
        entityId: 'light.floor_lamp',
        label: 'Lamp',
        icon: 'mdi:floor-lamp',
        col: 0,
        row: 0,
        colSpan: 1,
        rowSpan: 1,
      },
      {
        id: 't2',
        type: 'theme_toggle',
        label: 'Theme',
        icon: 'mdi:theme-light-dark',
        col: 1,
        row: 0,
        colSpan: 1,
        rowSpan: 1,
      },
    ];
    const glyphs = collectProjectMdiGlyphs(sampleTiles).map((g) => g.id);
    expect(glyphs).toContain('mdi:floor-lamp');
    expect(glyphs).toContain('mdi:theme-light-dark');
    expect(glyphs).toContain('mdi:weather-night');
    expect(glyphs).toContain('mdi:white-balance-sunny');
    expect(glyphs).toContain('mdi:close');
    expect(glyphs).toContain('mdi:alert-circle-outline');
  });
});
