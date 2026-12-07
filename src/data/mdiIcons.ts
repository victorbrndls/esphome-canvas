import {
  mdiAlertCircleOutline,
  mdiBellOutline,
  mdiBlinds,
  mdiBlindsOpen,
  mdiBrightness6,
  mdiCeilingLight,
  mdiCircleOutline,
  mdiClose,
  mdiCoffeeMakerOutline,
  mdiCurtains,
  mdiDoorOpen,
  mdiFan,
  mdiFlashOutline,
  mdiFloorLamp,
  mdiGarageVariant,
  mdiLamp,
  mdiLedStripVariant,
  mdiLightbulb,
  mdiLightbulbOutline,
  mdiMotionSensor,
  mdiPaletteOutline,
  mdiPlayCircleOutline,
  mdiPowerPlugOutline,
  mdiRadiator,
  mdiScriptTextOutline,
  mdiShieldHomeOutline,
  mdiSleep,
  mdiSpeaker,
  mdiTelevision,
  mdiThemeLightDark,
  mdiThermometer,
  mdiToggleSwitchOutline,
  mdiWaterPercent,
  mdiWeatherNight,
  mdiWhiteBalanceSunny,
  mdiWindowShutter,
} from '@mdi/js';
import { TileInstance } from '../types/project';

export interface MdiIconEntry {
  id: string;
  label: string;
  path: string;
  codepoint: number;
}

export const CURATED_MDI_ICONS: MdiIconEntry[] = [
  { id: 'mdi:lightbulb', label: 'Lightbulb', path: mdiLightbulb, codepoint: 0xf0335 },
  { id: 'mdi:lightbulb-outline', label: 'Light Outline', path: mdiLightbulbOutline, codepoint: 0xf0336 },
  { id: 'mdi:brightness-6', label: 'Dimmer', path: mdiBrightness6, codepoint: 0xf00df },
  { id: 'mdi:ceiling-light', label: 'Ceiling Light', path: mdiCeilingLight, codepoint: 0xf0769 },
  { id: 'mdi:lamp', label: 'Table Lamp', path: mdiLamp, codepoint: 0xf06b5 },
  { id: 'mdi:floor-lamp', label: 'Floor Lamp', path: mdiFloorLamp, codepoint: 0xf08dd },
  { id: 'mdi:led-strip-variant', label: 'LED Strip', path: mdiLedStripVariant, codepoint: 0xf1051 },
  { id: 'mdi:toggle-switch-outline', label: 'Toggle Switch', path: mdiToggleSwitchOutline, codepoint: 0xf0a1a },
  { id: 'mdi:power-plug-outline', label: 'Smart Plug', path: mdiPowerPlugOutline, codepoint: 0xf1425 },
  { id: 'mdi:fan', label: 'Fan', path: mdiFan, codepoint: 0xf0210 },
  { id: 'mdi:radiator', label: 'Heater', path: mdiRadiator, codepoint: 0xf0438 },
  { id: 'mdi:blinds', label: 'Blinds', path: mdiBlinds, codepoint: 0xf00ac },
  { id: 'mdi:blinds-open', label: 'Blinds Open', path: mdiBlindsOpen, codepoint: 0xf1011 },
  { id: 'mdi:window-shutter', label: 'Shutter', path: mdiWindowShutter, codepoint: 0xf111c },
  { id: 'mdi:curtains', label: 'Curtains', path: mdiCurtains, codepoint: 0xf1846 },
  { id: 'mdi:garage-variant', label: 'Garage', path: mdiGarageVariant, codepoint: 0xf12d3 },
  { id: 'mdi:thermometer', label: 'Temperature', path: mdiThermometer, codepoint: 0xf050f },
  { id: 'mdi:water-percent', label: 'Humidity', path: mdiWaterPercent, codepoint: 0xf058e },
  { id: 'mdi:flash-outline', label: 'Power', path: mdiFlashOutline, codepoint: 0xf06d5 },
  { id: 'mdi:motion-sensor', label: 'Motion', path: mdiMotionSensor, codepoint: 0xf0d91 },
  { id: 'mdi:door-open', label: 'Door', path: mdiDoorOpen, codepoint: 0xf081c },
  { id: 'mdi:palette-outline', label: 'Scene', path: mdiPaletteOutline, codepoint: 0xf0e0c },
  { id: 'mdi:play-circle-outline', label: 'Play / Run', path: mdiPlayCircleOutline, codepoint: 0xf040d },
  { id: 'mdi:script-text-outline', label: 'Script', path: mdiScriptTextOutline, codepoint: 0xf0bc3 },
  { id: 'mdi:theme-light-dark', label: 'Theme Toggle', path: mdiThemeLightDark, codepoint: 0xf050e },
  { id: 'mdi:weather-night', label: 'Night', path: mdiWeatherNight, codepoint: 0xf0594 },
  { id: 'mdi:white-balance-sunny', label: 'Sunny', path: mdiWhiteBalanceSunny, codepoint: 0xf05a8 },
  { id: 'mdi:sleep', label: 'Sleep', path: mdiSleep, codepoint: 0xf04b2 },
  { id: 'mdi:television', label: 'TV', path: mdiTelevision, codepoint: 0xf0502 },
  { id: 'mdi:speaker', label: 'Speaker', path: mdiSpeaker, codepoint: 0xf04c3 },
  { id: 'mdi:coffee-maker-outline', label: 'Coffee', path: mdiCoffeeMakerOutline, codepoint: 0xf181b },
  { id: 'mdi:shield-home-outline', label: 'Home Guard', path: mdiShieldHomeOutline, codepoint: 0xf0ccb },
  { id: 'mdi:bell-outline', label: 'Alert', path: mdiBellOutline, codepoint: 0xf009c },
  { id: 'mdi:alert-circle-outline', label: 'Unavailable', path: mdiAlertCircleOutline, codepoint: 0xf05d6 },
  { id: 'mdi:close', label: 'Close', path: mdiClose, codepoint: 0xf0156 },
  { id: 'mdi:circle-outline', label: 'Default', path: mdiCircleOutline, codepoint: 0xf0766 },
];

const DEFAULT_MDI_ENTRY = CURATED_MDI_ICONS[CURATED_MDI_ICONS.length - 1];

const MDI_ENTRY_MAP = new Map<string, MdiIconEntry>(
  CURATED_MDI_ICONS.map((entry) => [entry.id, entry])
);

/**
 * Resolves an `mdi:*` icon string to its curated entry (SVG path + Plane 15 codepoint).
 */
export function resolveMdiEntry(iconId: string): MdiIconEntry {
  const normalized = iconId.trim().toLowerCase();
  return MDI_ENTRY_MAP.get(normalized) ?? DEFAULT_MDI_ENTRY;
}

/**
 * Resolves an `mdi:*` icon string to a curated SVG path.
 */
export function resolveMdiPath(iconId: string): string {
  return resolveMdiEntry(iconId).path;
}

/**
 * Resolves an `mdi:*` icon string to its Pictogrammers MDI v7 Plane 15 Unicode codepoint.
 */
export function resolveMdiCodepoint(iconId: string): number {
  return resolveMdiEntry(iconId).codepoint;
}

/**
 * Formats a Unicode codepoint as an ESPHome YAML/LVGL `\U000Fxxxx` glyph escape.
 */
export function formatLvglGlyph(codepoint: number): string {
  return `\\U${codepoint.toString(16).toUpperCase().padStart(8, '0')}`;
}

/**
 * Resolves an `mdi:*` icon string directly to an LVGL `\U000Fxxxx` glyph escape.
 */
export function resolveMdiLvglGlyph(iconId: string): string {
  return formatLvglGlyph(resolveMdiCodepoint(iconId));
}

/**
 * Collects the deduplicated, deterministically sorted MDI entries required for LVGL font subsetting.
 */
export function collectProjectMdiGlyphs(tiles: TileInstance[]): MdiIconEntry[] {
  const byCodepoint = new Map<number, MdiIconEntry>();

  const addEntry = (entry: MdiIconEntry) => {
    if (!byCodepoint.has(entry.codepoint)) {
      byCodepoint.set(entry.codepoint, entry);
    }
  };

  for (const tile of tiles) {
    addEntry(resolveMdiEntry(tile.icon));
    if (tile.type === 'theme_toggle') {
      addEntry(resolveMdiEntry('mdi:weather-night'));
      addEntry(resolveMdiEntry('mdi:white-balance-sunny'));
    }
    if (tile.type === 'dimmer' && tile.colSpan === 1 && tile.rowSpan === 1) {
      addEntry(resolveMdiEntry('mdi:close'));
    }
  }

  if (tiles.some((tile) => tile.type !== 'theme_toggle')) {
    addEntry(resolveMdiEntry('mdi:alert-circle-outline'));
  }

  return Array.from(byCodepoint.values()).sort((a, b) => a.codepoint - b.codepoint);
}
