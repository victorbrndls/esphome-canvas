import { getBoardPreset } from '../data/boards';
import {
  MdiIconEntry,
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
  MdiFontToken,
  THEME_PALETTES,
  ThemePalette,
  computeCanvasGeometry,
  computeTileRect,
  toLvglHex,
} from '../tokens/designTokens';
import { CanvasProject, ThemeMode, TileInstance } from '../types/project';

const MDI_WEBFONT_URL =
  'https://raw.githubusercontent.com/Templarian/MaterialDesign-Webfont/v7.4.47/fonts/materialdesignicons-webfont.ttf';

const CPP_KEYWORDS = new Set([
  'alignas',
  'alignof',
  'and',
  'asm',
  'auto',
  'bool',
  'break',
  'case',
  'catch',
  'char',
  'class',
  'const',
  'continue',
  'default',
  'delete',
  'do',
  'double',
  'else',
  'enum',
  'explicit',
  'export',
  'extern',
  'false',
  'float',
  'for',
  'friend',
  'goto',
  'if',
  'inline',
  'int',
  'long',
  'mutable',
  'namespace',
  'new',
  'noexcept',
  'not',
  'nullptr',
  'operator',
  'or',
  'private',
  'protected',
  'public',
  'register',
  'return',
  'short',
  'signed',
  'sizeof',
  'static',
  'struct',
  'switch',
  'template',
  'this',
  'throw',
  'true',
  'try',
  'typedef',
  'typeid',
  'typename',
  'union',
  'unsigned',
  'using',
  'virtual',
  'void',
  'volatile',
  'while',
]);

const STYLE_IDS = {
  screen: 'style_screen',
  header: 'style_header',
  tile: 'style_tile',
  tileActive: 'style_tile_active',
  tilePressed: 'style_tile_pressed',
  tileUnavailable: 'style_tile_unavailable',
  textPrimary: 'style_text_primary',
  textMuted: 'style_text_muted',
  textUnavailable: 'style_text_unavailable',
  subpill: 'style_subpill',
  subpillPressed: 'style_subpill_pressed',
  amberPill: 'style_amber_pill',
  skyPill: 'style_sky_pill',
  indigoPill: 'style_indigo_pill',
  sliderTrack: 'style_slider_track',
  modalCard: 'style_modal_card',
} as const;

class IdRegistry {
  private readonly used = new Set<string>();

  constructor(reservedIds: string[]) {
    for (const id of reservedIds) {
      this.used.add(id);
    }
  }

  allocate(prefix: string, raw: string): string {
    const cleanPrefix = prefix
      .toLowerCase()
      .replace(/[^a-z0-9_]+/g, '_')
      .replace(/^_+|_+$/g, '');
    const cleanBody = raw
      .toLowerCase()
      .replace(/[^a-z0-9_]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 32)
      .replace(/_+$/g, '');

    let base = cleanPrefix
      ? cleanBody
        ? `${cleanPrefix}_${cleanBody}`
        : cleanPrefix
      : cleanBody || 'item';

    if (!/^[a-z]/.test(base)) {
      base = `id_${base}`;
    }
    if (CPP_KEYWORDS.has(base)) {
      base = `${base}_id`;
    }

    let candidate = base;
    let suffix = 2;
    while (this.used.has(candidate)) {
      candidate = `${base}_${suffix}`;
      suffix += 1;
    }
    this.used.add(candidate);
    return candidate;
  }
}

interface TileWidgetIds {
  tile: TileInstance;
  isCompact: boolean;
  isLarge: boolean;
  mdiEntry: MdiIconEntry;
  normalGlyph: string;
  unavailableGlyph: string;
  iconFontId: string;
  labelFontId: string;
  padAll: number;
  iconBoxSize: number;
  cardId: string;
  iconBoxId: string;
  iconLblId: string;
  titleLblId: string;
  badgeBoxId?: string;
  badgeLblId?: string;
  subLblId?: string;
  sliderId?: string;
  valueLblId?: string;
  btnOpenId?: string;
  btnStopId?: string;
  btnCloseId?: string;
}

interface EntitySubscription {
  entityId: string;
  stateSensorId: string;
  hasDimmer: boolean;
  brightnessGlobalId?: string;
  lightOnGlobalId?: string;
  brightnessSensorId?: string;
  hasPositionedCover: boolean;
  coverPosGlobalId?: string;
  coverPosSensorId?: string;
  bindings: TileWidgetIds[];
}

function quoteYamlString(value: string): string {
  const escaped = value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  return `"${escaped}"`;
}

function escapeCppString(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

function resolveTileFontTokens(tile: TileInstance): {
  iconFontId: string;
  labelFontId: string;
  padAll: number;
  iconBoxSize: number;
} {
  const isCompact = tile.colSpan === 1 && tile.rowSpan === 1;
  if (tile.type === 'sensor') {
    return {
      iconFontId: MDI_FONT_TOKENS.sm.id,
      labelFontId: INTER_FONT_TOKENS.caption.id,
      padAll: isCompact ? GEOMETRY_TOKENS.tilePadCompactPx : GEOMETRY_TOKENS.tilePadWidePx,
      iconBoxSize: GEOMETRY_TOKENS.iconBoxSensorPx,
    };
  }

  if (tile.type === 'dimmer' && !isCompact) {
    return {
      iconFontId: MDI_FONT_TOKENS.lg.id,
      labelFontId: INTER_FONT_TOKENS.labelWide.id,
      padAll: GEOMETRY_TOKENS.tilePadWidePx,
      iconBoxSize: GEOMETRY_TOKENS.iconBoxWidePx,
    };
  }

  if (tile.type === 'cover') {
    return {
      iconFontId: isCompact ? MDI_FONT_TOKENS.sm.id : MDI_FONT_TOKENS.md.id,
      labelFontId: INTER_FONT_TOKENS.labelCompact.id,
      padAll: isCompact ? GEOMETRY_TOKENS.tilePadCompactPx : GEOMETRY_TOKENS.tilePadWidePx,
      iconBoxSize: GEOMETRY_TOKENS.iconBoxCompactPx,
    };
  }

  return {
    iconFontId: MDI_FONT_TOKENS.md.id,
    labelFontId: INTER_FONT_TOKENS.labelCompact.id,
    padAll: isCompact ? GEOMETRY_TOKENS.tilePadCompactPx : GEOMETRY_TOKENS.tilePadWidePx,
    iconBoxSize: GEOMETRY_TOKENS.iconBoxCompactPx,
  };
}

function collectExtraUnicodeGlyphs(project: CanvasProject): string[] {
  const chars = new Set<string>(['°', '·', '—']);
  const texts: string[] = [project.name];

  for (const page of project.pages) {
    texts.push(page.name);
    for (const tile of page.tiles) {
      texts.push(tile.label);
      if (tile.options?.unit) {
        texts.push(tile.options.unit);
      }
    }
  }

  for (const text of texts) {
    for (const ch of text) {
      const cp = ch.codePointAt(0);
      if (cp !== undefined && cp > 0x7e) {
        chars.add(ch);
      }
    }
  }

  return Array.from(chars).sort((a, b) => (a.codePointAt(0) ?? 0) - (b.codePointAt(0) ?? 0));
}

function collectProjectFontsAndGlyphs(
  project: CanvasProject,
  tileWidgetList: TileWidgetIds[]
): {
  extraTextGlyphs: string[];
  mdiGlyphs: MdiIconEntry[];
  mdiFonts: MdiFontToken[];
} {
  const allTiles = project.pages.flatMap((page) => page.tiles);
  const byCodepoint = new Map<number, MdiIconEntry>();

  const addEntry = (entry: MdiIconEntry) => {
    if (!byCodepoint.has(entry.codepoint)) {
      byCodepoint.set(entry.codepoint, entry);
    }
  };

  for (const entry of collectProjectMdiGlyphs(allTiles)) {
    addEntry(entry);
  }
  // Shared dimmer modal always uses brightness + close icons
  addEntry(resolveMdiEntry('mdi:brightness-6'));
  addEntry(resolveMdiEntry('mdi:close'));
  addEntry(resolveMdiEntry('mdi:alert-circle-outline'));
  if (allTiles.length === 0) {
    addEntry(resolveMdiEntry('mdi:circle-outline'));
  }

  const usedMdiFontIds = new Set<string>([
    MDI_FONT_TOKENS.sm.id, // dimmer modal close icon
    MDI_FONT_TOKENS.xl.id, // dimmer modal header icon
  ]);
  for (const tw of tileWidgetList) {
    usedMdiFontIds.add(tw.iconFontId);
  }

  const mdiFonts = Object.values(MDI_FONT_TOKENS).filter((token) => usedMdiFontIds.has(token.id));

  return {
    extraTextGlyphs: collectExtraUnicodeGlyphs(project),
    mdiGlyphs: Array.from(byCodepoint.values()).sort((a, b) => a.codepoint - b.codepoint),
    mdiFonts,
  };
}

function buildStyleDefinitionsLines(theme: ThemeMode): string[] {
  const p: ThemePalette = THEME_PALETTES[theme];
  return [
    `    - id: ${STYLE_IDS.screen}`,
    `      bg_color: ${toLvglHex(p.screenBg)}`,
    '      bg_opa: COVER',
    '      border_width: 0',
    '      radius: 0',
    '      pad_all: 0',
    `    - id: ${STYLE_IDS.header}`,
    `      bg_color: ${toLvglHex(p.headerBg)}`,
    '      bg_opa: COVER',
    `      border_color: ${toLvglHex(p.headerBorder)}`,
    `      border_width: ${GEOMETRY_TOKENS.headerBorderBottomPx}`,
    '      border_side: BOTTOM',
    '      radius: 0',
    `      text_color: ${toLvglHex(p.headerText)}`,
    `      pad_left: ${GEOMETRY_TOKENS.headerPadXPx}`,
    `      pad_right: ${GEOMETRY_TOKENS.headerPadXPx}`,
    `    - id: ${STYLE_IDS.tile}`,
    `      bg_color: ${toLvglHex(p.tileBg)}`,
    '      bg_opa: COVER',
    `      border_color: ${toLvglHex(p.tileBorder)}`,
    `      border_width: ${GEOMETRY_TOKENS.tileBorderWidthPx}`,
    `      radius: ${GEOMETRY_TOKENS.tileRadiusPx}`,
    `      text_color: ${toLvglHex(p.textPrimary)}`,
    `    - id: ${STYLE_IDS.tileActive}`,
    `      bg_color: ${toLvglHex(p.tileActiveBg)}`,
    '      bg_opa: COVER',
    `      border_color: ${toLvglHex(p.tileActiveBorder)}`,
    `      border_width: ${GEOMETRY_TOKENS.tileBorderWidthPx}`,
    `      radius: ${GEOMETRY_TOKENS.tileRadiusPx}`,
    `      text_color: ${toLvglHex(p.textPrimary)}`,
    `    - id: ${STYLE_IDS.tilePressed}`,
    `      bg_color: ${toLvglHex(p.tilePressedBg)}`,
    '      bg_opa: COVER',
    `      border_color: ${toLvglHex(p.tilePressedBorder)}`,
    `      border_width: ${GEOMETRY_TOKENS.tilePressedBorderWidthPx}`,
    `      radius: ${GEOMETRY_TOKENS.tileRadiusPx}`,
    `      text_color: ${toLvglHex(p.textPrimary)}`,
    `    - id: ${STYLE_IDS.tileUnavailable}`,
    `      bg_color: ${toLvglHex(p.tileUnavailableBg)}`,
    '      bg_opa: COVER',
    `      border_color: ${toLvglHex(p.tileUnavailableBorder)}`,
    `      border_width: ${GEOMETRY_TOKENS.tileBorderWidthPx}`,
    `      radius: ${GEOMETRY_TOKENS.tileRadiusPx}`,
    `      text_color: ${toLvglHex(p.textUnavailable)}`,
    '      opa: 65%',
    `    - id: ${STYLE_IDS.textPrimary}`,
    `      text_color: ${toLvglHex(p.textPrimary)}`,
    `    - id: ${STYLE_IDS.textMuted}`,
    `      text_color: ${toLvglHex(p.textMuted)}`,
    `    - id: ${STYLE_IDS.textUnavailable}`,
    `      text_color: ${toLvglHex(p.textUnavailable)}`,
    `    - id: ${STYLE_IDS.subpill}`,
    `      bg_color: ${toLvglHex(p.subPillBg)}`,
    '      bg_opa: COVER',
    '      border_width: 0',
    `      radius: ${GEOMETRY_TOKENS.badgeRadiusPx}`,
    `      text_color: ${toLvglHex(p.subPillText)}`,
    `    - id: ${STYLE_IDS.subpillPressed}`,
    `      bg_color: ${toLvglHex(p.subPillPressedBg)}`,
    '      bg_opa: COVER',
    '      border_width: 0',
    `      radius: ${GEOMETRY_TOKENS.badgeRadiusPx}`,
    `      text_color: ${toLvglHex(p.subPillText)}`,
    `    - id: ${STYLE_IDS.amberPill}`,
    `      bg_color: ${toLvglHex(p.amber.softBg)}`,
    '      bg_opa: COVER',
    '      border_width: 0',
    `      radius: ${GEOMETRY_TOKENS.badgeRadiusPx}`,
    `      text_color: ${toLvglHex(p.amber.text)}`,
    `    - id: ${STYLE_IDS.skyPill}`,
    `      bg_color: ${toLvglHex(p.sky.softBg)}`,
    '      bg_opa: COVER',
    '      border_width: 0',
    `      radius: ${GEOMETRY_TOKENS.badgeRadiusPx}`,
    `      text_color: ${toLvglHex(p.sky.text)}`,
    `    - id: ${STYLE_IDS.indigoPill}`,
    `      bg_color: ${toLvglHex(p.indigo.softBg)}`,
    '      bg_opa: COVER',
    '      border_width: 0',
    `      radius: ${GEOMETRY_TOKENS.badgeRadiusPx}`,
    `      text_color: ${toLvglHex(p.indigo.text)}`,
    `    - id: ${STYLE_IDS.sliderTrack}`,
    `      bg_color: ${toLvglHex(p.sliderTrackBg)}`,
    '      bg_opa: COVER',
    `      radius: ${GEOMETRY_TOKENS.sliderRadiusPx}`,
    `    - id: ${STYLE_IDS.modalCard}`,
    `      bg_color: ${toLvglHex(p.modalBg)}`,
    '      bg_opa: COVER',
    `      border_color: ${toLvglHex(p.modalBorder)}`,
    `      border_width: ${GEOMETRY_TOKENS.tileBorderWidthPx}`,
    `      radius: ${GEOMETRY_TOKENS.modalRadiusPx}`,
    `      text_color: ${toLvglHex(p.textPrimary)}`,
    `      pad_all: ${GEOMETRY_TOKENS.modalPadPx}`,
  ];
}

function buildThemeUpdateActions(
  theme: ThemeMode,
  themeToggleTiles: TileWidgetIds[]
): string[] {
  const p = THEME_PALETTES[theme];
  const moonGlyph = formatLvglGlyph(resolveMdiEntry('mdi:weather-night').codepoint);
  const sunGlyph = formatLvglGlyph(resolveMdiEntry('mdi:white-balance-sunny').codepoint);

  const lines: string[] = [
    '      - lvgl.style.update:',
    `          id: ${STYLE_IDS.screen}`,
    `          bg_color: ${toLvglHex(p.screenBg)}`,
    '      - lvgl.style.update:',
    `          id: ${STYLE_IDS.header}`,
    `          bg_color: ${toLvglHex(p.headerBg)}`,
    `          border_color: ${toLvglHex(p.headerBorder)}`,
    `          text_color: ${toLvglHex(p.headerText)}`,
    '      - lvgl.style.update:',
    `          id: ${STYLE_IDS.tile}`,
    `          bg_color: ${toLvglHex(p.tileBg)}`,
    `          border_color: ${toLvglHex(p.tileBorder)}`,
    `          text_color: ${toLvglHex(p.textPrimary)}`,
    '      - lvgl.style.update:',
    `          id: ${STYLE_IDS.tileActive}`,
    `          bg_color: ${toLvglHex(p.tileActiveBg)}`,
    `          border_color: ${toLvglHex(p.tileActiveBorder)}`,
    `          text_color: ${toLvglHex(p.textPrimary)}`,
    '      - lvgl.style.update:',
    `          id: ${STYLE_IDS.tilePressed}`,
    `          bg_color: ${toLvglHex(p.tilePressedBg)}`,
    `          border_color: ${toLvglHex(p.tilePressedBorder)}`,
    `          text_color: ${toLvglHex(p.textPrimary)}`,
    '      - lvgl.style.update:',
    `          id: ${STYLE_IDS.tileUnavailable}`,
    `          bg_color: ${toLvglHex(p.tileUnavailableBg)}`,
    `          border_color: ${toLvglHex(p.tileUnavailableBorder)}`,
    `          text_color: ${toLvglHex(p.textUnavailable)}`,
    '      - lvgl.style.update:',
    `          id: ${STYLE_IDS.textPrimary}`,
    `          text_color: ${toLvglHex(p.textPrimary)}`,
    '      - lvgl.style.update:',
    `          id: ${STYLE_IDS.textMuted}`,
    `          text_color: ${toLvglHex(p.textMuted)}`,
    '      - lvgl.style.update:',
    `          id: ${STYLE_IDS.textUnavailable}`,
    `          text_color: ${toLvglHex(p.textUnavailable)}`,
    '      - lvgl.style.update:',
    `          id: ${STYLE_IDS.subpill}`,
    `          bg_color: ${toLvglHex(p.subPillBg)}`,
    `          text_color: ${toLvglHex(p.subPillText)}`,
    '      - lvgl.style.update:',
    `          id: ${STYLE_IDS.subpillPressed}`,
    `          bg_color: ${toLvglHex(p.subPillPressedBg)}`,
    `          text_color: ${toLvglHex(p.subPillText)}`,
    '      - lvgl.style.update:',
    `          id: ${STYLE_IDS.amberPill}`,
    `          bg_color: ${toLvglHex(p.amber.softBg)}`,
    `          text_color: ${toLvglHex(p.amber.text)}`,
    '      - lvgl.style.update:',
    `          id: ${STYLE_IDS.skyPill}`,
    `          bg_color: ${toLvglHex(p.sky.softBg)}`,
    `          text_color: ${toLvglHex(p.sky.text)}`,
    '      - lvgl.style.update:',
    `          id: ${STYLE_IDS.indigoPill}`,
    `          bg_color: ${toLvglHex(p.indigo.softBg)}`,
    `          text_color: ${toLvglHex(p.indigo.text)}`,
    '      - lvgl.style.update:',
    `          id: ${STYLE_IDS.sliderTrack}`,
    `          bg_color: ${toLvglHex(p.sliderTrackBg)}`,
    '      - lvgl.style.update:',
    `          id: ${STYLE_IDS.modalCard}`,
    `          bg_color: ${toLvglHex(p.modalBg)}`,
    `          border_color: ${toLvglHex(p.modalBorder)}`,
    `          text_color: ${toLvglHex(p.textPrimary)}`,
  ];

  for (const tw of themeToggleTiles) {
    lines.push('      - lvgl.label.update:');
    lines.push(`          id: ${tw.iconLblId}`);
    lines.push(`          text: "${theme === 'dark' ? moonGlyph : sunGlyph}"`);
    if (tw.subLblId) {
      lines.push('      - lvgl.label.update:');
      lines.push(`          id: ${tw.subLblId}`);
      lines.push(`          text: ${theme === 'dark' ? '"Dark mode"' : '"Light mode"'}`);
    }
  }

  lines.push('      - lvgl.widget.redraw:');
  return lines;
}

function buildTopLayerDimmerModal(geometry: CanvasGeometry, initialTheme: ThemeMode): string[] {
  const p = THEME_PALETTES[initialTheme];
  const brightGlyph = formatLvglGlyph(resolveMdiEntry('mdi:brightness-6').codepoint);
  const closeGlyph = formatLvglGlyph(resolveMdiEntry('mdi:close').codepoint);
  const innerWidth = GEOMETRY_TOKENS.modalWidthPx - GEOMETRY_TOKENS.modalPadPx * 2;
  const presets = [25, 50, 75, 100];

  const lines: string[] = [
    '  top_layer:',
    '    widgets:',
    '      - obj:',
    '          id: dimmer_modal_backdrop',
    '          x: 0',
    '          y: 0',
    `          width: ${geometry.screenWidth}`,
    `          height: ${geometry.screenHeight}`,
    '          bg_color: 0x06070A',
    '          bg_opa: 68%',
    '          border_width: 0',
    '          radius: 0',
    '          scrollable: false',
    '          clickable: true',
    '          hidden: true',
    '          on_short_click:',
    '            - lvgl.widget.hide: dimmer_modal_backdrop',
    '          widgets:',
    '            - obj:',
    '                id: dimmer_modal_overlay',
    `                width: ${GEOMETRY_TOKENS.modalWidthPx}`,
    '                height: 224',
    '                align: CENTER',
    `                styles: ${STYLE_IDS.modalCard}`,
    '                scrollable: false',
    '                clickable: true',
    '                widgets:',
    '                  - obj:',
    '                      id: dimmer_modal_icon_box',
    '                      align: TOP_LEFT',
    `                      width: ${GEOMETRY_TOKENS.iconBoxWidePx}`,
    `                      height: ${GEOMETRY_TOKENS.iconBoxWidePx}`,
    `                      styles: ${STYLE_IDS.amberPill}`,
    '                      clickable: false',
    '                      scrollable: false',
    '                      widgets:',
    '                        - label:',
    '                            id: dimmer_modal_icon_lbl',
    '                            align: CENTER',
    `                            text: "${brightGlyph}"`,
    `                            text_font: ${MDI_FONT_TOKENS.xl.id}`,
    '                  - label:',
    '                      id: dimmer_modal_title_lbl',
    '                      align: TOP_LEFT',
    '                      x: 42',
    '                      y: 0',
    `                      width: ${innerWidth - 78}`,
    '                      long_mode: DOT',
    '                      text: "Dimmer"',
    `                      text_font: ${INTER_FONT_TOKENS.modalTitle.id}`,
    `                      styles: ${STYLE_IDS.textPrimary}`,
    '                  - label:',
    '                      align: TOP_LEFT',
    '                      x: 42',
    '                      y: 18',
    '                      text: "Hold dimmer modal"',
    `                      text_font: ${INTER_FONT_TOKENS.caption.id}`,
    `                      styles: ${STYLE_IDS.textMuted}`,
    '                  - button:',
    '                      id: dimmer_modal_close_btn',
    '                      align: TOP_RIGHT',
    '                      width: 28',
    '                      height: 28',
    `                      styles: ${STYLE_IDS.subpill}`,
    '                      pressed:',
    `                        styles: ${STYLE_IDS.subpillPressed}`,
    '                      on_short_click:',
    '                        - lvgl.widget.hide: dimmer_modal_backdrop',
    '                      widgets:',
    '                        - label:',
    '                            align: CENTER',
    `                            text: "${closeGlyph}"`,
    `                            text_font: ${MDI_FONT_TOKENS.sm.id}`,
    '                  - label:',
    '                      id: dimmer_modal_pct_lbl',
    '                      align: TOP_LEFT',
    '                      y: 52',
    '                      text: "75%"',
    `                      text_font: ${INTER_FONT_TOKENS.modalValue.id}`,
    `                      styles: ${STYLE_IDS.textPrimary}`,
    '                  - button:',
    '                      id: dimmer_modal_power_btn',
    '                      align: TOP_RIGHT',
    '                      y: 52',
    '                      width: 84',
    '                      height: 28',
    `                      styles: ${STYLE_IDS.amberPill}`,
    '                      on_short_click:',
    '                        - if:',
    '                            condition:',
    "                              lambda: 'return !id(active_dimmer_entity).empty();'",
    '                            then:',
    '                              - homeassistant.action:',
    '                                  action: homeassistant.toggle',
    '                                  data:',
    "                                    entity_id: !lambda 'return id(active_dimmer_entity);'",
    '                      widgets:',
    '                        - label:',
    '                            id: dimmer_modal_power_lbl',
    '                            align: CENTER',
    '                            text: "Turn Off"',
    `                            text_font: ${INTER_FONT_TOKENS.labelCompact.id}`,
    '                  - slider:',
    '                      id: dimmer_modal_slider',
    '                      align: TOP_MID',
    '                      y: 102',
    `                      width: ${innerWidth}`,
    `                      height: ${GEOMETRY_TOKENS.modalSliderHeightPx}`,
    '                      min_value: 0',
    '                      max_value: 100',
    '                      value: 75',
    `                      styles: ${STYLE_IDS.sliderTrack}`,
    '                      indicator:',
    `                        bg_color: ${toLvglHex(p.amber.solid)}`,
    '                        bg_opa: COVER',
    `                        radius: ${GEOMETRY_TOKENS.sliderRadiusPx}`,
    '                      knob:',
    `                        bg_color: ${toLvglHex(p.sliderKnobBg)}`,
    '                        bg_opa: COVER',
    `                        border_color: ${toLvglHex(p.amber.solid)}`,
    '                        border_width: 2',
    `                        radius: ${GEOMETRY_TOKENS.sliderRadiusPx}`,
    '                        pad_all: 3',
    '                      on_value:',
    '                        - lvgl.label.update:',
    '                            id: dimmer_modal_pct_lbl',
    '                            text: !lambda \'return std::to_string((int) roundf(x)) + "%";\'',
    '                      on_release:',
    '                        - if:',
    '                            condition:',
    "                              lambda: 'return !id(active_dimmer_entity).empty();'",
    '                            then:',
    '                              - homeassistant.action:',
    '                                  action: light.turn_on',
    '                                  data:',
    "                                    entity_id: !lambda 'return id(active_dimmer_entity);'",
    "                                    brightness_pct: !lambda 'return std::to_string((int) roundf(x));'",
  ];

  const presetGap = 6;
  const presetWidth = Math.floor((innerWidth - presetGap * 3) / 4);
  for (let i = 0; i < presets.length; i += 1) {
    const preset = presets[i];
    const xOffset = i * (presetWidth + presetGap);
    lines.push(
      '                  - button:',
      '                      align: BOTTOM_LEFT',
      `                      x: ${xOffset}`,
      '                      y: 0',
      `                      width: ${presetWidth}`,
      '                      height: 28',
      `                      styles: ${STYLE_IDS.subpill}`,
      '                      pressed:',
      `                        styles: ${STYLE_IDS.subpillPressed}`,
      '                      on_short_click:',
      `                        - lvgl.slider.update:`,
      '                            id: dimmer_modal_slider',
      `                            value: ${preset}`,
      '                        - lvgl.label.update:',
      '                            id: dimmer_modal_pct_lbl',
      `                            text: "${preset}%"`,
      '                        - if:',
      '                            condition:',
      "                              lambda: 'return !id(active_dimmer_entity).empty();'",
      '                            then:',
      '                              - homeassistant.action:',
      '                                  action: light.turn_on',
      '                                  data:',
      "                                    entity_id: !lambda 'return id(active_dimmer_entity);'",
      `                                    brightness_pct: "${preset}"`,
      '                      widgets:',
      '                        - label:',
      '                            align: CENTER',
      `                            text: "${preset}%"`,
      `                            text_font: ${INTER_FONT_TOKENS.caption.id}`
    );
  }

  return lines;
}

function buildTileWidgetLines(
  tw: TileWidgetIds,
  geometry: CanvasGeometry,
  initialTheme: ThemeMode,
  entitySub?: EntitySubscription
): string[] {
  const { tile, isCompact, isLarge, normalGlyph, iconFontId, labelFontId, padAll, iconBoxSize } =
    tw;
  const rect = computeTileRect(geometry, tile);
  const p = THEME_PALETTES[initialTheme];
  const entityId = tile.entityId?.trim();
  const isToggleOrDimmer = tile.type === 'toggle' || tile.type === 'dimmer';
  const isActionTile = tile.type === 'action';
  const isThemeTile = tile.type === 'theme_toggle';
  const isClickableCard = isToggleOrDimmer || isActionTile || isThemeTile;

  const lines: string[] = [
    `            # Tile ${tile.id} (${tile.type} @ col ${tile.col}, row ${tile.row}, ${tile.colSpan}x${tile.rowSpan}, ${rect.width}x${rect.height}px)`,
    '            - obj:',
    `                id: ${tw.cardId}`,
    `                grid_cell_column_pos: ${tile.col}`,
    `                grid_cell_row_pos: ${tile.row}`,
    `                grid_cell_column_span: ${tile.colSpan}`,
    `                grid_cell_row_span: ${tile.rowSpan}`,
    '                grid_cell_x_align: STRETCH',
    '                grid_cell_y_align: STRETCH',
    `                pad_all: ${padAll}`,
    '                scrollable: false',
    `                clickable: ${isClickableCard ? 'true' : 'false'}`,
    `                styles: ${STYLE_IDS.tile}`,
  ];

  if (isToggleOrDimmer) {
    lines.push('                checked:');
    lines.push(`                  styles: ${STYLE_IDS.tileActive}`);
  }
  if (isClickableCard) {
    lines.push('                pressed:');
    lines.push(`                  styles: ${STYLE_IDS.tilePressed}`);
  }
  if (tile.type !== 'theme_toggle') {
    lines.push('                disabled:');
    lines.push(`                  styles: ${STYLE_IDS.tileUnavailable}`);
  }

  // Card-level interaction handlers
  if (isThemeTile) {
    lines.push('                on_short_click:');
    lines.push('                  - script.execute: toggle_panel_theme');
  } else if (tile.type === 'toggle' && entityId) {
    lines.push('                on_short_click:');
    lines.push('                  - homeassistant.action:');
    lines.push('                      action: homeassistant.toggle');
    lines.push('                      data:');
    lines.push(`                        entity_id: ${quoteYamlString(entityId)}`);
  } else if (tile.type === 'dimmer' && entityId) {
    lines.push('                on_short_click:');
    lines.push('                  - homeassistant.action:');
    lines.push('                      action: homeassistant.toggle');
    lines.push('                      data:');
    lines.push(`                        entity_id: ${quoteYamlString(entityId)}`);
    if (isCompact && entitySub?.brightnessGlobalId && entitySub.lightOnGlobalId) {
      const brightId = entitySub.brightnessGlobalId;
      const onId = entitySub.lightOnGlobalId;
      const safeLabel = escapeCppString(tile.label);
      lines.push('                on_long_press:');
      lines.push('                  - lambda: |-');
      lines.push(`                      id(active_dimmer_entity) = "${escapeCppString(entityId)}";`);
      lines.push(`                      id(active_dimmer_is_on) = id(${onId});`);
      lines.push('                  - lvgl.label.update:');
      lines.push('                      id: dimmer_modal_icon_lbl');
      lines.push(`                      text: "${normalGlyph}"`);
      lines.push('                  - lvgl.label.update:');
      lines.push('                      id: dimmer_modal_title_lbl');
      lines.push(`                      text: "${safeLabel}"`);
      lines.push('                  - lvgl.label.update:');
      lines.push('                      id: dimmer_modal_pct_lbl');
      lines.push(
        `                      text: !lambda 'return id(${onId}) ? (std::to_string(id(${brightId})) + "%") : std::string("OFF");'`
      );
      lines.push('                  - lvgl.label.update:');
      lines.push('                      id: dimmer_modal_power_lbl');
      lines.push(
        `                      text: !lambda 'return id(${onId}) ? std::string("Turn Off") : std::string("Turn On");'`
      );
      lines.push('                  - lvgl.slider.update:');
      lines.push('                      id: dimmer_modal_slider');
      lines.push(`                      value: !lambda 'return id(${onId}) ? id(${brightId}) : 0;'`);
      lines.push('                  - lvgl.widget.show: dimmer_modal_backdrop');
    }
  } else if (tile.type === 'action' && entityId) {
    const actionName = entityId.startsWith('script.') ? 'script.turn_on' : 'scene.turn_on';
    lines.push('                on_short_click:');
    lines.push('                  - homeassistant.action:');
    lines.push(`                      action: ${actionName}`);
    lines.push('                      data:');
    lines.push(`                        entity_id: ${quoteYamlString(entityId)}`);
  }

  lines.push('                widgets:');

  // Tile type specific inner widgets
  if (tile.type === 'toggle') {
    lines.push(
      '                  - obj:',
      `                      id: ${tw.iconBoxId}`,
      '                      align: TOP_LEFT',
      `                      width: ${iconBoxSize}`,
      `                      height: ${iconBoxSize}`,
      `                      styles: ${STYLE_IDS.subpill}`,
      '                      checked:',
      `                        styles: ${STYLE_IDS.amberPill}`,
      '                      clickable: false',
      '                      scrollable: false',
      '                      widgets:',
      '                        - label:',
      `                            id: ${tw.iconLblId}`,
      '                            align: CENTER',
      `                            text: "${normalGlyph}"`,
      `                            text_font: ${iconFontId}`,
      '                  - obj:',
      `                      id: ${tw.badgeBoxId}`,
      '                      align: TOP_RIGHT',
      '                      width: 38',
      '                      height: 20',
      `                      styles: ${STYLE_IDS.subpill}`,
      '                      checked:',
      `                        styles: ${STYLE_IDS.amberPill}`,
      '                      clickable: false',
      '                      scrollable: false',
      '                      widgets:',
      '                        - label:',
      `                            id: ${tw.badgeLblId}`,
      '                            align: CENTER',
      '                            text: "OFF"',
      `                            text_font: ${INTER_FONT_TOKENS.caption.id}`,
      '                  - label:',
      `                      id: ${tw.titleLblId}`,
      '                      align: BOTTOM_LEFT',
      '                      y: -14',
      '                      width: 100%',
      '                      long_mode: DOT',
      `                      text: ${quoteYamlString(tile.label)}`,
      `                      text_font: ${labelFontId}`,
      `                      styles: ${STYLE_IDS.textPrimary}`,
      '                  - label:',
      `                      id: ${tw.subLblId}`,
      '                      align: BOTTOM_LEFT',
      '                      width: 100%',
      '                      long_mode: DOT',
      '                      text: "Tap to turn on"',
      `                      text_font: ${INTER_FONT_TOKENS.caption.id}`,
      `                      styles: ${STYLE_IDS.textMuted}`
    );
  } else if (tile.type === 'dimmer' && isCompact) {
    lines.push(
      '                  - obj:',
      `                      id: ${tw.iconBoxId}`,
      '                      align: TOP_LEFT',
      `                      width: ${iconBoxSize}`,
      `                      height: ${iconBoxSize}`,
      `                      styles: ${STYLE_IDS.subpill}`,
      '                      checked:',
      `                        styles: ${STYLE_IDS.amberPill}`,
      '                      clickable: false',
      '                      scrollable: false',
      '                      widgets:',
      '                        - label:',
      `                            id: ${tw.iconLblId}`,
      '                            align: CENTER',
      `                            text: "${normalGlyph}"`,
      `                            text_font: ${iconFontId}`,
      '                  - obj:',
      `                      id: ${tw.badgeBoxId}`,
      '                      align: TOP_RIGHT',
      '                      width: 38',
      '                      height: 20',
      `                      styles: ${STYLE_IDS.subpill}`,
      '                      checked:',
      `                        styles: ${STYLE_IDS.amberPill}`,
      '                      clickable: false',
      '                      scrollable: false',
      '                      widgets:',
      '                        - label:',
      `                            id: ${tw.badgeLblId}`,
      '                            align: CENTER',
      '                            text: "OFF"',
      `                            text_font: ${INTER_FONT_TOKENS.caption.id}`,
      '                  - label:',
      `                      id: ${tw.titleLblId}`,
      '                      align: BOTTOM_LEFT',
      '                      y: -14',
      '                      width: 100%',
      '                      long_mode: DOT',
      `                      text: ${quoteYamlString(tile.label)}`,
      `                      text_font: ${labelFontId}`,
      `                      styles: ${STYLE_IDS.textPrimary}`,
      '                  - label:',
      `                      id: ${tw.subLblId}`,
      '                      align: BOTTOM_LEFT',
      '                      width: 100%',
      '                      long_mode: DOT',
      '                      text: "Tap · Hold dimmer"',
      `                      text_font: ${INTER_FONT_TOKENS.caption.id}`,
      `                      styles: ${STYLE_IDS.textMuted}`
    );
  } else if (tile.type === 'dimmer') {
    const subText = isLarge ? 'Large Dimmer' : 'Inline Brightness';
    lines.push(
      '                  - obj:',
      `                      id: ${tw.iconBoxId}`,
      '                      align: TOP_LEFT',
      `                      width: ${iconBoxSize}`,
      `                      height: ${iconBoxSize}`,
      `                      styles: ${STYLE_IDS.subpill}`,
      '                      checked:',
      `                        styles: ${STYLE_IDS.amberPill}`,
      '                      clickable: false',
      '                      scrollable: false',
      '                      widgets:',
      '                        - label:',
      `                            id: ${tw.iconLblId}`,
      '                            align: CENTER',
      `                            text: "${normalGlyph}"`,
      `                            text_font: ${iconFontId}`,
      '                  - label:',
      `                      id: ${tw.titleLblId}`,
      '                      align: TOP_LEFT',
      '                      x: 40',
      '                      y: 0',
      `                      width: ${Math.max(40, rect.width - padAll * 2 - 86)}`,
      '                      long_mode: DOT',
      `                      text: ${quoteYamlString(tile.label)}`,
      `                      text_font: ${labelFontId}`,
      `                      styles: ${STYLE_IDS.textPrimary}`,
      '                  - label:',
      `                      id: ${tw.subLblId}`,
      '                      align: TOP_LEFT',
      '                      x: 40',
      '                      y: 16',
      `                      width: ${Math.max(40, rect.width - padAll * 2 - 86)}`,
      '                      long_mode: DOT',
      `                      text: ${quoteYamlString(subText)}`,
      `                      text_font: ${INTER_FONT_TOKENS.caption.id}`,
      `                      styles: ${STYLE_IDS.textMuted}`,
      '                  - obj:',
      `                      id: ${tw.badgeBoxId}`,
      '                      align: TOP_RIGHT',
      '                      width: 40',
      '                      height: 22',
      `                      styles: ${STYLE_IDS.subpill}`,
      '                      checked:',
      `                        styles: ${STYLE_IDS.amberPill}`,
      '                      clickable: false',
      '                      scrollable: false',
      '                      widgets:',
      '                        - label:',
      `                            id: ${tw.badgeLblId}`,
      '                            align: CENTER',
      '                            text: "OFF"',
      `                            text_font: ${INTER_FONT_TOKENS.caption.id}`,
      '                  - slider:',
      `                      id: ${tw.sliderId}`,
      '                      align: BOTTOM_MID',
      '                      y: -2',
      '                      width: 100%',
      `                      height: ${GEOMETRY_TOKENS.sliderTrackHeightDimmerPx}`,
      '                      min_value: 0',
      '                      max_value: 100',
      '                      value: 0',
      `                      styles: ${STYLE_IDS.sliderTrack}`,
      '                      indicator:',
      `                        bg_color: ${toLvglHex(p.amber.solid)}`,
      '                        bg_opa: COVER',
      `                        radius: ${GEOMETRY_TOKENS.sliderRadiusPx}`,
      '                      knob:',
      `                        bg_color: ${toLvglHex(p.sliderKnobBg)}`,
      '                        bg_opa: COVER',
      `                        border_color: ${toLvglHex(p.amber.solid)}`,
      '                        border_width: 2',
      `                        radius: ${GEOMETRY_TOKENS.sliderRadiusPx}`,
      '                        pad_all: 2',
      '                      disabled:',
      '                        opa: 50%'
    );
    if (tw.badgeLblId) {
      lines.push(
        '                      on_value:',
        '                        - lvgl.label.update:',
        `                            id: ${tw.badgeLblId}`,
        '                            text: !lambda \'return std::to_string((int) roundf(x)) + "%";\''
      );
    }
    if (entityId) {
      lines.push(
        '                      on_release:',
        '                        - homeassistant.action:',
        '                            action: light.turn_on',
        '                            data:',
        `                              entity_id: ${quoteYamlString(entityId)}`,
        "                              brightness_pct: !lambda 'return std::to_string((int) roundf(x));'"
      );
    }
  } else if (tile.type === 'cover') {
    const supportsPosition = Boolean(tile.options?.supportsPosition);
    lines.push(
      '                  - obj:',
      `                      id: ${tw.iconBoxId}`,
      '                      align: TOP_LEFT',
      `                      width: ${iconBoxSize}`,
      `                      height: ${iconBoxSize}`,
      `                      styles: ${STYLE_IDS.subpill}`,
      '                      clickable: false',
      '                      scrollable: false',
      '                      widgets:',
      '                        - label:',
      `                            id: ${tw.iconLblId}`,
      '                            align: CENTER',
      `                            text: "${normalGlyph}"`,
      `                            text_font: ${iconFontId}`,
      '                  - label:',
      `                      id: ${tw.titleLblId}`,
      '                      align: TOP_LEFT',
      '                      x: 34',
      '                      y: 1',
      `                      width: ${Math.max(32, rect.width - padAll * 2 - (supportsPosition && isCompact ? 68 : 38))}`,
      '                      long_mode: DOT',
      `                      text: ${quoteYamlString(tile.label)}`,
      `                      text_font: ${labelFontId}`,
      `                      styles: ${STYLE_IDS.textPrimary}`
    );

    if (supportsPosition && isCompact && tw.badgeBoxId && tw.badgeLblId) {
      lines.push(
        '                  - obj:',
        `                      id: ${tw.badgeBoxId}`,
        '                      align: TOP_RIGHT',
        '                      width: 34',
        '                      height: 18',
        `                      styles: ${STYLE_IDS.subpill}`,
        '                      clickable: false',
        '                      scrollable: false',
        '                      widgets:',
        '                        - label:',
        `                            id: ${tw.badgeLblId}`,
        '                            align: CENTER',
        '                            text: "65%"',
        `                            text_font: ${INTER_FONT_TOKENS.caption.id}`
      );
    }

    if (!isCompact && tw.subLblId) {
      lines.push(
        '                  - label:',
        `                      id: ${tw.subLblId}`,
        '                      align: TOP_LEFT',
        '                      x: 34',
        '                      y: 16',
        `                      width: ${Math.max(40, rect.width - padAll * 2 - 38)}`,
        '                      long_mode: DOT',
        `                      text: ${quoteYamlString(supportsPosition ? 'Position · 65%' : 'Open / Stop / Close')}`,
        `                      text_font: ${INTER_FONT_TOKENS.caption.id}`,
        `                      styles: ${STYLE_IDS.textMuted}`
      );
    }

    if (supportsPosition && !isCompact && tw.sliderId) {
      lines.push(
        '                  - slider:',
        `                      id: ${tw.sliderId}`,
        '                      align: BOTTOM_MID',
        `                      y: -${GEOMETRY_TOKENS.coverButtonHeightPx + 8}`,
        '                      width: 100%',
        `                      height: ${GEOMETRY_TOKENS.sliderTrackHeightCoverPx}`,
        '                      min_value: 0',
        '                      max_value: 100',
        '                      value: 65',
        `                      styles: ${STYLE_IDS.sliderTrack}`,
        '                      indicator:',
        `                        bg_color: ${toLvglHex(p.sky.solid)}`,
        '                        bg_opa: COVER',
        `                        radius: ${GEOMETRY_TOKENS.sliderRadiusPx}`,
        '                      knob:',
        `                        bg_color: ${toLvglHex(p.sliderKnobBg)}`,
        '                        bg_opa: COVER',
        `                        border_color: ${toLvglHex(p.sky.solid)}`,
        '                        border_width: 2',
        `                        radius: ${GEOMETRY_TOKENS.sliderRadiusPx}`,
        '                        pad_all: 2',
        '                      disabled:',
        '                        opa: 50%'
      );
      if (tw.subLblId) {
        lines.push(
          '                      on_value:',
          '                        - lvgl.label.update:',
          `                            id: ${tw.subLblId}`,
          '                            text: !lambda \'return "Position · " + std::to_string((int) roundf(x)) + "%";\''
        );
      }
      if (entityId) {
        lines.push(
          '                      on_release:',
          '                        - homeassistant.action:',
          '                            action: cover.set_cover_position',
          '                            data:',
          `                              entity_id: ${quoteYamlString(entityId)}`,
          "                              position: !lambda 'return std::to_string((int) roundf(x));'"
        );
      }
    }

    const coverButtons: Array<{
      id: string;
      align: string;
      action: string;
      text: string;
    }> = [
      {
        id: tw.btnOpenId!,
        align: 'BOTTOM_LEFT',
        action: 'cover.open_cover',
        text: isCompact ? 'O' : 'Open',
      },
      {
        id: tw.btnStopId!,
        align: 'BOTTOM_MID',
        action: 'cover.stop_cover',
        text: isCompact ? 'S' : 'Stop',
      },
      {
        id: tw.btnCloseId!,
        align: 'BOTTOM_RIGHT',
        action: 'cover.close_cover',
        text: isCompact ? 'C' : 'Close',
      },
    ];

    for (const btn of coverButtons) {
      lines.push(
        '                  - button:',
        `                      id: ${btn.id}`,
        `                      align: ${btn.align}`,
        '                      width: 31%',
        `                      height: ${GEOMETRY_TOKENS.coverButtonHeightPx}`,
        `                      styles: ${STYLE_IDS.subpill}`,
        '                      pressed:',
        `                        styles: ${STYLE_IDS.subpillPressed}`,
        '                      disabled:',
        '                        opa: 50%'
      );
      if (entityId) {
        lines.push(
          '                      on_short_click:',
          '                        - homeassistant.action:',
          `                            action: ${btn.action}`,
          '                            data:',
          `                              entity_id: ${quoteYamlString(entityId)}`
        );
      }
      lines.push(
        '                      widgets:',
        '                        - label:',
        '                            align: CENTER',
        `                            text: ${quoteYamlString(btn.text)}`,
        `                            text_font: ${INTER_FONT_TOKENS.caption.id}`
      );
    }
  } else if (tile.type === 'sensor') {
    const unitText = tile.options?.unit?.trim() ?? '';
    lines.push(
      '                  - obj:',
      `                      id: ${tw.iconBoxId}`,
      '                      align: TOP_LEFT',
      `                      width: ${iconBoxSize}`,
      `                      height: ${iconBoxSize}`,
      `                      styles: ${STYLE_IDS.subpill}`,
      '                      clickable: false',
      '                      scrollable: false',
      '                      widgets:',
      '                        - label:',
      `                            id: ${tw.iconLblId}`,
      '                            align: CENTER',
      `                            text: "${normalGlyph}"`,
      `                            text_font: ${iconFontId}`,
      '                  - label:',
      '                      align: TOP_RIGHT',
      '                      text: "SENSOR"',
      `                      text_font: ${INTER_FONT_TOKENS.caption.id}`,
      `                      styles: ${STYLE_IDS.textMuted}`,
      '                  - label:',
      `                      id: ${tw.valueLblId}`,
      '                      align: BOTTOM_LEFT',
      '                      y: -14',
      `                      width: ${unitText ? '72%' : '100%'}`,
      '                      long_mode: DOT',
      '                      text: "—"',
      `                      text_font: ${INTER_FONT_TOKENS.sensorValue.id}`,
      `                      styles: ${STYLE_IDS.textPrimary}`
    );
    if (unitText) {
      lines.push(
        '                  - label:',
        '                      align: BOTTOM_RIGHT',
        '                      y: -16',
        `                      text: ${quoteYamlString(unitText)}`,
        `                      text_font: ${INTER_FONT_TOKENS.labelCompact.id}`,
        `                      styles: ${STYLE_IDS.textMuted}`
      );
    }
    lines.push(
      '                  - label:',
      `                      id: ${tw.titleLblId}`,
      '                      align: BOTTOM_LEFT',
      '                      width: 100%',
      '                      long_mode: DOT',
      `                      text: ${quoteYamlString(tile.label)}`,
      `                      text_font: ${INTER_FONT_TOKENS.caption.id}`,
      `                      styles: ${STYLE_IDS.textMuted}`
    );
  } else if (tile.type === 'action') {
    const subText = entityId?.startsWith('script.') ? 'Script' : 'Scene';
    lines.push(
      '                  - obj:',
      `                      id: ${tw.iconBoxId}`,
      '                      align: TOP_LEFT',
      `                      width: ${iconBoxSize}`,
      `                      height: ${iconBoxSize}`,
      `                      styles: ${STYLE_IDS.indigoPill}`,
      '                      clickable: false',
      '                      scrollable: false',
      '                      widgets:',
      '                        - label:',
      `                            id: ${tw.iconLblId}`,
      '                            align: CENTER',
      `                            text: "${normalGlyph}"`,
      `                            text_font: ${iconFontId}`,
      '                  - obj:',
      `                      id: ${tw.badgeBoxId}`,
      '                      align: TOP_RIGHT',
      '                      width: 36',
      '                      height: 20',
      `                      styles: ${STYLE_IDS.indigoPill}`,
      '                      clickable: false',
      '                      scrollable: false',
      '                      widgets:',
      '                        - label:',
      `                            id: ${tw.badgeLblId}`,
      '                            align: CENTER',
      '                            text: "Run"',
      `                            text_font: ${INTER_FONT_TOKENS.caption.id}`,
      '                  - label:',
      `                      id: ${tw.titleLblId}`,
      '                      align: BOTTOM_LEFT',
      '                      y: -14',
      '                      width: 100%',
      '                      long_mode: DOT',
      `                      text: ${quoteYamlString(tile.label)}`,
      `                      text_font: ${labelFontId}`,
      `                      styles: ${STYLE_IDS.textPrimary}`,
      '                  - label:',
      `                      id: ${tw.subLblId}`,
      '                      align: BOTTOM_LEFT',
      '                      width: 100%',
      '                      long_mode: DOT',
      `                      text: ${quoteYamlString(subText)}`,
      `                      text_font: ${INTER_FONT_TOKENS.caption.id}`,
      `                      styles: ${STYLE_IDS.textMuted}`
    );
  } else {
    // theme_toggle
    const initialGlyph =
      initialTheme === 'dark'
        ? formatLvglGlyph(resolveMdiEntry('mdi:weather-night').codepoint)
        : formatLvglGlyph(resolveMdiEntry('mdi:white-balance-sunny').codepoint);
    const initialSub = initialTheme === 'dark' ? 'Dark mode' : 'Light mode';
    lines.push(
      '                  - obj:',
      `                      id: ${tw.iconBoxId}`,
      '                      align: TOP_LEFT',
      `                      width: ${iconBoxSize}`,
      `                      height: ${iconBoxSize}`,
      `                      styles: ${STYLE_IDS.amberPill}`,
      '                      clickable: false',
      '                      scrollable: false',
      '                      widgets:',
      '                        - label:',
      `                            id: ${tw.iconLblId}`,
      '                            align: CENTER',
      `                            text: "${initialGlyph}"`,
      `                            text_font: ${iconFontId}`,
      '                  - obj:',
      `                      id: ${tw.badgeBoxId}`,
      '                      align: TOP_RIGHT',
      '                      width: 40',
      '                      height: 20',
      `                      styles: ${STYLE_IDS.subpill}`,
      '                      clickable: false',
      '                      scrollable: false',
      '                      widgets:',
      '                        - label:',
      `                            id: ${tw.badgeLblId}`,
      '                            align: CENTER',
      '                            text: "Panel"',
      `                            text_font: ${INTER_FONT_TOKENS.caption.id}`,
      '                  - label:',
      `                      id: ${tw.titleLblId}`,
      '                      align: BOTTOM_LEFT',
      '                      y: -14',
      '                      width: 100%',
      '                      long_mode: DOT',
      `                      text: ${quoteYamlString(tile.label)}`,
      `                      text_font: ${labelFontId}`,
      `                      styles: ${STYLE_IDS.textPrimary}`,
      '                  - label:',
      `                      id: ${tw.subLblId}`,
      '                      align: BOTTOM_LEFT',
      '                      width: 100%',
      '                      long_mode: DOT',
      `                      text: ${quoteYamlString(initialSub)}`,
      `                      text_font: ${INTER_FONT_TOKENS.caption.id}`,
      `                      styles: ${STYLE_IDS.textMuted}`
    );
  }

  return lines;
}

function buildHomeAssistantSensorsLines(subscriptions: EntitySubscription[]): string[] {
  if (subscriptions.length === 0) {
    return [];
  }

  const lines: string[] = ['', '# Home Assistant Entity Subscriptions', 'text_sensor:'];

  for (const sub of subscriptions) {
    const escapedEntity = escapeCppString(sub.entityId);
    lines.push('  - platform: homeassistant');
    lines.push(`    id: ${sub.stateSensorId}`);
    lines.push(`    entity_id: ${quoteYamlString(sub.entityId)}`);
    lines.push('    internal: true');
    lines.push('    on_value:');

    if (sub.lightOnGlobalId) {
      lines.push('      - lambda: |-');
      lines.push(`          id(${sub.lightOnGlobalId}) = (x == "on");`);
    }

    for (const tw of sub.bindings) {
      if (tw.tile.type === 'toggle') {
        lines.push(
          '      - lvgl.widget.update:',
          `          id: ${tw.cardId}`,
          '          state:',
          '            checked: !lambda \'return x == "on";\'',
          '            disabled: !lambda \'return x == "unavailable" || x == "unknown" || x.empty();\'',
          '      - lvgl.widget.update:',
          `          id: ${tw.iconBoxId}`,
          '          state:',
          '            checked: !lambda \'return x == "on";\'',
          '            disabled: !lambda \'return x == "unavailable" || x == "unknown" || x.empty();\'',
          '      - lvgl.label.update:',
          `          id: ${tw.iconLblId}`,
          `          text: !lambda 'return (x == "unavailable" || x == "unknown" || x.empty()) ? std::string("${tw.unavailableGlyph}") : std::string("${tw.normalGlyph}");'`,
          '      - lvgl.widget.update:',
          `          id: ${tw.badgeBoxId}`,
          '          state:',
          '            checked: !lambda \'return x == "on";\'',
          '            disabled: !lambda \'return x == "unavailable" || x == "unknown" || x.empty();\'',
          '      - lvgl.label.update:',
          `          id: ${tw.badgeLblId}`,
          '          text: !lambda \'if (x == "unavailable" || x == "unknown" || x.empty()) return std::string("N/A"); return (x == "on") ? std::string("ON") : std::string("OFF");\'',
          '      - lvgl.label.update:',
          `          id: ${tw.subLblId}`,
          '          text: !lambda \'if (x == "unavailable" || x == "unknown" || x.empty()) return std::string("Unavailable"); return (x == "on") ? std::string("Tap to turn off") : std::string("Tap to turn on");\''
        );
      } else if (tw.tile.type === 'dimmer') {
        const brightId = sub.brightnessGlobalId!;
        lines.push(
          '      - lvgl.widget.update:',
          `          id: ${tw.cardId}`,
          '          state:',
          '            checked: !lambda \'return x == "on";\'',
          '            disabled: !lambda \'return x == "unavailable" || x == "unknown" || x.empty();\'',
          '      - lvgl.widget.update:',
          `          id: ${tw.iconBoxId}`,
          '          state:',
          '            checked: !lambda \'return x == "on";\'',
          '            disabled: !lambda \'return x == "unavailable" || x == "unknown" || x.empty();\'',
          '      - lvgl.label.update:',
          `          id: ${tw.iconLblId}`,
          `          text: !lambda 'return (x == "unavailable" || x == "unknown" || x.empty()) ? std::string("${tw.unavailableGlyph}") : std::string("${tw.normalGlyph}");'`,
          '      - lvgl.widget.update:',
          `          id: ${tw.badgeBoxId}`,
          '          state:',
          '            checked: !lambda \'return x == "on";\'',
          '            disabled: !lambda \'return x == "unavailable" || x == "unknown" || x.empty();\'',
          '      - lvgl.label.update:',
          `          id: ${tw.badgeLblId}`,
          `          text: !lambda 'if (x == "unavailable" || x == "unknown" || x.empty()) return std::string("N/A"); return (x == "on") ? (std::to_string(id(${brightId})) + "%") : std::string("OFF");'`
        );
        if (tw.isCompact && tw.subLblId) {
          lines.push(
            '      - lvgl.label.update:',
            `          id: ${tw.subLblId}`,
            '          text: !lambda \'return (x == "unavailable" || x == "unknown" || x.empty()) ? std::string("Unavailable") : std::string("Tap · Hold dimmer");\''
          );
        } else if (tw.sliderId) {
          lines.push(
            '      - lvgl.widget.update:',
            `          id: ${tw.sliderId}`,
            '          state:',
            '            disabled: !lambda \'return x == "unavailable" || x == "unknown" || x.empty();\'',
            '      - lvgl.slider.update:',
            `          id: ${tw.sliderId}`,
            `          value: !lambda 'return (x == "on") ? id(${brightId}) : 0;'`
          );
        }
      } else if (tw.tile.type === 'cover') {
        const supportsPosition = Boolean(tw.tile.options?.supportsPosition);
        lines.push(
          '      - lvgl.widget.update:',
          `          id: ${tw.cardId}`,
          '          state:',
          '            disabled: !lambda \'return x == "unavailable" || x == "unknown" || x.empty();\'',
          '      - lvgl.label.update:',
          `          id: ${tw.iconLblId}`,
          `          text: !lambda 'return (x == "unavailable" || x == "unknown" || x.empty()) ? std::string("${tw.unavailableGlyph}") : std::string("${tw.normalGlyph}");'`,
          '      - lvgl.widget.update:',
          `          id: ${tw.btnOpenId}`,
          '          state:',
          '            disabled: !lambda \'return x == "unavailable" || x == "unknown" || x.empty();\'',
          '      - lvgl.widget.update:',
          `          id: ${tw.btnStopId}`,
          '          state:',
          '            disabled: !lambda \'return x == "unavailable" || x == "unknown" || x.empty();\'',
          '      - lvgl.widget.update:',
          `          id: ${tw.btnCloseId}`,
          '          state:',
          '            disabled: !lambda \'return x == "unavailable" || x == "unknown" || x.empty();\'',
        );
        if (tw.badgeLblId) {
          const posId = sub.coverPosGlobalId!;
          lines.push(
            '      - lvgl.label.update:',
            `          id: ${tw.badgeLblId}`,
            `          text: !lambda 'if (x == "unavailable" || x == "unknown" || x.empty()) return std::string("N/A"); return std::to_string(id(${posId})) + "%";'`
          );
        }
        if (tw.subLblId) {
          if (supportsPosition && sub.coverPosGlobalId) {
            const posId = sub.coverPosGlobalId;
            lines.push(
              '      - lvgl.label.update:',
              `          id: ${tw.subLblId}`,
              `          text: !lambda 'if (x == "unavailable" || x == "unknown" || x.empty()) return std::string("Unavailable"); return "Position · " + std::to_string(id(${posId})) + "%";'`
            );
          } else {
            lines.push(
              '      - lvgl.label.update:',
              `          id: ${tw.subLblId}`,
              '          text: !lambda \'return (x == "unavailable" || x == "unknown" || x.empty()) ? std::string("Unavailable") : std::string("Open / Stop / Close");\''
            );
          }
        }
        if (tw.sliderId) {
          lines.push(
            '      - lvgl.widget.update:',
            `          id: ${tw.sliderId}`,
            '          state:',
            '            disabled: !lambda \'return x == "unavailable" || x == "unknown" || x.empty();\''
          );
        }
      } else if (tw.tile.type === 'sensor') {
        lines.push(
          '      - lvgl.widget.update:',
          `          id: ${tw.cardId}`,
          '          state:',
          '            disabled: !lambda \'return x == "unavailable" || x == "unknown" || x.empty();\'',
          '      - lvgl.label.update:',
          `          id: ${tw.iconLblId}`,
          `          text: !lambda 'return (x == "unavailable" || x == "unknown" || x.empty()) ? std::string("${tw.unavailableGlyph}") : std::string("${tw.normalGlyph}");'`,
          '      - lvgl.label.update:',
          `          id: ${tw.valueLblId}`,
          '          text: !lambda \'return (x == "unavailable" || x == "unknown" || x.empty()) ? std::string("—") : x;\''
        );
      } else if (tw.tile.type === 'action') {
        const defaultSub = sub.entityId.startsWith('script.') ? 'Script' : 'Scene';
        lines.push(
          '      - lvgl.widget.update:',
          `          id: ${tw.cardId}`,
          '          state:',
          '            disabled: !lambda \'return x == "unavailable" || x == "unknown" || x.empty();\'',
          '      - lvgl.label.update:',
          `          id: ${tw.iconLblId}`,
          `          text: !lambda 'return (x == "unavailable" || x == "unknown" || x.empty()) ? std::string("${tw.unavailableGlyph}") : std::string("${tw.normalGlyph}");'`,
          '      - lvgl.label.update:',
          `          id: ${tw.badgeLblId}`,
          '          text: !lambda \'return (x == "unavailable" || x == "unknown" || x.empty()) ? std::string("N/A") : std::string("Run");\'',
          '      - lvgl.label.update:',
          `          id: ${tw.subLblId}`,
          `          text: !lambda 'return (x == "unavailable" || x == "unknown" || x.empty()) ? std::string("Unavailable") : std::string("${defaultSub}");'`
        );
      }
    }

    if (sub.hasDimmer && sub.brightnessGlobalId && sub.lightOnGlobalId) {
      const brightId = sub.brightnessGlobalId;
      const onId = sub.lightOnGlobalId;
      lines.push(
        '      - if:',
        '          condition:',
        `            lambda: 'return id(active_dimmer_entity) == "${escapedEntity}";'`,
        '          then:',
        '            - lambda: |-',
        `                id(active_dimmer_is_on) = id(${onId});`,
        '            - lvgl.label.update:',
        '                id: dimmer_modal_pct_lbl',
        `                text: !lambda 'return id(${onId}) ? (std::to_string(id(${brightId})) + "%") : std::string("OFF");'`,
        '            - lvgl.label.update:',
        '                id: dimmer_modal_power_lbl',
        `                text: !lambda 'return id(${onId}) ? std::string("Turn Off") : std::string("Turn On");'`,
        '            - lvgl.slider.update:',
        '                id: dimmer_modal_slider',
        `                value: !lambda 'return id(${onId}) ? id(${brightId}) : 0;'`
      );
    }
  }

  const attributeSubs = subscriptions.filter((sub) => sub.hasDimmer || sub.hasPositionedCover);
  if (attributeSubs.length > 0) {
    lines.push('');
    lines.push('sensor:');

    for (const sub of attributeSubs) {
      if (sub.hasDimmer && sub.brightnessSensorId && sub.brightnessGlobalId && sub.lightOnGlobalId) {
        const brightId = sub.brightnessGlobalId;
        const onId = sub.lightOnGlobalId;
        const escapedEntity = escapeCppString(sub.entityId);
        lines.push(
          '  - platform: homeassistant',
          `    id: ${sub.brightnessSensorId}`,
          `    entity_id: ${quoteYamlString(sub.entityId)}`,
          '    attribute: brightness',
          '    internal: true',
          '    on_value:',
          '      - if:',
          '          condition:',
          "            lambda: 'return std::isfinite(x);'",
          '          then:',
          '            - lambda: |-',
          `                id(${brightId}) = std::max(0, std::min(100, (int) roundf((x / 255.0f) * 100.0f)));`
        );

        for (const tw of sub.bindings) {
          if (tw.tile.type !== 'dimmer') {
            continue;
          }
          if (tw.badgeLblId) {
            lines.push(
              '            - lvgl.label.update:',
              `                id: ${tw.badgeLblId}`,
              `                text: !lambda 'return id(${onId}) ? (std::to_string(id(${brightId})) + "%") : std::string("OFF");'`
            );
          }
          if (tw.sliderId) {
            lines.push(
              '            - lvgl.slider.update:',
              `                id: ${tw.sliderId}`,
              `                value: !lambda 'return id(${onId}) ? id(${brightId}) : 0;'`
            );
          }
        }

        lines.push(
          '            - if:',
          '                condition:',
          `                  lambda: 'return id(active_dimmer_entity) == "${escapedEntity}";'`,
          '                then:',
          '                  - lvgl.label.update:',
          '                      id: dimmer_modal_pct_lbl',
          `                      text: !lambda 'return id(${onId}) ? (std::to_string(id(${brightId})) + "%") : std::string("OFF");'`,
          '                  - lvgl.slider.update:',
          '                      id: dimmer_modal_slider',
          `                      value: !lambda 'return id(${onId}) ? id(${brightId}) : 0;'`
        );
      }

      if (sub.hasPositionedCover && sub.coverPosSensorId && sub.coverPosGlobalId) {
        const posId = sub.coverPosGlobalId;
        lines.push(
          '  - platform: homeassistant',
          `    id: ${sub.coverPosSensorId}`,
          `    entity_id: ${quoteYamlString(sub.entityId)}`,
          '    attribute: current_position',
          '    internal: true',
          '    on_value:',
          '      - if:',
          '          condition:',
          "            lambda: 'return std::isfinite(x);'",
          '          then:',
          '            - lambda: |-',
          `                id(${posId}) = std::max(0, std::min(100, (int) roundf(x)));`
        );

        for (const tw of sub.bindings) {
          if (tw.tile.type !== 'cover' || !tw.tile.options?.supportsPosition) {
            continue;
          }
          if (tw.badgeLblId) {
            lines.push(
              '            - lvgl.label.update:',
              `                id: ${tw.badgeLblId}`,
              `                text: !lambda 'return std::to_string(id(${posId})) + "%";'`
            );
          }
          if (tw.subLblId) {
            lines.push(
              '            - lvgl.label.update:',
              `                id: ${tw.subLblId}`,
              `                text: !lambda 'return "Position · " + std::to_string(id(${posId})) + "%";'`
            );
          }
          if (tw.sliderId) {
            lines.push(
              '            - lvgl.slider.update:',
              `                id: ${tw.sliderId}`,
              `                value: !lambda 'return id(${posId});'`
            );
          }
        }
      }
    }
  }

  return lines;
}

/**
 * Generates a complete, compilable ESPHome + LVGL `panel.yaml` configuration
 * for the Guition ESP32-4848S040C_I touch panel, aligned with shared design tokens.
 * Never includes Home Assistant URLs or long-lived access tokens.
 */
export function generatePanelYaml(project: CanvasProject): string {
  const board = getBoardPreset(project.boardId);
  const geometry = computeCanvasGeometry(board, project.grid, project.showHeader);
  const hasIdleSleep = project.sleepTimeoutSeconds > 0;

  const reservedIds = [
    'panel_display',
    'panel_touch',
    'lcd_spi',
    'touch_i2c',
    'backlight_pwm',
    'display_backlight',
    'ha_time',
    'panel_dark_mode',
    'active_dimmer_entity',
    'active_dimmer_is_on',
    'apply_dark_theme',
    'apply_light_theme',
    'toggle_panel_theme',
    'header_status_dot',
    'header_clock_label',
    'dimmer_modal_backdrop',
    'dimmer_modal_overlay',
    'dimmer_modal_icon_box',
    'dimmer_modal_icon_lbl',
    'dimmer_modal_title_lbl',
    'dimmer_modal_pct_lbl',
    'dimmer_modal_power_btn',
    'dimmer_modal_power_lbl',
    'dimmer_modal_slider',
    'dimmer_modal_close_btn',
    ...Object.values(STYLE_IDS),
    ...Object.values(INTER_FONT_TOKENS).map((t) => t.id),
    ...Object.values(MDI_FONT_TOKENS).map((t) => t.id),
  ];

  const registry = new IdRegistry(reservedIds);
  const pageIds: string[] = [];
  const pageTileWidgets: TileWidgetIds[][] = [];
  const allTileWidgets: TileWidgetIds[] = [];
  const subscriptionsByEntity = new Map<string, EntitySubscription>();

  for (const page of project.pages) {
    const pageId = registry.allocate('page', page.id || page.name);
    pageIds.push(pageId);

    const widgetsForPage: TileWidgetIds[] = [];
    for (const tile of page.tiles) {
      const mdiEntry = resolveMdiEntry(tile.icon);
      const fonts = resolveTileFontTokens(tile);
      const isCompact = tile.colSpan === 1 && tile.rowSpan === 1;
      const isLarge = tile.colSpan === 2 && tile.rowSpan === 2;
      const tileTag = tile.id || tile.label || tile.type;

      const tw: TileWidgetIds = {
        tile,
        isCompact,
        isLarge,
        mdiEntry,
        normalGlyph: formatLvglGlyph(mdiEntry.codepoint),
        unavailableGlyph: formatLvglGlyph(resolveMdiEntry('mdi:alert-circle-outline').codepoint),
        iconFontId: fonts.iconFontId,
        labelFontId: fonts.labelFontId,
        padAll: fonts.padAll,
        iconBoxSize: fonts.iconBoxSize,
        cardId: registry.allocate('tile', tileTag),
        iconBoxId: registry.allocate('icon_box', tileTag),
        iconLblId: registry.allocate('icon_lbl', tileTag),
        titleLblId: registry.allocate('title_lbl', tileTag),
      };

      if (tile.type === 'toggle' || tile.type === 'dimmer' || tile.type === 'action' || tile.type === 'theme_toggle') {
        tw.badgeBoxId = registry.allocate('badge_box', tileTag);
        tw.badgeLblId = registry.allocate('badge_lbl', tileTag);
      }

      if (tile.type === 'toggle' || tile.type === 'action' || tile.type === 'theme_toggle') {
        tw.subLblId = registry.allocate('sub_lbl', tileTag);
      } else if (tile.type === 'dimmer') {
        tw.subLblId = registry.allocate('sub_lbl', tileTag);
        if (!isCompact) {
          tw.sliderId = registry.allocate('slider', tileTag);
        }
      } else if (tile.type === 'cover') {
        const supportsPosition = Boolean(tile.options?.supportsPosition);
        if (supportsPosition && isCompact) {
          tw.badgeBoxId = registry.allocate('badge_box', tileTag);
          tw.badgeLblId = registry.allocate('badge_lbl', tileTag);
        }
        if (!isCompact) {
          tw.subLblId = registry.allocate('sub_lbl', tileTag);
          if (supportsPosition) {
            tw.sliderId = registry.allocate('slider', tileTag);
          }
        }
        tw.btnOpenId = registry.allocate('btn_open', tileTag);
        tw.btnStopId = registry.allocate('btn_stop', tileTag);
        tw.btnCloseId = registry.allocate('btn_close', tileTag);
      } else if (tile.type === 'sensor') {
        tw.valueLblId = registry.allocate('val_lbl', tileTag);
      }

      widgetsForPage.push(tw);
      allTileWidgets.push(tw);

      const entityId = tile.entityId?.trim();
      if (entityId && tile.type !== 'theme_toggle') {
        let sub = subscriptionsByEntity.get(entityId);
        if (!sub) {
          sub = {
            entityId,
            stateSensorId: registry.allocate('ha_state', entityId),
            hasDimmer: false,
            hasPositionedCover: false,
            bindings: [],
          };
          subscriptionsByEntity.set(entityId, sub);
        }
        sub.bindings.push(tw);

        if (tile.type === 'dimmer' && !sub.hasDimmer) {
          sub.hasDimmer = true;
          sub.brightnessGlobalId = registry.allocate('bright_pct', entityId);
          sub.lightOnGlobalId = registry.allocate('light_on', entityId);
          sub.brightnessSensorId = registry.allocate('ha_bright', entityId);
        }
        if (tile.type === 'cover' && tile.options?.supportsPosition && !sub.hasPositionedCover) {
          sub.hasPositionedCover = true;
          sub.coverPosGlobalId = registry.allocate('cover_pos', entityId);
          sub.coverPosSensorId = registry.allocate('ha_pos', entityId);
        }
      }
    }
    pageTileWidgets.push(widgetsForPage);
  }

  const subscriptions = Array.from(subscriptionsByEntity.values());
  const themeToggleTiles = allTileWidgets.filter((tw) => tw.tile.type === 'theme_toggle');
  const { extraTextGlyphs, mdiGlyphs, mdiFonts } = collectProjectFontsAndGlyphs(
    project,
    allTileWidgets
  );

  const lines: string[] = [
    '# ============================================================================',
    `# ESPHome Canvas — ${board.name} (${board.model})`,
    '# Compilable ESPHome + LVGL firmware configuration',
    '# ============================================================================',
    '',
    'esphome:',
    `  name: ${project.deviceName}`,
    `  friendly_name: ${quoteYamlString(project.name)}`,
    '  on_boot:',
    '    priority: -100',
    '    then:',
    '      - if:',
    '          condition:',
    "            lambda: 'return id(panel_dark_mode);'",
    '          then:',
    '            - script.execute: apply_dark_theme',
    '          else:',
    '            - script.execute: apply_light_theme',
    '',
    'esp32:',
    '  board: esp32-s3-devkitc-1',
    '  variant: esp32s3',
    '  flash_size: 16MB',
    '  framework:',
    '    type: esp-idf',
    '    sdkconfig_options:',
    '      CONFIG_ESP32S3_DEFAULT_CPU_FREQ_240: "y"',
    '      CONFIG_ESP32S3_DATA_CACHE_64KB: "y"',
    '      CONFIG_SPIRAM_FETCH_INSTRUCTIONS: "y"',
    '      CONFIG_SPIRAM_RODATA: "y"',
    '',
    'psram:',
    '  mode: octal',
    '  speed: 80MHz',
    '',
    'logger:',
    '  level: INFO',
    '',
    'wifi:',
    '  ssid: !secret wifi_ssid',
    '  password: !secret wifi_password',
    '',
    'api:',
    '  encryption:',
    '    key: !secret api_encryption_key',
  ];

  if (project.showHeader) {
    lines.push(
      '  on_client_connected:',
      '    - lvgl.widget.update:',
      '        id: header_status_dot',
      `        bg_color: ${toLvglHex(THEME_PALETTES.dark.statusOnline)}`,
      '  on_client_disconnected:',
      '    - lvgl.widget.update:',
      '        id: header_status_dot',
      '        bg_color: 0x71717A'
    );
  }

  lines.push(
    '',
    'ota:',
    '  - platform: esphome',
    '    password: !secret ota_password',
    '    on_begin:',
    '      - light.turn_off:',
    '          id: display_backlight',
    '          transition_length: 0s'
  );

  if (project.showHeader) {
    lines.push(
      '',
      'time:',
      '  - platform: homeassistant',
      '    id: ha_time',
      '    on_time_sync:',
      '      - lvgl.label.update:',
      '          id: header_clock_label',
      '          text: !lambda |-',
      '            auto now = id(ha_time).now();',
      '            return now.is_valid() ? now.strftime("%H:%M") : std::string("--:--");',
      '    on_time:',
      '      - seconds: 0',
      '        then:',
      '          - lvgl.label.update:',
      '              id: header_clock_label',
      '              text: !lambda |-',
      '                auto now = id(ha_time).now();',
      '                return now.is_valid() ? now.strftime("%H:%M") : std::string("--:--");'
    );
  }

  lines.push(
    '',
    '# Guition ESP32-4848S040C_I Backlight, Display & Touch Hardware',
    'output:',
    '  - platform: ledc',
    '    id: backlight_pwm',
    '    pin: GPIO38',
    '    frequency: 150Hz',
    '    min_power: 0.01',
    '    zero_means_zero: true',
    '',
    'light:',
    '  - platform: monochromatic',
    '    id: display_backlight',
    '    name: "Display Backlight"',
    '    output: backlight_pwm',
    '    restore_mode: ALWAYS_ON',
    '    default_transition_length: 250ms',
    '',
    'spi:',
    '  - id: lcd_spi',
    '    clk_pin: GPIO48',
    '    mosi_pin: GPIO47',
    '',
    'i2c:',
    '  - id: touch_i2c',
    '    sda: GPIO19',
    '    scl: GPIO45',
    '    scan: true',
    '    frequency: 400kHz',
    '',
    'display:',
    '  - platform: st7701s',
    '    id: panel_display',
    '    spi_id: lcd_spi',
    '    dimensions:',
    `      width: ${geometry.screenWidth}`,
    `      height: ${geometry.screenHeight}`,
    '    cs_pin: GPIO39',
    '    spi_mode: MODE3',
    '    data_rate: 2MHz',
    '    de_pin: GPIO18',
    '    hsync_pin: GPIO16',
    '    vsync_pin: GPIO17',
    '    pclk_pin: GPIO21',
    '    pclk_frequency: 12MHz',
    '    pclk_inverted: false',
    '    hsync_pulse_width: 8',
    '    hsync_front_porch: 10',
    '    hsync_back_porch: 20',
    '    vsync_pulse_width: 8',
    '    vsync_front_porch: 10',
    '    vsync_back_porch: 10',
    '    color_order: RGB',
    '    invert_colors: false',
    '    data_pins:',
    '      red: [GPIO11, GPIO12, GPIO13, GPIO14, GPIO0]',
    '      green: [GPIO8, GPIO20, GPIO3, GPIO46, GPIO9, GPIO10]',
    '      blue: [GPIO4, GPIO5, GPIO6, GPIO7, GPIO15]',
    '    init_sequence:',
    '      - 1',
    '      - [0xFF, 0x77, 0x01, 0x00, 0x00, 0x10]',
    '      - [0xCD, 0x00]',
    '    auto_clear_enabled: false',
    '    update_interval: never',
    '',
    'touchscreen:',
    '  - platform: gt911',
    '    id: panel_touch',
    '    i2c_id: touch_i2c',
    '    display: panel_display'
  );

  if (hasIdleSleep) {
    lines.push(
      '    on_release:',
      '      - if:',
      '          condition:',
      '            lvgl.is_paused:',
      '          then:',
      '            - lvgl.resume:',
      '            - lvgl.widget.redraw:',
      '            - light.turn_on: display_backlight'
    );
  }

  lines.push(
    '',
    'globals:',
    '  - id: panel_dark_mode',
    '    type: bool',
    '    restore_value: true',
    `    initial_value: '${project.initialTheme === 'dark' ? 'true' : 'false'}'`,
    '  - id: active_dimmer_entity',
    '    type: std::string',
    '    restore_value: false',
    "    initial_value: '\"\"'",
    '  - id: active_dimmer_is_on',
    '    type: bool',
    '    restore_value: false',
    "    initial_value: 'false'"
  );

  for (const sub of subscriptions) {
    if (sub.brightnessGlobalId && sub.lightOnGlobalId) {
      lines.push(
        `  - id: ${sub.brightnessGlobalId}`,
        '    type: int',
        '    restore_value: false',
        "    initial_value: '75'",
        `  - id: ${sub.lightOnGlobalId}`,
        '    type: bool',
        '    restore_value: false',
        "    initial_value: 'false'"
      );
    }
    if (sub.coverPosGlobalId) {
      lines.push(
        `  - id: ${sub.coverPosGlobalId}`,
        '    type: int',
        '    restore_value: false',
        "    initial_value: '65'"
      );
    }
  }

  lines.push('', 'font:');
  for (const fontToken of Object.values(INTER_FONT_TOKENS)) {
    lines.push(
      `  - file: "gfonts://Inter@${fontToken.weight}"`,
      `    id: ${fontToken.id}`,
      `    size: ${fontToken.sizePx}`,
      '    bpp: 4',
      '    glyphsets:',
      '      - GF_Latin_Kernel',
      '    glyphs:'
    );
    for (const ch of extraTextGlyphs) {
      lines.push(`      - ${quoteYamlString(ch)}`);
    }
  }

  for (const mdiFont of mdiFonts) {
    lines.push(
      `  - file: ${quoteYamlString(MDI_WEBFONT_URL)}`,
      `    id: ${mdiFont.id}`,
      `    size: ${mdiFont.sizePx}`,
      '    bpp: 4',
      '    glyphsets: []',
      '    glyphs:'
    );
    for (const entry of mdiGlyphs) {
      lines.push(`      - "${formatLvglGlyph(entry.codepoint)}" # ${entry.id}`);
    }
  }

  lines.push(
    '',
    'script:',
    '  - id: apply_dark_theme',
    '    then:',
    ...buildThemeUpdateActions('dark', themeToggleTiles),
    '  - id: apply_light_theme',
    '    then:',
    ...buildThemeUpdateActions('light', themeToggleTiles),
    '  - id: toggle_panel_theme',
    '    then:',
    '      - lambda: |-',
    '          id(panel_dark_mode) = !id(panel_dark_mode);',
    '      - if:',
    '          condition:',
    "            lambda: 'return id(panel_dark_mode);'",
    '          then:',
    '            - script.execute: apply_dark_theme',
    '          else:',
    '            - script.execute: apply_light_theme'
  );

  lines.push(
    '',
    'lvgl:',
    '  displays:',
    '    - panel_display',
    '  touchscreens:',
    '    - touchscreen_id: panel_touch',
    `      long_press_time: ${INTERACTION_TOKENS.longPressMs}ms`,
    '  buffer_size: 100%'
  );

  if (hasIdleSleep) {
    lines.push(
      '  on_idle:',
      `    - timeout: ${project.sleepTimeoutSeconds}s`,
      '      then:',
      '        - light.turn_off: display_backlight',
      '        - lvgl.pause:'
    );
  }

  lines.push('  style_definitions:');
  lines.push(...buildStyleDefinitionsLines(project.initialTheme));

  lines.push(...buildTopLayerDimmerModal(geometry, project.initialTheme));

  lines.push('  pages:');

  for (let pIdx = 0; pIdx < project.pages.length; pIdx += 1) {
    const pageId = pageIds[pIdx];
    const widgets = pageTileWidgets[pIdx];

    lines.push(
      `    - id: ${pageId}`,
      `      styles: ${STYLE_IDS.screen}`,
      '      scrollable: false',
      '      widgets:'
    );

    if (project.showHeader) {
      lines.push(
        '        - obj:',
        '            x: 0',
        '            y: 0',
        `            width: ${geometry.screenWidth}`,
        `            height: ${geometry.headerHeight}`,
        `            styles: ${STYLE_IDS.header}`,
        '            scrollable: false',
        '            clickable: false',
        '            widgets:',
        '              - obj:',
        ...(pIdx === 0 ? ['                  id: header_status_dot'] : []),
        '                  align: LEFT_MID',
        `                  width: ${GEOMETRY_TOKENS.headerStatusDotPx}`,
        `                  height: ${GEOMETRY_TOKENS.headerStatusDotPx}`,
        `                  radius: ${GEOMETRY_TOKENS.sliderRadiusPx}`,
        '                  bg_color: 0x71717A',
        '                  bg_opa: COVER',
        '                  border_width: 0',
        '                  clickable: false',
        '                  scrollable: false',
        '              - label:',
        '                  align: LEFT_MID',
        '                  x: 16',
        `                  width: ${geometry.screenWidth - 110}`,
        '                  long_mode: DOT',
        `                  text: ${quoteYamlString(project.name)}`,
        `                  text_font: ${INTER_FONT_TOKENS.labelWide.id}`,
        `                  styles: ${STYLE_IDS.textPrimary}`,
        '              - label:',
        ...(pIdx === 0 ? ['                  id: header_clock_label'] : []),
        '                  align: RIGHT_MID',
        '                  text: "--:--"',
        `                  text_font: ${INTER_FONT_TOKENS.labelCompact.id}`,
        `                  styles: ${STYLE_IDS.textMuted}`
      );
    }

    lines.push(
      '        - obj:',
      `            x: ${geometry.gridAreaX}`,
      `            y: ${geometry.gridAreaY}`,
      `            width: ${geometry.gridAreaWidth}`,
      `            height: ${geometry.gridAreaHeight}`,
      `            pad_all: ${geometry.gridPad}`,
      `            pad_row: ${geometry.gridGap}`,
      `            pad_column: ${geometry.gridGap}`,
      '            bg_opa: TRANSP',
      '            border_width: 0',
      '            radius: 0',
      '            scrollable: false',
      '            clickable: false',
      '            layout:',
      '              type: GRID',
      `              grid_columns: [${geometry.colWidths.join(', ')}]`,
      `              grid_rows: [${geometry.rowHeights.join(', ')}]`
    );

    if (widgets.length === 0) {
      lines.push('            widgets: []');
    } else {
      lines.push('            widgets:');
      for (const tw of widgets) {
        const sub = tw.tile.entityId ? subscriptionsByEntity.get(tw.tile.entityId.trim()) : undefined;
        lines.push(...buildTileWidgetLines(tw, geometry, project.initialTheme, sub));
      }
    }
  }

  lines.push(...buildHomeAssistantSensorsLines(subscriptions));

  return lines.join('\n');
}
