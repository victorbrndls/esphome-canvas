import { getBoardPreset } from '../data/boards';
import { CanvasProject, TileInstance } from '../types/project';

function quoteYamlString(value: string): string {
  const escaped = value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  return `"${escaped}"`;
}

function formatTileYamlBlock(tile: TileInstance): string[] {
  const lines: string[] = [
    `          - id: ${quoteYamlString(tile.id)}`,
    `            tile_type: ${tile.type}`,
    `            label: ${quoteYamlString(tile.label)}`,
    `            icon: ${quoteYamlString(tile.icon)}`,
    `            position:`,
    `              col: ${tile.col}`,
    `              row: ${tile.row}`,
    `              col_span: ${tile.colSpan}`,
    `              row_span: ${tile.rowSpan}`,
  ];

  if (tile.type === 'theme_toggle') {
    lines.push('            binding: local_theme_toggle');
  } else if (tile.entityId) {
    lines.push(`            entity_id: ${quoteYamlString(tile.entityId)}`);
  }

  if (tile.type === 'dimmer') {
    const mode =
      tile.colSpan === 1 && tile.rowSpan === 1
        ? 'tap_toggle_hold_modal'
        : 'inline_brightness_slider';
    lines.push(`            interaction_mode: ${mode}`);
  } else if (tile.type === 'cover') {
    const coverMode = tile.options?.supportsPosition
      ? 'positioned_0_100'
      : 'stateless_open_stop_close';
    lines.push(`            cover_mode: ${coverMode}`);
  } else if (tile.type === 'sensor' && tile.options?.unit) {
    lines.push(`            unit: ${quoteYamlString(tile.options.unit)}`);
  }

  lines.push('            # TODO: Emit LVGL widget tree & homeassistant.action handlers');
  return lines;
}

/**
 * Generates a live-updating structural panel.yaml preview for the right sidebar.
 * Never includes Home Assistant URLs or access tokens.
 */
export function generatePanelYaml(project: CanvasProject): string {
  const board = getBoardPreset(project.boardId);
  const sleepLabel =
    project.sleepTimeoutSeconds === 0 ? 'disabled' : `${project.sleepTimeoutSeconds}s`;

  const lines: string[] = [
    '# ============================================================================',
    '# ESPHome Canvas — Live panel.yaml Preview (Structural Stub)',
    '# TODO: Full Guition hardware pinout, bundled Inter/MDI fonts, and compilable',
    '#       LVGL widget/theme export will be implemented in the next phase.',
    '# ============================================================================',
    '',
    'esphome:',
    `  name: ${project.deviceName}`,
    `  friendly_name: ${quoteYamlString(project.name)}`,
    '',
    'esp32:',
    '  board: esp32-s3-devkitc-1',
    '  framework:',
    '    type: esp-idf',
    `  # Target board preset: ${board.name} (${board.model})`,
    '',
    '# Display & Backlight Power Management',
    '# TODO: Configure ST7701S RGB display, GT911 touch controller, and PWM backlight',
    'display_preview:',
    `  board_id: ${quoteYamlString(board.id)}`,
    `  resolution: ${board.width}x${board.height}`,
    `  idle_sleep_timeout: ${sleepLabel}`,
    '',
    'lvgl:',
    `  initial_theme: ${project.initialTheme}`,
    `  top_header: ${project.showHeader ? 'true' : 'false'}`,
    '  # TODO: Compile dual light/dark LVGL style definitions for runtime switching',
    '  pages:',
  ];

  for (const page of project.pages) {
    lines.push(`    - id: ${quoteYamlString(page.id)}`);
    lines.push(`      name: ${quoteYamlString(page.name)}`);
    lines.push(`      grid: ${project.grid.cols}x${project.grid.rows}`);

    if (page.tiles.length === 0) {
      lines.push('      widgets: []');
      continue;
    }

    lines.push('      widgets:');
    for (const tile of page.tiles) {
      lines.push(...formatTileYamlBlock(tile));
    }
  }

  return lines.join('\n');
}
