import { ThemeMode } from '../types/project';

/**
 * Shared pixel geometry tokens consumed by both the React preview and LVGL generator.
 * On 480x480 with a 4x4 grid, gridPadPx=12 and gridGapPx=8 yield exact integer cells:
 *   108x99 px (with 36px header) and 108x108 px (without header).
 */
export const GEOMETRY_TOKENS = {
  screenRadiusPx: 16,
  headerHeightPx: 36,
  headerPadXPx: 16,
  headerBorderBottomPx: 1,
  headerStatusDotPx: 8,
  headerItemGapPx: 6,
  headerChipHeightPx: 22,
  headerChipPadXPx: 7,
  headerChipGapPx: 4,
  headerChipRadiusPx: 999,
  headerSleepBtnSizePx: 24,
  gridPadPx: 12,
  gridGapPx: 8,
  tileRadiusPx: 16,
  tileBorderWidthPx: 1,
  tilePressedBorderWidthPx: 2,
  tilePadCompactPx: 10,
  tilePadWidePx: 12,
  iconBoxCompactPx: 28,
  iconBoxWidePx: 32,
  iconBoxSensorPx: 24,
  iconBoxRadiusPx: 8,
  badgeRadiusPx: 6,
  badgePadXPx: 6,
  badgePadYPx: 2,
  sliderTrackHeightDimmerPx: 10,
  sliderTrackHeightCoverPx: 8,
  sliderThumbPx: 14,
  sliderExtClickDimmerPx: 14,
  sliderExtClickCoverPx: 6,
  sliderExtClickModalPx: 12,
  sliderRadiusPx: 999,
  arcTrackWidthPx: 10,
  gaugeBarHeightCompactPx: 6,
  gaugeBarHeightWidePx: 8,
  coverButtonHeightPx: 20,
  coverButtonRadiusPx: 6,
  coverButtonGapPx: 4,
  modalWidthPx: 272,
  modalPadPx: 18,
  modalRadiusPx: 20,
  modalSliderHeightPx: 14,
} as const;

export interface CanvasGeometry {
  screenWidth: number;
  screenHeight: number;
  headerHeight: number;
  gridAreaX: number;
  gridAreaY: number;
  gridAreaWidth: number;
  gridAreaHeight: number;
  gridPad: number;
  gridGap: number;
  colWidths: number[];
  rowHeights: number[];
  colOffsets: number[];
  rowOffsets: number[];
}

export interface PixelRect {
  x: number;
  y: number;
  width: number;
  height: number;
  screenX: number;
  screenY: number;
}

export function distributeIntegerTracks(availablePx: number, count: number): number[] {
  const safeCount = Math.max(1, Math.floor(count));
  const safeAvailable = Math.max(safeCount, Math.floor(availablePx));
  const base = Math.max(1, Math.floor(safeAvailable / safeCount));
  const remainder = Math.max(0, safeAvailable - base * safeCount);

  const tracks: number[] = [];
  for (let i = 0; i < safeCount; i += 1) {
    tracks.push(base + (i < remainder ? 1 : 0));
  }
  return tracks;
}

function computeTrackOffsets(tracks: number[], pad: number, gap: number): number[] {
  const offsets: number[] = [];
  let cursor = pad;
  for (let i = 0; i < tracks.length; i += 1) {
    offsets.push(cursor);
    cursor += tracks[i] + gap;
  }
  return offsets;
}

/**
 * Computes exact integer pixel geometry for the viewport, optional top header, and grid tracks.
 */
export function computeCanvasGeometry(
  board: { width: number; height: number },
  grid: { cols: number; rows: number },
  showHeader: boolean
): CanvasGeometry {
  const headerHeight = showHeader ? GEOMETRY_TOKENS.headerHeightPx : 0;
  const gridAreaWidth = board.width;
  const gridAreaHeight = Math.max(1, board.height - headerHeight);
  const gridPad = GEOMETRY_TOKENS.gridPadPx;
  const gridGap = GEOMETRY_TOKENS.gridGapPx;

  const availableColPx = gridAreaWidth - gridPad * 2 - Math.max(0, grid.cols - 1) * gridGap;
  const availableRowPx = gridAreaHeight - gridPad * 2 - Math.max(0, grid.rows - 1) * gridGap;

  const colWidths = distributeIntegerTracks(availableColPx, grid.cols);
  const rowHeights = distributeIntegerTracks(availableRowPx, grid.rows);

  return {
    screenWidth: board.width,
    screenHeight: board.height,
    headerHeight,
    gridAreaX: 0,
    gridAreaY: headerHeight,
    gridAreaWidth,
    gridAreaHeight,
    gridPad,
    gridGap,
    colWidths,
    rowHeights,
    colOffsets: computeTrackOffsets(colWidths, gridPad, gridGap),
    rowOffsets: computeTrackOffsets(rowHeights, gridPad, gridGap),
  };
}

/**
 * Computes exact integer pixel bounds for a tile placed on the grid.
 */
export function computeTileRect(
  geometry: CanvasGeometry,
  rect: { col: number; row: number; colSpan: 1 | 2; rowSpan: 1 | 2 }
): PixelRect {
  const x = geometry.colOffsets[rect.col] ?? geometry.gridPad;
  const y = geometry.rowOffsets[rect.row] ?? geometry.gridPad;

  let width = 0;
  for (let c = 0; c < rect.colSpan; c += 1) {
    width += geometry.colWidths[rect.col + c] ?? 0;
  }
  width += Math.max(0, rect.colSpan - 1) * geometry.gridGap;

  let height = 0;
  for (let r = 0; r < rect.rowSpan; r += 1) {
    height += geometry.rowHeights[rect.row + r] ?? 0;
  }
  height += Math.max(0, rect.rowSpan - 1) * geometry.gridGap;

  return {
    x,
    y,
    width,
    height,
    screenX: geometry.gridAreaX + x,
    screenY: geometry.gridAreaY + y,
  };
}

export interface AccentColorTokens {
  solid: string;
  softBg: string;
  text: string;
}

export type PanelAccent = 'amber' | 'sky' | 'indigo' | 'emerald' | 'rose';

export interface LightRgbPreset {
  id: string;
  label: string;
  rgb: readonly [number, number, number];
  hex: string;
}

export const LIGHT_RGB_PRESETS: readonly LightRgbPreset[] = [
  { id: 'warm', label: 'Warm', rgb: [255, 166, 87], hex: '#FFA657' },
  { id: 'coral', label: 'Coral', rgb: [255, 94, 91], hex: '#FF5E5B' },
  { id: 'amber', label: 'Amber', rgb: [245, 158, 11], hex: '#F59E0B' },
  { id: 'mint', label: 'Mint', rgb: [16, 185, 129], hex: '#10B981' },
  { id: 'sky', label: 'Sky', rgb: [14, 165, 233], hex: '#0EA5E9' },
  { id: 'violet', label: 'Violet', rgb: [139, 92, 246], hex: '#8B5CF6' },
];

export interface ThemePalette {
  screenBg: string;
  screenBorder: string;
  headerBg: string;
  headerBorder: string;
  headerText: string;
  headerMutedText: string;
  statusOnline: string;
  emptySlotBg: string;
  emptySlotBorder: string;
  tileBg: string;
  tileBorder: string;
  tileActiveBg: string;
  tileActiveBorder: string;
  tilePressedBg: string;
  tileActivePressedBg: string;
  tilePressedBorder: string;
  tileUnavailableBg: string;
  tileUnavailableBorder: string;
  textPrimary: string;
  textMuted: string;
  textUnavailable: string;
  subPillBg: string;
  subPillPressedBg: string;
  subPillText: string;
  sliderTrackBg: string;
  sliderKnobBg: string;
  sliderKnobBorder: string;
  amber: AccentColorTokens;
  sky: AccentColorTokens;
  indigo: AccentColorTokens;
  emerald: AccentColorTokens;
  rose: AccentColorTokens;
  modalBackdropCss: string;
  modalBackdropHex: string;
  modalBackdropOpaPct: number;
  modalBg: string;
  modalBorder: string;
}

export const THEME_PALETTES: Record<ThemeMode, ThemePalette> = {
  dark: {
    screenBg: '#101216',
    screenBorder: '#27272A',
    headerBg: '#14171C',
    headerBorder: '#23262F',
    headerText: '#E4E4E7',
    headerMutedText: '#A1A1AA',
    statusOnline: '#10B981',
    emptySlotBg: '#15181E',
    emptySlotBorder: '#262A33',
    tileBg: '#1A1C21',
    tileBorder: '#2A2D35',
    tileActiveBg: '#25231C',
    tileActiveBorder: '#5C4D26',
    tilePressedBg: '#242730',
    tileActivePressedBg: '#312D21',
    tilePressedBorder: '#71717A',
    tileUnavailableBg: '#14161A',
    tileUnavailableBorder: '#2A2D36',
    textPrimary: '#F4F4F5',
    textMuted: '#9CA3AF',
    textUnavailable: '#6B7280',
    subPillBg: '#262932',
    subPillPressedBg: '#343846',
    subPillText: '#D4D4D8',
    sliderTrackBg: '#272A33',
    sliderKnobBg: '#FFFFFF',
    sliderKnobBorder: '#D4D4D8',
    amber: {
      solid: '#F59E0B',
      softBg: '#332B1A',
      text: '#FBBF24',
    },
    sky: {
      solid: '#0EA5E9',
      softBg: '#172A3A',
      text: '#38BDF8',
    },
    indigo: {
      solid: '#6366F1',
      softBg: '#22233B',
      text: '#A5B4FC',
    },
    emerald: {
      solid: '#10B981',
      softBg: '#142E26',
      text: '#34D399',
    },
    rose: {
      solid: '#F43F5E',
      softBg: '#341A23',
      text: '#FB7185',
    },
    modalBackdropCss: 'rgba(6, 7, 10, 0.68)',
    modalBackdropHex: '#06070A',
    modalBackdropOpaPct: 68,
    modalBg: '#181A20',
    modalBorder: '#2E323C',
  },
  light: {
    screenBg: '#F3F4F6',
    screenBorder: '#D4D4D8',
    headerBg: '#FFFFFF',
    headerBorder: '#E4E4E7',
    headerText: '#18181B',
    headerMutedText: '#71717A',
    statusOnline: '#059669',
    emptySlotBg: '#E7E9EE',
    emptySlotBorder: '#CBD0D8',
    tileBg: '#FFFFFF',
    tileBorder: '#E4E4E7',
    tileActiveBg: '#FFFBEB',
    tileActiveBorder: '#F59E0B',
    tilePressedBg: '#E4E7EC',
    tileActivePressedBg: '#FEF3C7',
    tilePressedBorder: '#71717A',
    tileUnavailableBg: '#ECEEF2',
    tileUnavailableBorder: '#C8CDD6',
    textPrimary: '#18181B',
    textMuted: '#71717A',
    textUnavailable: '#9CA3AF',
    subPillBg: '#F1F3F6',
    subPillPressedBg: '#DFE3E8',
    subPillText: '#3F3F46',
    sliderTrackBg: '#E2E5EB',
    sliderKnobBg: '#FFFFFF',
    sliderKnobBorder: '#9CA3AF',
    amber: {
      solid: '#D97706',
      softBg: '#FEF3C7',
      text: '#B45309',
    },
    sky: {
      solid: '#0284C7',
      softBg: '#E0F2FE',
      text: '#0369A1',
    },
    indigo: {
      solid: '#4F46E5',
      softBg: '#E0E7FF',
      text: '#4338CA',
    },
    emerald: {
      solid: '#059669',
      softBg: '#D1FAE5',
      text: '#047857',
    },
    rose: {
      solid: '#E11D48',
      softBg: '#FFE4E6',
      text: '#BE123C',
    },
    modalBackdropCss: 'rgba(15, 17, 21, 0.45)',
    modalBackdropHex: '#0F1115',
    modalBackdropOpaPct: 45,
    modalBg: '#FFFFFF',
    modalBorder: '#D4D4D8',
  },
};

/**
 * Converts a `#RRGGBB` CSS color token into an LVGL `0xRRGGBB` hex literal.
 */
export function toLvglHex(hex: string): string {
  const clean = hex.trim().replace(/^#/, '').toUpperCase();
  if (!/^[0-9A-F]{6}$/.test(clean)) {
    throw new Error(`Invalid hex color token "${hex}"`);
  }
  return `0x${clean}`;
}

export interface InterFontToken {
  id: string;
  file: string;
  sizePx: number;
  weight: 600 | 700;
  lineHeightPx: number;
}

export const INTER_FONT_TOKENS = {
  caption: {
    id: 'font_inter_10_semi',
    file: 'fonts/Inter-SemiBold.ttf',
    sizePx: 10,
    weight: 600,
    lineHeightPx: 13,
  },
  labelCompact: {
    id: 'font_inter_11_semi',
    file: 'fonts/Inter-SemiBold.ttf',
    sizePx: 11,
    weight: 600,
    lineHeightPx: 14,
  },
  labelWide: {
    id: 'font_inter_12_semi',
    file: 'fonts/Inter-SemiBold.ttf',
    sizePx: 12,
    weight: 600,
    lineHeightPx: 16,
  },
  modalTitle: {
    id: 'font_inter_14_semi',
    file: 'fonts/Inter-SemiBold.ttf',
    sizePx: 14,
    weight: 600,
    lineHeightPx: 18,
  },
  sensorValue: {
    id: 'font_inter_20_bold',
    file: 'fonts/Inter-Bold.ttf',
    sizePx: 20,
    weight: 700,
    lineHeightPx: 24,
  },
  modalValue: {
    id: 'font_inter_24_bold',
    file: 'fonts/Inter-Bold.ttf',
    sizePx: 24,
    weight: 700,
    lineHeightPx: 28,
  },
} as const satisfies Record<string, InterFontToken>;

export function fontTokenToCss(token: InterFontToken): {
  fontSize: string;
  fontWeight: number;
  lineHeight: string;
} {
  return {
    fontSize: `${token.sizePx}px`,
    fontWeight: token.weight,
    lineHeight: `${token.lineHeightPx}px`,
  };
}

export interface MdiFontToken {
  id: string;
  file: string;
  sizePx: number;
}

export const MDI_FONT_TOKENS = {
  xs: {
    id: 'font_mdi_12',
    file: 'fonts/materialdesignicons-webfont.ttf',
    sizePx: 12,
  },
  sm: {
    id: 'font_mdi_15',
    file: 'fonts/materialdesignicons-webfont.ttf',
    sizePx: 15,
  },
  md: {
    id: 'font_mdi_17',
    file: 'fonts/materialdesignicons-webfont.ttf',
    sizePx: 17,
  },
  lg: {
    id: 'font_mdi_18',
    file: 'fonts/materialdesignicons-webfont.ttf',
    sizePx: 18,
  },
  xl: {
    id: 'font_mdi_22',
    file: 'fonts/materialdesignicons-webfont.ttf',
    sizePx: 22,
  },
} as const satisfies Record<string, MdiFontToken>;

export const INTERACTION_TOKENS = {
  longPressMs: 400,
  longPressMoveSlopPx: 10,
  actionFeedbackMs: 1100,
} as const;
