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
import {
  CanvasProject,
  EntityTimestampField,
  HeaderClockFormat,
  HeaderDateFormat,
  HeaderEntityDisplay,
  HeaderEntityTapAction,
  HeaderItem,
  HeaderWifiDisplay,
  HeaderWifiVisibility,
  ThemeMode,
  TileInstance,
  TileSlotContent,
  TimestampFormat,
} from '../types/project';
import {
  extractEntityDomain,
  getBinarySensorStateLabels,
  isStatelessActionEntity,
  isTimestampSlotContent,
  resolveActionTarget,
  tileUsesTimestamp,
} from './haEntityHelpers';
import {
  formatHeaderUnitSuffix,
  getHeaderClockStrftime,
  getHeaderDateStrftime,
  headerHasSleepItem,
  headerItemUsesTimestamp,
  headerUsesHaTime,
  normalizeHeaderEntityTapAction,
  resolveHeaderConfig,
  resolveHeaderTitle,
} from './headerHelpers';
import {
  generateApiEncryptionKey,
  isValidBase64NoiseKey,
  normalizeNoiseKeyInput,
  sanitizeSecretName,
} from './encryptionKey';
import {
  hasCompleteManualIp,
  isValidIpv4,
  normalizeIpv4Input,
} from './networkConfig';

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
  primaryContent: TileSlotContent;
  subtitleContent: TileSlotContent;
  badgeContent: TileSlotContent;
  timestampFormat: TimestampFormat;
  badgeVisibleOnline: boolean;
}

interface HeaderEntityBinding {
  item: Extract<HeaderItem, { type: 'entity' }>;
  entityId: string;
  entityDomain: string;
  display: HeaderEntityDisplay;
  tapAction: HeaderEntityTapAction;
  timestampField: EntityTimestampField;
  timestampFormat: TimestampFormat;
  mdiEntry: MdiIconEntry;
  normalGlyph: string;
  unavailableGlyph: string;
  chipId: string;
  iconLblId?: string;
  valLblId?: string;
}

interface HeaderWifiRef {
  boxId: string;
  iconLblId: string;
  textLblId?: string;
  display: HeaderWifiDisplay;
  visibility: HeaderWifiVisibility;
}

interface HeaderClockRef {
  labelId: string;
  format: HeaderClockFormat;
}

interface HeaderDateRef {
  labelId: string;
  format: HeaderDateFormat;
  showIcon: boolean;
}

type HeaderPageWidgetEntry =
  | { kind: 'entity'; binding: HeaderEntityBinding }
  | { kind: 'wifi'; ref: HeaderWifiRef }
  | { kind: 'clock'; ref: HeaderClockRef }
  | { kind: 'date'; ref: HeaderDateRef }
  | { kind: 'sleep'; buttonId: string; glyph: string };

interface HeaderPageWidgets {
  title: string | null;
  apiStatusMode: 'dot' | 'warn_offline' | 'none';
  apiIndicatorId?: string;
  items: HeaderPageWidgetEntry[];
}

interface EntitySubscription {
  entityId: string;
  stateSensorId: string;
  hasDimmer: boolean;
  brightnessGlobalId?: string;
  lightOnGlobalId?: string;
  hasBrightnessGlobalId?: string;
  brightnessSensorId?: string;
  hasPositionedCover: boolean;
  coverPosGlobalId?: string;
  coverPosSensorId?: string;
  tracksTimestamps: boolean;
  isOfflineExpr: string;
  hasStateGlobalId?: string;
  isOfflineGlobalId?: string;
  prevStateGlobalId?: string;
  lastChangedGlobalId?: string;
  lastUpdatedGlobalId?: string;
  lastReportedGlobalId?: string;
  bindings: TileWidgetIds[];
  headerBindings: HeaderEntityBinding[];
}

function getSubscriptionTsGlobalId(
  sub: EntitySubscription | undefined,
  field: EntityTimestampField
): string | undefined {
  if (!sub) {
    return undefined;
  }
  if (field === 'last_changed') {
    return sub.lastChangedGlobalId;
  }
  if (field === 'last_updated') {
    return sub.lastUpdatedGlobalId;
  }
  return sub.lastReportedGlobalId;
}

function getBindingTimestampTargets(tw: TileWidgetIds): Array<{
  labelId: string;
  field: EntityTimestampField;
  offlineText: string;
}> {
  const targets: Array<{ labelId: string; field: EntityTimestampField; offlineText: string }> = [];
  if (tw.tile.type === 'sensor') {
    if (tw.valueLblId && isTimestampSlotContent(tw.primaryContent)) {
      targets.push({ labelId: tw.valueLblId, field: tw.primaryContent, offlineText: '—' });
    }
    if (tw.badgeLblId && isTimestampSlotContent(tw.badgeContent)) {
      targets.push({ labelId: tw.badgeLblId, field: tw.badgeContent, offlineText: 'N/A' });
    }
    return targets;
  }
  if (tw.badgeLblId && isTimestampSlotContent(tw.badgeContent)) {
    targets.push({ labelId: tw.badgeLblId, field: tw.badgeContent, offlineText: 'N/A' });
  }
  if (tw.subLblId && isTimestampSlotContent(tw.subtitleContent)) {
    targets.push({ labelId: tw.subLblId, field: tw.subtitleContent, offlineText: 'Unavailable' });
  }
  return targets;
}

function buildTimestampLambdaBodyLines(
  tsGlobalId: string,
  format: TimestampFormat,
  indentSpaces: number
): string[] {
  const pad = ' '.repeat(indentSpaces);
  if (format === 'clock') {
    return [
      `${pad}uint32_t ts = id(${tsGlobalId});`,
      `${pad}if (ts == 0) return std::string("—");`,
      `${pad}return esphome::ESPTime::from_epoch_local((time_t) ts).strftime("%H:%M");`,
    ];
  }
  return [
    `${pad}uint32_t ts = id(${tsGlobalId});`,
    `${pad}auto now = id(ha_time).now();`,
    `${pad}if (ts == 0 || !now.is_valid()) return std::string("—");`,
    `${pad}int64_t diff = (int64_t) now.timestamp - (int64_t) ts;`,
    `${pad}if (diff < 60) return std::string("Just now");`,
    `${pad}if (diff < 3600) return std::to_string((int) (diff / 60)) + "m ago";`,
    `${pad}if (diff < 86400) return std::to_string((int) (diff / 3600)) + "h ago";`,
    `${pad}return std::to_string((int) (diff / 86400)) + "d ago";`,
  ];
}

function buildTimestampRefreshActions(
  subscriptions: EntitySubscription[],
  baseIndent: number,
  filterFields?: ReadonlySet<EntityTimestampField>
): string[] {
  const pad = ' '.repeat(baseIndent);
  const lines: string[] = [];

  for (const sub of subscriptions) {
    if (!sub.tracksTimestamps || !sub.isOfflineGlobalId) {
      continue;
    }
    for (const tw of sub.bindings) {
      for (const target of getBindingTimestampTargets(tw)) {
        if (filterFields && !filterFields.has(target.field)) {
          continue;
        }
        const tsGlobalId = getSubscriptionTsGlobalId(sub, target.field);
        if (!tsGlobalId) {
          continue;
        }
        lines.push(
          `${pad}- if:`,
          `${pad}    condition:`,
          `${pad}      lambda: 'return !id(${sub.isOfflineGlobalId});'`,
          `${pad}    then:`,
          `${pad}      - lvgl.label.update:`,
          `${pad}          id: ${target.labelId}`,
          `${pad}          text: !lambda |-`,
          ...buildTimestampLambdaBodyLines(tsGlobalId, tw.timestampFormat, baseIndent + 12)
        );
      }
    }
    for (const hb of sub.headerBindings) {
      if (hb.display !== 'icon_timestamp' && hb.display !== 'timestamp') {
        continue;
      }
      if (!hb.valLblId || (filterFields && !filterFields.has(hb.timestampField))) {
        continue;
      }
      const tsGlobalId = getSubscriptionTsGlobalId(sub, hb.timestampField);
      if (!tsGlobalId) {
        continue;
      }
      lines.push(
        `${pad}- if:`,
        `${pad}    condition:`,
        `${pad}      lambda: 'return !id(${sub.isOfflineGlobalId});'`,
        `${pad}    then:`,
        `${pad}      - lvgl.label.update:`,
        `${pad}          id: ${hb.valLblId}`,
        `${pad}          text: !lambda |-`,
        ...buildTimestampLambdaBodyLines(tsGlobalId, hb.timestampFormat, baseIndent + 12)
      );
    }
  }

  return lines;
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
      iconBoxSize: isCompact
        ? GEOMETRY_TOKENS.iconBoxSensorPx
        : GEOMETRY_TOKENS.iconBoxCompactPx,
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

  if (project.showHeader) {
    const headerConfig = resolveHeaderConfig(project);
    for (let pIdx = 0; pIdx < project.pages.length; pIdx += 1) {
      const headerTitle = resolveHeaderTitle(project, pIdx);
      if (headerTitle) {
        texts.push(headerTitle);
      }
    }
    for (const item of headerConfig.items) {
      if (item.type === 'entity' && item.unit) {
        texts.push(item.unit);
      }
    }
  }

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
  tileWidgetList: TileWidgetIds[],
  headerWidgets: HeaderPageWidgets[]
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

  if (project.showHeader) {
    const headerConfig = resolveHeaderConfig(project);
    if (headerConfig.apiStatusMode === 'warn_offline') {
      addEntry(resolveMdiEntry('mdi:lan-disconnect'));
      usedMdiFontIds.add(MDI_FONT_TOKENS.xs.id);
    }
    for (const hw of headerWidgets) {
      for (const entry of hw.items) {
        if (entry.kind === 'entity') {
          if (entry.binding.iconLblId) {
            addEntry(entry.binding.mdiEntry);
            usedMdiFontIds.add(MDI_FONT_TOKENS.xs.id);
          }
        } else if (entry.kind === 'wifi') {
          addEntry(resolveMdiEntry('mdi:wifi-strength-1'));
          addEntry(resolveMdiEntry('mdi:wifi-strength-2'));
          addEntry(resolveMdiEntry('mdi:wifi-strength-3'));
          addEntry(resolveMdiEntry('mdi:wifi-strength-4'));
          addEntry(resolveMdiEntry('mdi:wifi-strength-off'));
          usedMdiFontIds.add(MDI_FONT_TOKENS.sm.id);
        } else if (entry.kind === 'date' && entry.ref.showIcon) {
          addEntry(resolveMdiEntry('mdi:calendar-blank-outline'));
          usedMdiFontIds.add(MDI_FONT_TOKENS.xs.id);
        } else if (entry.kind === 'sleep') {
          const sleepItem = headerConfig.items.find((item) => item.type === 'sleep');
          addEntry(
            resolveMdiEntry((sleepItem?.type === 'sleep' && sleepItem.icon) || 'mdi:power-sleep')
          );
          usedMdiFontIds.add(MDI_FONT_TOKENS.xs.id);
        }
      }
    }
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

function buildTopLayerDimmerModal(geometry: CanvasGeometry, theme: ThemeMode): string[] {
  const p = THEME_PALETTES[theme];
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
    `          bg_color: ${toLvglHex(p.modalBackdropHex)}`,
    `          bg_opa: ${p.modalBackdropOpaPct}%`,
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
    '                      text: "Brightness"',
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
    `                      ext_click_area: ${GEOMETRY_TOKENS.sliderExtClickModalPx}`,
    '                      adv_hittest: false',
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
    '                            text: !lambda \'int pct = (int) roundf(x); return pct > 0 ? (std::to_string(pct) + "%") : std::string("OFF");\'',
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
  theme: ThemeMode,
  entitySub?: EntitySubscription
): string[] {
  const { tile, isCompact, normalGlyph, iconFontId, labelFontId, padAll, iconBoxSize } =
    tw;
  const rect = computeTileRect(geometry, tile);
  const p = THEME_PALETTES[theme];
  const entityId = tile.entityId?.trim();
  const isToggleOrDimmer = tile.type === 'toggle' || tile.type === 'dimmer';
  const isActionTile = tile.type === 'action';
  const isClickableCard = isToggleOrDimmer || isActionTile;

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
  lines.push('                disabled:');
  lines.push(`                  styles: ${STYLE_IDS.tileUnavailable}`);

  // Card-level interaction handlers
  if (tile.type === 'toggle' && entityId) {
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
    const { service: actionName } = resolveActionTarget(entityId);
    lines.push('                on_short_click:');
    lines.push('                  - homeassistant.action:');
    lines.push(`                      action: ${actionName}`);
    lines.push('                      data:');
    lines.push(`                        entity_id: ${quoteYamlString(entityId)}`);
    if (entitySub?.tracksTimestamps) {
      const tsAssignLines: string[] = [];
      if (entitySub.lastChangedGlobalId) {
        tsAssignLines.push(`                        id(${entitySub.lastChangedGlobalId}) = ts;`);
      }
      if (entitySub.lastUpdatedGlobalId) {
        tsAssignLines.push(`                        id(${entitySub.lastUpdatedGlobalId}) = ts;`);
      }
      if (entitySub.lastReportedGlobalId) {
        tsAssignLines.push(`                        id(${entitySub.lastReportedGlobalId}) = ts;`);
      }
      if (tsAssignLines.length > 0) {
        lines.push(
          '                  - lambda: |-',
          '                      auto now = id(ha_time).now();',
          '                      if (now.is_valid()) {',
          '                        uint32_t ts = (uint32_t) now.timestamp;',
          ...tsAssignLines,
          '                      }',
          ...buildTimestampRefreshActions([entitySub], 18)
        );
      }
    }
  }

  lines.push('                widgets:');

  const badgeWidth = isTimestampSlotContent(tw.badgeContent)
    ? tw.timestampFormat === 'clock'
      ? 44
      : tile.type === 'cover' && isCompact
        ? 50
        : 56
    : tile.type === 'dimmer' && !isCompact
      ? 40
      : tile.type === 'cover'
        ? isCompact
          ? 34
          : 44
        : tile.type === 'action'
          ? tw.badgeContent === 'state'
            ? 44
            : 36
          : 38;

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
      `                      width: ${badgeWidth}`,
      '                      height: 20',
      `                      styles: ${STYLE_IDS.subpill}`,
      '                      checked:',
      `                        styles: ${STYLE_IDS.amberPill}`,
      '                      clickable: false',
      '                      scrollable: false',
      ...(!tw.badgeVisibleOnline ? ['                      hidden: true'] : []),
      '                      widgets:',
      '                        - label:',
      `                            id: ${tw.badgeLblId}`,
      '                            align: CENTER',
      `                            text: ${isTimestampSlotContent(tw.badgeContent) ? '"—"' : '"OFF"'}`,
      `                            text_font: ${INTER_FONT_TOKENS.caption.id}`,
      '                  - label:',
      `                      id: ${tw.titleLblId}`,
      '                      align: BOTTOM_LEFT',
      ...(tw.subLblId ? ['                      y: -14'] : []),
      '                      width: 100%',
      '                      long_mode: DOT',
      `                      text: ${quoteYamlString(tile.label)}`,
      `                      text_font: ${labelFontId}`,
      `                      styles: ${STYLE_IDS.textPrimary}`
    );
    if (tw.subLblId) {
      const initialSub =
        tw.subtitleContent === 'default'
          ? 'Tap to turn on'
          : tw.subtitleContent === 'state'
            ? 'Off'
            : '—';
      lines.push(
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
      `                      width: ${badgeWidth}`,
      '                      height: 20',
      `                      styles: ${STYLE_IDS.subpill}`,
      '                      checked:',
      `                        styles: ${STYLE_IDS.amberPill}`,
      '                      clickable: false',
      '                      scrollable: false',
      ...(!tw.badgeVisibleOnline ? ['                      hidden: true'] : []),
      '                      widgets:',
      '                        - label:',
      `                            id: ${tw.badgeLblId}`,
      '                            align: CENTER',
      `                            text: ${isTimestampSlotContent(tw.badgeContent) ? '"—"' : '"OFF"'}`,
      `                            text_font: ${INTER_FONT_TOKENS.caption.id}`,
      '                  - label:',
      `                      id: ${tw.titleLblId}`,
      '                      align: BOTTOM_LEFT',
      ...(tw.subLblId ? ['                      y: -14'] : []),
      '                      width: 100%',
      '                      long_mode: DOT',
      `                      text: ${quoteYamlString(tile.label)}`,
      `                      text_font: ${labelFontId}`,
      `                      styles: ${STYLE_IDS.textPrimary}`
    );
    if (tw.subLblId) {
      const initialSub =
        tw.subtitleContent === 'default'
          ? 'Hold to dim'
          : tw.subtitleContent === 'state'
            ? 'Off'
            : '—';
      lines.push(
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
  } else if (tile.type === 'dimmer') {
    const subText =
      tw.subtitleContent === 'default'
        ? 'Brightness'
        : tw.subtitleContent === 'state'
          ? 'Off'
          : '—';
    const textColWidth = Math.max(40, rect.width - padAll * 2 - (badgeWidth + 46));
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
      `                      y: ${tw.subLblId ? 0 : 8}`,
      `                      width: ${textColWidth}`,
      '                      long_mode: DOT',
      `                      text: ${quoteYamlString(tile.label)}`,
      `                      text_font: ${labelFontId}`,
      `                      styles: ${STYLE_IDS.textPrimary}`
    );
    if (tw.subLblId) {
      lines.push(
        '                  - label:',
        `                      id: ${tw.subLblId}`,
        '                      align: TOP_LEFT',
        '                      x: 40',
        '                      y: 16',
        `                      width: ${textColWidth}`,
        '                      long_mode: DOT',
        `                      text: ${quoteYamlString(subText)}`,
        `                      text_font: ${INTER_FONT_TOKENS.caption.id}`,
        `                      styles: ${STYLE_IDS.textMuted}`
      );
    }
    lines.push(
      '                  - obj:',
      `                      id: ${tw.badgeBoxId}`,
      '                      align: TOP_RIGHT',
      `                      width: ${badgeWidth}`,
      '                      height: 22',
      `                      styles: ${STYLE_IDS.subpill}`,
      '                      checked:',
      `                        styles: ${STYLE_IDS.amberPill}`,
      '                      clickable: false',
      '                      scrollable: false',
      ...(!tw.badgeVisibleOnline ? ['                      hidden: true'] : []),
      '                      widgets:',
      '                        - label:',
      `                            id: ${tw.badgeLblId}`,
      '                            align: CENTER',
      `                            text: ${isTimestampSlotContent(tw.badgeContent) ? '"—"' : '"OFF"'}`,
      `                            text_font: ${INTER_FONT_TOKENS.caption.id}`,
      '                  - slider:',
      `                      id: ${tw.sliderId}`,
      '                      align: BOTTOM_MID',
      '                      y: -2',
      '                      width: 100%',
      `                      height: ${GEOMETRY_TOKENS.sliderTrackHeightDimmerPx}`,
      `                      ext_click_area: ${GEOMETRY_TOKENS.sliderExtClickDimmerPx}`,
      '                      adv_hittest: false',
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
    const updateBadgeFromSlider =
      tw.badgeLblId && (tw.badgeContent === 'default' || tw.badgeContent === 'state');
    const updateSubFromSlider = tw.subLblId && tw.subtitleContent === 'state';
    if (updateBadgeFromSlider || updateSubFromSlider) {
      lines.push('                      on_value:');
      if (updateBadgeFromSlider) {
        lines.push(
          '                        - lvgl.label.update:',
          `                            id: ${tw.badgeLblId}`,
          '                            text: !lambda \'int pct = (int) roundf(x); return pct > 0 ? (std::to_string(pct) + "%") : std::string("OFF");\''
        );
      }
      if (updateSubFromSlider) {
        lines.push(
          '                        - lvgl.label.update:',
          `                            id: ${tw.subLblId}`,
          '                            text: !lambda \'int pct = (int) roundf(x); return pct > 0 ? (std::to_string(pct) + "%") : std::string("Off");\''
        );
      }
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
    const initialCoverBadge =
      tw.badgeContent === 'default'
        ? supportsPosition
          ? '65%'
          : 'N/A'
        : tw.badgeContent === 'state'
          ? supportsPosition
            ? '65%'
            : 'Open'
          : isTimestampSlotContent(tw.badgeContent)
            ? '—'
            : 'N/A';

    lines.push(
      '                  - obj:',
      `                      id: ${tw.iconBoxId}`,
      '                      align: TOP_LEFT',
      `                      width: ${iconBoxSize}`,
      `                      height: ${iconBoxSize}`,
      `                      styles: ${supportsPosition ? STYLE_IDS.skyPill : STYLE_IDS.subpill}`,
      '                      clickable: false',
      '                      scrollable: false',
      '                      widgets:',
      '                        - label:',
      `                            id: ${tw.iconLblId}`,
      '                            align: CENTER',
      `                            text: "${normalGlyph}"`,
      `                            text_font: ${iconFontId}`
    );

    if (tw.badgeBoxId && tw.badgeLblId) {
      lines.push(
        '                  - obj:',
        `                      id: ${tw.badgeBoxId}`,
        '                      align: TOP_RIGHT',
        `                      width: ${badgeWidth}`,
        '                      height: 18',
        `                      styles: ${supportsPosition ? STYLE_IDS.skyPill : STYLE_IDS.subpill}`,
        '                      clickable: false',
        '                      scrollable: false',
        ...(!tw.badgeVisibleOnline ? ['                      hidden: true'] : []),
        '                      widgets:',
        '                        - label:',
        `                            id: ${tw.badgeLblId}`,
        '                            align: CENTER',
        `                            text: ${quoteYamlString(initialCoverBadge)}`,
        `                            text_font: ${INTER_FONT_TOKENS.caption.id}`
      );
    }

    if (isCompact) {
      lines.push(
        '                  - label:',
        `                      id: ${tw.titleLblId}`,
        '                      align: TOP_LEFT',
        '                      x: 0',
        `                      y: ${tw.subLblId ? 27 : 32}`,
        '                      width: 100%',
        '                      long_mode: DOT',
        `                      text: ${quoteYamlString(tile.label)}`,
        `                      text_font: ${labelFontId}`,
        `                      styles: ${STYLE_IDS.textPrimary}`
      );
      if (tw.subLblId) {
        const initialCompactSub =
          tw.subtitleContent === 'default'
            ? supportsPosition
              ? 'Position · 65%'
              : 'Open / Stop / Close'
            : tw.subtitleContent === 'state'
              ? supportsPosition
                ? '65%'
                : 'Open'
              : '—';
        lines.push(
          '                  - label:',
          `                      id: ${tw.subLblId}`,
          '                      align: TOP_LEFT',
          '                      x: 0',
          '                      y: 41',
          '                      width: 100%',
          '                      long_mode: DOT',
          `                      text: ${quoteYamlString(initialCompactSub)}`,
          `                      text_font: ${INTER_FONT_TOKENS.caption.id}`,
          `                      styles: ${STYLE_IDS.textMuted}`
        );
      }
    } else {
      const textColWidth = Math.max(
        40,
        rect.width - padAll * 2 - (tw.badgeVisibleOnline ? badgeWidth + 42 : 38)
      );
      lines.push(
        '                  - label:',
        `                      id: ${tw.titleLblId}`,
        '                      align: TOP_LEFT',
        '                      x: 34',
        `                      y: ${tw.subLblId ? 1 : 6}`,
        `                      width: ${textColWidth}`,
        '                      long_mode: DOT',
        `                      text: ${quoteYamlString(tile.label)}`,
        `                      text_font: ${labelFontId}`,
        `                      styles: ${STYLE_IDS.textPrimary}`
      );
      if (tw.subLblId) {
        const initialWideSub =
          tw.subtitleContent === 'default'
            ? supportsPosition
              ? 'Position · 65%'
              : 'Open / Stop / Close'
            : tw.subtitleContent === 'state'
              ? supportsPosition
                ? 'Position · 65%'
                : 'Open'
              : '—';
        lines.push(
          '                  - label:',
          `                      id: ${tw.subLblId}`,
          '                      align: TOP_LEFT',
          '                      x: 34',
          '                      y: 16',
          `                      width: ${textColWidth}`,
          '                      long_mode: DOT',
          `                      text: ${quoteYamlString(initialWideSub)}`,
          `                      text_font: ${INTER_FONT_TOKENS.caption.id}`,
          `                      styles: ${STYLE_IDS.textMuted}`
        );
      }
    }

    if (supportsPosition && !isCompact && tw.sliderId) {
      lines.push(
        '                  - slider:',
        `                      id: ${tw.sliderId}`,
        '                      align: BOTTOM_MID',
        `                      y: -${GEOMETRY_TOKENS.coverButtonHeightPx + 8}`,
        '                      width: 100%',
        `                      height: ${GEOMETRY_TOKENS.sliderTrackHeightCoverPx}`,
        `                      ext_click_area: ${GEOMETRY_TOKENS.sliderExtClickCoverPx}`,
        '                      adv_hittest: false',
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
      const updateSubFromSlider =
        tw.subLblId && (tw.subtitleContent === 'default' || tw.subtitleContent === 'state');
      const updateBadgeFromSlider =
        tw.badgeLblId && (tw.badgeContent === 'default' || tw.badgeContent === 'state');
      if (updateSubFromSlider || updateBadgeFromSlider) {
        lines.push('                      on_value:');
        if (updateSubFromSlider) {
          lines.push(
            '                        - lvgl.label.update:',
            `                            id: ${tw.subLblId}`,
            '                            text: !lambda \'return "Position · " + std::to_string((int) roundf(x)) + "%";\''
          );
        }
        if (updateBadgeFromSlider) {
          lines.push(
            '                        - lvgl.label.update:',
            `                            id: ${tw.badgeLblId}`,
            '                            text: !lambda \'return std::to_string((int) roundf(x)) + "%";\''
          );
        }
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
    const isBinary = Boolean(entityId?.startsWith('binary_sensor.'));
    const unitText = isBinary ? '' : (tile.options?.unit?.trim() ?? '');
    const showPrimaryUnit =
      Boolean(tw.valueLblId) &&
      Boolean(unitText) &&
      !isTimestampSlotContent(tw.primaryContent);
    lines.push(
      '                  - obj:',
      `                      id: ${tw.iconBoxId}`,
      '                      align: TOP_LEFT',
      `                      width: ${iconBoxSize}`,
      `                      height: ${iconBoxSize}`,
      `                      styles: ${STYLE_IDS.subpill}`,
      ...(isBinary ? ['                      checked:', `                        styles: ${STYLE_IDS.amberPill}`] : []),
      '                      clickable: false',
      '                      scrollable: false',
      '                      widgets:',
      '                        - label:',
      `                            id: ${tw.iconLblId}`,
      '                            align: CENTER',
      `                            text: "${normalGlyph}"`,
      `                            text_font: ${iconFontId}`
    );
    if (tw.badgeContent === 'default') {
      lines.push(
        '                  - label:',
        '                      align: TOP_RIGHT',
        `                      text: ${isBinary ? '"BINARY"' : '"SENSOR"'}`,
        `                      text_font: ${INTER_FONT_TOKENS.caption.id}`,
        `                      styles: ${STYLE_IDS.textMuted}`
      );
    } else if (tw.badgeLblId) {
      lines.push(
        '                  - label:',
        `                      id: ${tw.badgeLblId}`,
        '                      align: TOP_RIGHT',
        '                      width: 58',
        '                      long_mode: DOT',
        '                      text_align: RIGHT',
        '                      text: "—"',
        `                      text_font: ${INTER_FONT_TOKENS.caption.id}`,
        `                      styles: ${STYLE_IDS.textMuted}`
      );
    }
    if (tw.valueLblId) {
      lines.push(
        '                  - label:',
        `                      id: ${tw.valueLblId}`,
        '                      align: BOTTOM_LEFT',
        '                      y: -14',
        `                      width: ${showPrimaryUnit ? '72%' : '100%'}`,
        '                      long_mode: DOT',
        '                      text: "—"',
        `                      text_font: ${INTER_FONT_TOKENS.sensorValue.id}`,
        `                      styles: ${STYLE_IDS.textPrimary}`
      );
      if (showPrimaryUnit) {
        lines.push(
          '                  - label:',
          '                      align: BOTTOM_RIGHT',
          '                      y: -16',
          `                      text: ${quoteYamlString(unitText)}`,
          `                      text_font: ${INTER_FONT_TOKENS.labelCompact.id}`,
          `                      styles: ${STYLE_IDS.textMuted}`
        );
      }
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
    const { subtitle: subText } = resolveActionTarget(entityId);
    const initialActionBadge =
      tw.badgeContent === 'default' || tw.badgeContent === 'state' ? 'Run' : '—';
    const initialActionSub =
      tw.subtitleContent === 'default' || tw.subtitleContent === 'state' ? subText : '—';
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
      `                      width: ${badgeWidth}`,
      '                      height: 20',
      `                      styles: ${STYLE_IDS.indigoPill}`,
      '                      clickable: false',
      '                      scrollable: false',
      ...(!tw.badgeVisibleOnline ? ['                      hidden: true'] : []),
      '                      widgets:',
      '                        - label:',
      `                            id: ${tw.badgeLblId}`,
      '                            align: CENTER',
      `                            text: ${quoteYamlString(initialActionBadge)}`,
      `                            text_font: ${INTER_FONT_TOKENS.caption.id}`,
      '                  - label:',
      `                      id: ${tw.titleLblId}`,
      '                      align: BOTTOM_LEFT',
      ...(tw.subLblId ? ['                      y: -14'] : []),
      '                      width: 100%',
      '                      long_mode: DOT',
      `                      text: ${quoteYamlString(tile.label)}`,
      `                      text_font: ${labelFontId}`,
      `                      styles: ${STYLE_IDS.textPrimary}`
    );
    if (tw.subLblId) {
      lines.push(
        '                  - label:',
        `                      id: ${tw.subLblId}`,
        '                      align: BOTTOM_LEFT',
        '                      width: 100%',
        '                      long_mode: DOT',
        `                      text: ${quoteYamlString(initialActionSub)}`,
        `                      text_font: ${INTER_FONT_TOKENS.caption.id}`,
        `                      styles: ${STYLE_IDS.textMuted}`
      );
    }
  }

  return lines;
}

function buildSensorValueFormatterLinesFromOpts(
  entityId: string,
  indentSpaces: number,
  opts?: {
    deviceClass?: string;
    decimals?: number;
    offlineText?: string;
    appendUnitSuffix?: string;
  }
): string[] {
  const pad = ' '.repeat(indentSpaces);
  const offlineText = opts?.offlineText ?? '—';
  const isBinary = entityId.startsWith('binary_sensor.');
  if (isBinary) {
    const { onLabel, offLabel } = getBinarySensorStateLabels(opts?.deviceClass);
    return [
      `${pad}if (x == "unavailable" || x == "unknown" || x.empty()) return std::string("${escapeCppString(offlineText)}");`,
      `${pad}if (x == "on") return std::string("${escapeCppString(onLabel)}");`,
      `${pad}if (x == "off") return std::string("${escapeCppString(offLabel)}");`,
      `${pad}return x;`,
    ];
  }

  const decimals = opts?.decimals;
  const suffix = opts?.appendUnitSuffix
    ? ` + "${escapeCppString(opts.appendUnitSuffix)}"`
    : '';
  const returnVal = (expr: string) =>
    opts?.appendUnitSuffix ? `return ${expr}${suffix};` : `return ${expr};`;

  const lines: string[] = [
    `${pad}if (x == "unavailable" || x == "unknown" || x.empty()) return std::string("${escapeCppString(offlineText)}");`,
    `${pad}if (x.size() >= 16 && x[4] == '-' && x[7] == '-' && x[10] == 'T') ${returnVal('x.substr(11, 5)')}`,
    `${pad}char *end = nullptr;`,
    `${pad}double val = strtod(x.c_str(), &end);`,
    `${pad}if (end != x.c_str() && *end == '\\0' && std::isfinite(val)) {`,
  ];
  if (typeof decimals === 'number') {
    lines.push(
      `${pad}  char buf[32];`,
      `${pad}  snprintf(buf, sizeof(buf), "%.${decimals}f", val);`,
      `${pad}  ${returnVal('std::string(buf)')}`
    );
  } else {
    lines.push(
      `${pad}  size_t dot = x.find('.');`,
      `${pad}  if (dot != std::string::npos && (x.size() - dot - 1) > 2) {`,
      `${pad}    char buf[32];`,
      `${pad}    snprintf(buf, sizeof(buf), "%.2f", val);`,
      `${pad}    std::string out(buf);`,
      `${pad}    while (!out.empty() && out.back() == '0') out.pop_back();`,
      `${pad}    if (!out.empty() && out.back() == '.') out.pop_back();`,
      `${pad}    ${returnVal('out')}`,
      `${pad}  }`
    );
  }
  lines.push(`${pad}}`, `${pad}${returnVal('x')}`);
  return lines;
}

function buildSensorValueFormatterLines(
  tw: TileWidgetIds,
  entityId: string,
  indentSpaces: number,
  opts?: { offlineText?: string; appendUnit?: string }
): string[] {
  return buildSensorValueFormatterLinesFromOpts(entityId, indentSpaces, {
    deviceClass: tw.tile.options?.deviceClass,
    decimals: tw.tile.options?.decimals,
    offlineText: opts?.offlineText,
    appendUnitSuffix: opts?.appendUnit ? ` ${opts.appendUnit}` : undefined,
  });
}

function buildTextSensorBadgeVisibilityLines(
  badgeBoxId: string,
  offlineExpr: string
): string[] {
  return [
    '      - if:',
    '          condition:',
    `            lambda: 'return ${offlineExpr};'`,
    '          then:',
    `            - lvgl.widget.show: ${badgeBoxId}`,
    '          else:',
    `            - lvgl.widget.hide: ${badgeBoxId}`,
  ];
}

function buildHomeAssistantSensorsLines(
  subscriptions: EntitySubscription[],
  wifiRefs: HeaderWifiRef[]
): string[] {
  const attributeSubs = subscriptions.filter((sub) => sub.hasDimmer || sub.hasPositionedCover);
  const lines: string[] = [];

  if (subscriptions.length > 0) {
    lines.push('', '# Home Assistant Entity Subscriptions', 'text_sensor:');
  }

  for (const sub of subscriptions) {
    const escapedEntity = escapeCppString(sub.entityId);
    lines.push('  - platform: homeassistant');
    lines.push(`    id: ${sub.stateSensorId}`);
    lines.push(`    entity_id: ${quoteYamlString(sub.entityId)}`);
    lines.push('    internal: true');
    lines.push('    on_value:');

    if (sub.tracksTimestamps || sub.lightOnGlobalId) {
      lines.push('      - lambda: |-');
      if (sub.lightOnGlobalId) {
        lines.push(`          id(${sub.lightOnGlobalId}) = (x == "on");`);
      }
      if (sub.tracksTimestamps) {
        if (sub.lastChangedGlobalId) {
          lines.push(
            `          bool changed = !id(${sub.hasStateGlobalId}) || (x != id(${sub.prevStateGlobalId}));`
          );
        }
        lines.push(
          `          id(${sub.prevStateGlobalId}) = x;`,
          `          id(${sub.hasStateGlobalId}) = true;`,
          `          id(${sub.isOfflineGlobalId}) = (${sub.isOfflineExpr});`,
          '          auto now = id(ha_time).now();',
          '          if (now.is_valid()) {',
          '            uint32_t ts = (uint32_t) now.timestamp;'
        );
        if (sub.lastChangedGlobalId) {
          lines.push(
            `            if (changed || id(${sub.lastChangedGlobalId}) == 0) id(${sub.lastChangedGlobalId}) = ts;`
          );
        }
        if (sub.lastUpdatedGlobalId) {
          lines.push(`            id(${sub.lastUpdatedGlobalId}) = ts;`);
        }
        if (sub.lastReportedGlobalId) {
          lines.push(`            id(${sub.lastReportedGlobalId}) = ts;`);
        }
        lines.push('          }');
      }
    }

    for (const tw of sub.bindings) {
      if (tw.tile.type === 'toggle') {
        const offlineExpr = 'x == "unavailable" || x == "unknown" || x.empty()';
        lines.push(
          '      - lvgl.widget.update:',
          `          id: ${tw.cardId}`,
          '          state:',
          '            checked: !lambda \'return x == "on";\'',
          `            disabled: !lambda 'return ${offlineExpr};'`,
          '      - lvgl.widget.update:',
          `          id: ${tw.iconBoxId}`,
          '          state:',
          '            checked: !lambda \'return x == "on";\'',
          `            disabled: !lambda 'return ${offlineExpr};'`,
          '      - lvgl.label.update:',
          `          id: ${tw.iconLblId}`,
          `          text: !lambda 'return (${offlineExpr}) ? std::string("${tw.unavailableGlyph}") : std::string("${tw.normalGlyph}");'`,
          '      - lvgl.widget.update:',
          `          id: ${tw.badgeBoxId}`,
          '          state:',
          '            checked: !lambda \'return x == "on";\'',
          `            disabled: !lambda 'return ${offlineExpr};'`
        );
        if (!tw.badgeVisibleOnline && tw.badgeBoxId) {
          lines.push(...buildTextSensorBadgeVisibilityLines(tw.badgeBoxId, offlineExpr));
        }
        if (tw.badgeLblId) {
          if (tw.badgeContent === 'none') {
            lines.push(
              '      - lvgl.label.update:',
              `          id: ${tw.badgeLblId}`,
              `          text: !lambda 'return (${offlineExpr}) ? std::string("N/A") : std::string("");'`
            );
          } else if (isTimestampSlotContent(tw.badgeContent)) {
            const tsGlobalId = getSubscriptionTsGlobalId(sub, tw.badgeContent)!;
            lines.push(
              '      - lvgl.label.update:',
              `          id: ${tw.badgeLblId}`,
              '          text: !lambda |-',
              `            if (${offlineExpr}) return std::string("N/A");`,
              ...buildTimestampLambdaBodyLines(tsGlobalId, tw.timestampFormat, 12)
            );
          } else {
            lines.push(
              '      - lvgl.label.update:',
              `          id: ${tw.badgeLblId}`,
              `          text: !lambda 'if (${offlineExpr}) return std::string("N/A"); return (x == "on") ? std::string("ON") : std::string("OFF");'`
            );
          }
        }
        if (tw.subLblId) {
          if (tw.subtitleContent === 'default') {
            lines.push(
              '      - lvgl.label.update:',
              `          id: ${tw.subLblId}`,
              `          text: !lambda 'if (${offlineExpr}) return std::string("Unavailable"); return (x == "on") ? std::string("Tap to turn off") : std::string("Tap to turn on");'`
            );
          } else if (tw.subtitleContent === 'state') {
            lines.push(
              '      - lvgl.label.update:',
              `          id: ${tw.subLblId}`,
              `          text: !lambda 'if (${offlineExpr}) return std::string("Unavailable"); return (x == "on") ? std::string("On") : std::string("Off");'`
            );
          } else if (isTimestampSlotContent(tw.subtitleContent)) {
            const tsGlobalId = getSubscriptionTsGlobalId(sub, tw.subtitleContent)!;
            lines.push(
              '      - lvgl.label.update:',
              `          id: ${tw.subLblId}`,
              '          text: !lambda |-',
              `            if (${offlineExpr}) return std::string("Unavailable");`,
              ...buildTimestampLambdaBodyLines(tsGlobalId, tw.timestampFormat, 12)
            );
          }
        }
      } else if (tw.tile.type === 'dimmer') {
        const brightId = sub.brightnessGlobalId!;
        const offlineExpr = 'x == "unavailable" || x == "unknown" || x.empty()';
        lines.push(
          '      - lvgl.widget.update:',
          `          id: ${tw.cardId}`,
          '          state:',
          '            checked: !lambda \'return x == "on";\'',
          `            disabled: !lambda 'return ${offlineExpr};'`,
          '      - lvgl.widget.update:',
          `          id: ${tw.iconBoxId}`,
          '          state:',
          '            checked: !lambda \'return x == "on";\'',
          `            disabled: !lambda 'return ${offlineExpr};'`,
          '      - lvgl.label.update:',
          `          id: ${tw.iconLblId}`,
          `          text: !lambda 'return (${offlineExpr}) ? std::string("${tw.unavailableGlyph}") : std::string("${tw.normalGlyph}");'`,
          '      - lvgl.widget.update:',
          `          id: ${tw.badgeBoxId}`,
          '          state:',
          '            checked: !lambda \'return x == "on";\'',
          `            disabled: !lambda 'return ${offlineExpr};'`
        );
        if (!tw.badgeVisibleOnline && tw.badgeBoxId) {
          lines.push(...buildTextSensorBadgeVisibilityLines(tw.badgeBoxId, offlineExpr));
        }
        if (tw.badgeLblId) {
          if (tw.badgeContent === 'none') {
            lines.push(
              '      - lvgl.label.update:',
              `          id: ${tw.badgeLblId}`,
              `          text: !lambda 'return (${offlineExpr}) ? std::string("N/A") : std::string("");'`
            );
          } else if (isTimestampSlotContent(tw.badgeContent)) {
            const tsGlobalId = getSubscriptionTsGlobalId(sub, tw.badgeContent)!;
            lines.push(
              '      - lvgl.label.update:',
              `          id: ${tw.badgeLblId}`,
              '          text: !lambda |-',
              `            if (${offlineExpr}) return std::string("N/A");`,
              ...buildTimestampLambdaBodyLines(tsGlobalId, tw.timestampFormat, 12)
            );
          } else {
            lines.push(
              '      - lvgl.label.update:',
              `          id: ${tw.badgeLblId}`,
              `          text: !lambda 'if (${offlineExpr}) return std::string("N/A"); return (x == "on") ? (std::to_string(id(${brightId})) + "%") : std::string("OFF");'`
            );
          }
        }
        if (tw.subLblId) {
          if (tw.subtitleContent === 'default') {
            const defaultSubText = tw.isCompact ? 'Hold to dim' : 'Brightness';
            lines.push(
              '      - lvgl.label.update:',
              `          id: ${tw.subLblId}`,
              `          text: !lambda 'return (${offlineExpr}) ? std::string("Unavailable") : std::string("${defaultSubText}");'`
            );
          } else if (tw.subtitleContent === 'state') {
            lines.push(
              '      - lvgl.label.update:',
              `          id: ${tw.subLblId}`,
              `          text: !lambda 'if (${offlineExpr}) return std::string("Unavailable"); return (x == "on") ? (std::to_string(id(${brightId})) + "%") : std::string("Off");'`
            );
          } else if (isTimestampSlotContent(tw.subtitleContent)) {
            const tsGlobalId = getSubscriptionTsGlobalId(sub, tw.subtitleContent)!;
            lines.push(
              '      - lvgl.label.update:',
              `          id: ${tw.subLblId}`,
              '          text: !lambda |-',
              `            if (${offlineExpr}) return std::string("Unavailable");`,
              ...buildTimestampLambdaBodyLines(tsGlobalId, tw.timestampFormat, 12)
            );
          }
        }
        if (tw.sliderId) {
          lines.push(
            '      - lvgl.widget.update:',
            `          id: ${tw.sliderId}`,
            '          state:',
            `            disabled: !lambda 'return ${offlineExpr};'`,
            '      - lvgl.slider.update:',
            `          id: ${tw.sliderId}`,
            `          value: !lambda 'return (x == "on") ? id(${brightId}) : 0;'`
          );
        }
      } else if (tw.tile.type === 'cover') {
        const supportsPosition = Boolean(tw.tile.options?.supportsPosition);
        const offlineExpr = 'x == "unavailable" || x == "unknown" || x.empty()';
        lines.push(
          '      - lvgl.widget.update:',
          `          id: ${tw.cardId}`,
          '          state:',
          `            disabled: !lambda 'return ${offlineExpr};'`,
          '      - lvgl.label.update:',
          `          id: ${tw.iconLblId}`,
          `          text: !lambda 'return (${offlineExpr}) ? std::string("${tw.unavailableGlyph}") : std::string("${tw.normalGlyph}");'`,
          '      - lvgl.widget.update:',
          `          id: ${tw.btnOpenId}`,
          '          state:',
          `            disabled: !lambda 'return ${offlineExpr};'`,
          '      - lvgl.widget.update:',
          `          id: ${tw.btnStopId}`,
          '          state:',
          `            disabled: !lambda 'return ${offlineExpr};'`,
          '      - lvgl.widget.update:',
          `          id: ${tw.btnCloseId}`,
          '          state:',
          `            disabled: !lambda 'return ${offlineExpr};'`
        );
        if (!tw.badgeVisibleOnline && tw.badgeBoxId) {
          lines.push(...buildTextSensorBadgeVisibilityLines(tw.badgeBoxId, offlineExpr));
        }
        if (tw.badgeLblId) {
          if (!tw.badgeVisibleOnline) {
            lines.push(
              '      - lvgl.label.update:',
              `          id: ${tw.badgeLblId}`,
              `          text: !lambda 'return (${offlineExpr}) ? std::string("N/A") : std::string("");'`
            );
          } else if (isTimestampSlotContent(tw.badgeContent)) {
            const tsGlobalId = getSubscriptionTsGlobalId(sub, tw.badgeContent)!;
            lines.push(
              '      - lvgl.label.update:',
              `          id: ${tw.badgeLblId}`,
              '          text: !lambda |-',
              `            if (${offlineExpr}) return std::string("N/A");`,
              ...buildTimestampLambdaBodyLines(tsGlobalId, tw.timestampFormat, 12)
            );
          } else if (supportsPosition && sub.coverPosGlobalId) {
            const posId = sub.coverPosGlobalId;
            lines.push(
              '      - lvgl.label.update:',
              `          id: ${tw.badgeLblId}`,
              `          text: !lambda 'if (${offlineExpr}) return std::string("N/A"); return std::to_string(id(${posId})) + "%";'`
            );
          } else {
            lines.push(
              '      - lvgl.label.update:',
              `          id: ${tw.badgeLblId}`,
              `          text: !lambda 'if (${offlineExpr}) return std::string("N/A"); return (x == "closed") ? std::string("Closed") : std::string("Open");'`
            );
          }
        }
        if (tw.subLblId) {
          if (isTimestampSlotContent(tw.subtitleContent)) {
            const tsGlobalId = getSubscriptionTsGlobalId(sub, tw.subtitleContent)!;
            lines.push(
              '      - lvgl.label.update:',
              `          id: ${tw.subLblId}`,
              '          text: !lambda |-',
              `            if (${offlineExpr}) return std::string("Unavailable");`,
              ...buildTimestampLambdaBodyLines(tsGlobalId, tw.timestampFormat, 12)
            );
          } else if (supportsPosition && sub.coverPosGlobalId) {
            const posId = sub.coverPosGlobalId;
            const posExpr =
              tw.isCompact && tw.subtitleContent === 'state'
                ? `std::to_string(id(${posId})) + "%"`
                : `"Position · " + std::to_string(id(${posId})) + "%"`;
            lines.push(
              '      - lvgl.label.update:',
              `          id: ${tw.subLblId}`,
              `          text: !lambda 'if (${offlineExpr}) return std::string("Unavailable"); return ${posExpr};'`
            );
          } else if (tw.subtitleContent === 'state') {
            lines.push(
              '      - lvgl.label.update:',
              `          id: ${tw.subLblId}`,
              `          text: !lambda 'if (${offlineExpr}) return std::string("Unavailable"); return (x == "closed") ? std::string("Closed") : std::string("Open");'`
            );
          } else {
            lines.push(
              '      - lvgl.label.update:',
              `          id: ${tw.subLblId}`,
              `          text: !lambda 'return (${offlineExpr}) ? std::string("Unavailable") : std::string("Open / Stop / Close");'`
            );
          }
        }
        if (tw.sliderId) {
          lines.push(
            '      - lvgl.widget.update:',
            `          id: ${tw.sliderId}`,
            '          state:',
            `            disabled: !lambda 'return ${offlineExpr};'`
          );
        }
      } else if (tw.tile.type === 'sensor') {
        const isBinary = sub.entityId.startsWith('binary_sensor.');
        const offlineExpr = 'x == "unavailable" || x == "unknown" || x.empty()';
        const unitText = isBinary ? '' : (tw.tile.options?.unit?.trim() ?? '');
        lines.push(
          '      - lvgl.widget.update:',
          `          id: ${tw.cardId}`,
          '          state:',
          `            disabled: !lambda 'return ${offlineExpr};'`
        );
        if (isBinary) {
          lines.push(
            '      - lvgl.widget.update:',
            `          id: ${tw.iconBoxId}`,
            '          state:',
            '            checked: !lambda \'return x == "on";\'',
            `            disabled: !lambda 'return ${offlineExpr};'`
          );
        }
        lines.push(
          '      - lvgl.label.update:',
          `          id: ${tw.iconLblId}`,
          `          text: !lambda 'return (${offlineExpr}) ? std::string("${tw.unavailableGlyph}") : std::string("${tw.normalGlyph}");'`
        );
        if (tw.valueLblId) {
          if (isTimestampSlotContent(tw.primaryContent)) {
            const tsGlobalId = getSubscriptionTsGlobalId(sub, tw.primaryContent)!;
            lines.push(
              '      - lvgl.label.update:',
              `          id: ${tw.valueLblId}`,
              '          text: !lambda |-',
              `            if (${offlineExpr}) return std::string("—");`,
              ...buildTimestampLambdaBodyLines(tsGlobalId, tw.timestampFormat, 12)
            );
          } else {
            lines.push(
              '      - lvgl.label.update:',
              `          id: ${tw.valueLblId}`,
              '          text: !lambda |-',
              ...buildSensorValueFormatterLines(tw, sub.entityId, 12)
            );
          }
        }
        if (tw.badgeLblId) {
          if (isTimestampSlotContent(tw.badgeContent)) {
            const tsGlobalId = getSubscriptionTsGlobalId(sub, tw.badgeContent)!;
            lines.push(
              '      - lvgl.label.update:',
              `          id: ${tw.badgeLblId}`,
              '          text: !lambda |-',
              `            if (${offlineExpr}) return std::string("N/A");`,
              ...buildTimestampLambdaBodyLines(tsGlobalId, tw.timestampFormat, 12)
            );
          } else if (tw.badgeContent === 'state') {
            lines.push(
              '      - lvgl.label.update:',
              `          id: ${tw.badgeLblId}`,
              '          text: !lambda |-',
              ...buildSensorValueFormatterLines(tw, sub.entityId, 12, {
                offlineText: 'N/A',
                appendUnit: unitText || undefined,
              })
            );
          }
        }
      } else if (tw.tile.type === 'action') {
        const offlineExpr = isStatelessActionEntity(sub.entityId)
          ? 'x == "unavailable"'
          : 'x == "unavailable" || x == "unknown" || x.empty()';
        const { subtitle: defaultSub } = resolveActionTarget(sub.entityId);
        lines.push(
          '      - lvgl.widget.update:',
          `          id: ${tw.cardId}`,
          '          state:',
          `            disabled: !lambda 'return ${offlineExpr};'`,
          '      - lvgl.label.update:',
          `          id: ${tw.iconLblId}`,
          `          text: !lambda 'return (${offlineExpr}) ? std::string("${tw.unavailableGlyph}") : std::string("${tw.normalGlyph}");'`
        );
        if (!tw.badgeVisibleOnline && tw.badgeBoxId) {
          lines.push(...buildTextSensorBadgeVisibilityLines(tw.badgeBoxId, offlineExpr));
        }
        if (tw.badgeLblId) {
          if (tw.badgeContent === 'none') {
            lines.push(
              '      - lvgl.label.update:',
              `          id: ${tw.badgeLblId}`,
              `          text: !lambda 'return (${offlineExpr}) ? std::string("N/A") : std::string("");'`
            );
          } else if (isTimestampSlotContent(tw.badgeContent)) {
            const tsGlobalId = getSubscriptionTsGlobalId(sub, tw.badgeContent)!;
            lines.push(
              '      - lvgl.label.update:',
              `          id: ${tw.badgeLblId}`,
              '          text: !lambda |-',
              `            if (${offlineExpr}) return std::string("N/A");`,
              ...buildTimestampLambdaBodyLines(tsGlobalId, tw.timestampFormat, 12)
            );
          } else if (tw.badgeContent === 'state') {
            lines.push(
              '      - lvgl.label.update:',
              `          id: ${tw.badgeLblId}`,
              `          text: !lambda 'if (${offlineExpr}) return std::string("N/A"); return (x == "unknown" || x == "scening" || x.empty()) ? std::string("Run") : x;'`
            );
          } else {
            lines.push(
              '      - lvgl.label.update:',
              `          id: ${tw.badgeLblId}`,
              `          text: !lambda 'return (${offlineExpr}) ? std::string("N/A") : std::string("Run");'`
            );
          }
        }
        if (tw.subLblId) {
          if (isTimestampSlotContent(tw.subtitleContent)) {
            const tsGlobalId = getSubscriptionTsGlobalId(sub, tw.subtitleContent)!;
            lines.push(
              '      - lvgl.label.update:',
              `          id: ${tw.subLblId}`,
              '          text: !lambda |-',
              `            if (${offlineExpr}) return std::string("Unavailable");`,
              ...buildTimestampLambdaBodyLines(tsGlobalId, tw.timestampFormat, 12)
            );
          } else if (tw.subtitleContent === 'state') {
            lines.push(
              '      - lvgl.label.update:',
              `          id: ${tw.subLblId}`,
              `          text: !lambda 'if (${offlineExpr}) return std::string("Unavailable"); return (x == "unknown" || x == "scening" || x.empty()) ? std::string("${escapeCppString(defaultSub)}") : x;'`
            );
          } else {
            lines.push(
              '      - lvgl.label.update:',
              `          id: ${tw.subLblId}`,
              `          text: !lambda 'return (${offlineExpr}) ? std::string("Unavailable") : std::string("${escapeCppString(defaultSub)}");'`
            );
          }
        }
      }
    }

    for (const hb of sub.headerBindings) {
      const offlineExpr = sub.isOfflineExpr;
      const isCheckedExpr =
        hb.entityDomain === 'cover' ? 'x != "closed"' : 'x == "on"';
      lines.push(
        '      - lvgl.widget.update:',
        `          id: ${hb.chipId}`,
        '          state:',
        ...(hb.tapAction === 'toggle' ? [`            checked: !lambda 'return ${isCheckedExpr};'`] : []),
        `            disabled: !lambda 'return ${offlineExpr};'`
      );
      if (hb.iconLblId) {
        lines.push(
          '      - lvgl.label.update:',
          `          id: ${hb.iconLblId}`,
          `          text: !lambda 'return (${offlineExpr}) ? std::string("${hb.unavailableGlyph}") : std::string("${hb.normalGlyph}");'`
        );
      }
      if (hb.valLblId) {
        if (hb.display === 'icon_timestamp' || hb.display === 'timestamp') {
          const tsGlobalId = getSubscriptionTsGlobalId(sub, hb.timestampField)!;
          lines.push(
            '      - lvgl.label.update:',
            `          id: ${hb.valLblId}`,
            '          text: !lambda |-',
            `            if (${offlineExpr}) return std::string("—");`,
            ...buildTimestampLambdaBodyLines(tsGlobalId, hb.timestampFormat, 12)
          );
        } else if (hb.entityDomain === 'light' && sub.lightOnGlobalId && sub.brightnessGlobalId) {
          const onId = sub.lightOnGlobalId;
          const brightId = sub.brightnessGlobalId;
          const onExpr = sub.hasBrightnessGlobalId
            ? `id(${sub.hasBrightnessGlobalId}) ? (std::to_string(id(${brightId})) + "%") : std::string("ON")`
            : 'std::string("ON")';
          lines.push(
            '      - lvgl.label.update:',
            `          id: ${hb.valLblId}`,
            `          text: !lambda 'if (${offlineExpr}) return std::string("—"); return id(${onId}) ? (${onExpr}) : std::string("OFF");'`
          );
        } else if (
          hb.entityDomain === 'switch' ||
          hb.entityDomain === 'input_boolean' ||
          hb.entityDomain === 'automation'
        ) {
          lines.push(
            '      - lvgl.label.update:',
            `          id: ${hb.valLblId}`,
            `          text: !lambda 'if (${offlineExpr}) return std::string("—"); return (x == "on") ? std::string("ON") : std::string("OFF");'`
          );
        } else if (hb.entityDomain === 'cover') {
          if (sub.hasPositionedCover && sub.coverPosGlobalId) {
            const posId = sub.coverPosGlobalId;
            lines.push(
              '      - lvgl.label.update:',
              `          id: ${hb.valLblId}`,
              `          text: !lambda 'if (${offlineExpr}) return std::string("—"); return std::to_string(id(${posId})) + "%";'`
            );
          } else {
            lines.push(
              '      - lvgl.label.update:',
              `          id: ${hb.valLblId}`,
              `          text: !lambda 'if (${offlineExpr}) return std::string("—"); return (x == "closed") ? std::string("Closed") : std::string("Open");'`
            );
          }
        } else if (isStatelessActionEntity(hb.entityId) || hb.entityDomain === 'script') {
          const scriptFallback =
            hb.entityDomain === 'script'
              ? '(x == "on") ? std::string("On") : std::string("Run")'
              : 'std::string("Run")';
          lines.push(
            '      - lvgl.label.update:',
            `          id: ${hb.valLblId}`,
            `          text: !lambda 'if (${offlineExpr}) return std::string("—"); return ${scriptFallback};'`
          );
        } else {
          const unitSuffix = formatHeaderUnitSuffix(hb.item.unit);
          lines.push(
            '      - lvgl.label.update:',
            `          id: ${hb.valLblId}`,
            '          text: !lambda |-',
            ...buildSensorValueFormatterLinesFromOpts(hb.entityId, 12, {
              deviceClass: hb.item.deviceClass,
              decimals: hb.item.decimals,
              offlineText: '—',
              appendUnitSuffix: unitSuffix || undefined,
            })
          );
        }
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

  if (attributeSubs.length > 0 || wifiRefs.length > 0) {
    lines.push('');
    lines.push('sensor:');

    if (wifiRefs.length > 0) {
      const wifi1 = formatLvglGlyph(resolveMdiEntry('mdi:wifi-strength-1').codepoint);
      const wifi2 = formatLvglGlyph(resolveMdiEntry('mdi:wifi-strength-2').codepoint);
      const wifi3 = formatLvglGlyph(resolveMdiEntry('mdi:wifi-strength-3').codepoint);
      const wifi4 = formatLvglGlyph(resolveMdiEntry('mdi:wifi-strength-4').codepoint);
      lines.push(
        '  - platform: wifi_signal',
        '    id: panel_wifi_signal',
        '    internal: true',
        '    update_interval: 15s',
        '    on_value:',
        '      - if:',
        '          condition:',
        "            lambda: 'return std::isfinite(x);'",
        '          then:'
      );
      for (const ref of wifiRefs) {
        lines.push(
          '            - lvgl.label.update:',
          `                id: ${ref.iconLblId}`,
          '                text: !lambda |-',
          '                  int dbm = (int) roundf(x);',
          `                  if (dbm >= -55) return std::string("${wifi4}");`,
          `                  if (dbm >= -67) return std::string("${wifi3}");`,
          `                  if (dbm >= -78) return std::string("${wifi2}");`,
          `                  return std::string("${wifi1}");`
        );
        if (ref.textLblId) {
          const textLambda =
            ref.display === 'percent'
              ? 'int pct = std::max(0, std::min(100, (int) roundf(2.0f * (x + 100.0f)))); return std::to_string(pct) + "%";'
              : 'return std::to_string((int) roundf(x)) + " dBm";';
          lines.push(
            '            - lvgl.label.update:',
            `                id: ${ref.textLblId}`,
            `                text: !lambda '${textLambda}'`
          );
        }
        if (ref.visibility === 'weak') {
          lines.push(
            '            - if:',
            '                condition:',
            "                  lambda: 'return ((int) roundf(x)) < -72;'",
            '                then:',
            `                  - lvgl.widget.show: ${ref.boxId}`,
            '                else:',
            `                  - lvgl.widget.hide: ${ref.boxId}`
          );
        }
      }
    }

    for (const sub of attributeSubs) {
      if (sub.hasDimmer && sub.brightnessSensorId && sub.brightnessGlobalId && sub.lightOnGlobalId) {
        const brightId = sub.brightnessGlobalId;
        const onId = sub.lightOnGlobalId;
        const escapedEntity = escapeCppString(sub.entityId);
        const attrTsLines: string[] = [];
        if (sub.lastUpdatedGlobalId || sub.lastReportedGlobalId) {
          attrTsLines.push('                auto now = id(ha_time).now();');
          attrTsLines.push('                if (now.is_valid()) {');
          attrTsLines.push('                  uint32_t ts = (uint32_t) now.timestamp;');
          if (sub.lastUpdatedGlobalId) {
            attrTsLines.push(`                  id(${sub.lastUpdatedGlobalId}) = ts;`);
          }
          if (sub.lastReportedGlobalId) {
            attrTsLines.push(`                  id(${sub.lastReportedGlobalId}) = ts;`);
          }
          attrTsLines.push('                }');
        }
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
          `                id(${brightId}) = std::max(0, std::min(100, (int) roundf((x / 255.0f) * 100.0f)));`,
          ...(sub.hasBrightnessGlobalId ? [`                id(${sub.hasBrightnessGlobalId}) = true;`] : []),
          ...attrTsLines
        );

        for (const tw of sub.bindings) {
          if (tw.tile.type !== 'dimmer') {
            continue;
          }
          if (tw.badgeLblId && (tw.badgeContent === 'default' || tw.badgeContent === 'state')) {
            lines.push(
              '            - lvgl.label.update:',
              `                id: ${tw.badgeLblId}`,
              `                text: !lambda 'return id(${onId}) ? (std::to_string(id(${brightId})) + "%") : std::string("OFF");'`
            );
          }
          if (tw.subLblId && tw.subtitleContent === 'state') {
            lines.push(
              '            - lvgl.label.update:',
              `                id: ${tw.subLblId}`,
              `                text: !lambda 'return id(${onId}) ? (std::to_string(id(${brightId})) + "%") : std::string("Off");'`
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
        for (const hb of sub.headerBindings) {
          if (hb.entityDomain === 'light' && hb.valLblId) {
            lines.push(
              '            - lvgl.label.update:',
              `                id: ${hb.valLblId}`,
              `                text: !lambda 'return id(${onId}) ? (std::to_string(id(${brightId})) + "%") : std::string("OFF");'`
            );
          }
        }
        lines.push(
          ...buildTimestampRefreshActions(
            [sub],
            12,
            new Set<EntityTimestampField>(['last_updated', 'last_reported'])
          )
        );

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
        const attrTsLines: string[] = [];
        if (sub.lastUpdatedGlobalId || sub.lastReportedGlobalId) {
          attrTsLines.push('                auto now = id(ha_time).now();');
          attrTsLines.push('                if (now.is_valid()) {');
          attrTsLines.push('                  uint32_t ts = (uint32_t) now.timestamp;');
          if (sub.lastUpdatedGlobalId) {
            attrTsLines.push(`                  id(${sub.lastUpdatedGlobalId}) = ts;`);
          }
          if (sub.lastReportedGlobalId) {
            attrTsLines.push(`                  id(${sub.lastReportedGlobalId}) = ts;`);
          }
          attrTsLines.push('                }');
        }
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
          `                id(${posId}) = std::max(0, std::min(100, (int) roundf(x)));`,
          ...attrTsLines
        );

        for (const tw of sub.bindings) {
          if (tw.tile.type !== 'cover' || !tw.tile.options?.supportsPosition) {
            continue;
          }
          if (tw.badgeLblId && (tw.badgeContent === 'default' || tw.badgeContent === 'state')) {
            lines.push(
              '            - lvgl.label.update:',
              `                id: ${tw.badgeLblId}`,
              `                text: !lambda 'return std::to_string(id(${posId})) + "%";'`
            );
          }
          if (tw.subLblId && (tw.subtitleContent === 'default' || tw.subtitleContent === 'state')) {
            const posExpr =
              tw.isCompact && tw.subtitleContent === 'state'
                ? `std::to_string(id(${posId})) + "%"`
                : `"Position · " + std::to_string(id(${posId})) + "%"`;
            lines.push(
              '            - lvgl.label.update:',
              `                id: ${tw.subLblId}`,
              `                text: !lambda 'return ${posExpr};'`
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
        for (const hb of sub.headerBindings) {
          if (hb.entityDomain === 'cover' && hb.valLblId) {
            lines.push(
              '            - lvgl.label.update:',
              `                id: ${hb.valLblId}`,
              `                text: !lambda 'return std::to_string(id(${posId})) + "%";'`
            );
          }
        }
        lines.push(
          ...buildTimestampRefreshActions(
            [sub],
            12,
            new Set<EntityTimestampField>(['last_updated', 'last_reported'])
          )
        );
      }
    }
  }

  return lines;
}

function buildHeaderWidgetsLines(
  hw: HeaderPageWidgets,
  geometry: CanvasGeometry,
  palette: ThemePalette,
  subscriptionsByEntity: ReadonlyMap<string, EntitySubscription>
): string[] {
  const lines: string[] = [
    '        - obj:',
    '            x: 0',
    '            y: 0',
    `            width: ${geometry.screenWidth}`,
    `            height: ${geometry.headerHeight}`,
    `            styles: ${STYLE_IDS.header}`,
    '            scrollable: false',
    '            clickable: false',
    '            layout:',
    '              type: FLEX',
    '              flex_flow: ROW',
    '              flex_align_main: START',
    '              flex_align_cross: CENTER',
    `              pad_column: ${GEOMETRY_TOKENS.headerItemGapPx}`,
    '            widgets:',
  ];

  if (hw.apiStatusMode === 'dot' && hw.apiIndicatorId) {
    lines.push(
      '              - obj:',
      `                  id: ${hw.apiIndicatorId}`,
      `                  width: ${GEOMETRY_TOKENS.headerStatusDotPx}`,
      `                  height: ${GEOMETRY_TOKENS.headerStatusDotPx}`,
      `                  radius: ${GEOMETRY_TOKENS.sliderRadiusPx}`,
      `                  bg_color: ${toLvglHex(palette.headerMutedText)}`,
      '                  bg_opa: COVER',
      '                  border_width: 0',
      '                  clickable: false',
      '                  scrollable: false'
    );
  } else if (hw.apiStatusMode === 'warn_offline' && hw.apiIndicatorId) {
    const disconnectGlyph = formatLvglGlyph(resolveMdiEntry('mdi:lan-disconnect').codepoint);
    lines.push(
      '              - obj:',
      `                  id: ${hw.apiIndicatorId}`,
      `                  height: ${GEOMETRY_TOKENS.headerChipHeightPx}`,
      '                  width: SIZE_CONTENT',
      '                  pad_left: 6',
      '                  pad_right: 6',
      `                  radius: ${GEOMETRY_TOKENS.headerChipRadiusPx}`,
      `                  styles: ${STYLE_IDS.amberPill}`,
      '                  clickable: false',
      '                  scrollable: false',
      '                  widgets:',
      '                    - label:',
      '                        align: CENTER',
      `                        text: "${disconnectGlyph}"`,
      `                        text_font: ${MDI_FONT_TOKENS.xs.id}`
    );
  }

  if (hw.title !== null) {
    lines.push(
      '              - label:',
      '                  flex_grow: 1',
      '                  long_mode: DOT',
      `                  text: ${quoteYamlString(hw.title)}`,
      `                  text_font: ${INTER_FONT_TOKENS.labelWide.id}`,
      `                  text_color: ${toLvglHex(palette.headerText)}`
    );
  } else {
    lines.push(
      '              - obj:',
      '                  flex_grow: 1',
      '                  height: 1',
      '                  bg_opa: TRANSP',
      '                  border_width: 0',
      '                  clickable: false',
      '                  scrollable: false'
    );
  }

  for (const entry of hw.items) {
    if (entry.kind === 'entity') {
      const b = entry.binding;
      const isInteractive = b.tapAction !== 'none' && Boolean(b.entityId);
      const widgetType = isInteractive ? 'button' : 'obj';
      const sub = b.entityId ? subscriptionsByEntity.get(b.entityId) : undefined;
      lines.push(
        `              - ${widgetType}:`,
        `                  id: ${b.chipId}`,
        `                  height: ${GEOMETRY_TOKENS.headerChipHeightPx}`,
        '                  width: SIZE_CONTENT',
        `                  pad_left: ${GEOMETRY_TOKENS.headerChipPadXPx}`,
        `                  pad_right: ${GEOMETRY_TOKENS.headerChipPadXPx}`,
        `                  radius: ${GEOMETRY_TOKENS.headerChipRadiusPx}`,
        `                  styles: ${STYLE_IDS.subpill}`,
        '                  scrollable: false',
        `                  clickable: ${isInteractive ? 'true' : 'false'}`,
        '                  layout:',
        '                    type: FLEX',
        '                    flex_flow: ROW',
        '                    flex_align_main: CENTER',
        '                    flex_align_cross: CENTER',
        `                    pad_column: ${GEOMETRY_TOKENS.headerChipGapPx}`
      );
      if (b.tapAction === 'toggle') {
        lines.push(
          '                  checked:',
          `                    styles: ${STYLE_IDS.amberPill}`,
          `                    radius: ${GEOMETRY_TOKENS.headerChipRadiusPx}`
        );
      }
      if (isInteractive) {
        lines.push(
          '                  pressed:',
          `                    styles: ${STYLE_IDS.subpillPressed}`,
          `                    radius: ${GEOMETRY_TOKENS.headerChipRadiusPx}`
        );
      }
      lines.push(
        '                  disabled:',
        `                    styles: ${STYLE_IDS.tileUnavailable}`,
        `                    radius: ${GEOMETRY_TOKENS.headerChipRadiusPx}`
      );
      if (isInteractive && b.entityId) {
        if (b.tapAction === 'toggle') {
          lines.push(
            '                  on_short_click:',
            '                    - homeassistant.action:',
            '                        action: homeassistant.toggle',
            '                        data:',
            `                          entity_id: ${quoteYamlString(b.entityId)}`
          );
        } else if (b.tapAction === 'trigger') {
          const { service } = resolveActionTarget(b.entityId);
          lines.push(
            '                  on_short_click:',
            '                    - homeassistant.action:',
            `                        action: ${service}`,
            '                        data:',
            `                          entity_id: ${quoteYamlString(b.entityId)}`
          );
          if (sub?.tracksTimestamps) {
            const tsAssignLines: string[] = [];
            if (sub.lastChangedGlobalId) {
              tsAssignLines.push(`                          id(${sub.lastChangedGlobalId}) = ts;`);
            }
            if (sub.lastUpdatedGlobalId) {
              tsAssignLines.push(`                          id(${sub.lastUpdatedGlobalId}) = ts;`);
            }
            if (sub.lastReportedGlobalId) {
              tsAssignLines.push(`                          id(${sub.lastReportedGlobalId}) = ts;`);
            }
            if (tsAssignLines.length > 0) {
              lines.push(
                '                    - lambda: |-',
                '                        auto now = id(ha_time).now();',
                '                        if (now.is_valid()) {',
                '                          uint32_t ts = (uint32_t) now.timestamp;',
                ...tsAssignLines,
                '                        }',
                ...buildTimestampRefreshActions([sub], 20)
              );
            }
          }
        }
      }
      lines.push('                  widgets:');
      if (b.iconLblId) {
        lines.push(
          '                    - label:',
          `                        id: ${b.iconLblId}`,
          `                        text: "${b.normalGlyph}"`,
          `                        text_font: ${MDI_FONT_TOKENS.xs.id}`
        );
      }
      if (b.valLblId) {
        lines.push(
          '                    - label:',
          `                        id: ${b.valLblId}`,
          '                        text: "—"',
          `                        text_font: ${INTER_FONT_TOKENS.caption.id}`
        );
      }
    } else if (entry.kind === 'wifi') {
      const ref = entry.ref;
      const initGlyph = formatLvglGlyph(
        resolveMdiEntry(ref.visibility === 'weak' ? 'mdi:wifi-strength-off' : 'mdi:wifi-strength-4')
          .codepoint
      );
      const colorHex = toLvglHex(
        ref.visibility === 'weak' ? palette.amber.text : palette.headerMutedText
      );
      lines.push(
        '              - obj:',
        `                  id: ${ref.boxId}`,
        `                  height: ${GEOMETRY_TOKENS.headerChipHeightPx}`,
        '                  width: SIZE_CONTENT',
        '                  bg_opa: TRANSP',
        '                  border_width: 0',
        '                  scrollable: false',
        '                  clickable: false',
        ...(ref.visibility === 'weak' ? ['                  hidden: true'] : []),
        '                  layout:',
        '                    type: FLEX',
        '                    flex_flow: ROW',
        '                    flex_align_main: CENTER',
        '                    flex_align_cross: CENTER',
        `                    pad_column: ${GEOMETRY_TOKENS.headerChipGapPx}`,
        '                  widgets:',
        '                    - label:',
        `                        id: ${ref.iconLblId}`,
        `                        text: "${initGlyph}"`,
        `                        text_font: ${MDI_FONT_TOKENS.sm.id}`,
        `                        text_color: ${colorHex}`
      );
      if (ref.textLblId) {
        lines.push(
          '                    - label:',
          `                        id: ${ref.textLblId}`,
          '                        text: "—"',
          `                        text_font: ${INTER_FONT_TOKENS.caption.id}`,
          `                        text_color: ${colorHex}`
        );
      }
    } else if (entry.kind === 'date') {
      const ref = entry.ref;
      if (ref.showIcon) {
        const calGlyph = formatLvglGlyph(resolveMdiEntry('mdi:calendar-blank-outline').codepoint);
        lines.push(
          '              - obj:',
          `                  height: ${GEOMETRY_TOKENS.headerChipHeightPx}`,
          '                  width: SIZE_CONTENT',
          '                  bg_opa: TRANSP',
          '                  border_width: 0',
          '                  scrollable: false',
          '                  clickable: false',
          '                  layout:',
          '                    type: FLEX',
          '                    flex_flow: ROW',
          '                    flex_align_main: CENTER',
          '                    flex_align_cross: CENTER',
          `                    pad_column: ${GEOMETRY_TOKENS.headerChipGapPx}`,
          '                  widgets:',
          '                    - label:',
          `                        text: "${calGlyph}"`,
          `                        text_font: ${MDI_FONT_TOKENS.xs.id}`,
          `                        text_color: ${toLvglHex(palette.headerMutedText)}`,
          '                    - label:',
          `                        id: ${ref.labelId}`,
          '                        text: "-- --"',
          `                        text_font: ${INTER_FONT_TOKENS.labelCompact.id}`,
          `                        text_color: ${toLvglHex(palette.headerMutedText)}`
        );
      } else {
        lines.push(
          '              - label:',
          `                  id: ${ref.labelId}`,
          '                  text: "-- --"',
          `                  text_font: ${INTER_FONT_TOKENS.labelCompact.id}`,
          `                  text_color: ${toLvglHex(palette.headerMutedText)}`
        );
      }
    } else if (entry.kind === 'clock') {
      lines.push(
        '              - label:',
        `                  id: ${entry.ref.labelId}`,
        '                  text: "--:--"',
        `                  text_font: ${INTER_FONT_TOKENS.labelCompact.id}`,
        `                  text_color: ${toLvglHex(palette.headerMutedText)}`
      );
    } else if (entry.kind === 'sleep') {
      lines.push(
        '              - button:',
        `                  id: ${entry.buttonId}`,
        `                  width: ${GEOMETRY_TOKENS.headerSleepBtnSizePx}`,
        `                  height: ${GEOMETRY_TOKENS.headerSleepBtnSizePx}`,
        `                  radius: ${GEOMETRY_TOKENS.headerChipRadiusPx}`,
        `                  styles: ${STYLE_IDS.subpill}`,
        '                  pressed:',
        `                    styles: ${STYLE_IDS.subpillPressed}`,
        `                    radius: ${GEOMETRY_TOKENS.headerChipRadiusPx}`,
        '                  on_short_click:',
        '                    - light.turn_off: display_backlight',
        '                    - lvgl.pause:',
        '                  widgets:',
        '                    - label:',
        '                        align: CENTER',
        `                        text: "${entry.glyph}"`,
        `                        text_font: ${MDI_FONT_TOKENS.xs.id}`
      );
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
  const hasHeaderSleep = headerHasSleepItem(project);
  const hasTapToWake = hasIdleSleep || hasHeaderSleep;
  const theme = project.theme;
  const palette = THEME_PALETTES[theme];
  const headerConfig = resolveHeaderConfig(project);

  const reservedIds = [
    'panel_display',
    'panel_touch',
    'lcd_spi',
    'touch_i2c',
    'backlight_pwm',
    'display_backlight',
    'ha_time',
    'panel_wifi_signal',
    'active_dimmer_entity',
    'active_dimmer_is_on',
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
  const pageHeaderWidgets: HeaderPageWidgets[] = [];
  const allTileWidgets: TileWidgetIds[] = [];
  const allHeaderWifiRefs: HeaderWifiRef[] = [];
  const allHeaderClockRefs: HeaderClockRef[] = [];
  const allHeaderDateRefs: HeaderDateRef[] = [];
  const allHeaderApiIndicatorIds: string[] = [];
  const subscriptionsByEntity = new Map<string, EntitySubscription>();

  const ensureEntitySubscription = (entityId: string): EntitySubscription => {
    let sub = subscriptionsByEntity.get(entityId);
    if (!sub) {
      sub = {
        entityId,
        stateSensorId: registry.allocate('ha_state', entityId),
        hasDimmer: false,
        hasPositionedCover: false,
        tracksTimestamps: false,
        isOfflineExpr: isStatelessActionEntity(entityId)
          ? 'x == "unavailable"'
          : 'x == "unavailable" || x == "unknown" || x.empty()',
        bindings: [],
        headerBindings: [],
      };
      subscriptionsByEntity.set(entityId, sub);
    }
    return sub;
  };

  for (let pIdx = 0; pIdx < project.pages.length; pIdx += 1) {
    const page = project.pages[pIdx];
    const pageId = registry.allocate('page', page.id || page.name);
    pageIds.push(pageId);

    if (project.showHeader) {
      let apiIndicatorId: string | undefined;
      if (headerConfig.apiStatusMode === 'dot') {
        apiIndicatorId =
          pIdx === 0 ? 'header_status_dot' : registry.allocate('header_status_dot', String(pIdx + 1));
        allHeaderApiIndicatorIds.push(apiIndicatorId);
      } else if (headerConfig.apiStatusMode === 'warn_offline') {
        apiIndicatorId = registry.allocate('header_api_warn', pIdx === 0 ? '' : String(pIdx + 1));
        allHeaderApiIndicatorIds.push(apiIndicatorId);
      }

      const headerEntries: HeaderPageWidgetEntry[] = [];
      for (const item of headerConfig.items) {
        if (item.type === 'clock') {
          const labelId =
            pIdx === 0
              ? 'header_clock_label'
              : registry.allocate('header_clock_label', String(pIdx + 1));
          const ref: HeaderClockRef = {
            labelId,
            format: item.format ?? '24h',
          };
          allHeaderClockRefs.push(ref);
          headerEntries.push({ kind: 'clock', ref });
        } else if (item.type === 'date') {
          const ref: HeaderDateRef = {
            labelId: registry.allocate('header_date_lbl', pIdx === 0 ? '' : String(pIdx + 1)),
            format: item.format ?? 'weekday_short',
            showIcon: Boolean(item.showIcon),
          };
          allHeaderDateRefs.push(ref);
          headerEntries.push({ kind: 'date', ref });
        } else if (item.type === 'wifi') {
          const display: HeaderWifiDisplay = item.display ?? 'icon';
          const ref: HeaderWifiRef = {
            boxId: registry.allocate('header_wifi_box', pIdx === 0 ? '' : String(pIdx + 1)),
            iconLblId: registry.allocate('header_wifi_icon', pIdx === 0 ? '' : String(pIdx + 1)),
            ...(display !== 'icon'
              ? {
                  textLblId: registry.allocate(
                    'header_wifi_lbl',
                    pIdx === 0 ? '' : String(pIdx + 1)
                  ),
                }
              : {}),
            display,
            visibility: item.visibility ?? 'always',
          };
          allHeaderWifiRefs.push(ref);
          headerEntries.push({ kind: 'wifi', ref });
        } else if (item.type === 'sleep') {
          const mdiEntry = resolveMdiEntry(item.icon || 'mdi:power-sleep');
          headerEntries.push({
            kind: 'sleep',
            buttonId: registry.allocate('header_sleep_btn', pIdx === 0 ? '' : String(pIdx + 1)),
            glyph: formatLvglGlyph(mdiEntry.codepoint),
          });
        } else if (item.type === 'entity') {
          const entityId = item.entityId?.trim() ?? '';
          const entityDomain = extractEntityDomain(entityId);
          const display: HeaderEntityDisplay = item.display ?? 'icon_value';
          const tapAction = normalizeHeaderEntityTapAction(entityId, item.tapAction);
          const timestampField: EntityTimestampField = item.timestampField ?? 'last_changed';
          const timestampFormat: TimestampFormat = item.timestampFormat ?? 'relative';
          const mdiEntry = resolveMdiEntry(item.icon || 'mdi:circle-outline');
          const showIcon =
            display === 'icon_value' || display === 'icon' || display === 'icon_timestamp';
          const showVal = display !== 'icon';
          const tag = item.id || entityId || 'entity';
          const binding: HeaderEntityBinding = {
            item,
            entityId,
            entityDomain,
            display,
            tapAction,
            timestampField,
            timestampFormat,
            mdiEntry,
            normalGlyph: formatLvglGlyph(mdiEntry.codepoint),
            unavailableGlyph: formatLvglGlyph(
              resolveMdiEntry('mdi:alert-circle-outline').codepoint
            ),
            chipId: registry.allocate('hdr_chip', tag),
            ...(showIcon ? { iconLblId: registry.allocate('hdr_icon', tag) } : {}),
            ...(showVal ? { valLblId: registry.allocate('hdr_val', tag) } : {}),
          };
          headerEntries.push({ kind: 'entity', binding });

          if (entityId) {
            const sub = ensureEntitySubscription(entityId);
            sub.headerBindings.push(binding);

            if (entityDomain === 'light' && showVal) {
              if (!sub.hasDimmer) {
                sub.hasDimmer = true;
                sub.brightnessGlobalId = registry.allocate('bright_pct', entityId);
                sub.lightOnGlobalId = registry.allocate('light_on', entityId);
                sub.brightnessSensorId = registry.allocate('ha_bright', entityId);
              }
              if (!sub.hasBrightnessGlobalId) {
                sub.hasBrightnessGlobalId = registry.allocate('has_bright', entityId);
              }
            }

            if (headerItemUsesTimestamp(item)) {
              if (!sub.tracksTimestamps) {
                sub.tracksTimestamps = true;
                sub.hasStateGlobalId = registry.allocate('has_state', entityId);
                sub.isOfflineGlobalId = registry.allocate('is_offline', entityId);
                sub.prevStateGlobalId = registry.allocate('prev_state', entityId);
              }
              if (timestampField === 'last_changed' && !sub.lastChangedGlobalId) {
                sub.lastChangedGlobalId = registry.allocate('ts_chg', entityId);
              }
              if (timestampField === 'last_updated' && !sub.lastUpdatedGlobalId) {
                sub.lastUpdatedGlobalId = registry.allocate('ts_upd', entityId);
              }
              if (timestampField === 'last_reported' && !sub.lastReportedGlobalId) {
                sub.lastReportedGlobalId = registry.allocate('ts_rep', entityId);
              }
            }
          }
        }
      }

      pageHeaderWidgets.push({
        title: resolveHeaderTitle(project, pIdx),
        apiStatusMode: headerConfig.apiStatusMode,
        apiIndicatorId,
        items: headerEntries,
      });
    }

    const widgetsForPage: TileWidgetIds[] = [];
    for (const tile of page.tiles) {
      const mdiEntry = resolveMdiEntry(tile.icon);
      const fonts = resolveTileFontTokens(tile);
      const isCompact = tile.colSpan === 1 && tile.rowSpan === 1;
      const isLarge = tile.colSpan === 2 && tile.rowSpan === 2;
      const tileTag = tile.id || tile.label || tile.type;

      const primaryContent: TileSlotContent = tile.options?.primaryContent ?? 'default';
      const subtitleContent: TileSlotContent = tile.options?.subtitleContent ?? 'default';
      const badgeContent: TileSlotContent = tile.options?.badgeContent ?? 'default';
      const timestampFormat: TimestampFormat = tile.options?.timestampFormat ?? 'relative';
      const supportsPosition = Boolean(tile.options?.supportsPosition);

      const badgeVisibleOnline =
        tile.type === 'cover'
          ? badgeContent !== 'none' && (badgeContent !== 'default' || supportsPosition)
          : badgeContent !== 'none';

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
        primaryContent,
        subtitleContent,
        badgeContent,
        timestampFormat,
        badgeVisibleOnline,
      };

      if (tile.type === 'toggle' || tile.type === 'dimmer' || tile.type === 'action') {
        tw.badgeBoxId = registry.allocate('badge_box', tileTag);
        tw.badgeLblId = registry.allocate('badge_lbl', tileTag);
        if (subtitleContent !== 'none') {
          tw.subLblId = registry.allocate('sub_lbl', tileTag);
        }
        if (tile.type === 'dimmer' && !isCompact) {
          tw.sliderId = registry.allocate('slider', tileTag);
        }
      } else if (tile.type === 'cover') {
        tw.badgeBoxId = registry.allocate('badge_box', tileTag);
        tw.badgeLblId = registry.allocate('badge_lbl', tileTag);
        const showCoverSubtitle =
          subtitleContent === 'default' ? !isCompact : subtitleContent !== 'none';
        if (showCoverSubtitle) {
          tw.subLblId = registry.allocate('sub_lbl', tileTag);
        }
        if (supportsPosition && !isCompact) {
          tw.sliderId = registry.allocate('slider', tileTag);
        }
        tw.btnOpenId = registry.allocate('btn_open', tileTag);
        tw.btnStopId = registry.allocate('btn_stop', tileTag);
        tw.btnCloseId = registry.allocate('btn_close', tileTag);
      } else if (tile.type === 'sensor') {
        if (primaryContent !== 'none') {
          tw.valueLblId = registry.allocate('val_lbl', tileTag);
        }
        if (badgeContent !== 'default' && badgeContent !== 'none') {
          tw.badgeLblId = registry.allocate('badge_lbl', tileTag);
        }
      }

      widgetsForPage.push(tw);
      allTileWidgets.push(tw);

      const entityId = tile.entityId?.trim();
      if (entityId) {
        const sub = ensureEntitySubscription(entityId);
        sub.bindings.push(tw);

        if (tile.type === 'dimmer' && !sub.hasDimmer) {
          sub.hasDimmer = true;
          sub.brightnessGlobalId = registry.allocate('bright_pct', entityId);
          sub.lightOnGlobalId = registry.allocate('light_on', entityId);
          sub.brightnessSensorId = registry.allocate('ha_bright', entityId);
        }
        if (tile.type === 'cover' && supportsPosition && !sub.hasPositionedCover) {
          sub.hasPositionedCover = true;
          sub.coverPosGlobalId = registry.allocate('cover_pos', entityId);
          sub.coverPosSensorId = registry.allocate('ha_pos', entityId);
        }
        if (tileUsesTimestamp(tile)) {
          if (!sub.tracksTimestamps) {
            sub.tracksTimestamps = true;
            sub.hasStateGlobalId = registry.allocate('has_state', entityId);
            sub.isOfflineGlobalId = registry.allocate('is_offline', entityId);
            sub.prevStateGlobalId = registry.allocate('prev_state', entityId);
          }
          const usedFields = new Set<EntityTimestampField>();
          for (const target of getBindingTimestampTargets(tw)) {
            usedFields.add(target.field);
          }
          if (usedFields.has('last_changed') && !sub.lastChangedGlobalId) {
            sub.lastChangedGlobalId = registry.allocate('ts_chg', entityId);
          }
          if (usedFields.has('last_updated') && !sub.lastUpdatedGlobalId) {
            sub.lastUpdatedGlobalId = registry.allocate('ts_upd', entityId);
          }
          if (usedFields.has('last_reported') && !sub.lastReportedGlobalId) {
            sub.lastReportedGlobalId = registry.allocate('ts_rep', entityId);
          }
        }
      }
    }
    pageTileWidgets.push(widgetsForPage);
  }

  const subscriptions = Array.from(subscriptionsByEntity.values());
  const { extraTextGlyphs, mdiGlyphs, mdiFonts } = collectProjectFontsAndGlyphs(
    project,
    allTileWidgets,
    pageHeaderWidgets
  );

  const encryptionMode = project.apiEncryptionMode ?? 'inline';
  const isEncrypted = encryptionMode !== 'none';
  const apiLines: string[] = ['api:'];
  if (encryptionMode === 'inline') {
    const resolvedKey = isValidBase64NoiseKey(project.apiEncryptionKey)
      ? normalizeNoiseKeyInput(project.apiEncryptionKey)
      : generateApiEncryptionKey();
    apiLines.push('  encryption:', `    key: ${quoteYamlString(resolvedKey)}`);
  } else if (encryptionMode === 'secret') {
    const secretName = sanitizeSecretName(project.apiEncryptionSecretName);
    apiLines.push('  encryption:', `    key: !secret ${secretName}`);
  }

  const wifiPowerSaveMode = project.wifiPowerSaveMode ?? 'none';
  const wifiLines: string[] = [
    'wifi:',
    '  ssid: !secret wifi_ssid',
    '  password: !secret wifi_password',
    `  power_save_mode: ${wifiPowerSaveMode}`,
  ];
  if (project.wifiFastConnect) {
    wifiLines.push('  fast_connect: true');
  }
  if (project.wifiIpMode === 'static' && hasCompleteManualIp(project.wifiManualIp)) {
    const manualIp = project.wifiManualIp;
    wifiLines.push(
      '  manual_ip:',
      `    static_ip: ${normalizeIpv4Input(manualIp.staticIp)}`,
      `    gateway: ${normalizeIpv4Input(manualIp.gateway)}`,
      `    subnet: ${normalizeIpv4Input(manualIp.subnet)}`
    );
    if (manualIp.dns1 && isValidIpv4(manualIp.dns1)) {
      wifiLines.push(`    dns1: ${normalizeIpv4Input(manualIp.dns1)}`);
    }
  }
  if (allHeaderWifiRefs.length > 0) {
    const wifiOffGlyph = formatLvglGlyph(resolveMdiEntry('mdi:wifi-strength-off').codepoint);
    wifiLines.push(
      '  on_connect:',
      '    - component.update: panel_wifi_signal',
      '  on_disconnect:'
    );
    for (const ref of allHeaderWifiRefs) {
      wifiLines.push(
        '    - lvgl.label.update:',
        `        id: ${ref.iconLblId}`,
        `        text: "${wifiOffGlyph}"`
      );
      if (ref.textLblId) {
        wifiLines.push(
          '    - lvgl.label.update:',
          `        id: ${ref.textLblId}`,
          '        text: "Off"'
        );
      }
      if (ref.visibility === 'weak') {
        wifiLines.push(`    - lvgl.widget.show: ${ref.boxId}`);
      }
    }
  }

  const lines: string[] = [
    '# ============================================================================',
    `# ESPHome Canvas — ${board.name} (${board.model})`,
    '# Compilable ESPHome + LVGL firmware configuration',
    '# ============================================================================',
    '',
    'esphome:',
    `  name: ${project.deviceName}`,
    `  friendly_name: ${quoteYamlString(project.name)}`,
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
    ...wifiLines,
    '',
    ...apiLines,
  ];

  if (project.showHeader && allHeaderApiIndicatorIds.length > 0) {
    if (headerConfig.apiStatusMode === 'dot') {
      lines.push('  on_client_connected:');
      for (const dotId of allHeaderApiIndicatorIds) {
        lines.push(
          '    - lvgl.widget.update:',
          `        id: ${dotId}`,
          `        bg_color: ${toLvglHex(palette.statusOnline)}`
        );
      }
      lines.push('  on_client_disconnected:');
      for (const dotId of allHeaderApiIndicatorIds) {
        lines.push(
          '    - lvgl.widget.update:',
          `        id: ${dotId}`,
          `        bg_color: ${toLvglHex(palette.headerMutedText)}`
        );
      }
    } else if (headerConfig.apiStatusMode === 'warn_offline') {
      lines.push('  on_client_connected:');
      for (const warnId of allHeaderApiIndicatorIds) {
        lines.push(`    - lvgl.widget.hide: ${warnId}`);
      }
      lines.push('  on_client_disconnected:');
      for (const warnId of allHeaderApiIndicatorIds) {
        lines.push(`    - lvgl.widget.show: ${warnId}`);
      }
    }
  }

  const otaLines: string[] = ['', 'ota:', '  - platform: esphome'];
  if (isEncrypted) {
    otaLines.push('    encryption:');
    if (project.otaAllowPlaintextUpload) {
      otaLines.push('    allow_plaintext_upload: true');
    }
  }
  otaLines.push(
    '    on_begin:',
    '      - light.turn_off:',
    '          id: display_backlight',
    '          transition_length: 0s'
  );
  lines.push(...otaLines);

  const hasTimestampSubs = subscriptions.some((sub) => sub.tracksTimestamps);
  if (headerUsesHaTime(project) || hasTimestampSubs) {
    const buildTimeHandlerLines = (actionIndent: number): string[] => {
      const pad = ' '.repeat(actionIndent);
      const result: string[] = [];
      for (const ref of allHeaderClockRefs) {
        const strftimeFmt = getHeaderClockStrftime(ref.format);
        result.push(
          `${pad}- lvgl.label.update:`,
          `${pad}    id: ${ref.labelId}`,
          `${pad}    text: !lambda |-`,
          `${pad}      auto now = id(ha_time).now();`,
          `${pad}      return now.is_valid() ? now.strftime("${strftimeFmt}") : std::string("--:--");`
        );
      }
      for (const ref of allHeaderDateRefs) {
        const strftimeFmt = getHeaderDateStrftime(ref.format);
        result.push(
          `${pad}- lvgl.label.update:`,
          `${pad}    id: ${ref.labelId}`,
          `${pad}    text: !lambda |-`,
          `${pad}      auto now = id(ha_time).now();`,
          `${pad}      return now.is_valid() ? now.strftime("${strftimeFmt}") : std::string("-- --");`
        );
      }
      if (hasTimestampSubs) {
        const backfillLines: string[] = [];
        for (const sub of subscriptions) {
          if (!sub.tracksTimestamps || !sub.hasStateGlobalId) {
            continue;
          }
          for (const tsGlobalId of [
            sub.lastChangedGlobalId,
            sub.lastUpdatedGlobalId,
            sub.lastReportedGlobalId,
          ]) {
            if (tsGlobalId) {
              backfillLines.push(
                `${pad}        if (id(${sub.hasStateGlobalId}) && id(${tsGlobalId}) == 0) id(${tsGlobalId}) = ts;`
              );
            }
          }
        }
        if (backfillLines.length > 0) {
          result.push(
            `${pad}- lambda: |-`,
            `${pad}    auto now = id(ha_time).now();`,
            `${pad}    if (now.is_valid()) {`,
            `${pad}      uint32_t ts = (uint32_t) now.timestamp;`,
            ...backfillLines,
            `${pad}    }`
          );
        }
        result.push(...buildTimestampRefreshActions(subscriptions, actionIndent));
      }
      return result;
    };

    lines.push(
      '',
      'time:',
      '  - platform: homeassistant',
      '    id: ha_time',
      '    on_time_sync:',
      ...buildTimeHandlerLines(6),
      '    on_time:',
      '      - seconds: 0',
      '        then:',
      ...buildTimeHandlerLines(10)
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
    '    scl:',
    '      number: GPIO45',
    '      ignore_strapping_warning: true',
    '    scan: true',
    '    frequency: 100kHz',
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
    '    display: panel_display',
    '    update_interval: 16ms',
    '    calibration:',
    '      x_min: 0',
    `      x_max: ${geometry.screenWidth}`,
    '      y_min: 0',
    `      y_max: ${geometry.screenHeight}`,
    '    transform:',
    '      swap_xy: false',
    '      mirror_x: false',
    '      mirror_y: false',
    '    on_touch:',
    '      - lambda: |-',
    '          ESP_LOGI("touch", "x=%d y=%d (raw=%d, %d)", touch.x, touch.y, touch.x_raw, touch.y_raw);'
  );

  if (hasTapToWake) {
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
      if (sub.hasBrightnessGlobalId) {
        lines.push(
          `  - id: ${sub.hasBrightnessGlobalId}`,
          '    type: bool',
          '    restore_value: false',
          "    initial_value: 'false'"
        );
      }
    }
    if (sub.coverPosGlobalId) {
      lines.push(
        `  - id: ${sub.coverPosGlobalId}`,
        '    type: int',
        '    restore_value: false',
        "    initial_value: '65'"
      );
    }
    if (sub.tracksTimestamps && sub.hasStateGlobalId && sub.isOfflineGlobalId && sub.prevStateGlobalId) {
      lines.push(
        `  - id: ${sub.hasStateGlobalId}`,
        '    type: bool',
        '    restore_value: false',
        "    initial_value: 'false'",
        `  - id: ${sub.isOfflineGlobalId}`,
        '    type: bool',
        '    restore_value: false',
        "    initial_value: 'true'",
        `  - id: ${sub.prevStateGlobalId}`,
        '    type: std::string',
        '    restore_value: false',
        "    initial_value: '\"\"'"
      );
      for (const tsGlobalId of [
        sub.lastChangedGlobalId,
        sub.lastUpdatedGlobalId,
        sub.lastReportedGlobalId,
      ]) {
        if (tsGlobalId) {
          lines.push(
            `  - id: ${tsGlobalId}`,
            '    type: uint32_t',
            '    restore_value: false',
            "    initial_value: '0'"
          );
        }
      }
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
  lines.push(...buildStyleDefinitionsLines(theme));

  lines.push(...buildTopLayerDimmerModal(geometry, theme));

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

    if (project.showHeader && pageHeaderWidgets[pIdx]) {
      lines.push(
        ...buildHeaderWidgetsLines(
          pageHeaderWidgets[pIdx],
          geometry,
          palette,
          subscriptionsByEntity
        )
      );
    }

    lines.push(
      '        - obj:',
      `            x: ${geometry.gridAreaX}`,
      `            y: ${geometry.gridAreaY}`,
      `            width: ${geometry.gridAreaWidth}`,
      `            height: ${geometry.gridAreaHeight}`,
      `            pad_all: ${geometry.gridPad}`,
      '            bg_opa: TRANSP',
      '            border_width: 0',
      '            radius: 0',
      '            scrollable: false',
      '            clickable: false',
      '            layout:',
      '              type: GRID',
      `              pad_row: ${geometry.gridGap}`,
      `              pad_column: ${geometry.gridGap}`,
      `              grid_columns: [${geometry.colWidths.join(', ')}]`,
      `              grid_rows: [${geometry.rowHeights.join(', ')}]`
    );

    if (widgets.length === 0) {
      lines.push('            widgets: []');
    } else {
      lines.push('            widgets:');
      for (const tw of widgets) {
        const sub = tw.tile.entityId ? subscriptionsByEntity.get(tw.tile.entityId.trim()) : undefined;
        lines.push(...buildTileWidgetLines(tw, geometry, theme, sub));
      }
    }
  }

  lines.push(...buildHomeAssistantSensorsLines(subscriptions, allHeaderWifiRefs));

  return lines.join('\n');
}
