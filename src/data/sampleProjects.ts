import { DEFAULT_BOARD_ID } from './boards';
import { CanvasProject, SCHEMA_VERSION, generateId } from '../types/project';

export function createSampleRoomProject(): CanvasProject {
  const now = new Date().toISOString();

  return {
    schemaVersion: SCHEMA_VERSION,
    id: generateId('proj'),
    name: 'Living Room',
    deviceName: 'living-room-panel',
    boardId: DEFAULT_BOARD_ID,
    grid: {
      cols: 4,
      rows: 4,
    },
    showHeader: true,
    initialTheme: 'dark',
    sleepTimeoutSeconds: 120,
    pages: [
      {
        id: 'page-main',
        name: 'Living Room',
        tiles: [
          {
            id: 'tile-ceiling-light',
            type: 'toggle',
            entityId: 'light.living_room_ceiling',
            label: 'Ceiling Light',
            icon: 'mdi:lightbulb',
            col: 0,
            row: 0,
            colSpan: 1,
            rowSpan: 1,
          },
          {
            id: 'tile-floor-lamp',
            type: 'dimmer',
            entityId: 'light.living_room_lamp',
            label: 'Floor Lamp',
            icon: 'mdi:brightness-6',
            col: 1,
            row: 0,
            colSpan: 2,
            rowSpan: 1,
          },
          {
            id: 'tile-theme-toggle',
            type: 'theme_toggle',
            label: 'Theme',
            icon: 'mdi:theme-light-dark',
            col: 3,
            row: 0,
            colSpan: 1,
            rowSpan: 1,
          },
          {
            id: 'tile-window-blinds',
            type: 'cover',
            entityId: 'cover.living_room_blinds',
            label: 'Window Blinds',
            icon: 'mdi:blinds',
            col: 0,
            row: 1,
            colSpan: 2,
            rowSpan: 1,
            options: {
              supportsPosition: true,
            },
          },
          {
            id: 'tile-room-temp',
            type: 'sensor',
            entityId: 'sensor.living_room_temperature',
            label: 'Temperature',
            icon: 'mdi:thermometer',
            col: 2,
            row: 1,
            colSpan: 1,
            rowSpan: 1,
            options: {
              unit: '°C',
            },
          },
        ],
      },
    ],
    createdAt: now,
    updatedAt: now,
  };
}
