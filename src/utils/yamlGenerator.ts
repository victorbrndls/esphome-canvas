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
  LIGHT_RGB_PRESETS,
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
  emeraldPill: 'style_emerald_pill',
  rosePill: 'style_rose_pill',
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
  arcId?: string;
  gaugeBarId?: string;
  btnTempDownId?: string;
  btnTempUpId?: string;
  modeBtnIds?: Array<{ mode: string; btnId: string }>;
  btnOscId?: string;
  btnPresetId?: string;
  btnPresetLblId?: string;
  btnPrevId?: string;
  btnPlayId?: string;
  btnPlayLblId?: string;
  btnNextId?: string;
  btnMuteId?: string;
  btnMuteLblId?: string;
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
  hasColorTemp: boolean;
  brightnessGlobalId?: string;
  lightOnGlobalId?: string;
  hasBrightnessGlobalId?: string;
  brightnessSensorId?: string;
  colorTempGlobalId?: string;
  colorTempSensorId?: string;
  hasPositionedCover: boolean;
  coverPosGlobalId?: string;
  coverPosSensorId?: string;
  hasClimate: boolean;
  climateCurrTempGlobalId?: string;
  climateTargetTempGlobalId?: string;
  climateModeGlobalId?: string;
  climateCurrTempSensorId?: string;
  climateTargetTempSensorId?: string;
  hasFan: boolean;
  fanOnGlobalId?: string;
  fanPctGlobalId?: string;
  fanOscGlobalId?: string;
  fanPresetGlobalId?: string;
  fanPctSensorId?: string;
  fanOscSensorId?: string;
  fanPresetSensorId?: string;
  hasLock: boolean;
  lockStateGlobalId?: string;
  hasMedia: boolean;
  mediaPlayingGlobalId?: string;
  mediaVolGlobalId?: string;
  mediaMutedGlobalId?: string;
  mediaTitleSensorId?: string;
  mediaVolSensorId?: string;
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
  const hasClimateTiles = allTiles.some((t) => t.type === 'climate');
  if (hasClimateTiles) {
    addEntry(resolveMdiEntry('mdi:thermostat'));
    addEntry(resolveMdiEntry('mdi:fire'));
    addEntry(resolveMdiEntry('mdi:snowflake'));
    addEntry(resolveMdiEntry('mdi:autorenew'));
    addEntry(resolveMdiEntry('mdi:power'));
    addEntry(resolveMdiEntry('mdi:water-percent'));
    addEntry(resolveMdiEntry('mdi:fan'));
    addEntry(resolveMdiEntry('mdi:plus'));
    addEntry(resolveMdiEntry('mdi:minus'));
    usedMdiFontIds.add(MDI_FONT_TOKENS.xs.id);
    usedMdiFontIds.add(MDI_FONT_TOKENS.sm.id);
    usedMdiFontIds.add(MDI_FONT_TOKENS.xl.id);
  }
  if (allTiles.some((t) => t.options?.safetyMode === 'pin' || t.type === 'lock')) {
    addEntry(resolveMdiEntry('mdi:lock'));
    addEntry(resolveMdiEntry('mdi:lock-open-variant-outline'));
    addEntry(resolveMdiEntry('mdi:backspace-outline'));
    usedMdiFontIds.add(MDI_FONT_TOKENS.xs.id);
    usedMdiFontIds.add(MDI_FONT_TOKENS.sm.id);
    usedMdiFontIds.add(MDI_FONT_TOKENS.xl.id);
  }
  if (allTiles.some((t) => t.type === 'fan')) {
    addEntry(resolveMdiEntry('mdi:fan'));
    addEntry(resolveMdiEntry('mdi:fan-off'));
    addEntry(resolveMdiEntry('mdi:swap-horizontal'));
    usedMdiFontIds.add(MDI_FONT_TOKENS.xs.id);
    usedMdiFontIds.add(MDI_FONT_TOKENS.md.id);
    usedMdiFontIds.add(MDI_FONT_TOKENS.lg.id);
  }
  if (allTiles.some((t) => t.type === 'media')) {
    addEntry(resolveMdiEntry('mdi:play'));
    addEntry(resolveMdiEntry('mdi:pause'));
    addEntry(resolveMdiEntry('mdi:skip-previous'));
    addEntry(resolveMdiEntry('mdi:skip-next'));
    addEntry(resolveMdiEntry('mdi:volume-high'));
    addEntry(resolveMdiEntry('mdi:volume-off'));
    usedMdiFontIds.add(MDI_FONT_TOKENS.xs.id);
    usedMdiFontIds.add(MDI_FONT_TOKENS.sm.id);
    usedMdiFontIds.add(MDI_FONT_TOKENS.md.id);
    usedMdiFontIds.add(MDI_FONT_TOKENS.lg.id);
  }
  for (const tw of tileWidgetList) {
    usedMdiFontIds.add(tw.iconFontId);
  }

  if (project.showHeader) {
    const headerConfig = resolveHeaderConfig(project);
    if (project.pages.length > 1) {
      addEntry(resolveMdiEntry('mdi:chevron-left'));
      addEntry(resolveMdiEntry('mdi:chevron-right'));
      usedMdiFontIds.add(MDI_FONT_TOKENS.xs.id);
    }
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
    '      pad_top: 0',
    '      pad_bottom: 0',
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
    '      outline_width: 0',
    '      shadow_width: 0',
    `      radius: ${GEOMETRY_TOKENS.badgeRadiusPx}`,
    `      text_color: ${toLvglHex(p.subPillText)}`,
    '      pad_all: 0',
    `    - id: ${STYLE_IDS.subpillPressed}`,
    `      bg_color: ${toLvglHex(p.subPillPressedBg)}`,
    '      bg_opa: COVER',
    '      border_width: 0',
    '      outline_width: 0',
    '      shadow_width: 0',
    `      radius: ${GEOMETRY_TOKENS.badgeRadiusPx}`,
    `      text_color: ${toLvglHex(p.subPillText)}`,
    '      pad_all: 0',
    `    - id: ${STYLE_IDS.amberPill}`,
    `      bg_color: ${toLvglHex(p.amber.softBg)}`,
    '      bg_opa: COVER',
    '      border_width: 0',
    '      outline_width: 0',
    '      shadow_width: 0',
    `      radius: ${GEOMETRY_TOKENS.badgeRadiusPx}`,
    `      text_color: ${toLvglHex(p.amber.text)}`,
    '      pad_all: 0',
    `    - id: ${STYLE_IDS.skyPill}`,
    `      bg_color: ${toLvglHex(p.sky.softBg)}`,
    '      bg_opa: COVER',
    '      border_width: 0',
    '      outline_width: 0',
    '      shadow_width: 0',
    `      radius: ${GEOMETRY_TOKENS.badgeRadiusPx}`,
    `      text_color: ${toLvglHex(p.sky.text)}`,
    '      pad_all: 0',
    `    - id: ${STYLE_IDS.indigoPill}`,
    `      bg_color: ${toLvglHex(p.indigo.softBg)}`,
    '      bg_opa: COVER',
    '      border_width: 0',
    '      outline_width: 0',
    '      shadow_width: 0',
    `      radius: ${GEOMETRY_TOKENS.badgeRadiusPx}`,
    `      text_color: ${toLvglHex(p.indigo.text)}`,
    '      pad_all: 0',
    `    - id: ${STYLE_IDS.emeraldPill}`,
    `      bg_color: ${toLvglHex(p.emerald.softBg)}`,
    '      bg_opa: COVER',
    '      border_width: 0',
    '      outline_width: 0',
    '      shadow_width: 0',
    `      radius: ${GEOMETRY_TOKENS.badgeRadiusPx}`,
    `      text_color: ${toLvglHex(p.emerald.text)}`,
    '      pad_all: 0',
    `    - id: ${STYLE_IDS.rosePill}`,
    `      bg_color: ${toLvglHex(p.rose.softBg)}`,
    '      bg_opa: COVER',
    '      border_width: 0',
    '      outline_width: 0',
    '      shadow_width: 0',
    `      radius: ${GEOMETRY_TOKENS.badgeRadiusPx}`,
    `      text_color: ${toLvglHex(p.rose.text)}`,
    '      pad_all: 0',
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

function getClimateLvglModeMeta(mode: string): {
  mode: string;
  label: string;
  upperLabel: string;
  pillStyle: string;
  accentKey: 'amber' | 'sky' | 'emerald' | 'indigo';
  iconId: string;
} {
  switch (mode.toLowerCase()) {
    case 'heat':
      return {
        mode: 'heat',
        label: 'Heat',
        upperLabel: 'HEAT',
        pillStyle: STYLE_IDS.amberPill,
        accentKey: 'amber',
        iconId: 'mdi:fire',
      };
    case 'cool':
      return {
        mode: 'cool',
        label: 'Cool',
        upperLabel: 'COOL',
        pillStyle: STYLE_IDS.skyPill,
        accentKey: 'sky',
        iconId: 'mdi:snowflake',
      };
    case 'auto':
    case 'heat_cool':
      return {
        mode: mode.toLowerCase(),
        label: 'Auto',
        upperLabel: 'AUTO',
        pillStyle: STYLE_IDS.emeraldPill,
        accentKey: 'emerald',
        iconId: 'mdi:autorenew',
      };
    case 'dry':
      return {
        mode: 'dry',
        label: 'Dry',
        upperLabel: 'DRY',
        pillStyle: STYLE_IDS.amberPill,
        accentKey: 'amber',
        iconId: 'mdi:water-percent',
      };
    case 'fan_only':
      return {
        mode: 'fan_only',
        label: 'Fan',
        upperLabel: 'FAN',
        pillStyle: STYLE_IDS.skyPill,
        accentKey: 'sky',
        iconId: 'mdi:fan',
      };
    default:
      return {
        mode: 'off',
        label: 'Off',
        upperLabel: 'OFF',
        pillStyle: STYLE_IDS.indigoPill,
        accentKey: 'indigo',
        iconId: 'mdi:power',
      };
  }
}

const CLIMATE_MODAL_MODES = ['heat', 'cool', 'auto', 'off'] as const;

function buildClimateModalWidgets(geometry: CanvasGeometry, theme: ThemeMode): string[] {
  const p = THEME_PALETTES[theme];
  const thermGlyph = formatLvglGlyph(resolveMdiEntry('mdi:thermostat').codepoint);
  const closeGlyph = formatLvglGlyph(resolveMdiEntry('mdi:close').codepoint);
  const minusGlyph = formatLvglGlyph(resolveMdiEntry('mdi:minus').codepoint);
  const plusGlyph = formatLvglGlyph(resolveMdiEntry('mdi:plus').codepoint);
  const innerWidth = GEOMETRY_TOKENS.modalWidthPx - GEOMETRY_TOKENS.modalPadPx * 2;
  const modeGap = 6;
  const modeWidth = Math.floor((innerWidth - modeGap * 3) / 4);

  const buildStepActions = (sign: -1 | 1): string[] => [
    '                        - lambda: |-',
    `                            int next = id(active_climate_target_tenths) + (${sign}) * id(active_climate_step_tenths);`,
    '                            if (next < id(active_climate_min_tenths)) next = id(active_climate_min_tenths);',
    '                            if (next > id(active_climate_max_tenths)) next = id(active_climate_max_tenths);',
    '                            id(active_climate_target_tenths) = next;',
    '                        - lvgl.arc.update:',
    '                            id: climate_modal_arc',
    "                            value: !lambda 'return id(active_climate_target_tenths);'",
    '                        - lvgl.label.update:',
    '                            id: climate_modal_target_lbl',
    '                            text: !lambda \'char buf[16]; snprintf(buf, sizeof(buf), "%.1f", id(active_climate_target_tenths) / 10.0f); return std::string(buf) + "°";\'',
    '                        - if:',
    '                            condition:',
    "                              lambda: 'return !id(active_climate_entity).empty();'",
    '                            then:',
    '                              - homeassistant.action:',
    '                                  action: climate.set_temperature',
    '                                  data:',
    "                                    entity_id: !lambda 'return id(active_climate_entity);'",
    '                                    temperature: !lambda \'char buf[16]; snprintf(buf, sizeof(buf), "%.1f", id(active_climate_target_tenths) / 10.0f); return std::string(buf);\'',
  ];

  const lines: string[] = [
    '      - obj:',
    '          id: climate_modal_backdrop',
    '          x: 0',
    '          y: 0',
    `          width: ${geometry.screenWidth}`,
    `          height: ${geometry.screenHeight}`,
    `          bg_color: ${toLvglHex(p.modalBackdropHex)}`,
    `          bg_opa: ${p.modalBackdropOpaPct}%`,
    '          border_width: 0',
    '          radius: 0',
    '          pad_all: 0',
    '          scrollable: false',
    '          clickable: true',
    '          hidden: true',
    '          on_short_click:',
    '            - lvgl.widget.hide: climate_modal_backdrop',
    '          widgets:',
    '            - obj:',
    '                id: climate_modal_overlay',
    `                width: ${GEOMETRY_TOKENS.modalWidthPx}`,
    '                height: 300',
    '                align: CENTER',
    `                styles: ${STYLE_IDS.modalCard}`,
    '                scrollable: false',
    '                clickable: true',
    '                widgets:',
    '                  - obj:',
    '                      id: climate_modal_icon_box',
    '                      align: TOP_LEFT',
    `                      width: ${GEOMETRY_TOKENS.iconBoxWidePx}`,
    `                      height: ${GEOMETRY_TOKENS.iconBoxWidePx}`,
    `                      styles: ${STYLE_IDS.amberPill}`,
    '                      clickable: false',
    '                      scrollable: false',
    '                      widgets:',
    '                        - label:',
    '                            id: climate_modal_icon_lbl',
    '                            align: CENTER',
    `                            text: "${thermGlyph}"`,
    `                            text_font: ${MDI_FONT_TOKENS.xl.id}`,
    '                  - label:',
    '                      id: climate_modal_title_lbl',
    '                      align: TOP_LEFT',
    '                      x: 42',
    '                      y: 0',
    `                      width: ${innerWidth - 78}`,
    '                      long_mode: DOT',
    '                      text: "Thermostat"',
    `                      text_font: ${INTER_FONT_TOKENS.modalTitle.id}`,
    `                      styles: ${STYLE_IDS.textPrimary}`,
    '                  - label:',
    '                      id: climate_modal_curr_lbl',
    '                      align: TOP_LEFT',
    '                      x: 42',
    '                      y: 18',
    '                      text: "Now 21.5°"',
    `                      text_font: ${INTER_FONT_TOKENS.caption.id}`,
    `                      styles: ${STYLE_IDS.textMuted}`,
    '                  - button:',
    '                      id: climate_modal_close_btn',
    '                      align: TOP_RIGHT',
    '                      width: 28',
    '                      height: 28',
    `                      styles: ${STYLE_IDS.subpill}`,
    '                      pressed:',
    `                        styles: ${STYLE_IDS.subpillPressed}`,
    '                      on_short_click:',
    '                        - lvgl.widget.hide: climate_modal_backdrop',
    '                      widgets:',
    '                        - label:',
    '                            align: CENTER',
    `                            text: "${closeGlyph}"`,
    `                            text_font: ${MDI_FONT_TOKENS.sm.id}`,
    '                  - button:',
    '                      id: climate_modal_minus_btn',
    '                      align: TOP_LEFT',
    '                      x: 6',
    '                      y: 86',
    '                      width: 34',
    '                      height: 34',
    `                      styles: ${STYLE_IDS.subpill}`,
    '                      pressed:',
    `                        styles: ${STYLE_IDS.subpillPressed}`,
    '                      on_short_click:',
    ...buildStepActions(-1),
    '                      widgets:',
    '                        - label:',
    '                            align: CENTER',
    `                            text: "${minusGlyph}"`,
    `                            text_font: ${MDI_FONT_TOKENS.sm.id}`,
    '                  - arc:',
    '                      id: climate_modal_arc',
    '                      align: TOP_MID',
    '                      y: 42',
    '                      width: 122',
    '                      height: 122',
    '                      start_angle: 135',
    '                      end_angle: 45',
    '                      rotation: 0',
    '                      min_value: 160',
    '                      max_value: 300',
    '                      value: 215',
    '                      adjustable: true',
    `                      arc_width: ${GEOMETRY_TOKENS.arcTrackWidthPx}`,
    `                      arc_color: ${toLvglHex(p.sliderTrackBg)}`,
    '                      indicator:',
    `                        arc_width: ${GEOMETRY_TOKENS.arcTrackWidthPx}`,
    `                        arc_color: ${toLvglHex(p.amber.solid)}`,
    '                      knob:',
    `                        bg_color: ${toLvglHex(p.sliderKnobBg)}`,
    `                        border_color: ${toLvglHex(p.amber.solid)}`,
    '                        border_width: 2',
    '                        radius: 100',
    '                      on_value:',
    '                        - lambda: |-',
    '                            id(active_climate_target_tenths) = (int) roundf(x);',
    '                        - lvgl.label.update:',
    '                            id: climate_modal_target_lbl',
    '                            text: !lambda \'char buf[16]; snprintf(buf, sizeof(buf), "%.1f", x / 10.0f); return std::string(buf) + "°";\'',
    '                      on_release:',
    '                        - if:',
    '                            condition:',
    "                              lambda: 'return !id(active_climate_entity).empty();'",
    '                            then:',
    '                              - homeassistant.action:',
    '                                  action: climate.set_temperature',
    '                                  data:',
    "                                    entity_id: !lambda 'return id(active_climate_entity);'",
    '                                    temperature: !lambda \'char buf[16]; snprintf(buf, sizeof(buf), "%.1f", id(active_climate_target_tenths) / 10.0f); return std::string(buf);\'',
    '                  - label:',
    '                      id: climate_modal_target_lbl',
    '                      align: TOP_MID',
    '                      y: 86',
    '                      text: "21.5°"',
    `                      text_font: ${INTER_FONT_TOKENS.sensorValue.id}`,
    `                      styles: ${STYLE_IDS.textPrimary}`,
    '                  - label:',
    '                      align: TOP_MID',
    '                      y: 112',
    '                      text: "Target"',
    `                      text_font: ${INTER_FONT_TOKENS.caption.id}`,
    `                      styles: ${STYLE_IDS.textMuted}`,
    '                  - button:',
    '                      id: climate_modal_plus_btn',
    '                      align: TOP_RIGHT',
    '                      x: -6',
    '                      y: 86',
    '                      width: 34',
    '                      height: 34',
    `                      styles: ${STYLE_IDS.subpill}`,
    '                      pressed:',
    `                        styles: ${STYLE_IDS.subpillPressed}`,
    '                      on_short_click:',
    ...buildStepActions(1),
    '                      widgets:',
    '                        - label:',
    '                            align: CENTER',
    `                            text: "${plusGlyph}"`,
    `                            text_font: ${MDI_FONT_TOKENS.sm.id}`,
  ];

  for (let i = 0; i < CLIMATE_MODAL_MODES.length; i += 1) {
    const mode = CLIMATE_MODAL_MODES[i];
    const meta = getClimateLvglModeMeta(mode);
    const glyph = formatLvglGlyph(resolveMdiEntry(meta.iconId).codepoint);
    const xOffset = i * (modeWidth + modeGap);
    lines.push(
      '                  - button:',
      `                      id: climate_modal_mode_${mode}_btn`,
      '                      align: BOTTOM_LEFT',
      `                      x: ${xOffset}`,
      '                      y: 0',
      `                      width: ${modeWidth}`,
      '                      height: 38',
      `                      styles: ${STYLE_IDS.subpill}`,
      '                      checked:',
      `                        styles: ${meta.pillStyle}`,
      '                      pressed:',
      `                        styles: ${STYLE_IDS.subpillPressed}`,
      '                      on_short_click:',
      ...CLIMATE_MODAL_MODES.map((m) => [
        '                        - lvgl.widget.update:',
        `                            id: climate_modal_mode_${m}_btn`,
        '                            state:',
        `                              checked: ${m === mode ? 'true' : 'false'}`,
      ]).flat(),
      '                        - if:',
      '                            condition:',
      "                              lambda: 'return !id(active_climate_entity).empty();'",
      '                            then:',
      '                              - homeassistant.action:',
      '                                  action: climate.set_hvac_mode',
      '                                  data:',
      "                                    entity_id: !lambda 'return id(active_climate_entity);'",
      `                                    hvac_mode: "${mode}"`,
      '                      widgets:',
      '                        - label:',
      '                            align: TOP_MID',
      '                            y: 3',
      `                            text: "${glyph}"`,
      `                            text_font: ${MDI_FONT_TOKENS.xs.id}`,
      '                        - label:',
      '                            align: BOTTOM_MID',
      '                            y: -2',
      `                            text: "${meta.label}"`,
      `                            text_font: ${INTER_FONT_TOKENS.caption.id}`
    );
  }

  return lines;
}

function buildPinModalWidgets(geometry: CanvasGeometry, theme: ThemeMode): string[] {
  const p = THEME_PALETTES[theme];
  const lockGlyph = formatLvglGlyph(resolveMdiEntry('mdi:lock').codepoint);
  const closeGlyph = formatLvglGlyph(resolveMdiEntry('mdi:close').codepoint);
  const backGlyph = formatLvglGlyph(resolveMdiEntry('mdi:backspace-outline').codepoint);
  const innerWidth = GEOMETRY_TOKENS.modalWidthPx - GEOMETRY_TOKENS.modalPadPx * 2;
  const keyGap = 6;
  const keyWidth = Math.floor((innerWidth - keyGap * 2) / 3);
  const keyHeight = 36;
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'clear', '0', 'back'] as const;

  const lines: string[] = [
    '      - obj:',
    '          id: pin_modal_backdrop',
    '          x: 0',
    '          y: 0',
    `          width: ${geometry.screenWidth}`,
    `          height: ${geometry.screenHeight}`,
    `          bg_color: ${toLvglHex(p.modalBackdropHex)}`,
    `          bg_opa: ${p.modalBackdropOpaPct}%`,
    '          border_width: 0',
    '          radius: 0',
    '          pad_all: 0',
    '          scrollable: false',
    '          clickable: true',
    '          hidden: true',
    '          on_short_click:',
    "            - lambda: 'id(pin_entry_buffer) = \"\";'",
    '            - lvgl.widget.hide: pin_modal_backdrop',
    '          widgets:',
    '            - obj:',
    '                id: pin_modal_overlay',
    `                width: ${GEOMETRY_TOKENS.modalWidthPx}`,
    '                height: 298',
    '                align: CENTER',
    `                styles: ${STYLE_IDS.modalCard}`,
    '                scrollable: false',
    '                clickable: true',
    '                widgets:',
    '                  - obj:',
    '                      id: pin_modal_icon_box',
    '                      align: TOP_LEFT',
    `                      width: ${GEOMETRY_TOKENS.iconBoxWidePx}`,
    `                      height: ${GEOMETRY_TOKENS.iconBoxWidePx}`,
    `                      styles: ${STYLE_IDS.skyPill}`,
    '                      clickable: false',
    '                      scrollable: false',
    '                      widgets:',
    '                        - label:',
    '                            align: CENTER',
    `                            text: "${lockGlyph}"`,
    `                            text_font: ${MDI_FONT_TOKENS.xl.id}`,
    '                  - label:',
    '                      id: pin_modal_title_lbl',
    '                      align: TOP_LEFT',
    '                      x: 42',
    '                      y: 0',
    `                      width: ${innerWidth - 78}`,
    '                      long_mode: DOT',
    '                      text: "Security PIN"',
    `                      text_font: ${INTER_FONT_TOKENS.modalTitle.id}`,
    `                      styles: ${STYLE_IDS.textPrimary}`,
    '                  - label:',
    '                      id: pin_modal_sub_lbl',
    '                      align: TOP_LEFT',
    '                      x: 42',
    '                      y: 18',
    '                      text: "Enter PIN"',
    `                      text_font: ${INTER_FONT_TOKENS.caption.id}`,
    `                      styles: ${STYLE_IDS.textMuted}`,
    '                  - button:',
    '                      id: pin_modal_close_btn',
    '                      align: TOP_RIGHT',
    '                      width: 28',
    '                      height: 28',
    `                      styles: ${STYLE_IDS.subpill}`,
    '                      pressed:',
    `                        styles: ${STYLE_IDS.subpillPressed}`,
    '                      on_short_click:',
    "                        - lambda: 'id(pin_entry_buffer) = \"\";'",
    '                        - lvgl.widget.hide: pin_modal_backdrop',
    '                      widgets:',
    '                        - label:',
    '                            align: CENTER',
    `                            text: "${closeGlyph}"`,
    `                            text_font: ${MDI_FONT_TOKENS.sm.id}`,
  ];

  const dotGap = 14;
  const dotsStartX = Math.floor((innerWidth - (4 * 12 + 3 * dotGap)) / 2);
  for (let d = 0; d < 4; d += 1) {
    lines.push(
      '                  - obj:',
      `                      id: pin_modal_dot_${d}`,
      '                      align: TOP_LEFT',
      `                      x: ${dotsStartX + d * (12 + dotGap)}`,
      '                      y: 48',
      '                      width: 12',
      '                      height: 12',
      `                      bg_color: ${toLvglHex(p.subPillBg)}`,
      '                      bg_opa: COVER',
      '                      border_width: 1',
      `                      border_color: ${toLvglHex(p.tileBorder)}`,
      '                      radius: 999',
      '                      pad_all: 0',
      '                      clickable: false',
      '                      scrollable: false'
    );
  }

  for (let idx = 0; idx < keys.length; idx += 1) {
    const k = keys[idx];
    const col = idx % 3;
    const row = Math.floor(idx / 3);
    const xOffset = col * (keyWidth + keyGap);
    const yOffset = 74 + row * (keyHeight + keyGap);

    if (k === 'clear') {
      lines.push(
        '                  - button:',
        `                      id: pin_modal_clear_btn`,
        '                      align: TOP_LEFT',
        `                      x: ${xOffset}`,
        `                      y: ${yOffset}`,
        `                      width: ${keyWidth}`,
        `                      height: ${keyHeight}`,
        `                      styles: ${STYLE_IDS.subpill}`,
        '                      pressed:',
        `                        styles: ${STYLE_IDS.subpillPressed}`,
        '                      on_short_click:',
        "                        - lambda: 'id(pin_entry_buffer) = \"\";'",
        '                        - lvgl.label.update:',
        '                            id: pin_modal_sub_lbl',
        '                            text: "Enter PIN"',
        ...[0, 1, 2, 3].map((d) => [
          '                        - lvgl.widget.update:',
          `                            id: pin_modal_dot_${d}`,
          `                            bg_color: ${toLvglHex(p.subPillBg)}`,
        ]).flat(),
        '                      widgets:',
        '                        - label:',
        '                            align: CENTER',
        '                            text: "Clear"',
        `                            text_font: ${INTER_FONT_TOKENS.caption.id}`
      );
    } else if (k === 'back') {
      lines.push(
        '                  - button:',
        `                      id: pin_modal_back_btn`,
        '                      align: TOP_LEFT',
        `                      x: ${xOffset}`,
        `                      y: ${yOffset}`,
        `                      width: ${keyWidth}`,
        `                      height: ${keyHeight}`,
        `                      styles: ${STYLE_IDS.subpill}`,
        '                      pressed:',
        `                        styles: ${STYLE_IDS.subpillPressed}`,
        '                      on_short_click:',
        '                        - lambda: |-',
        '                            if (!id(pin_entry_buffer).empty()) {',
        '                              id(pin_entry_buffer).pop_back();',
        '                            }',
        ...[0, 1, 2, 3].map((d) => [
          '                        - lvgl.widget.update:',
          `                            id: pin_modal_dot_${d}`,
          `                            bg_color: !lambda 'return ((int) id(pin_entry_buffer).size() > ${d}) ? lv_color_hex(${toLvglHex(p.sky.solid)}) : lv_color_hex(${toLvglHex(p.subPillBg)});'`,
        ]).flat(),
        '                      widgets:',
        '                        - label:',
        '                            align: CENTER',
        `                            text: "${backGlyph}"`,
        `                            text_font: ${MDI_FONT_TOKENS.sm.id}`
      );
    } else {
      lines.push(
        '                  - button:',
        '                      align: TOP_LEFT',
        `                      x: ${xOffset}`,
        `                      y: ${yOffset}`,
        `                      width: ${keyWidth}`,
        `                      height: ${keyHeight}`,
        `                      styles: ${STYLE_IDS.subpill}`,
        '                      pressed:',
        `                        styles: ${STYLE_IDS.subpillPressed}`,
        '                      on_short_click:',
        '                        - lambda: |-',
        '                            if (id(pin_entry_buffer).size() < 4) {',
        `                              id(pin_entry_buffer) += "${k}";`,
        '                            }',
        ...[0, 1, 2, 3].map((d) => [
          '                        - lvgl.widget.update:',
          `                            id: pin_modal_dot_${d}`,
          `                            bg_color: !lambda 'return ((int) id(pin_entry_buffer).size() > ${d}) ? lv_color_hex(${toLvglHex(p.sky.solid)}) : lv_color_hex(${toLvglHex(p.subPillBg)});'`,
        ]).flat(),
        '                        - if:',
        '                            condition:',
        "                              lambda: 'return id(pin_entry_buffer).size() >= 4;'",
        '                            then:',
        '                              - if:',
        '                                  condition:',
        '                                    lambda: \'return id(pin_entry_buffer) == "${panel_pin}";\'',
        '                                  then:',
        "                                    - lambda: 'id(pin_entry_buffer) = \"\";'",
        '                                    - lvgl.widget.hide: pin_modal_backdrop',
        ...[0, 1, 2, 3].map((d) => [
          '                                    - lvgl.widget.update:',
          `                                        id: pin_modal_dot_${d}`,
          `                                        bg_color: ${toLvglHex(p.subPillBg)}`,
        ]).flat(),
        '                                    - if:',
        '                                        condition:',
        '                                          lambda: \'return id(pin_target_action) == "lock.unlock";\'',
        '                                        then:',
        '                                          - homeassistant.action:',
        '                                              action: lock.unlock',
        '                                              data:',
        "                                                entity_id: !lambda 'return id(pin_target_entity);'",
        '                                    - if:',
        '                                        condition:',
        '                                          lambda: \'return id(pin_target_action) == "lock.lock";\'',
        '                                        then:',
        '                                          - homeassistant.action:',
        '                                              action: lock.lock',
        '                                              data:',
        "                                                entity_id: !lambda 'return id(pin_target_entity);'",
        '                                    - if:',
        '                                        condition:',
        '                                          lambda: \'return id(pin_target_action) == "cover.open_cover";\'',
        '                                        then:',
        '                                          - homeassistant.action:',
        '                                              action: cover.open_cover',
        '                                              data:',
        "                                                entity_id: !lambda 'return id(pin_target_entity);'",
        '                                    - if:',
        '                                        condition:',
        '                                          lambda: \'return id(pin_target_action) == "cover.close_cover";\'',
        '                                        then:',
        '                                          - homeassistant.action:',
        '                                              action: cover.close_cover',
        '                                              data:',
        "                                                entity_id: !lambda 'return id(pin_target_entity);'",
        '                                  else:',
        "                                    - lambda: 'id(pin_entry_buffer) = \"\";'",
        '                                    - lvgl.label.update:',
        '                                        id: pin_modal_sub_lbl',
        '                                        text: "Wrong PIN"',
        ...[0, 1, 2, 3].map((d) => [
          '                                    - lvgl.widget.update:',
          `                                        id: pin_modal_dot_${d}`,
          `                                        bg_color: ${toLvglHex(p.rose.solid)}`,
        ]).flat(),
        '                      widgets:',
        '                        - label:',
        '                            align: CENTER',
        `                            text: "${k}"`,
        `                            text_font: ${INTER_FONT_TOKENS.labelWide.id}`
      );
    }
  }

  return lines;
}

function buildTopLayerDimmerModal(
  geometry: CanvasGeometry,
  theme: ThemeMode,
  options?: {
    hasClimateModal?: boolean;
    hasDimmerColorTemp?: boolean;
    hasDimmerRgb?: boolean;
    hasPinModal?: boolean;
  }
): string[] {
  const p = THEME_PALETTES[theme];
  const brightGlyph = formatLvglGlyph(resolveMdiEntry('mdi:brightness-6').codepoint);
  const closeGlyph = formatLvglGlyph(resolveMdiEntry('mdi:close').codepoint);
  const innerWidth = GEOMETRY_TOKENS.modalWidthPx - GEOMETRY_TOKENS.modalPadPx * 2;
  const presets = [25, 50, 75, 100];
  const hasCt = Boolean(options?.hasDimmerColorTemp);
  const hasRgb = Boolean(options?.hasDimmerRgb);
  const hasExtendedDimmer = hasCt || hasRgb;
  const initialOverlayHeight = hasExtendedDimmer
    ? 224 + (hasCt ? 64 : 0) + (hasRgb ? 58 : 0)
    : 224;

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
    '          pad_all: 0',
    '          scrollable: false',
    '          clickable: true',
    '          hidden: true',
    '          on_short_click:',
    '            - lvgl.widget.hide: dimmer_modal_backdrop',
    '          widgets:',
    '            - obj:',
    '                id: dimmer_modal_overlay',
    `                width: ${GEOMETRY_TOKENS.modalWidthPx}`,
    `                height: ${initialOverlayHeight}`,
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
      hasExtendedDimmer ? '                      align: TOP_LEFT' : '                      align: BOTTOM_LEFT',
      `                      x: ${xOffset}`,
      hasExtendedDimmer ? '                      y: 134' : '                      y: 0',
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

  if (hasCt) {
    lines.push(
      '                  - obj:',
      '                      id: dimmer_modal_ct_group',
      '                      align: TOP_LEFT',
      '                      y: 170',
      `                      width: ${innerWidth}`,
      '                      height: 54',
      '                      bg_opa: TRANSP',
      '                      border_width: 0',
      '                      pad_all: 0',
      '                      scrollable: false',
      '                      clickable: false',
      '                      widgets:',
      '                        - label:',
      '                            align: TOP_LEFT',
      '                            text: "Color Temp"',
      `                            text_font: ${INTER_FONT_TOKENS.caption.id}`,
      `                            styles: ${STYLE_IDS.textMuted}`,
      '                        - label:',
      '                            id: dimmer_modal_ct_val_lbl',
      '                            align: TOP_RIGHT',
      '                            text: "3200K"',
      `                            text_font: ${INTER_FONT_TOKENS.labelCompact.id}`,
      `                            styles: ${STYLE_IDS.textPrimary}`,
      '                        - slider:',
      '                            id: dimmer_modal_ct_slider',
      '                            align: TOP_MID',
      '                            y: 22',
      `                            width: ${innerWidth}`,
      '                            height: 12',
      `                            ext_click_area: ${GEOMETRY_TOKENS.sliderExtClickModalPx}`,
      '                            adv_hittest: false',
      '                            min_value: 2000',
      '                            max_value: 6500',
      '                            value: 3200',
      `                            styles: ${STYLE_IDS.sliderTrack}`,
      '                            indicator:',
      `                              bg_color: ${toLvglHex(p.amber.solid)}`,
      '                              bg_opa: COVER',
      `                              radius: ${GEOMETRY_TOKENS.sliderRadiusPx}`,
      '                            knob:',
      `                              bg_color: ${toLvglHex(p.sliderKnobBg)}`,
      '                              bg_opa: COVER',
      `                              border_color: ${toLvglHex(p.amber.solid)}`,
      '                              border_width: 2',
      `                              radius: ${GEOMETRY_TOKENS.sliderRadiusPx}`,
      '                              pad_all: 2',
      '                            on_value:',
      '                              - lambda: |-',
      '                                  id(active_dimmer_kelvin) = (int) roundf(x);',
      '                              - lvgl.label.update:',
      '                                  id: dimmer_modal_ct_val_lbl',
      '                                  text: !lambda \'return std::to_string((int) roundf(x)) + "K";\'',
      '                            on_release:',
      '                              - if:',
      '                                  condition:',
      "                                    lambda: 'return !id(active_dimmer_entity).empty();'",
      '                                  then:',
      '                                    - homeassistant.action:',
      '                                        action: light.turn_on',
      '                                        data:',
      "                                          entity_id: !lambda 'return id(active_dimmer_entity);'",
      "                                          color_temp_kelvin: !lambda 'return std::to_string((int) roundf(x));'"
    );
  }

  if (hasRgb) {
    const rgbY = hasCt ? 232 : 170;
    const rgbGap = 6;
    const swatchW = Math.floor((innerWidth - rgbGap * (LIGHT_RGB_PRESETS.length - 1)) / LIGHT_RGB_PRESETS.length);
    lines.push(
      '                  - obj:',
      '                      id: dimmer_modal_rgb_group',
      '                      align: TOP_LEFT',
      `                      y: ${rgbY}`,
      `                      width: ${innerWidth}`,
      '                      height: 50',
      '                      bg_opa: TRANSP',
      '                      border_width: 0',
      '                      pad_all: 0',
      '                      scrollable: false',
      '                      clickable: false',
      '                      widgets:',
      '                        - label:',
      '                            align: TOP_LEFT',
      '                            text: "Color"',
      `                            text_font: ${INTER_FONT_TOKENS.caption.id}`,
      `                            styles: ${STYLE_IDS.textMuted}`
    );
    for (let i = 0; i < LIGHT_RGB_PRESETS.length; i += 1) {
      const swatch = LIGHT_RGB_PRESETS[i];
      const xOffset = i * (swatchW + rgbGap);
      lines.push(
        '                        - button:',
        '                            align: TOP_LEFT',
        `                            x: ${xOffset}`,
        '                            y: 20',
        `                            width: ${swatchW}`,
        '                            height: 24',
        `                            bg_color: ${toLvglHex(swatch.hex)}`,
        '                            bg_opa: COVER',
        `                            border_color: ${toLvglHex(p.tileBorder)}`,
        '                            border_width: 1',
        '                            outline_width: 0',
        '                            shadow_width: 0',
        '                            radius: 999',
        '                            pad_all: 0',
        '                            on_short_click:',
        '                              - if:',
        '                                  condition:',
        "                                    lambda: 'return !id(active_dimmer_entity).empty();'",
        '                                  then:',
        '                                    - homeassistant.action:',
        '                                        action: light.turn_on',
        '                                        data:',
        "                                          entity_id: !lambda 'return id(active_dimmer_entity);'",
        '                                        data_template:',
        `                                          rgb_color: "{{ [${swatch.rgb[0]}, ${swatch.rgb[1]}, ${swatch.rgb[2]}] }}"`
      );
    }
  }

  if (options?.hasClimateModal) {
    lines.push(...buildClimateModalWidgets(geometry, theme));
  }
  if (options?.hasPinModal) {
    lines.push(...buildPinModalWidgets(geometry, theme));
  }

  return lines;
}

function buildTileWidgetLines(
  tw: TileWidgetIds,
  geometry: CanvasGeometry,
  theme: ThemeMode,
  entitySub?: EntitySubscription,
  multiPageCtx?: {
    hasMultiplePages: boolean;
    pageIdMap: ReadonlyMap<string, string>;
    pageNameMap: ReadonlyMap<string, string>;
    firstLvglPageId: string;
    secondPageName?: string;
    projectHasDimmerColorTemp?: boolean;
    projectHasDimmerRgb?: boolean;
  }
): string[] {
  const { tile, isCompact, normalGlyph, iconFontId, labelFontId, padAll, iconBoxSize } =
    tw;
  const rect = computeTileRect(geometry, tile);
  const p = THEME_PALETTES[theme];
  const entityId = tile.entityId?.trim();
  const isToggleOrDimmer = tile.type === 'toggle' || tile.type === 'dimmer';
  const isActionTile = tile.type === 'action';
  const isPageNavTile = tile.type === 'page_nav';
  const isClimateCompact = tile.type === 'climate' && isCompact;
  const isLockTile = tile.type === 'lock';
  const isFanCompact = tile.type === 'fan' && isCompact;
  const isMediaCompact = tile.type === 'media' && isCompact;
  const isBinaryHighlight =
    tile.type === 'sensor' &&
    Boolean(entityId?.startsWith('binary_sensor.')) &&
    Boolean(tile.options?.highlightActiveAlert);
  const isClickableCard =
    isToggleOrDimmer ||
    isActionTile ||
    isPageNavTile ||
    isClimateCompact ||
    isLockTile ||
    isFanCompact ||
    isMediaCompact;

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
    ...(isClickableCard && multiPageCtx?.hasMultiplePages ? ['                gesture_bubble: true'] : []),
    `                styles: ${STYLE_IDS.tile}`,
  ];

  if (isToggleOrDimmer || isClimateCompact || isLockTile || isFanCompact || isMediaCompact || isBinaryHighlight) {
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
    if (
      (isCompact || tile.options?.supportsColorTemp || tile.options?.supportsRgb) &&
      entitySub?.brightnessGlobalId &&
      entitySub.lightOnGlobalId
    ) {
      const brightId = entitySub.brightnessGlobalId;
      const onId = entitySub.lightOnGlobalId;
      const safeLabel = escapeCppString(tile.label);
      const tileCt = Boolean(tile.options?.supportsColorTemp);
      const tileRgb = Boolean(tile.options?.supportsRgb);
      const minKelvin = tile.options?.minKelvin ?? 2000;
      const maxKelvin = tile.options?.maxKelvin ?? 6500;
      const tileOverlayH = 224 + (tileCt ? 64 : 0) + (tileRgb ? 58 : 0);
      lines.push('                on_long_press:');
      lines.push('                  - lambda: |-');
      lines.push(`                      id(active_dimmer_entity) = "${escapeCppString(entityId)}";`);
      lines.push(`                      id(active_dimmer_is_on) = id(${onId});`);
      if (entitySub.colorTempGlobalId) {
        lines.push(`                      id(active_dimmer_kelvin) = id(${entitySub.colorTempGlobalId});`);
      }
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
      if (multiPageCtx?.projectHasDimmerColorTemp || multiPageCtx?.projectHasDimmerRgb) {
        lines.push('                  - lvgl.widget.update:');
        lines.push('                      id: dimmer_modal_overlay');
        lines.push(`                      height: ${tileOverlayH}`);
      }
      if (multiPageCtx?.projectHasDimmerColorTemp) {
        if (tileCt) {
          lines.push(
            '                  - lvgl.widget.show: dimmer_modal_ct_group',
            `                  - lambda: 'lv_slider_set_range(id(dimmer_modal_ct_slider), ${minKelvin}, ${maxKelvin});'`,
            '                  - lvgl.slider.update:',
            '                      id: dimmer_modal_ct_slider',
            entitySub.colorTempGlobalId
              ? `                      value: !lambda 'return std::max(${minKelvin}, std::min(${maxKelvin}, id(${entitySub.colorTempGlobalId})));'`
              : `                      value: ${Math.max(minKelvin, Math.min(maxKelvin, 3200))}`
          );
          lines.push('                  - lvgl.label.update:');
          lines.push('                      id: dimmer_modal_ct_val_lbl');
          lines.push(
            entitySub.colorTempGlobalId
              ? `                      text: !lambda 'return std::to_string(id(${entitySub.colorTempGlobalId})) + "K";'`
              : '                      text: "3200K"'
          );
        } else {
          lines.push('                  - lvgl.widget.hide: dimmer_modal_ct_group');
        }
      }
      if (multiPageCtx?.projectHasDimmerRgb) {
        if (tileRgb) {
          lines.push('                  - lvgl.widget.update:');
          lines.push('                      id: dimmer_modal_rgb_group');
          lines.push(`                      y: ${tileCt ? 232 : 170}`);
          lines.push('                  - lvgl.widget.show: dimmer_modal_rgb_group');
        } else {
          lines.push('                  - lvgl.widget.hide: dimmer_modal_rgb_group');
        }
      }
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
  } else if (tile.type === 'page_nav' && multiPageCtx) {
    const dir = tile.options?.pageNavDirection ?? 'target';
    lines.push('                on_short_click:');
    if (dir === 'next') {
      lines.push(
        '                  - lvgl.page.next:',
        '                      animation: OVER_LEFT',
        '                      time: 220ms'
      );
    } else if (dir === 'previous') {
      lines.push(
        '                  - lvgl.page.previous:',
        '                      animation: OVER_RIGHT',
        '                      time: 220ms'
      );
    } else {
      const targetLvglPageId =
        (tile.options?.targetPageId && multiPageCtx.pageIdMap.get(tile.options.targetPageId)) ||
        multiPageCtx.firstLvglPageId;
      lines.push(
        '                  - lvgl.page.show:',
        `                      id: ${targetLvglPageId}`,
        '                      animation: OVER_LEFT',
        '                      time: 220ms'
      );
    }
  } else if (tile.type === 'climate' && isCompact && entityId) {
    const minTenths = Math.round((tile.options?.minTemp ?? 16) * 10);
    const maxTenths = Math.round((tile.options?.maxTemp ?? 30) * 10);
    const stepTenths = Math.max(1, Math.round((tile.options?.tempStep ?? 0.5) * 10));
    const unitText = tile.options?.unit ?? '°C';
    const currId = entitySub?.climateCurrTempGlobalId;
    const tgtId = entitySub?.climateTargetTempGlobalId;
    const modeId = entitySub?.climateModeGlobalId;
    const openModalActions: string[] = [
      '                  - lambda: |-',
      `                      id(active_climate_entity) = "${escapeCppString(entityId)}";`,
      `                      id(active_climate_min_tenths) = ${minTenths};`,
      `                      id(active_climate_max_tenths) = ${maxTenths};`,
      `                      id(active_climate_step_tenths) = ${stepTenths};`,
      `                      id(active_climate_unit) = "${escapeCppString(unitText)}";`,
      ...(tgtId
        ? [`                      id(active_climate_target_tenths) = (int) roundf(id(${tgtId}) * 10.0f);`]
        : []),
      '                  - lvgl.label.update:',
      '                      id: climate_modal_title_lbl',
      `                      text: ${quoteYamlString(tile.label)}`,
      ...(currId
        ? [
            '                  - lvgl.label.update:',
            '                      id: climate_modal_curr_lbl',
            `                      text: !lambda 'char buf[24]; snprintf(buf, sizeof(buf), "Now %.1f", id(${currId})); return std::string(buf) + "${escapeCppString(unitText)}";'`,
          ]
        : []),
      '                  - lvgl.label.update:',
      '                      id: climate_modal_target_lbl',
      '                      text: !lambda \'char buf[16]; snprintf(buf, sizeof(buf), "%.1f", id(active_climate_target_tenths) / 10.0f); return std::string(buf) + "°";\'',
      '                  - lvgl.arc.update:',
      '                      id: climate_modal_arc',
      `                      min_value: ${minTenths}`,
      `                      max_value: ${maxTenths}`,
      "                      value: !lambda 'return id(active_climate_target_tenths);'",
      ...(modeId
        ? CLIMATE_MODAL_MODES.map((m) => [
            '                  - lvgl.widget.update:',
            `                      id: climate_modal_mode_${m}_btn`,
            '                      state:',
            `                        checked: !lambda 'return id(${modeId}) == "${m}";'`,
          ]).flat()
        : []),
      '                  - lvgl.widget.show: climate_modal_backdrop',
    ];
    lines.push('                on_short_click:', ...openModalActions);
    lines.push('                on_long_press:', ...openModalActions);
  } else if (tile.type === 'fan' && isCompact && entityId) {
    lines.push(
      '                on_short_click:',
      '                  - homeassistant.action:',
      '                      action: fan.toggle',
      '                      data:',
      `                        entity_id: ${quoteYamlString(entityId)}`
    );
  } else if (tile.type === 'lock' && entityId) {
    const lockSafety = tile.options?.safetyMode ?? 'hold';
    const lockId = entitySub?.lockStateGlobalId;
    const toggleLockActions = lockId
      ? [
          '                  - if:',
          '                      condition:',
          `                        lambda: 'return id(${lockId}) == "locked";'`,
          '                      then:',
          '                        - homeassistant.action:',
          '                            action: lock.unlock',
          '                            data:',
          `                              entity_id: ${quoteYamlString(entityId)}`,
          '                      else:',
          '                        - homeassistant.action:',
          '                            action: lock.lock',
          '                            data:',
          `                              entity_id: ${quoteYamlString(entityId)}`,
        ]
      : [
          '                  - homeassistant.action:',
          '                      action: lock.lock',
          '                      data:',
          `                        entity_id: ${quoteYamlString(entityId)}`,
        ];

    if (lockSafety === 'pin') {
      lines.push(
        '                on_short_click:',
        '                  - lambda: |-',
        `                      id(pin_target_entity) = "${escapeCppString(entityId)}";`,
        lockId
          ? `                      id(pin_target_action) = (id(${lockId}) == "locked") ? "lock.unlock" : "lock.lock";`
          : '                      id(pin_target_action) = "lock.lock";',
        '                      id(pin_entry_buffer) = "";',
        '                  - lvgl.label.update:',
        '                      id: pin_modal_title_lbl',
        `                      text: ${quoteYamlString(tile.label)}`,
        '                  - lvgl.label.update:',
        '                      id: pin_modal_sub_lbl',
        '                      text: "Enter PIN"',
        ...[0, 1, 2, 3].map((d) => [
          '                  - lvgl.widget.update:',
          `                      id: pin_modal_dot_${d}`,
          `                      bg_color: ${toLvglHex(p.subPillBg)}`,
        ]).flat(),
        '                  - lvgl.widget.show: pin_modal_backdrop'
      );
    } else if (lockSafety === 'hold') {
      lines.push('                on_long_press:', ...toggleLockActions);
      if (tw.subLblId) {
        lines.push(
          '                on_short_click:',
          '                  - lvgl.label.update:',
          `                      id: ${tw.subLblId}`,
          '                      text: "Hold to confirm"'
        );
      }
    } else {
      lines.push('                on_short_click:', ...toggleLockActions);
    }
  } else if (tile.type === 'media' && isCompact && entityId) {
    lines.push(
      '                on_short_click:',
      '                  - homeassistant.action:',
      '                      action: media_player.media_play_pause',
      '                      data:',
      `                        entity_id: ${quoteYamlString(entityId)}`
    );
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
        const coverSafety = tile.options?.safetyMode ?? 'none';
        const isProtectedCmd = btn.action !== 'cover.stop_cover';
        if (isProtectedCmd && coverSafety === 'pin') {
          lines.push(
            '                      on_short_click:',
            '                        - lambda: |-',
            `                            id(pin_target_entity) = "${escapeCppString(entityId)}";`,
            `                            id(pin_target_action) = "${btn.action}";`,
            '                            id(pin_entry_buffer) = "";',
            '                        - lvgl.label.update:',
            '                            id: pin_modal_title_lbl',
            `                            text: ${quoteYamlString(tile.label)}`,
            '                        - lvgl.label.update:',
            '                            id: pin_modal_sub_lbl',
            '                            text: "Enter PIN"',
            ...[0, 1, 2, 3].map((d) => [
              '                        - lvgl.widget.update:',
              `                            id: pin_modal_dot_${d}`,
              `                            bg_color: ${toLvglHex(p.subPillBg)}`,
            ]).flat(),
            '                        - lvgl.widget.show: pin_modal_backdrop'
          );
        } else if (isProtectedCmd && coverSafety === 'hold') {
          lines.push(
            '                      on_long_press:',
            '                        - homeassistant.action:',
            `                            action: ${btn.action}`,
            '                            data:',
            `                              entity_id: ${quoteYamlString(entityId)}`
          );
          if (tw.subLblId) {
            lines.push(
              '                      on_short_click:',
              '                        - lvgl.label.update:',
              `                            id: ${tw.subLblId}`,
              '                            text: "Hold to confirm"'
            );
          }
        } else {
          lines.push(
            '                      on_short_click:',
            '                        - homeassistant.action:',
            `                            action: ${btn.action}`,
            '                            data:',
            `                              entity_id: ${quoteYamlString(entityId)}`
          );
        }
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
    const gaugeType = isBinary ? 'none' : (tile.options?.gaugeType ?? 'none');
    const gaugeMin = Math.round(tile.options?.gaugeMin ?? 0);
    const gaugeMax = Math.round(tile.options?.gaugeMax ?? 100);
    const hasBarGauge = gaugeType === 'bar' && Boolean(tw.gaugeBarId);
    const hasArcGauge = gaugeType === 'arc' && Boolean(tw.arcId);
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
    if (hasArcGauge && tw.arcId) {
      const arcSize = tw.isLarge ? 104 : 38;
      const arcWidth = tw.isLarge ? GEOMETRY_TOKENS.arcTrackWidthPx : 4;
      lines.push(
        '                  - arc:',
        `                      id: ${tw.arcId}`,
        tw.isLarge ? '                      align: CENTER' : '                      align: BOTTOM_RIGHT',
        ...(tw.isLarge ? ['                      y: -4'] : ['                      y: -2']),
        `                      width: ${arcSize}`,
        `                      height: ${arcSize}`,
        '                      start_angle: 135',
        '                      end_angle: 45',
        '                      rotation: 0',
        `                      min_value: ${gaugeMin}`,
        `                      max_value: ${Math.max(gaugeMin + 1, gaugeMax)}`,
        `                      value: ${gaugeMin}`,
        '                      adjustable: false',
        `                      arc_width: ${arcWidth}`,
        `                      arc_color: ${toLvglHex(p.sliderTrackBg)}`,
        '                      indicator:',
        `                        arc_width: ${arcWidth}`,
        `                        arc_color: ${toLvglHex(p.sky.solid)}`,
        '                      knob:',
        '                        bg_opa: TRANSP',
        '                        border_width: 0'
      );
    }
    if (tw.valueLblId) {
      const valueY = hasBarGauge ? -22 : hasArcGauge && tw.isLarge ? -4 : -14;
      lines.push(
        '                  - label:',
        `                      id: ${tw.valueLblId}`,
        hasArcGauge && tw.isLarge ? '                      align: CENTER' : '                      align: BOTTOM_LEFT',
        `                      y: ${valueY}`,
        ...(hasArcGauge && tw.isLarge
          ? ['                      text_align: CENTER']
          : [`                      width: ${showPrimaryUnit ? '72%' : hasArcGauge ? '60%' : '100%'}`]),
        '                      long_mode: DOT',
        '                      text: "—"',
        `                      text_font: ${INTER_FONT_TOKENS.sensorValue.id}`,
        `                      styles: ${STYLE_IDS.textPrimary}`
      );
      if (showPrimaryUnit && !(hasArcGauge && tw.isLarge)) {
        lines.push(
          '                  - label:',
          '                      align: BOTTOM_RIGHT',
          `                      y: ${hasBarGauge ? -24 : -16}`,
          ...(hasArcGauge ? ['                      x: -44'] : []),
          `                      text: ${quoteYamlString(unitText)}`,
          `                      text_font: ${INTER_FONT_TOKENS.labelCompact.id}`,
          `                      styles: ${STYLE_IDS.textMuted}`
        );
      }
    }
    lines.push(
      '                  - label:',
      `                      id: ${tw.titleLblId}`,
      hasArcGauge && tw.isLarge ? '                      align: BOTTOM_MID' : '                      align: BOTTOM_LEFT',
      ...(hasBarGauge ? ['                      y: -10'] : []),
      ...(hasArcGauge && !tw.isLarge ? ['                      width: 65%'] : ['                      width: 100%']),
      '                      long_mode: DOT',
      `                      text: ${quoteYamlString(tile.label)}`,
      `                      text_font: ${INTER_FONT_TOKENS.caption.id}`,
      `                      styles: ${STYLE_IDS.textMuted}`
    );
    if (hasBarGauge && tw.gaugeBarId) {
      lines.push(
        '                  - bar:',
        `                      id: ${tw.gaugeBarId}`,
        '                      align: BOTTOM_MID',
        '                      y: 0',
        '                      width: 100%',
        `                      height: ${isCompact ? GEOMETRY_TOKENS.gaugeBarHeightCompactPx : GEOMETRY_TOKENS.gaugeBarHeightWidePx}`,
        `                      min_value: ${gaugeMin}`,
        `                      max_value: ${Math.max(gaugeMin + 1, gaugeMax)}`,
        `                      value: ${gaugeMin}`,
        `                      styles: ${STYLE_IDS.sliderTrack}`,
        '                      indicator:',
        `                        bg_color: ${toLvglHex(p.sky.solid)}`,
        '                        bg_opa: COVER',
        '                        radius: 999'
      );
    }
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
  } else if (tile.type === 'page_nav') {
    const dir = tile.options?.pageNavDirection ?? 'target';
    const dirGlyph = formatLvglGlyph(
      resolveMdiEntry(dir === 'previous' ? 'mdi:chevron-left' : 'mdi:chevron-right').codepoint
    );
    const targetName =
      (tile.options?.targetPageId && multiPageCtx?.pageNameMap.get(tile.options.targetPageId)) ||
      multiPageCtx?.secondPageName ||
      'Next page';
    const navSubText =
      dir === 'next' ? 'Next page' : dir === 'previous' ? 'Previous page' : `Open ${targetName}`;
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
      '                      width: 24',
      '                      height: 20',
      `                      styles: ${STYLE_IDS.indigoPill}`,
      '                      clickable: false',
      '                      scrollable: false',
      ...(!tw.badgeVisibleOnline ? ['                      hidden: true'] : []),
      '                      widgets:',
      '                        - label:',
      `                            id: ${tw.badgeLblId}`,
      '                            align: CENTER',
      `                            text: "${dirGlyph}"`,
      `                            text_font: ${MDI_FONT_TOKENS.xs.id}`,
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
        `                      text: ${quoteYamlString(navSubText)}`,
        `                      text_font: ${INTER_FONT_TOKENS.caption.id}`,
        `                      styles: ${STYLE_IDS.textMuted}`
      );
    }
  } else if (tile.type === 'climate') {
    const minTemp = tile.options?.minTemp ?? 16;
    const maxTemp = tile.options?.maxTemp ?? 30;
    const tempStep = tile.options?.tempStep ?? 0.5;
    const unitText = tile.options?.unit ?? '°C';
    const minTenths = Math.round(minTemp * 10);
    const maxTenths = Math.round(maxTemp * 10);
    const hvacModes = (
      tile.options?.hvacModes && tile.options.hvacModes.length > 0
        ? tile.options.hvacModes
        : ['heat', 'cool', 'auto', 'off']
    ).slice(0, 4);
    const tgtId = entitySub?.climateTargetTempGlobalId;
    const minusGlyph = formatLvglGlyph(resolveMdiEntry('mdi:minus').codepoint);
    const plusGlyph = formatLvglGlyph(resolveMdiEntry('mdi:plus').codepoint);

    const buildTileTempStepActions = (delta: number): string[] => {
      if (!entityId || !tgtId || !tw.valueLblId) {
        return [];
      }
      return [
        '                      on_short_click:',
        '                        - lambda: |-',
        `                            float next = id(${tgtId}) + (${delta.toFixed(1)}f);`,
        `                            if (next < ${minTemp.toFixed(1)}f) next = ${minTemp.toFixed(1)}f;`,
        `                            if (next > ${maxTemp.toFixed(1)}f) next = ${maxTemp.toFixed(1)}f;`,
        `                            id(${tgtId}) = next;`,
        '                        - lvgl.label.update:',
        `                            id: ${tw.valueLblId}`,
        `                            text: !lambda 'char buf[16]; snprintf(buf, sizeof(buf), "%.1f", id(${tgtId})); return std::string(buf) + "°";'`,
        ...(tw.arcId
          ? [
              '                        - lvgl.arc.update:',
              `                            id: ${tw.arcId}`,
              `                            value: !lambda 'return (int) roundf(id(${tgtId}) * 10.0f);'`,
            ]
          : []),
        '                        - homeassistant.action:',
        '                            action: climate.set_temperature',
        '                            data:',
        `                              entity_id: ${quoteYamlString(entityId)}`,
        `                              temperature: !lambda 'char buf[16]; snprintf(buf, sizeof(buf), "%.1f", id(${tgtId})); return std::string(buf);'`,
      ];
    };

    const renderModeButtons = (btnHeight: number): string[] => {
      const modeBtns = tw.modeBtnIds ?? [];
      if (modeBtns.length === 0) {
        return [];
      }
      const modeGap = 4;
      const innerW = rect.width - padAll * 2;
      const modeW = Math.max(30, Math.floor((innerW - modeGap * (modeBtns.length - 1)) / modeBtns.length));
      const out: string[] = [];
      for (let i = 0; i < modeBtns.length; i += 1) {
        const entry = modeBtns[i];
        const meta = getClimateLvglModeMeta(entry.mode);
        const xOffset = i * (modeW + modeGap);
        out.push(
          '                  - button:',
          `                      id: ${entry.btnId}`,
          '                      align: BOTTOM_LEFT',
          `                      x: ${xOffset}`,
          '                      y: 0',
          `                      width: ${modeW}`,
          `                      height: ${btnHeight}`,
          `                      styles: ${STYLE_IDS.subpill}`,
          '                      checked:',
          `                        styles: ${meta.pillStyle}`,
          '                      pressed:',
          `                        styles: ${STYLE_IDS.subpillPressed}`,
          ...(multiPageCtx?.hasMultiplePages ? ['                      gesture_bubble: true'] : []),
          ...(entityId
            ? [
                '                      on_short_click:',
                ...modeBtns
                  .map((other) => [
                    '                        - lvgl.widget.update:',
                    `                            id: ${other.btnId}`,
                    '                            state:',
                    `                              checked: ${other.btnId === entry.btnId ? 'true' : 'false'}`,
                  ])
                  .flat(),
                '                        - homeassistant.action:',
                '                            action: climate.set_hvac_mode',
                '                            data:',
                `                              entity_id: ${quoteYamlString(entityId)}`,
                `                              hvac_mode: "${entry.mode}"`,
              ]
            : []),
          '                      widgets:',
          '                        - label:',
          '                            align: CENTER',
          `                            text: "${meta.label}"`,
          `                            text_font: ${INTER_FONT_TOKENS.caption.id}`
        );
      }
      return out;
    };

    if (isCompact) {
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
        `                            text: "${normalGlyph}"`,
        `                            text_font: ${iconFontId}`,
        '                  - obj:',
        `                      id: ${tw.badgeBoxId}`,
        '                      align: TOP_RIGHT',
        '                      width: 46',
        '                      height: 20',
        `                      styles: ${STYLE_IDS.amberPill}`,
        '                      clickable: false',
        '                      scrollable: false',
        ...(!tw.badgeVisibleOnline ? ['                      hidden: true'] : []),
        '                      widgets:',
        '                        - label:',
        `                            id: ${tw.badgeLblId}`,
        '                            align: CENTER',
        '                            text: "HEAT"',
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
          `                      text: ${quoteYamlString(`21.5${unitText}`)}`,
          `                      text_font: ${INTER_FONT_TOKENS.caption.id}`,
          `                      styles: ${STYLE_IDS.textMuted}`
        );
      }
    } else if (tw.isLarge) {
      const innerW = rect.width - padAll * 2;
      const textColWidth = Math.max(48, innerW - 44 - 50);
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
        `                            text: "${normalGlyph}"`,
        `                            text_font: ${iconFontId}`,
        '                  - label:',
        `                      id: ${tw.titleLblId}`,
        '                      align: TOP_LEFT',
        '                      x: 38',
        '                      y: 1',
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
          '                      x: 38',
          '                      y: 17',
          `                      width: ${textColWidth}`,
          '                      long_mode: DOT',
          `                      text: ${quoteYamlString(`Now 21.5${unitText}`)}`,
          `                      text_font: ${INTER_FONT_TOKENS.caption.id}`,
          `                      styles: ${STYLE_IDS.textMuted}`
        );
      }
      if (tw.badgeBoxId && tw.badgeLblId) {
        lines.push(
          '                  - obj:',
          `                      id: ${tw.badgeBoxId}`,
          '                      align: TOP_RIGHT',
          '                      width: 46',
          '                      height: 20',
          `                      styles: ${STYLE_IDS.amberPill}`,
          '                      clickable: false',
          '                      scrollable: false',
          ...(!tw.badgeVisibleOnline ? ['                      hidden: true'] : []),
          '                      widgets:',
          '                        - label:',
          `                            id: ${tw.badgeLblId}`,
          '                            align: CENTER',
          '                            text: "HEAT"',
          `                            text_font: ${INTER_FONT_TOKENS.caption.id}`
        );
      }
      lines.push(
        '                  - button:',
        `                      id: ${tw.btnTempDownId}`,
        '                      align: LEFT_MID',
        '                      x: 4',
        '                      y: 0',
        '                      width: 28',
        '                      height: 28',
        `                      styles: ${STYLE_IDS.subpill}`,
        '                      pressed:',
        `                        styles: ${STYLE_IDS.subpillPressed}`,
        ...(multiPageCtx?.hasMultiplePages ? ['                      gesture_bubble: true'] : []),
        ...buildTileTempStepActions(-tempStep),
        '                      widgets:',
        '                        - label:',
        '                            align: CENTER',
        `                            text: "${minusGlyph}"`,
        `                            text_font: ${MDI_FONT_TOKENS.xs.id}`,
        '                  - arc:',
        `                      id: ${tw.arcId}`,
        '                      align: CENTER',
        '                      y: 0',
        '                      width: 104',
        '                      height: 104',
        '                      start_angle: 135',
        '                      end_angle: 45',
        '                      rotation: 0',
        `                      min_value: ${minTenths}`,
        `                      max_value: ${maxTenths}`,
        `                      value: ${Math.min(maxTenths, Math.max(minTenths, 215))}`,
        '                      adjustable: true',
        `                      arc_width: ${GEOMETRY_TOKENS.arcTrackWidthPx}`,
        `                      arc_color: ${toLvglHex(p.sliderTrackBg)}`,
        '                      indicator:',
        `                        arc_width: ${GEOMETRY_TOKENS.arcTrackWidthPx}`,
        `                        arc_color: ${toLvglHex(p.amber.solid)}`,
        '                      knob:',
        `                        bg_color: ${toLvglHex(p.sliderKnobBg)}`,
        `                        border_color: ${toLvglHex(p.amber.solid)}`,
        '                        border_width: 2',
        '                        radius: 100',
        ...(entityId && tgtId && tw.valueLblId
          ? [
              '                      on_value:',
              '                        - lambda: |-',
              `                            id(${tgtId}) = x / 10.0f;`,
              '                        - lvgl.label.update:',
              `                            id: ${tw.valueLblId}`,
              '                            text: !lambda \'char buf[16]; snprintf(buf, sizeof(buf), "%.1f", x / 10.0f); return std::string(buf) + "°";\'',
              '                      on_release:',
              '                        - homeassistant.action:',
              '                            action: climate.set_temperature',
              '                            data:',
              `                              entity_id: ${quoteYamlString(entityId)}`,
              `                              temperature: !lambda 'char buf[16]; snprintf(buf, sizeof(buf), "%.1f", id(${tgtId})); return std::string(buf);'`,
            ]
          : []),
        '                  - label:',
        `                      id: ${tw.valueLblId}`,
        '                      align: CENTER',
        '                      y: -4',
        '                      text: "21.5°"',
        `                      text_font: ${INTER_FONT_TOKENS.sensorValue.id}`,
        `                      styles: ${STYLE_IDS.textPrimary}`,
        '                  - label:',
        '                      align: CENTER',
        '                      y: 18',
        '                      text: "Target"',
        `                      text_font: ${INTER_FONT_TOKENS.caption.id}`,
        `                      styles: ${STYLE_IDS.textMuted}`,
        '                  - button:',
        `                      id: ${tw.btnTempUpId}`,
        '                      align: RIGHT_MID',
        '                      x: -4',
        '                      y: 0',
        '                      width: 28',
        '                      height: 28',
        `                      styles: ${STYLE_IDS.subpill}`,
        '                      pressed:',
        `                        styles: ${STYLE_IDS.subpillPressed}`,
        ...(multiPageCtx?.hasMultiplePages ? ['                      gesture_bubble: true'] : []),
        ...buildTileTempStepActions(tempStep),
        '                      widgets:',
        '                        - label:',
        '                            align: CENTER',
        `                            text: "${plusGlyph}"`,
        `                            text_font: ${MDI_FONT_TOKENS.xs.id}`,
        ...renderModeButtons(28)
      );
    } else {
      // 2x1 Wide Climate: Top row info + steppers, bottom row HVAC mode pills
      const textColWidth = Math.max(40, rect.width - padAll * 2 - 36 - 98);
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
        `                            text: "${normalGlyph}"`,
        `                            text_font: ${iconFontId}`,
        '                  - label:',
        `                      id: ${tw.titleLblId}`,
        '                      align: TOP_LEFT',
        '                      x: 34',
        '                      y: 0',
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
          '                      x: 34',
          '                      y: 15',
          `                      width: ${textColWidth}`,
          '                      long_mode: DOT',
          `                      text: ${quoteYamlString(`Now 21.5${unitText}`)}`,
          `                      text_font: ${INTER_FONT_TOKENS.caption.id}`,
          `                      styles: ${STYLE_IDS.textMuted}`
        );
      }
      lines.push(
        '                  - button:',
        `                      id: ${tw.btnTempDownId}`,
        '                      align: TOP_RIGHT',
        '                      x: -70',
        '                      y: 2',
        '                      width: 24',
        '                      height: 24',
        `                      styles: ${STYLE_IDS.subpill}`,
        '                      pressed:',
        `                        styles: ${STYLE_IDS.subpillPressed}`,
        ...(multiPageCtx?.hasMultiplePages ? ['                      gesture_bubble: true'] : []),
        ...buildTileTempStepActions(-tempStep),
        '                      widgets:',
        '                        - label:',
        '                            align: CENTER',
        `                            text: "${minusGlyph}"`,
        `                            text_font: ${MDI_FONT_TOKENS.xs.id}`,
        '                  - label:',
        `                      id: ${tw.valueLblId}`,
        '                      align: TOP_RIGHT',
        '                      x: -28',
        '                      y: 6',
        '                      width: 38',
        '                      text: "21.5°"',
        `                      text_font: ${INTER_FONT_TOKENS.labelWide.id}`,
        `                      styles: ${STYLE_IDS.textPrimary}`,
        '                  - button:',
        `                      id: ${tw.btnTempUpId}`,
        '                      align: TOP_RIGHT',
        '                      x: 0',
        '                      y: 2',
        '                      width: 24',
        '                      height: 24',
        `                      styles: ${STYLE_IDS.subpill}`,
        '                      pressed:',
        `                        styles: ${STYLE_IDS.subpillPressed}`,
        ...(multiPageCtx?.hasMultiplePages ? ['                      gesture_bubble: true'] : []),
        ...buildTileTempStepActions(tempStep),
        '                      widgets:',
        '                        - label:',
        '                            align: CENTER',
        `                            text: "${plusGlyph}"`,
        `                            text_font: ${MDI_FONT_TOKENS.xs.id}`,
        ...renderModeButtons(26)
      );
    }
    void hvacModes;
  } else if (tile.type === 'fan') {
    const supportsSpeed = tile.options?.supportsSpeed ?? true;
    const presetModes = tile.options?.presetModes ?? [];
    const oscGlyph = formatLvglGlyph(resolveMdiEntry('mdi:swap-horizontal').codepoint);
    const oscId = entitySub?.fanOscGlobalId;
    const presetId = entitySub?.fanPresetGlobalId;

    if (isCompact) {
      lines.push(
        '                  - obj:',
        `                      id: ${tw.iconBoxId}`,
        '                      align: TOP_LEFT',
        `                      width: ${iconBoxSize}`,
        `                      height: ${iconBoxSize}`,
        `                      styles: ${STYLE_IDS.subpill}`,
        '                      checked:',
        `                        styles: ${STYLE_IDS.skyPill}`,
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
        `                        styles: ${STYLE_IDS.skyPill}`,
        '                      clickable: false',
        '                      scrollable: false',
        ...(!tw.badgeVisibleOnline ? ['                      hidden: true'] : []),
        '                      widgets:',
        '                        - label:',
        `                            id: ${tw.badgeLblId}`,
        '                            align: CENTER',
        '                            text: "OFF"',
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
          '                      text: "Off"',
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
        '                  - button:',
        `                      id: ${tw.iconBoxId}`,
        '                      align: TOP_LEFT',
        `                      width: ${iconBoxSize}`,
        `                      height: ${iconBoxSize}`,
        `                      styles: ${STYLE_IDS.subpill}`,
        '                      checked:',
        `                        styles: ${STYLE_IDS.skyPill}`,
        '                      scrollable: false',
        ...(entityId
          ? [
              '                      on_short_click:',
              '                        - homeassistant.action:',
              '                            action: fan.toggle',
              '                            data:',
              `                              entity_id: ${quoteYamlString(entityId)}`,
            ]
          : []),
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
        `                      y: ${tw.subLblId ? 1 : 6}`,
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
          '                      x: 34',
          '                      y: 16',
          `                      width: ${textColWidth}`,
          '                      long_mode: DOT',
          '                      text: "Off"',
          `                      text_font: ${INTER_FONT_TOKENS.caption.id}`,
          `                      styles: ${STYLE_IDS.textMuted}`
        );
      }
      if (tw.badgeBoxId && tw.badgeLblId) {
        lines.push(
          '                  - obj:',
          `                      id: ${tw.badgeBoxId}`,
          '                      align: TOP_RIGHT',
          `                      width: ${badgeWidth}`,
          '                      height: 20',
          `                      styles: ${STYLE_IDS.subpill}`,
          '                      checked:',
          `                        styles: ${STYLE_IDS.skyPill}`,
          '                      clickable: false',
          '                      scrollable: false',
          ...(!tw.badgeVisibleOnline ? ['                      hidden: true'] : []),
          '                      widgets:',
          '                        - label:',
          `                            id: ${tw.badgeLblId}`,
          '                            align: CENTER',
          '                            text: "OFF"',
          `                            text_font: ${INTER_FONT_TOKENS.caption.id}`
        );
      }
      if (supportsSpeed && tw.sliderId) {
        const hasBottomRow = Boolean(tw.btnOscId || tw.btnPresetId);
        lines.push(
          '                  - slider:',
          `                      id: ${tw.sliderId}`,
          '                      align: BOTTOM_MID',
          `                      y: ${hasBottomRow ? -34 : 0}`,
          '                      width: 100%',
          `                      height: ${GEOMETRY_TOKENS.sliderTrackHeightDimmerPx}`,
          `                      ext_click_area: ${GEOMETRY_TOKENS.sliderExtClickDimmerPx}`,
          '                      adv_hittest: false',
          '                      min_value: 0',
          '                      max_value: 100',
          '                      value: 66',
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
          ...(entityId
            ? [
                '                      on_release:',
                '                        - homeassistant.action:',
                '                            action: fan.set_percentage',
                '                            data:',
                `                              entity_id: ${quoteYamlString(entityId)}`,
                "                              percentage: !lambda 'return std::to_string((int) roundf(x));'",
              ]
            : [])
        );
      }
      const btnCount = (tw.btnOscId ? 1 : 0) + (tw.btnPresetId ? 1 : 0);
      const innerW = rect.width - padAll * 2;
      const btnW = btnCount === 2 ? Math.floor((innerW - 6) / 2) : innerW;
      if (tw.btnOscId) {
        lines.push(
          '                  - button:',
          `                      id: ${tw.btnOscId}`,
          '                      align: BOTTOM_LEFT',
          '                      x: 0',
          '                      y: 0',
          `                      width: ${btnW}`,
          '                      height: 26',
          `                      styles: ${STYLE_IDS.subpill}`,
          '                      checked:',
          `                        styles: ${STYLE_IDS.skyPill}`,
          '                      pressed:',
          `                        styles: ${STYLE_IDS.subpillPressed}`,
          ...(entityId && oscId
            ? [
                '                      on_short_click:',
                '                        - lambda: |-',
                `                            id(${oscId}) = !id(${oscId});`,
                '                        - lvgl.widget.update:',
                `                            id: ${tw.btnOscId}`,
                '                            state:',
                `                              checked: !lambda 'return id(${oscId});'`,
                '                        - homeassistant.action:',
                '                            action: fan.oscillate',
                '                            data:',
                `                              entity_id: ${quoteYamlString(entityId)}`,
                `                              oscillating: !lambda 'return id(${oscId}) ? "true" : "false";'`,
              ]
            : []),
          '                      widgets:',
          '                        - label:',
          '                            align: CENTER',
          `                            text: "${oscGlyph} Osc"`,
          `                            text_font: ${INTER_FONT_TOKENS.caption.id}`
        );
      }
      if (tw.btnPresetId && tw.btnPresetLblId) {
        const xOffset = tw.btnOscId ? btnW + 6 : 0;
        const firstPreset = presetModes[0] ?? 'Auto';
        lines.push(
          '                  - button:',
          `                      id: ${tw.btnPresetId}`,
          '                      align: BOTTOM_LEFT',
          `                      x: ${xOffset}`,
          '                      y: 0',
          `                      width: ${btnW}`,
          '                      height: 26',
          `                      styles: ${STYLE_IDS.subpill}`,
          '                      pressed:',
          `                        styles: ${STYLE_IDS.subpillPressed}`,
          ...(entityId && presetId && presetModes.length > 0
            ? [
                '                      on_short_click:',
                '                        - lambda: |-',
                `                            static const char* const kModes[] = {${presetModes.map((m) => `"${escapeCppString(m)}"`).join(', ')}};`,
                `                            const int n = ${presetModes.length};`,
                '                            int idx = 0;',
                '                            for (int i = 0; i < n; i++) {',
                `                              if (id(${presetId}) == kModes[i]) { idx = (i + 1) % n; break; }`,
                '                            }',
                `                            id(${presetId}) = kModes[idx];`,
                '                        - lvgl.label.update:',
                `                            id: ${tw.btnPresetLblId}`,
                `                            text: !lambda 'return id(${presetId});'`,
                '                        - homeassistant.action:',
                '                            action: fan.set_preset_mode',
                '                            data:',
                `                              entity_id: ${quoteYamlString(entityId)}`,
                `                              preset_mode: !lambda 'return id(${presetId});'`,
              ]
            : []),
          '                      widgets:',
          '                        - label:',
          `                            id: ${tw.btnPresetLblId}`,
          '                            align: CENTER',
          `                            text: ${quoteYamlString(firstPreset)}`,
          `                            text_font: ${INTER_FONT_TOKENS.caption.id}`
        );
      }
    }
  } else if (tile.type === 'lock') {
    const lockSafety = tile.options?.safetyMode ?? 'hold';
    const initialSub =
      lockSafety === 'pin'
        ? 'Tap for PIN'
        : lockSafety === 'hold'
          ? 'Hold to unlock'
          : 'Tap to unlock';
    lines.push(
      '                  - obj:',
      `                      id: ${tw.iconBoxId}`,
      '                      align: TOP_LEFT',
      `                      width: ${iconBoxSize}`,
      `                      height: ${iconBoxSize}`,
      `                      styles: ${STYLE_IDS.emeraldPill}`,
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
      '                      width: 56',
      '                      height: 20',
      `                      styles: ${STYLE_IDS.emeraldPill}`,
      '                      checked:',
      `                        styles: ${STYLE_IDS.amberPill}`,
      '                      clickable: false',
      '                      scrollable: false',
      ...(!tw.badgeVisibleOnline ? ['                      hidden: true'] : []),
      '                      widgets:',
      '                        - label:',
      `                            id: ${tw.badgeLblId}`,
      '                            align: CENTER',
      '                            text: "LOCKED"',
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
        `                      text: ${quoteYamlString(initialSub)}`,
        `                      text_font: ${INTER_FONT_TOKENS.caption.id}`,
        `                      styles: ${STYLE_IDS.textMuted}`
      );
    }
  } else if (tile.type === 'media') {
    const prevGlyph = formatLvglGlyph(resolveMdiEntry('mdi:skip-previous').codepoint);
    const playGlyph = formatLvglGlyph(resolveMdiEntry('mdi:play').codepoint);
    const nextGlyph = formatLvglGlyph(resolveMdiEntry('mdi:skip-next').codepoint);
    const volGlyph = formatLvglGlyph(resolveMdiEntry('mdi:volume-high').codepoint);
    const muteId = entitySub?.mediaMutedGlobalId;

    if (isCompact) {
      lines.push(
        '                  - obj:',
        `                      id: ${tw.iconBoxId}`,
        '                      align: TOP_LEFT',
        `                      width: ${iconBoxSize}`,
        `                      height: ${iconBoxSize}`,
        `                      styles: ${STYLE_IDS.subpill}`,
        '                      checked:',
        `                        styles: ${STYLE_IDS.indigoPill}`,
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
        '                      width: 46',
        '                      height: 20',
        `                      styles: ${STYLE_IDS.subpill}`,
        '                      checked:',
        `                        styles: ${STYLE_IDS.indigoPill}`,
        '                      clickable: false',
        '                      scrollable: false',
        ...(!tw.badgeVisibleOnline ? ['                      hidden: true'] : []),
        '                      widgets:',
        '                        - label:',
        `                            id: ${tw.badgeLblId}`,
        '                            align: CENTER',
        '                            text: "PAUSE"',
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
          '                      text: "Idle"',
          `                      text_font: ${INTER_FONT_TOKENS.caption.id}`,
          `                      styles: ${STYLE_IDS.textMuted}`
        );
      }
    } else {
      const textColWidth = Math.max(40, rect.width - padAll * 2 - 46 - 42);
      const transportH = tw.isLarge ? 32 : GEOMETRY_TOKENS.coverButtonHeightPx;
      const innerW = rect.width - padAll * 2;
      lines.push(
        '                  - obj:',
        `                      id: ${tw.iconBoxId}`,
        '                      align: TOP_LEFT',
        `                      width: ${iconBoxSize}`,
        `                      height: ${iconBoxSize}`,
        `                      styles: ${STYLE_IDS.subpill}`,
        '                      checked:',
        `                        styles: ${STYLE_IDS.indigoPill}`,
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
          '                      x: 34',
          '                      y: 16',
          `                      width: ${textColWidth}`,
          '                      long_mode: DOT',
          '                      text: "Idle"',
          `                      text_font: ${INTER_FONT_TOKENS.caption.id}`,
          `                      styles: ${STYLE_IDS.textMuted}`
        );
      }
      if (tw.badgeBoxId && tw.badgeLblId) {
        lines.push(
          '                  - obj:',
          `                      id: ${tw.badgeBoxId}`,
          '                      align: TOP_RIGHT',
          '                      width: 46',
          '                      height: 20',
          `                      styles: ${STYLE_IDS.subpill}`,
          '                      checked:',
          `                        styles: ${STYLE_IDS.indigoPill}`,
          '                      clickable: false',
          '                      scrollable: false',
          ...(!tw.badgeVisibleOnline ? ['                      hidden: true'] : []),
          '                      widgets:',
          '                        - label:',
          `                            id: ${tw.badgeLblId}`,
          '                            align: CENTER',
          '                            text: "PAUSE"',
          `                            text_font: ${INTER_FONT_TOKENS.caption.id}`
        );
      }

      if (tw.isLarge && tw.btnMuteId && tw.btnMuteLblId && tw.sliderId && tw.valueLblId) {
        const sliderW = Math.max(60, innerW - 34 - 36);
        lines.push(
          '                  - button:',
          `                      id: ${tw.btnMuteId}`,
          '                      align: LEFT_MID',
          '                      x: 0',
          '                      y: 4',
          '                      width: 28',
          '                      height: 28',
          `                      styles: ${STYLE_IDS.subpill}`,
          '                      checked:',
          `                        styles: ${STYLE_IDS.rosePill}`,
          '                      pressed:',
          `                        styles: ${STYLE_IDS.subpillPressed}`,
          ...(entityId && muteId
            ? [
                '                      on_short_click:',
                '                        - lambda: |-',
                `                            id(${muteId}) = !id(${muteId});`,
                '                        - homeassistant.action:',
                '                            action: media_player.volume_mute',
                '                            data:',
                `                              entity_id: ${quoteYamlString(entityId)}`,
                `                              is_volume_muted: !lambda 'return id(${muteId}) ? "true" : "false";'`,
              ]
            : []),
          '                      widgets:',
          '                        - label:',
          `                            id: ${tw.btnMuteLblId}`,
          '                            align: CENTER',
          `                            text: "${volGlyph}"`,
          `                            text_font: ${MDI_FONT_TOKENS.sm.id}`,
          '                  - slider:',
          `                      id: ${tw.sliderId}`,
          '                      align: LEFT_MID',
          '                      x: 34',
          '                      y: 4',
          `                      width: ${sliderW}`,
          `                      height: ${GEOMETRY_TOKENS.sliderTrackHeightDimmerPx}`,
          `                      ext_click_area: ${GEOMETRY_TOKENS.sliderExtClickDimmerPx}`,
          '                      adv_hittest: false',
          '                      min_value: 0',
          '                      max_value: 100',
          '                      value: 45',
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
          '                      on_value:',
          '                        - lvgl.label.update:',
          `                            id: ${tw.valueLblId}`,
          '                            text: !lambda \'return std::to_string((int) roundf(x)) + "%";\'',
          ...(entityId
            ? [
                '                      on_release:',
                '                        - homeassistant.action:',
                '                            action: media_player.volume_set',
                '                            data:',
                `                              entity_id: ${quoteYamlString(entityId)}`,
                '                              volume_level: !lambda \'char buf[16]; snprintf(buf, sizeof(buf), "%.2f", x / 100.0f); return std::string(buf);\'',
              ]
            : []),
          '                  - label:',
          `                      id: ${tw.valueLblId}`,
          '                      align: RIGHT_MID',
          '                      y: 4',
          '                      text: "45%"',
          `                      text_font: ${INTER_FONT_TOKENS.caption.id}`,
          `                      styles: ${STYLE_IDS.textMuted}`
        );
      }

      const transportBtns = [
        {
          id: tw.btnPrevId!,
          align: 'BOTTOM_LEFT',
          glyph: prevGlyph,
          action: 'media_player.media_previous_track',
          lblId: undefined,
        },
        {
          id: tw.btnPlayId!,
          align: 'BOTTOM_MID',
          glyph: playGlyph,
          action: 'media_player.media_play_pause',
          lblId: tw.btnPlayLblId,
        },
        {
          id: tw.btnNextId!,
          align: 'BOTTOM_RIGHT',
          glyph: nextGlyph,
          action: 'media_player.media_next_track',
          lblId: undefined,
        },
      ];
      for (const tb of transportBtns) {
        lines.push(
          '                  - button:',
          `                      id: ${tb.id}`,
          `                      align: ${tb.align}`,
          '                      width: 31%',
          `                      height: ${transportH}`,
          `                      styles: ${STYLE_IDS.subpill}`,
          '                      pressed:',
          `                        styles: ${STYLE_IDS.subpillPressed}`,
          ...(tb.lblId ? ['                      checked:', `                        styles: ${STYLE_IDS.indigoPill}`] : []),
          ...(entityId
            ? [
                '                      on_short_click:',
                '                        - homeassistant.action:',
                `                            action: ${tb.action}`,
                '                            data:',
                `                              entity_id: ${quoteYamlString(entityId)}`,
              ]
            : []),
          '                      widgets:',
          '                        - label:',
          ...(tb.lblId ? [`                            id: ${tb.lblId}`] : []),
          '                            align: CENTER',
          `                            text: "${tb.glyph}"`,
          `                            text_font: ${MDI_FONT_TOKENS.sm.id}`
        );
      }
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
  wifiRefs: HeaderWifiRef[],
  hasClimateModal = false,
  theme: ThemeMode = 'dark'
): string[] {
  const p = THEME_PALETTES[theme];
  const attributeSubs = subscriptions.filter(
    (sub) => sub.hasDimmer || sub.hasColorTemp || sub.hasPositionedCover || sub.hasClimate || sub.hasFan || sub.hasMedia
  );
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

    if (sub.tracksTimestamps || sub.lightOnGlobalId || sub.climateModeGlobalId || sub.fanOnGlobalId || sub.lockStateGlobalId || sub.mediaPlayingGlobalId) {
      lines.push('      - lambda: |-');
      if (sub.lightOnGlobalId) {
        lines.push(`          id(${sub.lightOnGlobalId}) = (x == "on");`);
      }
      if (sub.climateModeGlobalId) {
        lines.push(`          id(${sub.climateModeGlobalId}) = x;`);
      }
      if (sub.fanOnGlobalId) {
        lines.push(`          id(${sub.fanOnGlobalId}) = (x == "on");`);
      }
      if (sub.lockStateGlobalId) {
        lines.push(`          id(${sub.lockStateGlobalId}) = x;`);
      }
      if (sub.mediaPlayingGlobalId) {
        lines.push(`          id(${sub.mediaPlayingGlobalId}) = (x == "playing");`);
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
        const highlightActive = isBinary && Boolean(tw.tile.options?.highlightActiveAlert);
        lines.push(
          '      - lvgl.widget.update:',
          `          id: ${tw.cardId}`,
          '          state:',
          ...(highlightActive ? ['            checked: !lambda \'return x == "on";\''] : []),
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
        if (!isBinary && (tw.gaugeBarId || tw.arcId)) {
          const gaugeMin = Math.round(tw.tile.options?.gaugeMin ?? 0);
          const gaugeMax = Math.max(gaugeMin + 1, Math.round(tw.tile.options?.gaugeMax ?? 100));
          const clampedLambda = `!lambda 'char *end = nullptr; float v = strtof(x.c_str(), &end); if (end == x.c_str() || !std::isfinite(v)) return ${gaugeMin}; int r = (int) roundf(v); return r < ${gaugeMin} ? ${gaugeMin} : (r > ${gaugeMax} ? ${gaugeMax} : r);'`;
          if (tw.gaugeBarId) {
            lines.push(
              '      - lvgl.bar.update:',
              `          id: ${tw.gaugeBarId}`,
              `          value: ${clampedLambda}`
            );
          }
          if (tw.arcId) {
            lines.push(
              '      - lvgl.arc.update:',
              `          id: ${tw.arcId}`,
              `          value: ${clampedLambda}`
            );
          }
        }
        if (
          !isBinary &&
          (tw.tile.options?.warnThreshold !== undefined ||
            tw.tile.options?.critThreshold !== undefined)
        ) {
          const dir = tw.tile.options?.thresholdDirection ?? 'above';
          const warnT = tw.tile.options?.warnThreshold;
          const critT = tw.tile.options?.critThreshold;
          const op = dir === 'below' ? '<=' : '>=';
          const thresholdLambda = [
            'char *end = nullptr;',
            'float v = strtof(x.c_str(), &end);',
            `if (end == x.c_str() || !std::isfinite(v)) return lv_color_hex(${toLvglHex(p.subPillBg)});`,
            ...(critT !== undefined
              ? [`if (v ${op} ${critT}f) return lv_color_hex(${toLvglHex(p.rose.softBg)});`]
              : []),
            ...(warnT !== undefined
              ? [`if (v ${op} ${warnT}f) return lv_color_hex(${toLvglHex(p.amber.softBg)});`]
              : []),
            `return lv_color_hex(${toLvglHex(p.subPillBg)});`,
          ].join(' ');
          lines.push(
            '      - lvgl.widget.update:',
            `          id: ${tw.iconBoxId}`,
            `          bg_color: !lambda '${thresholdLambda}'`
          );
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
      } else if (tw.tile.type === 'climate') {
        const offlineExpr = 'x == "unavailable" || x == "unknown" || x.empty()';
        lines.push(
          '      - lvgl.widget.update:',
          `          id: ${tw.cardId}`,
          '          state:',
          ...(tw.isCompact ? ['            checked: !lambda \'return x != "off";\''] : []),
          `            disabled: !lambda 'return ${offlineExpr};'`,
          '      - lvgl.label.update:',
          `          id: ${tw.iconLblId}`,
          '          text: !lambda |-',
          `            if (${offlineExpr}) return std::string("${tw.unavailableGlyph}");`,
          `            if (x == "heat") return std::string("${formatLvglGlyph(resolveMdiEntry('mdi:fire').codepoint)}");`,
          `            if (x == "cool") return std::string("${formatLvglGlyph(resolveMdiEntry('mdi:snowflake').codepoint)}");`,
          `            if (x == "auto" || x == "heat_cool") return std::string("${formatLvglGlyph(resolveMdiEntry('mdi:autorenew').codepoint)}");`,
          `            if (x == "dry") return std::string("${formatLvglGlyph(resolveMdiEntry('mdi:water-percent').codepoint)}");`,
          `            if (x == "fan_only") return std::string("${formatLvglGlyph(resolveMdiEntry('mdi:fan').codepoint)}");`,
          `            if (x == "off") return std::string("${formatLvglGlyph(resolveMdiEntry('mdi:power').codepoint)}");`,
          `            return std::string("${tw.normalGlyph}");`
        );
        if (tw.badgeLblId) {
          lines.push(
            '      - lvgl.label.update:',
            `          id: ${tw.badgeLblId}`,
            '          text: !lambda |-',
            `            if (${offlineExpr}) return std::string("N/A");`,
            '            if (x == "heat") return std::string("HEAT");',
            '            if (x == "cool") return std::string("COOL");',
            '            if (x == "auto" || x == "heat_cool") return std::string("AUTO");',
            '            if (x == "dry") return std::string("DRY");',
            '            if (x == "fan_only") return std::string("FAN");',
            '            return std::string("OFF");'
          );
        }
        if (tw.modeBtnIds) {
          for (const mb of tw.modeBtnIds) {
            const matchExpr =
              mb.mode === 'auto'
                ? '(x == "auto" || x == "heat_cool")'
                : `x == "${mb.mode}"`;
            lines.push(
              '      - lvgl.widget.update:',
              `          id: ${mb.btnId}`,
              '          state:',
              `            checked: !lambda 'return ${matchExpr};'`
            );
          }
        }
      } else if (tw.tile.type === 'fan') {
        const offlineExpr = 'x == "unavailable" || x == "unknown" || x.empty()';
        const pctId = sub.fanPctGlobalId;
        const fanOnGlyph = formatLvglGlyph(resolveMdiEntry('mdi:fan').codepoint);
        const fanOffGlyph = formatLvglGlyph(resolveMdiEntry('mdi:fan-off').codepoint);
        lines.push(
          '      - lvgl.widget.update:',
          `          id: ${tw.cardId}`,
          '          state:',
          ...(tw.isCompact ? ['            checked: !lambda \'return x == "on";\''] : []),
          `            disabled: !lambda 'return ${offlineExpr};'`,
          '      - lvgl.widget.update:',
          `          id: ${tw.iconBoxId}`,
          '          state:',
          '            checked: !lambda \'return x == "on";\'',
          '      - lvgl.label.update:',
          `          id: ${tw.iconLblId}`,
          `          text: !lambda 'if (${offlineExpr}) return std::string("${tw.unavailableGlyph}"); return (x == "on") ? std::string("${fanOnGlyph}") : std::string("${fanOffGlyph}");'`
        );
        if (tw.badgeBoxId) {
          lines.push(
            '      - lvgl.widget.update:',
            `          id: ${tw.badgeBoxId}`,
            '          state:',
            '            checked: !lambda \'return x == "on";\''
          );
        }
        if (tw.badgeLblId) {
          const pctExpr = pctId ? `std::to_string(id(${pctId})) + "%"` : 'std::string("ON")';
          lines.push(
            '      - lvgl.label.update:',
            `          id: ${tw.badgeLblId}`,
            `          text: !lambda 'if (${offlineExpr}) return std::string("N/A"); return (x == "on") ? (${pctExpr}) : std::string("OFF");'`
          );
        }
        if (tw.subLblId) {
          lines.push(
            '      - lvgl.label.update:',
            `          id: ${tw.subLblId}`,
            `          text: !lambda 'if (${offlineExpr}) return std::string("Unavailable"); return (x == "on") ? std::string("Running") : std::string("Off");'`
          );
        }
        if (tw.sliderId && pctId) {
          lines.push(
            '      - lvgl.slider.update:',
            `          id: ${tw.sliderId}`,
            `          value: !lambda 'return (x == "on") ? id(${pctId}) : 0;'`
          );
        }
      } else if (tw.tile.type === 'lock') {
        const offlineExpr = 'x == "unavailable" || x == "unknown" || x.empty()';
        const lockSafety = tw.tile.options?.safetyMode ?? 'hold';
        const lockedGlyph = formatLvglGlyph(resolveMdiEntry('mdi:lock').codepoint);
        const unlockedGlyph = formatLvglGlyph(resolveMdiEntry('mdi:lock-open-variant-outline').codepoint);
        lines.push(
          '      - lvgl.widget.update:',
          `          id: ${tw.cardId}`,
          '          state:',
          '            checked: !lambda \'return x == "unlocked";\'',
          `            disabled: !lambda 'return ${offlineExpr};'`,
          '      - lvgl.widget.update:',
          `          id: ${tw.iconBoxId}`,
          '          state:',
          '            checked: !lambda \'return x == "unlocked";\'',
          '      - lvgl.label.update:',
          `          id: ${tw.iconLblId}`,
          `          text: !lambda 'if (${offlineExpr}) return std::string("${tw.unavailableGlyph}"); return (x == "unlocked") ? std::string("${unlockedGlyph}") : std::string("${lockedGlyph}");'`
        );
        if (tw.badgeBoxId) {
          lines.push(
            '      - lvgl.widget.update:',
            `          id: ${tw.badgeBoxId}`,
            '          state:',
            '            checked: !lambda \'return x == "unlocked";\''
          );
        }
        if (tw.badgeLblId) {
          lines.push(
            '      - lvgl.label.update:',
            `          id: ${tw.badgeLblId}`,
            `          text: !lambda 'if (${offlineExpr}) return std::string("N/A"); if (x == "jammed") return std::string("JAMMED"); return (x == "unlocked") ? std::string("OPEN") : std::string("LOCKED");'`
          );
        }
        if (tw.subLblId) {
          const hint =
            lockSafety === 'pin'
              ? 'std::string("Tap for PIN")'
              : lockSafety === 'hold'
                ? '(x == "unlocked") ? std::string("Hold to lock") : std::string("Hold to unlock")'
                : '(x == "unlocked") ? std::string("Tap to lock") : std::string("Tap to unlock")';
          lines.push(
            '      - lvgl.label.update:',
            `          id: ${tw.subLblId}`,
            `          text: !lambda 'if (${offlineExpr}) return std::string("Unavailable"); return ${hint};'`
          );
        }
      } else if (tw.tile.type === 'media') {
        const offlineExpr = 'x == "unavailable" || x == "unknown" || x.empty()';
        const playGlyph = formatLvglGlyph(resolveMdiEntry('mdi:play').codepoint);
        const pauseGlyph = formatLvglGlyph(resolveMdiEntry('mdi:pause').codepoint);
        lines.push(
          '      - lvgl.widget.update:',
          `          id: ${tw.cardId}`,
          '          state:',
          ...(tw.isCompact ? ['            checked: !lambda \'return x == "playing";\''] : []),
          `            disabled: !lambda 'return ${offlineExpr};'`,
          '      - lvgl.widget.update:',
          `          id: ${tw.iconBoxId}`,
          '          state:',
          '            checked: !lambda \'return x == "playing";\'',
          '      - lvgl.label.update:',
          `          id: ${tw.iconLblId}`,
          `          text: !lambda 'return (${offlineExpr}) ? std::string("${tw.unavailableGlyph}") : std::string("${tw.normalGlyph}");'`
        );
        if (tw.badgeBoxId) {
          lines.push(
            '      - lvgl.widget.update:',
            `          id: ${tw.badgeBoxId}`,
            '          state:',
            '            checked: !lambda \'return x == "playing";\''
          );
        }
        if (tw.badgeLblId) {
          lines.push(
            '      - lvgl.label.update:',
            `          id: ${tw.badgeLblId}`,
            `          text: !lambda 'if (${offlineExpr}) return std::string("N/A"); return (x == "playing") ? std::string("PLAY") : std::string("PAUSE");'`
          );
        }
        if (tw.btnPlayId && tw.btnPlayLblId) {
          lines.push(
            '      - lvgl.widget.update:',
            `          id: ${tw.btnPlayId}`,
            '          state:',
            '            checked: !lambda \'return x == "playing";\'',
            '      - lvgl.label.update:',
            `          id: ${tw.btnPlayLblId}`,
            `          text: !lambda 'return (x == "playing") ? std::string("${pauseGlyph}") : std::string("${playGlyph}");'`
          );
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
        } else if (hb.entityDomain === 'fan') {
          const pctExpr = sub.fanPctGlobalId
            ? `std::to_string(id(${sub.fanPctGlobalId})) + "%"`
            : 'std::string("ON")';
          lines.push(
            '      - lvgl.label.update:',
            `          id: ${hb.valLblId}`,
            `          text: !lambda 'if (${offlineExpr}) return std::string("—"); return (x == "on") ? (${pctExpr}) : std::string("OFF");'`
          );
        } else if (hb.entityDomain === 'lock') {
          lines.push(
            '      - lvgl.label.update:',
            `          id: ${hb.valLblId}`,
            `          text: !lambda 'if (${offlineExpr}) return std::string("—"); return (x == "unlocked") ? std::string("Open") : std::string("Locked");'`
          );
        } else if (hb.entityDomain === 'climate' && sub.climateTargetTempGlobalId) {
          const tgtId = sub.climateTargetTempGlobalId;
          lines.push(
            '      - lvgl.label.update:',
            `          id: ${hb.valLblId}`,
            `          text: !lambda 'if (${offlineExpr}) return std::string("—"); char buf[16]; snprintf(buf, sizeof(buf), "%.1f°", id(${tgtId})); return std::string(buf);'`
          );
        } else if (hb.entityDomain === 'media_player') {
          lines.push(
            '      - lvgl.label.update:',
            `          id: ${hb.valLblId}`,
            `          text: !lambda 'if (${offlineExpr}) return std::string("—"); return (x == "playing") ? std::string("Play") : std::string("Pause");'`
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

    if (hasClimateModal && sub.hasClimate && sub.climateModeGlobalId) {
      lines.push(
        '      - if:',
        '          condition:',
        `            lambda: 'return id(active_climate_entity) == "${escapedEntity}";'`,
        '          then:',
        ...CLIMATE_MODAL_MODES.map((m) => [
          '            - lvgl.widget.update:',
          `                id: climate_modal_mode_${m}_btn`,
          '                state:',
          `                  checked: !lambda 'return id(${sub.climateModeGlobalId}) == "${m}";'`,
        ]).flat()
      );
    }

    if (sub.hasFan && sub.fanOscSensorId && sub.fanOscGlobalId) {
      const oscId = sub.fanOscGlobalId;
      lines.push(
        '  - platform: homeassistant',
        `    id: ${sub.fanOscSensorId}`,
        `    entity_id: ${quoteYamlString(sub.entityId)}`,
        '    attribute: oscillating',
        '    internal: true',
        '    on_value:',
        '      - lambda: |-',
        `          id(${oscId}) = (x == "True" || x == "true" || x == "1");`
      );
      for (const tw of sub.bindings) {
        if (tw.tile.type === 'fan' && tw.btnOscId) {
          lines.push(
            '      - lvgl.widget.update:',
            `          id: ${tw.btnOscId}`,
            '          state:',
            `            checked: !lambda 'return id(${oscId});'`
          );
        }
      }
    }

    if (sub.hasFan && sub.fanPresetSensorId && sub.fanPresetGlobalId) {
      const presetId = sub.fanPresetGlobalId;
      lines.push(
        '  - platform: homeassistant',
        `    id: ${sub.fanPresetSensorId}`,
        `    entity_id: ${quoteYamlString(sub.entityId)}`,
        '    attribute: preset_mode',
        '    internal: true',
        '    on_value:',
        '      - lambda: |-',
        `          if (!x.empty() && x != "None" && x != "unavailable" && x != "unknown") id(${presetId}) = x;`
      );
      for (const tw of sub.bindings) {
        if (tw.tile.type === 'fan' && tw.btnPresetLblId) {
          lines.push(
            '      - lvgl.label.update:',
            `          id: ${tw.btnPresetLblId}`,
            `          text: !lambda 'return id(${presetId});'`
          );
        }
      }
    }

    if (sub.hasMedia && sub.mediaTitleSensorId) {
      lines.push(
        '  - platform: homeassistant',
        `    id: ${sub.mediaTitleSensorId}`,
        `    entity_id: ${quoteYamlString(sub.entityId)}`,
        '    attribute: media_title',
        '    internal: true',
        '    on_value:'
      );
      for (const tw of sub.bindings) {
        if (tw.tile.type === 'media' && tw.subLblId) {
          lines.push(
            '      - lvgl.label.update:',
            `          id: ${tw.subLblId}`,
            '          text: !lambda \'return (x.empty() || x == "None" || x == "unknown" || x == "unavailable") ? std::string("Idle") : x;\''
          );
        }
      }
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

      if (sub.hasColorTemp && sub.colorTempSensorId && sub.colorTempGlobalId) {
        const ctId = sub.colorTempGlobalId;
        const escapedEntity = escapeCppString(sub.entityId);
        lines.push(
          '  - platform: homeassistant',
          `    id: ${sub.colorTempSensorId}`,
          `    entity_id: ${quoteYamlString(sub.entityId)}`,
          '    attribute: color_temp_kelvin',
          '    internal: true',
          '    on_value:',
          '      - if:',
          '          condition:',
          "            lambda: 'return std::isfinite(x);'",
          '          then:',
          '            - lambda: |-',
          `                id(${ctId}) = std::max(1500, std::min(10000, (int) roundf(x)));`,
          '            - if:',
          '                condition:',
          `                  lambda: 'return id(active_dimmer_entity) == "${escapedEntity}";'`,
          '                then:',
          '                  - lambda: |-',
          `                      id(active_dimmer_kelvin) = id(${ctId});`,
          '                  - lvgl.slider.update:',
          '                      id: dimmer_modal_ct_slider',
          `                      value: !lambda 'return id(${ctId});'`,
          '                  - lvgl.label.update:',
          '                      id: dimmer_modal_ct_val_lbl',
          `                      text: !lambda 'return std::to_string(id(${ctId})) + "K";'`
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

      if (
        sub.hasClimate &&
        sub.climateCurrTempSensorId &&
        sub.climateCurrTempGlobalId &&
        sub.climateTargetTempSensorId &&
        sub.climateTargetTempGlobalId
      ) {
        const currId = sub.climateCurrTempGlobalId;
        const tgtId = sub.climateTargetTempGlobalId;
        const escapedEntity = escapeCppString(sub.entityId);
        lines.push(
          '  - platform: homeassistant',
          `    id: ${sub.climateCurrTempSensorId}`,
          `    entity_id: ${quoteYamlString(sub.entityId)}`,
          '    attribute: current_temperature',
          '    internal: true',
          '    on_value:',
          '      - if:',
          '          condition:',
          "            lambda: 'return std::isfinite(x);'",
          '          then:',
          '            - lambda: |-',
          `                id(${currId}) = x;`
        );
        for (const tw of sub.bindings) {
          if (tw.tile.type !== 'climate' || tw.isCompact || !tw.subLblId) {
            continue;
          }
          const unitText = tw.tile.options?.unit ?? '°C';
          lines.push(
            '            - lvgl.label.update:',
            `                id: ${tw.subLblId}`,
            `                text: !lambda 'char buf[24]; snprintf(buf, sizeof(buf), "Now %.1f", id(${currId})); return std::string(buf) + "${escapeCppString(unitText)}";'`
          );
        }
        if (hasClimateModal) {
          lines.push(
            '            - if:',
            '                condition:',
            `                  lambda: 'return id(active_climate_entity) == "${escapedEntity}";'`,
            '                then:',
            '                  - lvgl.label.update:',
            '                      id: climate_modal_curr_lbl',
            `                      text: !lambda 'char buf[24]; snprintf(buf, sizeof(buf), "Now %.1f", id(${currId})); return std::string(buf) + id(active_climate_unit);'`
          );
        }

        lines.push(
          '  - platform: homeassistant',
          `    id: ${sub.climateTargetTempSensorId}`,
          `    entity_id: ${quoteYamlString(sub.entityId)}`,
          '    attribute: temperature',
          '    internal: true',
          '    on_value:',
          '      - if:',
          '          condition:',
          "            lambda: 'return std::isfinite(x);'",
          '          then:',
          '            - lambda: |-',
          `                id(${tgtId}) = x;`
        );
        for (const tw of sub.bindings) {
          if (tw.tile.type !== 'climate') {
            continue;
          }
          const unitText = tw.tile.options?.unit ?? '°C';
          if (tw.isCompact && tw.subLblId) {
            lines.push(
              '            - lvgl.label.update:',
              `                id: ${tw.subLblId}`,
              `                text: !lambda 'char buf[16]; snprintf(buf, sizeof(buf), "%.1f", id(${tgtId})); return std::string(buf) + "${escapeCppString(unitText)}";'`
            );
          }
          if (tw.valueLblId) {
            lines.push(
              '            - lvgl.label.update:',
              `                id: ${tw.valueLblId}`,
              `                text: !lambda 'char buf[16]; snprintf(buf, sizeof(buf), "%.1f", id(${tgtId})); return std::string(buf) + "°";'`
            );
          }
          if (tw.arcId) {
            lines.push(
              '            - lvgl.arc.update:',
              `                id: ${tw.arcId}`,
              `                value: !lambda 'return (int) roundf(id(${tgtId}) * 10.0f);'`
            );
          }
        }
        if (hasClimateModal) {
          lines.push(
            '            - if:',
            '                condition:',
            `                  lambda: 'return id(active_climate_entity) == "${escapedEntity}";'`,
            '                then:',
            '                  - lambda: |-',
            `                      id(active_climate_target_tenths) = (int) roundf(id(${tgtId}) * 10.0f);`,
            '                  - lvgl.arc.update:',
            '                      id: climate_modal_arc',
            "                      value: !lambda 'return id(active_climate_target_tenths);'",
            '                  - lvgl.label.update:',
            '                      id: climate_modal_target_lbl',
            '                      text: !lambda \'char buf[16]; snprintf(buf, sizeof(buf), "%.1f", id(active_climate_target_tenths) / 10.0f); return std::string(buf) + "°";\''
          );
        }
      }

      if (sub.hasFan && sub.fanPctSensorId && sub.fanPctGlobalId) {
        const pctId = sub.fanPctGlobalId;
        const onId = sub.fanOnGlobalId;
        lines.push(
          '  - platform: homeassistant',
          `    id: ${sub.fanPctSensorId}`,
          `    entity_id: ${quoteYamlString(sub.entityId)}`,
          '    attribute: percentage',
          '    internal: true',
          '    on_value:',
          '      - if:',
          '          condition:',
          "            lambda: 'return std::isfinite(x);'",
          '          then:',
          '            - lambda: |-',
          `                id(${pctId}) = std::max(0, std::min(100, (int) roundf(x)));`
        );
        for (const tw of sub.bindings) {
          if (tw.tile.type !== 'fan') {
            continue;
          }
          if (tw.badgeLblId) {
            lines.push(
              '            - lvgl.label.update:',
              `                id: ${tw.badgeLblId}`,
              onId
                ? `                text: !lambda 'return id(${onId}) ? (std::to_string(id(${pctId})) + "%") : std::string("OFF");'`
                : `                text: !lambda 'return std::to_string(id(${pctId})) + "%";'`
            );
          }
          if (tw.sliderId) {
            lines.push(
              '            - lvgl.slider.update:',
              `                id: ${tw.sliderId}`,
              onId
                ? `                value: !lambda 'return id(${onId}) ? id(${pctId}) : 0;'`
                : `                value: !lambda 'return id(${pctId});'`
            );
          }
        }
      }

      if (sub.hasMedia && sub.mediaVolSensorId && sub.mediaVolGlobalId) {
        const volId = sub.mediaVolGlobalId;
        lines.push(
          '  - platform: homeassistant',
          `    id: ${sub.mediaVolSensorId}`,
          `    entity_id: ${quoteYamlString(sub.entityId)}`,
          '    attribute: volume_level',
          '    internal: true',
          '    on_value:',
          '      - if:',
          '          condition:',
          "            lambda: 'return std::isfinite(x);'",
          '          then:',
          '            - lambda: |-',
          `                id(${volId}) = std::max(0, std::min(100, (int) roundf(x * 100.0f)));`
        );
        for (const tw of sub.bindings) {
          if (tw.tile.type !== 'media') {
            continue;
          }
          if (tw.sliderId) {
            lines.push(
              '            - lvgl.slider.update:',
              `                id: ${tw.sliderId}`,
              `                value: !lambda 'return id(${volId});'`
            );
          }
          if (tw.valueLblId) {
            lines.push(
              '            - lvgl.label.update:',
              `                id: ${tw.valueLblId}`,
              `                text: !lambda 'return std::to_string(id(${volId})) + "%";'`
            );
          }
        }
      }
    }
  }

  return lines;
}

function buildHeaderWidgetsLines(
  hw: HeaderPageWidgets,
  geometry: CanvasGeometry,
  palette: ThemePalette,
  subscriptionsByEntity: ReadonlyMap<string, EntitySubscription>,
  pageNav?: {
    pageIndex: number;
    pageCount: number;
    headerItemCount: number;
    pageIds: string[];
  }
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
    '              flex_align_track: CENTER',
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
      '                  pad_all: 0',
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
      `                  styles: ${STYLE_IDS.amberPill}`,
      '                  pad_left: 6',
      '                  pad_right: 6',
      '                  pad_top: 0',
      '                  pad_bottom: 0',
      `                  radius: ${GEOMETRY_TOKENS.headerChipRadiusPx}`,
      '                  clickable: false',
      '                  scrollable: false',
      '                  layout:',
      '                    type: FLEX',
      '                    flex_flow: ROW',
      '                    flex_align_main: CENTER',
      '                    flex_align_cross: CENTER',
      '                    flex_align_track: CENTER',
      '                  widgets:',
      '                    - label:',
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
      '                  pad_all: 0',
      '                  clickable: false',
      '                  scrollable: false'
    );
  }

  if (pageNav && pageNav.pageCount > 1) {
    const prevGlyph = formatLvglGlyph(resolveMdiEntry('mdi:chevron-left').codepoint);
    const nextGlyph = formatLvglGlyph(resolveMdiEntry('mdi:chevron-right').codepoint);
    lines.push(
      '              - obj:',
      '                  height: 22',
      '                  width: SIZE_CONTENT',
      '                  bg_opa: TRANSP',
      '                  border_width: 0',
      '                  pad_all: 0',
      '                  scrollable: false',
      '                  clickable: false',
      '                  layout:',
      '                    type: FLEX',
      '                    flex_flow: ROW',
      '                    flex_align_main: CENTER',
      '                    flex_align_cross: CENTER',
      '                    flex_align_track: CENTER',
      '                    pad_column: 4',
      '                  widgets:',
      '                    - button:',
      '                        width: 18',
      '                        height: 18',
      `                        radius: ${GEOMETRY_TOKENS.headerChipRadiusPx}`,
      `                        styles: ${STYLE_IDS.subpill}`,
      '                        pressed:',
      `                          styles: ${STYLE_IDS.subpillPressed}`,
      '                        on_short_click:',
      '                          - lvgl.page.previous:',
      '                              animation: OVER_RIGHT',
      '                              time: 220ms',
      '                        widgets:',
      '                          - label:',
      '                              align: CENTER',
      `                              text: "${prevGlyph}"`,
      `                              text_font: ${MDI_FONT_TOKENS.xs.id}`
    );

    if (pageNav.pageCount <= 4 && pageNav.headerItemCount < 3) {
      for (let idx = 0; idx < pageNav.pageCount; idx += 1) {
        const isCurrent = idx === pageNav.pageIndex;
        const targetPageId = pageNav.pageIds[idx];
        lines.push(
          '                    - button:',
          `                        width: ${isCurrent ? 6 : 4}`,
          `                        height: ${isCurrent ? 6 : 4}`,
          `                        radius: ${GEOMETRY_TOKENS.sliderRadiusPx}`,
          `                        bg_color: ${toLvglHex(isCurrent ? palette.headerText : palette.headerMutedText)}`,
          `                        bg_opa: ${isCurrent ? 'COVER' : '45%'}`,
          '                        border_width: 0',
          '                        outline_width: 0',
          '                        shadow_width: 0',
          '                        pad_all: 0',
          ...(targetPageId
            ? [
                '                        on_short_click:',
                '                          - lvgl.page.show:',
                `                              id: ${targetPageId}`,
                `                              animation: ${idx > pageNav.pageIndex ? 'OVER_LEFT' : 'OVER_RIGHT'}`,
                '                              time: 220ms',
              ]
            : [])
        );
      }
    } else {
      lines.push(
        '                    - label:',
        `                        text: "${pageNav.pageIndex + 1}/${pageNav.pageCount}"`,
        `                        text_font: ${INTER_FONT_TOKENS.caption.id}`,
        `                        text_color: ${toLvglHex(palette.headerMutedText)}`
      );
    }

    lines.push(
      '                    - button:',
      '                        width: 18',
      '                        height: 18',
      `                        radius: ${GEOMETRY_TOKENS.headerChipRadiusPx}`,
      `                        styles: ${STYLE_IDS.subpill}`,
      '                        pressed:',
      `                          styles: ${STYLE_IDS.subpillPressed}`,
      '                        on_short_click:',
      '                          - lvgl.page.next:',
      '                              animation: OVER_LEFT',
      '                              time: 220ms',
      '                        widgets:',
      '                          - label:',
      '                              align: CENTER',
      `                              text: "${nextGlyph}"`,
      `                              text_font: ${MDI_FONT_TOKENS.xs.id}`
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
        `                  styles: ${STYLE_IDS.subpill}`,
        `                  pad_left: ${GEOMETRY_TOKENS.headerChipPadXPx}`,
        `                  pad_right: ${GEOMETRY_TOKENS.headerChipPadXPx}`,
        '                  pad_top: 0',
        '                  pad_bottom: 0',
        `                  radius: ${GEOMETRY_TOKENS.headerChipRadiusPx}`,
        '                  scrollable: false',
        `                  clickable: ${isInteractive ? 'true' : 'false'}`,
        '                  layout:',
        '                    type: FLEX',
        '                    flex_flow: ROW',
        '                    flex_align_main: CENTER',
        '                    flex_align_cross: CENTER',
        '                    flex_align_track: CENTER',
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
        '                  pad_all: 0',
        '                  scrollable: false',
        '                  clickable: false',
        ...(ref.visibility === 'weak' ? ['                  hidden: true'] : []),
        '                  layout:',
        '                    type: FLEX',
        '                    flex_flow: ROW',
        '                    flex_align_main: CENTER',
        '                    flex_align_cross: CENTER',
        '                    flex_align_track: CENTER',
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
          '                  pad_all: 0',
          '                  scrollable: false',
          '                  clickable: false',
          '                  layout:',
          '                    type: FLEX',
          '                    flex_flow: ROW',
          '                    flex_align_main: CENTER',
          '                    flex_align_cross: CENTER',
          '                    flex_align_track: CENTER',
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
        '                  pad_all: 0',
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
    'active_dimmer_kelvin',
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
    'dimmer_modal_ct_group',
    'dimmer_modal_ct_val_lbl',
    'dimmer_modal_ct_slider',
    'dimmer_modal_rgb_group',
    'active_climate_entity',
    'active_climate_target_tenths',
    'active_climate_step_tenths',
    'active_climate_min_tenths',
    'active_climate_max_tenths',
    'active_climate_unit',
    'climate_modal_backdrop',
    'climate_modal_overlay',
    'climate_modal_icon_box',
    'climate_modal_icon_lbl',
    'climate_modal_title_lbl',
    'climate_modal_curr_lbl',
    'climate_modal_close_btn',
    'climate_modal_minus_btn',
    'climate_modal_arc',
    'climate_modal_target_lbl',
    'climate_modal_plus_btn',
    'climate_modal_mode_heat_btn',
    'climate_modal_mode_cool_btn',
    'climate_modal_mode_auto_btn',
    'climate_modal_mode_off_btn',
    'pin_target_entity',
    'pin_target_action',
    'pin_entry_buffer',
    'pin_modal_backdrop',
    'pin_modal_overlay',
    'pin_modal_icon_box',
    'pin_modal_title_lbl',
    'pin_modal_sub_lbl',
    'pin_modal_close_btn',
    'pin_modal_clear_btn',
    'pin_modal_back_btn',
    'pin_modal_dot_0',
    'pin_modal_dot_1',
    'pin_modal_dot_2',
    'pin_modal_dot_3',
    ...Object.values(STYLE_IDS),
    ...Object.values(INTER_FONT_TOKENS).map((t) => t.id),
    ...Object.values(MDI_FONT_TOKENS).map((t) => t.id),
  ];

  const registry = new IdRegistry(reservedIds);
  const pageIds: string[] = project.pages.map((page) =>
    registry.allocate('page', page.id || page.name)
  );
  const pageIdMap = new Map<string, string>();
  const pageNameMap = new Map<string, string>();
  project.pages.forEach((page, index) => {
    pageIdMap.set(page.id, pageIds[index]);
    pageNameMap.set(page.id, page.name);
  });
  const hasMultiplePages = project.pages.length > 1;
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
        hasColorTemp: false,
        hasPositionedCover: false,
        hasClimate: false,
        hasFan: false,
        hasLock: false,
        hasMedia: false,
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

      if (tile.type === 'toggle' || tile.type === 'dimmer' || tile.type === 'action' || tile.type === 'page_nav') {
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
        const isBinary = Boolean(tile.entityId?.trim().startsWith('binary_sensor.'));
        if (!isBinary) {
          if (tile.options?.gaugeType === 'bar') {
            tw.gaugeBarId = registry.allocate('bar', tileTag);
          } else if (tile.options?.gaugeType === 'arc') {
            tw.arcId = registry.allocate('arc', tileTag);
          }
        }
      } else if (tile.type === 'climate') {
        if (isCompact || isLarge) {
          tw.badgeBoxId = registry.allocate('badge_box', tileTag);
          tw.badgeLblId = registry.allocate('badge_lbl', tileTag);
        }
        if (subtitleContent !== 'none') {
          tw.subLblId = registry.allocate('sub_lbl', tileTag);
        }
        if (!isCompact) {
          tw.valueLblId = registry.allocate('val_lbl', tileTag);
          tw.btnTempDownId = registry.allocate('btn_down', tileTag);
          tw.btnTempUpId = registry.allocate('btn_up', tileTag);
          const hvacModes = (
            tile.options?.hvacModes && tile.options.hvacModes.length > 0
              ? tile.options.hvacModes
              : ['heat', 'cool', 'auto', 'off']
          ).slice(0, 4);
          tw.modeBtnIds = hvacModes.map((mode) => ({
            mode,
            btnId: registry.allocate(`btn_${mode}`, tileTag),
          }));
        }
        if (isLarge) {
          tw.arcId = registry.allocate('arc', tileTag);
        }
      } else if (tile.type === 'fan') {
        tw.badgeBoxId = registry.allocate('badge_box', tileTag);
        tw.badgeLblId = registry.allocate('badge_lbl', tileTag);
        if (subtitleContent !== 'none') {
          tw.subLblId = registry.allocate('sub_lbl', tileTag);
        }
        const supportsSpeed = tile.options?.supportsSpeed ?? true;
        if (!isCompact && supportsSpeed) {
          tw.sliderId = registry.allocate('slider', tileTag);
        }
        if (!isCompact && (isLarge || !supportsSpeed)) {
          if (tile.options?.supportsOscillate) {
            tw.btnOscId = registry.allocate('btn_osc', tileTag);
          }
          if ((tile.options?.presetModes?.length ?? 0) > 0) {
            tw.btnPresetId = registry.allocate('btn_preset', tileTag);
            tw.btnPresetLblId = registry.allocate('btn_preset_lbl', tileTag);
          }
        }
      } else if (tile.type === 'lock') {
        tw.badgeBoxId = registry.allocate('badge_box', tileTag);
        tw.badgeLblId = registry.allocate('badge_lbl', tileTag);
        if (subtitleContent !== 'none') {
          tw.subLblId = registry.allocate('sub_lbl', tileTag);
        }
      } else if (tile.type === 'media') {
        tw.badgeBoxId = registry.allocate('badge_box', tileTag);
        tw.badgeLblId = registry.allocate('badge_lbl', tileTag);
        if (subtitleContent !== 'none') {
          tw.subLblId = registry.allocate('sub_lbl', tileTag);
        }
        if (!isCompact) {
          tw.btnPrevId = registry.allocate('btn_prev', tileTag);
          tw.btnPlayId = registry.allocate('btn_play', tileTag);
          tw.btnPlayLblId = registry.allocate('btn_play_lbl', tileTag);
          tw.btnNextId = registry.allocate('btn_next', tileTag);
          if (isLarge) {
            tw.btnMuteId = registry.allocate('btn_mute', tileTag);
            tw.btnMuteLblId = registry.allocate('btn_mute_lbl', tileTag);
            tw.sliderId = registry.allocate('slider', tileTag);
            tw.valueLblId = registry.allocate('val_lbl', tileTag);
          }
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
        if (tile.type === 'dimmer' && tile.options?.supportsColorTemp && !sub.hasColorTemp) {
          sub.hasColorTemp = true;
          sub.colorTempGlobalId = registry.allocate('color_k', entityId);
          sub.colorTempSensorId = registry.allocate('ha_kelvin', entityId);
        }
        if (tile.type === 'cover' && supportsPosition && !sub.hasPositionedCover) {
          sub.hasPositionedCover = true;
          sub.coverPosGlobalId = registry.allocate('cover_pos', entityId);
          sub.coverPosSensorId = registry.allocate('ha_pos', entityId);
        }
        if (tile.type === 'climate' && !sub.hasClimate) {
          sub.hasClimate = true;
          sub.climateCurrTempGlobalId = registry.allocate('clim_curr', entityId);
          sub.climateTargetTempGlobalId = registry.allocate('clim_tgt', entityId);
          sub.climateModeGlobalId = registry.allocate('clim_mode', entityId);
          sub.climateCurrTempSensorId = registry.allocate('ha_curr_t', entityId);
          sub.climateTargetTempSensorId = registry.allocate('ha_tgt_t', entityId);
        }
        if (tile.type === 'fan' && !sub.hasFan) {
          sub.hasFan = true;
          sub.fanOnGlobalId = registry.allocate('fan_on', entityId);
          sub.fanPctGlobalId = registry.allocate('fan_pct', entityId);
          sub.fanOscGlobalId = registry.allocate('fan_osc', entityId);
          sub.fanPresetGlobalId = registry.allocate('fan_preset', entityId);
          sub.fanPctSensorId = registry.allocate('ha_fan_pct', entityId);
          sub.fanOscSensorId = registry.allocate('ha_fan_osc', entityId);
          sub.fanPresetSensorId = registry.allocate('ha_fan_preset', entityId);
        }
        if (tile.type === 'lock' && !sub.hasLock) {
          sub.hasLock = true;
          sub.lockStateGlobalId = registry.allocate('lock_st', entityId);
        }
        if (tile.type === 'media' && !sub.hasMedia) {
          sub.hasMedia = true;
          sub.mediaPlayingGlobalId = registry.allocate('media_play', entityId);
          sub.mediaVolGlobalId = registry.allocate('media_vol', entityId);
          sub.mediaMutedGlobalId = registry.allocate('media_mute', entityId);
          sub.mediaTitleSensorId = registry.allocate('ha_media_t', entityId);
          sub.mediaVolSensorId = registry.allocate('ha_media_v', entityId);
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
  const hasClimateModal = allTileWidgets.some((tw) => tw.tile.type === 'climate' && tw.isCompact);
  const hasDimmerColorTemp = allTileWidgets.some(
    (tw) => tw.tile.type === 'dimmer' && Boolean(tw.tile.options?.supportsColorTemp)
  );
  const hasDimmerRgb = allTileWidgets.some(
    (tw) => tw.tile.type === 'dimmer' && Boolean(tw.tile.options?.supportsRgb)
  );
  const hasPinModal = allTileWidgets.some((tw) => tw.tile.options?.safetyMode === 'pin');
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
    ...(hasPinModal ? ['substitutions:', '  panel_pin: !secret panel_pin', ''] : []),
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
    "    initial_value: 'false'",
    ...(hasDimmerColorTemp
      ? [
          '  - id: active_dimmer_kelvin',
          '    type: int',
          '    restore_value: false',
          "    initial_value: '3200'",
        ]
      : []),
    ...(hasClimateModal
      ? [
          '  - id: active_climate_entity',
          '    type: std::string',
          '    restore_value: false',
          "    initial_value: '\"\"'",
          '  - id: active_climate_target_tenths',
          '    type: int',
          '    restore_value: false',
          "    initial_value: '215'",
          '  - id: active_climate_step_tenths',
          '    type: int',
          '    restore_value: false',
          "    initial_value: '5'",
          '  - id: active_climate_min_tenths',
          '    type: int',
          '    restore_value: false',
          "    initial_value: '160'",
          '  - id: active_climate_max_tenths',
          '    type: int',
          '    restore_value: false',
          "    initial_value: '300'",
          '  - id: active_climate_unit',
          '    type: std::string',
          '    restore_value: false',
          "    initial_value: '\"°C\"'",
        ]
      : []),
    ...(hasPinModal
      ? [
          '  - id: pin_target_entity',
          '    type: std::string',
          '    restore_value: false',
          "    initial_value: '\"\"'",
          '  - id: pin_target_action',
          '    type: std::string',
          '    restore_value: false',
          "    initial_value: '\"\"'",
          '  - id: pin_entry_buffer',
          '    type: std::string',
          '    restore_value: false',
          "    initial_value: '\"\"'",
        ]
      : [])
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
      if (sub.colorTempGlobalId) {
        lines.push(
          `  - id: ${sub.colorTempGlobalId}`,
          '    type: int',
          '    restore_value: false',
          "    initial_value: '3200'"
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
    if (
      sub.hasClimate &&
      sub.climateCurrTempGlobalId &&
      sub.climateTargetTempGlobalId &&
      sub.climateModeGlobalId
    ) {
      lines.push(
        `  - id: ${sub.climateCurrTempGlobalId}`,
        '    type: float',
        '    restore_value: false',
        "    initial_value: '21.5'",
        `  - id: ${sub.climateTargetTempGlobalId}`,
        '    type: float',
        '    restore_value: false',
        "    initial_value: '21.5'",
        `  - id: ${sub.climateModeGlobalId}`,
        '    type: std::string',
        '    restore_value: false',
        "    initial_value: '\"heat\"'"
      );
    }
    if (sub.hasFan && sub.fanOnGlobalId && sub.fanPctGlobalId && sub.fanOscGlobalId && sub.fanPresetGlobalId) {
      lines.push(
        `  - id: ${sub.fanOnGlobalId}`,
        '    type: bool',
        '    restore_value: false',
        "    initial_value: 'false'",
        `  - id: ${sub.fanPctGlobalId}`,
        '    type: int',
        '    restore_value: false',
        "    initial_value: '66'",
        `  - id: ${sub.fanOscGlobalId}`,
        '    type: bool',
        '    restore_value: false',
        "    initial_value: 'false'",
        `  - id: ${sub.fanPresetGlobalId}`,
        '    type: std::string',
        '    restore_value: false',
        "    initial_value: '\"\"'"
      );
    }
    if (sub.hasLock && sub.lockStateGlobalId) {
      lines.push(
        `  - id: ${sub.lockStateGlobalId}`,
        '    type: std::string',
        '    restore_value: false',
        "    initial_value: '\"locked\"'"
      );
    }
    if (sub.hasMedia && sub.mediaPlayingGlobalId && sub.mediaVolGlobalId && sub.mediaMutedGlobalId) {
      lines.push(
        `  - id: ${sub.mediaPlayingGlobalId}`,
        '    type: bool',
        '    restore_value: false',
        "    initial_value: 'false'",
        `  - id: ${sub.mediaVolGlobalId}`,
        '    type: int',
        '    restore_value: false',
        "    initial_value: '45'",
        `  - id: ${sub.mediaMutedGlobalId}`,
        '    type: bool',
        '    restore_value: false',
        "    initial_value: 'false'"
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
    '  buffer_size: 100%',
    ...(hasMultiplePages ? ['  page_wrap: true'] : [])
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

  lines.push(
    ...buildTopLayerDimmerModal(geometry, theme, {
      hasClimateModal,
      hasDimmerColorTemp,
      hasDimmerRgb,
      hasPinModal,
    })
  );

  lines.push('  pages:');

  for (let pIdx = 0; pIdx < project.pages.length; pIdx += 1) {
    const pageId = pageIds[pIdx];
    const widgets = pageTileWidgets[pIdx];

    lines.push(
      `    - id: ${pageId}`,
      `      styles: ${STYLE_IDS.screen}`,
      '      scrollable: false',
      ...(hasMultiplePages
        ? [
            '      on_swipe_left:',
            "        - lambda: 'lv_indev_wait_release(lv_indev_get_act());'",
            '        - lvgl.page.next:',
            '            animation: OVER_LEFT',
            '            time: 220ms',
            '      on_swipe_right:',
            "        - lambda: 'lv_indev_wait_release(lv_indev_get_act());'",
            '        - lvgl.page.previous:',
            '            animation: OVER_RIGHT',
            '            time: 220ms',
          ]
        : []),
      '      widgets:'
    );

    if (project.showHeader && pageHeaderWidgets[pIdx]) {
      lines.push(
        ...buildHeaderWidgetsLines(
          pageHeaderWidgets[pIdx],
          geometry,
          palette,
          subscriptionsByEntity,
          hasMultiplePages
            ? {
                pageIndex: pIdx,
                pageCount: project.pages.length,
                headerItemCount: headerConfig.items.length,
                pageIds,
              }
            : undefined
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
        lines.push(
          ...buildTileWidgetLines(tw, geometry, theme, sub, {
            hasMultiplePages,
            pageIdMap,
            pageNameMap,
            firstLvglPageId: pageIds[0],
            secondPageName: project.pages[1]?.name,
            projectHasDimmerColorTemp: hasDimmerColorTemp,
            projectHasDimmerRgb: hasDimmerRgb,
          })
        );
      }
    }
  }

  lines.push(...buildHomeAssistantSensorsLines(subscriptions, allHeaderWifiRefs, hasClimateModal, theme));

  return lines.join('\n');
}
