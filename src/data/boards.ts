export interface BoardPreset {
  id: string;
  name: string;
  model: string;
  width: number;
  height: number;
  diagonal: string;
  aspectRatio: string;
  displayType: string;
  defaultGrid: {
    cols: number;
    rows: number;
  };
  available: boolean;
}

export const DEFAULT_BOARD_ID = 'guition-esp32-4848s040c-i';

export const BOARD_PRESETS: BoardPreset[] = [
  {
    id: 'guition-esp32-4848s040c-i',
    name: 'Guition 4.0" Square',
    model: 'ESP32-4848S040C_I',
    width: 480,
    height: 480,
    diagonal: '4.0"',
    aspectRatio: '1:1',
    displayType: 'Square RGB IPS (ST7701S · GT911)',
    defaultGrid: { cols: 4, rows: 4 },
    available: true,
  },
  {
    id: 'wt32-sc01-plus',
    name: 'WT32-SC01 Plus',
    model: 'ESP32-S3 3.5"',
    width: 480,
    height: 320,
    diagonal: '3.5"',
    aspectRatio: '3:2',
    displayType: 'Landscape TFT (ST7796 · FT6336)',
    defaultGrid: { cols: 4, rows: 3 },
    available: false,
  },
  {
    id: 'waveshare-esp32-s3-touch-lcd-5',
    name: 'Waveshare 5.0" Touch',
    model: 'ESP32-S3-Touch-LCD-5',
    width: 800,
    height: 480,
    diagonal: '5.0"',
    aspectRatio: '5:3',
    displayType: 'Wide RGB IPS (GT911)',
    defaultGrid: { cols: 5, rows: 3 },
    available: false,
  },
];

export function findBoardPreset(boardId: string): BoardPreset | undefined {
  return BOARD_PRESETS.find((preset) => preset.id === boardId);
}

export function getBoardPreset(boardId: string): BoardPreset {
  return findBoardPreset(boardId) ?? BOARD_PRESETS[0];
}
