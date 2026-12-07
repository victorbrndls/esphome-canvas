import { getBoardPreset } from '../data/boards';
import {
  collectProjectMdiGlyphs,
  formatLvglGlyph,
  resolveMdiEntry,
} from '../data/mdiIcons';
import {
  CanvasGeometry,
  GEOMETRY_TOKENS,
  INTERACTION_TOKENS,
  INTER_FONT_TOKENS,
  MDI_FONT_TOKENS,
  THEME_PALETTES,
  computeCanvasGeometry,
  computeTileRect,
  toLvglHex,
} from '../tokens/designTokens';
import { CanvasProject, ThemeMode, TileInstance } from '../types/project';

function quoteYamlString(value: string): string {
  const escaped = value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  return `"${escaped}"`;
}

function resolveTileFontTokens(tile: TileInstance): {
  iconFontId: string;
  labelFontId: string;
  padAll: number;
} {
  const isCompact = tile.colSpan === 1 && tile.rowSpan === 1;
  if (tile.type === 'sensor') {
    return {
      iconFontId: MDI_FONT_TOKENS.sm.id,
      labelFontId: INTER_FONT_TOKENS.caption.id,
      padAll: isCompact ? GEOMETRY_TOKENS.tilePadCompactPx : GEOMETRY_TOKENS.tilePadWidePx,
    };
  }

  if (tile.type === 'dimmer' && !isCompact) {
    return {
      iconFontId: MDI_FONT_TOKENS.lg.id,
      labelFontId: INTER_FONT_TOKENS.labelWide.id,
      padAll: GEOMETRY_TOKENS.tilePadWidePx,
    };
  }

  if (tile.type === 'cover') {
    return {
      iconFontId: isCompact ? MDI_FONT_TOKENS.sm.id : MDI_FONT_TOKENS.md.id,
      labelFontId: INTER_FONT_TOKENS.labelCompact.id,
      padAll: isCompact ? GEOMETRY_TOKENS.tilePadCompactPx : GEOMETRY_TOKENS.tilePadWidePx,
    };
  }

  return {
    iconFontId: MDI_FONT_TOKENS.md.id,
    labelFontId: INTER_FONT_TOKENS.labelCompact.id,
    padAll: isCompact ? GEOMETRY_TOKENS.tilePadCompactPx : GEOMETRY_TOKENS.tilePadWidePx,
  };
}

function formatThemeStyleDefinitions(theme: ThemeMode): string[] {
  const p = THEME_PALETTES[theme];
  return [
    `    - id: header_${theme}`,
    `      bg_color: ${toLvglHex(p.headerBg)}`,
    '      bg_opa: COVER',
    `      border_color: ${toLvglHex(p.headerBorder)}`,
    `      border_width: ${GEOMETRY_TOKENS.headerBorderBottomPx}`,
    `      text_color: ${toLvglHex(p.headerText)}`,
    `      pad_hor: ${GEOMETRY_TOKENS.headerPadXPx}`,
    `    - id: tile_${theme}`,
    `      bg_color: ${toLvglHex(p.tileBg)}`,
    '      bg_opa: COVER',
    `      border_color: ${toLvglHex(p.tileBorder)}`,
    `      border_width: ${GEOMETRY_TOKENS.tileBorderWidthPx}`,
    `      radius: ${GEOMETRY_TOKENS.tileRadiusPx}`,
    `      text_color: ${toLvglHex(p.textPrimary)}`,
    `    - id: tile_${theme}_active`,
    `      bg_color: ${toLvglHex(p.tileActiveBg)}`,
    '      bg_opa: COVER',
    `      border_color: ${toLvglHex(p.tileActiveBorder)}`,
    `      border_width: ${GEOMETRY_TOKENS.tileBorderWidthPx}`,
    `      radius: ${GEOMETRY_TOKENS.tileRadiusPx}`,
    `      text_color: ${toLvglHex(p.textPrimary)}`,
    `    - id: tile_${theme}_pressed`,
    `      bg_color: ${toLvglHex(p.tilePressedBg)}`,
    '      bg_opa: COVER',
    `      border_color: ${toLvglHex(p.tilePressedBorder)}`,
    `      border_width: ${GEOMETRY_TOKENS.tilePressedBorderWidthPx}`,
    `      radius: ${GEOMETRY_TOKENS.tileRadiusPx}`,
    `      text_color: ${toLvglHex(p.textPrimary)}`,
    `    - id: tile_${theme}_unavailable`,
    `      bg_color: ${toLvglHex(p.tileUnavailableBg)}`,
    '      bg_opa: COVER',
    `      border_color: ${toLvglHex(p.tileUnavailableBorder)}`,
    `      border_width: ${GEOMETRY_TOKENS.tileBorderWidthPx}`,
    `      radius: ${GEOMETRY_TOKENS.tileRadiusPx}`,
    `      text_color: ${toLvglHex(p.textUnavailable)}`,
    `    - id: subpill_${theme}`,
    `      bg_color: ${toLvglHex(p.subPillBg)}`,
    '      bg_opa: COVER',
    `      radius: ${GEOMETRY_TOKENS.badgeRadiusPx}`,
    `      text_color: ${toLvglHex(p.subPillText)}`,
    `      pad_hor: ${GEOMETRY_TOKENS.badgePadXPx}`,
    `      pad_ver: ${GEOMETRY_TOKENS.badgePadYPx}`,
  ];
}

function formatTileYamlBlock(tile: TileInstance, geometry: CanvasGeometry): string[] {
  const rect = computeTileRect(geometry, tile);
  const mdiEntry = resolveMdiEntry(tile.icon);
  const fonts = resolveTileFontTokens(tile);

  const lines: string[] = [
    `          - id: ${quoteYamlString(tile.id)}`,
    `            tile_type: ${tile.type}`,
    `            label: ${quoteYamlString(tile.label)}`,
    `            icon: ${quoteYamlString(mdiEntry.id)}`,
    `            icon_glyph: "${formatLvglGlyph(mdiEntry.codepoint)}"`,
    `            icon_font: ${fonts.iconFontId}`,
    `            label_font: ${fonts.labelFontId}`,
    `            position:`,
    `              col: ${tile.col}`,
    `              row: ${tile.row}`,
    `              col_span: ${tile.colSpan}`,
    `              row_span: ${tile.rowSpan}`,
    `            pixel_bounds:`,
    `              x: ${rect.x}`,
    `              y: ${rect.y}`,
    `              width: ${rect.width}`,
    `              height: ${rect.height}`,
    `              radius: ${GEOMETRY_TOKENS.tileRadiusPx}`,
    `              pad_all: ${fonts.padAll}`,
  ];

  if (tile.type === 'theme_toggle') {
    lines.push('            binding: local_theme_toggle');
    lines.push(
      `            icon_dark_glyph: "${formatLvglGlyph(resolveMdiEntry('mdi:weather-night').codepoint)}"`
    );
    lines.push(
      `            icon_light_glyph: "${formatLvglGlyph(resolveMdiEntry('mdi:white-balance-sunny').codepoint)}"`
    );
  } else if (tile.entityId) {
    lines.push(`            entity_id: ${quoteYamlString(tile.entityId)}`);
  }

  if (tile.type === 'dimmer') {
    const isCompact = tile.colSpan === 1 && tile.rowSpan === 1;
    const mode = isCompact ? 'tap_toggle_hold_modal' : 'inline_brightness_slider';
    lines.push(`            interaction_mode: ${mode}`);
    if (isCompact) {
      lines.push(`            long_press_ms: ${INTERACTION_TOKENS.longPressMs}`);
      lines.push('            modal_target: dimmer_modal_overlay');
    } else {
      lines.push(`            slider_height: ${GEOMETRY_TOKENS.sliderTrackHeightDimmerPx}`);
      lines.push(`            slider_knob_size: ${GEOMETRY_TOKENS.sliderThumbPx}`);
    }
  } else if (tile.type === 'cover') {
    const supportsPosition = Boolean(tile.options?.supportsPosition);
    const coverMode = supportsPosition ? 'positioned_0_100' : 'stateless_open_stop_close';
    lines.push(`            cover_mode: ${coverMode}`);
    lines.push(`            button_height: ${GEOMETRY_TOKENS.coverButtonHeightPx}`);
    lines.push(`            button_radius: ${GEOMETRY_TOKENS.coverButtonRadiusPx}`);
    if (supportsPosition) {
      lines.push(`            slider_height: ${GEOMETRY_TOKENS.sliderTrackHeightCoverPx}`);
    }
  } else if (tile.type === 'sensor') {
    lines.push(`            value_font: ${INTER_FONT_TOKENS.sensorValue.id}`);
    lines.push(`            unit_font: ${INTER_FONT_TOKENS.labelCompact.id}`);
    if (tile.options?.unit) {
      lines.push(`            unit: ${quoteYamlString(tile.options.unit)}`);
    }
  } else if (tile.type === 'action') {
    lines.push(`            feedback_duration_ms: ${INTERACTION_TOKENS.actionFeedbackMs}`);
  }

  lines.push('            # TODO: Emit runtime homeassistant.action & subscription lambdas');
  return lines;
}

/**
 * Generates a live-updating structural panel.yaml preview driven by shared design tokens
 * and verified MDI Plane 15 glyph codepoints. Never includes Home Assistant URLs or tokens.
 */
export function generatePanelYaml(project: CanvasProject): string {
  const board = getBoardPreset(project.boardId);
  const geometry = computeCanvasGeometry(board, project.grid, project.showHeader);
  const allTiles = project.pages.flatMap((page) => page.tiles);
  const usedGlyphs = collectProjectMdiGlyphs(allTiles);
  const hasCompactDimmer = allTiles.some(
    (tile) => tile.type === 'dimmer' && tile.colSpan === 1 && tile.rowSpan === 1
  );
  const sleepLabel =
    project.sleepTimeoutSeconds === 0 ? 'disabled' : `${project.sleepTimeoutSeconds}s`;

  const mdiFontTokens = [
    MDI_FONT_TOKENS.xs,
    MDI_FONT_TOKENS.sm,
    MDI_FONT_TOKENS.md,
    MDI_FONT_TOKENS.lg,
    ...(hasCompactDimmer ? [MDI_FONT_TOKENS.xl] : []),
  ];

  const lines: string[] = [
    '# ============================================================================',
    '# ESPHome Canvas — Live panel.yaml Preview (1:1 Shared Design Token Parity)',
    '# Note: Full hardware pinout & downloadable ZIP firmware export coming next.',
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
    'display_preview:',
    `  board_id: ${quoteYamlString(board.id)}`,
    `  resolution: ${geometry.screenWidth}x${geometry.screenHeight}`,
    `  idle_sleep_timeout: ${sleepLabel}`,
    '',
    'font:',
  ];

  for (const fontToken of Object.values(INTER_FONT_TOKENS)) {
    lines.push(`  - file: ${quoteYamlString(fontToken.file)}`);
    lines.push(`    id: ${fontToken.id}`);
    lines.push(`    size: ${fontToken.sizePx}`);
    lines.push('    bpp: 4');
  }

  for (const mdiFont of mdiFontTokens) {
    lines.push(`  - file: ${quoteYamlString(mdiFont.file)}`);
    lines.push(`    id: ${mdiFont.id}`);
    lines.push(`    size: ${mdiFont.sizePx}`);
    lines.push('    bpp: 4');
    if (usedGlyphs.length > 0) {
      lines.push('    glyphs:');
      for (const entry of usedGlyphs) {
        lines.push(`      - "${formatLvglGlyph(entry.codepoint)}" # ${entry.id}`);
      }
    }
  }

  lines.push('');
  lines.push('lvgl:');
  lines.push(`  initial_theme: ${project.initialTheme}`);
  lines.push(`  top_header: ${project.showHeader ? 'true' : 'false'}`);
  lines.push(`  screen_bg_dark: ${toLvglHex(THEME_PALETTES.dark.screenBg)}`);
  lines.push(`  screen_bg_light: ${toLvglHex(THEME_PALETTES.light.screenBg)}`);
  lines.push('  style_definitions:');
  lines.push(...formatThemeStyleDefinitions('dark'));
  lines.push(...formatThemeStyleDefinitions('light'));

  if (hasCompactDimmer) {
    lines.push('  top_layer:');
    lines.push('    - obj:');
    lines.push('        id: dimmer_modal_overlay');
    lines.push(`        width: ${GEOMETRY_TOKENS.modalWidthPx}`);
    lines.push(`        radius: ${GEOMETRY_TOKENS.modalRadiusPx}`);
    lines.push(`        pad_all: ${GEOMETRY_TOKENS.modalPadPx}`);
    lines.push(`        hold_threshold_ms: ${INTERACTION_TOKENS.longPressMs}`);
    lines.push(`        title_font: ${INTER_FONT_TOKENS.modalTitle.id}`);
    lines.push(`        value_font: ${INTER_FONT_TOKENS.modalValue.id}`);
    lines.push(`        slider_height: ${GEOMETRY_TOKENS.modalSliderHeightPx}`);
    lines.push(
      `        close_glyph: "${formatLvglGlyph(resolveMdiEntry('mdi:close').codepoint)}"`
    );
  }

  lines.push('  pages:');

  for (const page of project.pages) {
    lines.push(`    - id: ${quoteYamlString(page.id)}`);
    lines.push(`      name: ${quoteYamlString(page.name)}`);
    lines.push(`      grid: ${project.grid.cols}x${project.grid.rows}`);

    if (project.showHeader) {
      lines.push('      header:');
      lines.push('        x: 0');
      lines.push('        y: 0');
      lines.push(`        width: ${geometry.screenWidth}`);
      lines.push(`        height: ${geometry.headerHeight}`);
      lines.push(`        pad_hor: ${GEOMETRY_TOKENS.headerPadXPx}`);
      lines.push(`        title_font: ${INTER_FONT_TOKENS.labelWide.id}`);
      lines.push(`        clock_font: ${INTER_FONT_TOKENS.labelCompact.id}`);
    }

    lines.push('      grid_layout:');
    lines.push(`        x: ${geometry.gridAreaX}`);
    lines.push(`        y: ${geometry.gridAreaY}`);
    lines.push(`        width: ${geometry.gridAreaWidth}`);
    lines.push(`        height: ${geometry.gridAreaHeight}`);
    lines.push(`        pad_all: ${geometry.gridPad}`);
    lines.push(`        pad_row: ${geometry.gridGap}`);
    lines.push(`        pad_column: ${geometry.gridGap}`);
    lines.push(`        grid_columns: [${geometry.colWidths.join(', ')}]`);
    lines.push(`        grid_rows: [${geometry.rowHeights.join(', ')}]`);

    if (page.tiles.length === 0) {
      lines.push('      widgets: []');
      continue;
    }

    lines.push('      widgets:');
    for (const tile of page.tiles) {
      lines.push(...formatTileYamlBlock(tile, geometry));
    }
  }

  return lines.join('\n');
}
