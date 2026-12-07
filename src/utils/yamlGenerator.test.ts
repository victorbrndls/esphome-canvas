import { describe, expect, it } from 'vitest';
import { createNewProject } from '../types/project';
import { generatePanelYaml } from './yamlGenerator';

describe('generatePanelYaml shared token parity', () => {
  it('emits matching geometry, Light/Dark LVGL styles, Inter fonts, and subsetted MDI glyphs', () => {
    const project = createNewProject({
      name: 'Churrasqueira',
      deviceName: 'churrasqueira-panel',
      cols: 4,
      rows: 4,
      showHeader: true,
      initialTheme: 'dark',
    });

    project.pages[0].tiles = [
      {
        id: 'tile-toggle',
        type: 'toggle',
        entityId: 'light.ceiling',
        label: 'Ceiling',
        icon: 'mdi:ceiling-light',
        col: 0,
        row: 0,
        colSpan: 1,
        rowSpan: 1,
      },
      {
        id: 'tile-compact-dimmer',
        type: 'dimmer',
        entityId: 'light.spot',
        label: 'Spot',
        icon: 'mdi:lightbulb',
        col: 1,
        row: 0,
        colSpan: 1,
        rowSpan: 1,
      },
      {
        id: 'tile-wide-dimmer',
        type: 'dimmer',
        entityId: 'light.strip',
        label: 'LED Strip',
        icon: 'mdi:led-strip-variant',
        col: 2,
        row: 0,
        colSpan: 2,
        rowSpan: 1,
      },
      {
        id: 'tile-cover',
        type: 'cover',
        entityId: 'cover.pergola',
        label: 'Pergola',
        icon: 'mdi:blinds',
        col: 0,
        row: 1,
        colSpan: 2,
        rowSpan: 1,
        options: { supportsPosition: true },
      },
      {
        id: 'tile-sensor',
        type: 'sensor',
        entityId: 'sensor.temp',
        label: 'Temp',
        icon: 'mdi:thermometer',
        col: 2,
        row: 1,
        colSpan: 1,
        rowSpan: 1,
        options: { unit: '°C' },
      },
      {
        id: 'tile-theme',
        type: 'theme_toggle',
        label: 'Theme',
        icon: 'mdi:theme-light-dark',
        col: 3,
        row: 1,
        colSpan: 1,
        rowSpan: 1,
      },
    ];

    const yaml = generatePanelYaml(project);

    // Exact shared pixel geometry
    expect(yaml).toContain('resolution: 480x480');
    expect(yaml).toContain('height: 36');
    expect(yaml).toContain('pad_all: 12');
    expect(yaml).toContain('pad_row: 8');
    expect(yaml).toContain('pad_column: 8');
    expect(yaml).toContain('grid_columns: [108, 108, 108, 108]');
    expect(yaml).toContain('grid_rows: [99, 99, 99, 99]');
    expect(yaml).toContain('width: 224');
    expect(yaml).toContain('radius: 16');

    // Dual Light / Dark LVGL styles using 0xRRGGBB tokens
    expect(yaml).toContain('id: tile_dark');
    expect(yaml).toContain('bg_color: 0x1A1C21');
    expect(yaml).toContain('id: tile_dark_active');
    expect(yaml).toContain('bg_color: 0x25231C');
    expect(yaml).toContain('id: tile_light');
    expect(yaml).toContain('bg_color: 0xFFFFFF');
    expect(yaml).toContain('id: tile_light_active');
    expect(yaml).toContain('bg_color: 0xFFFBEB');

    // Inter font definitions & subsetted MDI glyphs
    expect(yaml).toContain('id: font_inter_10_semi');
    expect(yaml).toContain('id: font_inter_20_bold');
    expect(yaml).toContain('id: font_inter_24_bold');
    expect(yaml).toContain('id: font_mdi_17');
    expect(yaml).toContain('"\\U000F0769" # mdi:ceiling-light');
    expect(yaml).toContain('"\\U000F0335" # mdi:lightbulb');
    expect(yaml).toContain('"\\U000F0594" # mdi:weather-night');
    expect(yaml).toContain('"\\U000F05A8" # mdi:white-balance-sunny');
    expect(yaml).toContain('"\\U000F0156" # mdi:close');
    expect(yaml).toContain('"\\U000F05D6" # mdi:alert-circle-outline');

    // 1x1 Dimmer modal overlay configuration
    expect(yaml).toContain('id: dimmer_modal_overlay');
    expect(yaml).toContain('hold_threshold_ms: 400');

    // Credential stripping invariant
    expect(yaml).not.toContain('HA_TOKEN');
    expect(yaml).not.toContain('HA_URL');
    expect(yaml).not.toContain('Bearer ');
  });
});
