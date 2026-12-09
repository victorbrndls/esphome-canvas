import {
  mdiAccountLock,
  mdiAlarmLight,
  mdiAlertCircleOutline,
  mdiArrowLeft,
  mdiArrowRight,
  mdiAutorenew,
  mdiBackspaceOutline,
  mdiBattery,
  mdiBattery60,
  mdiBatteryAlertVariantOutline,
  mdiBatteryMinus,
  mdiBellOutline,
  mdiBlinds,
  mdiBlindsOpen,
  mdiBrightness5,
  mdiBrightness6,
  mdiCalendarBlankOutline,
  mdiCash,
  mdiCeilingLight,
  mdiChevronLeft,
  mdiChevronRight,
  mdiCircleOutline,
  mdiClockOutline,
  mdiClose,
  mdiCoffeeMakerOutline,
  mdiCpu64Bit,
  mdiCurrentAc,
  mdiCurtains,
  mdiDatabaseOutline,
  mdiDoorOpen,
  mdiFan,
  mdiFanOff,
  mdiFire,
  mdiFlashOutline,
  mdiFloorLamp,
  mdiGarageVariant,
  mdiGauge,
  mdiGestureTapButton,
  mdiHome,
  mdiHomeOutline,
  mdiLamp,
  mdiLanConnect,
  mdiLanDisconnect,
  mdiLedOn,
  mdiLedStripVariant,
  mdiLightbulb,
  mdiLightbulbOutline,
  mdiLock,
  mdiLockOpenVariantOutline,
  mdiMemory,
  mdiMinus,
  mdiMoleculeCo2,
  mdiMotionSensor,
  mdiMusicNote,
  mdiPaletteOutline,
  mdiPause,
  mdiPlay,
  mdiPlayCircleOutline,
  mdiPlus,
  mdiPower,
  mdiPowerPlugOutline,
  mdiPowerSleep,
  mdiRadiator,
  mdiRestart,
  mdiRobotOutline,
  mdiScriptTextOutline,
  mdiServerNetwork,
  mdiShieldAlertOutline,
  mdiShieldHome,
  mdiShieldHomeOutline,
  mdiSineWave,
  mdiSkipNext,
  mdiSkipPrevious,
  mdiSleep,
  mdiSnowflake,
  mdiSpeaker,
  mdiSwapHorizontal,
  mdiTelevision,
  mdiTemperatureCelsius,
  mdiThermometer,
  mdiThermostat,
  mdiToggleSwitchOutline,
  mdiTuneVariant,
  mdiVibrate,
  mdiViewGridOutline,
  mdiVolumeHigh,
  mdiVolumeOff,
  mdiWaterPercent,
  mdiWeatherNight,
  mdiWhiteBalanceSunny,
  mdiWifi,
  mdiWifiOff,
  mdiWifiStrength1,
  mdiWifiStrength2,
  mdiWifiStrength3,
  mdiWifiStrength4,
  mdiWifiStrengthOff,
  mdiWindowShutter,
  mdiZigbee,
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
  { id: 'mdi:brightness-5', label: 'Illuminance', path: mdiBrightness5, codepoint: 0xf00de },
  { id: 'mdi:ceiling-light', label: 'Ceiling Light', path: mdiCeilingLight, codepoint: 0xf0769 },
  { id: 'mdi:lamp', label: 'Table Lamp', path: mdiLamp, codepoint: 0xf06b5 },
  { id: 'mdi:floor-lamp', label: 'Floor Lamp', path: mdiFloorLamp, codepoint: 0xf08dd },
  { id: 'mdi:led-strip-variant', label: 'LED Strip', path: mdiLedStripVariant, codepoint: 0xf1051 },
  { id: 'mdi:led-on', label: 'LED Indicator', path: mdiLedOn, codepoint: 0xf032c },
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
  { id: 'mdi:temperature-celsius', label: 'Celsius', path: mdiTemperatureCelsius, codepoint: 0xf0504 },
  { id: 'mdi:water-percent', label: 'Humidity', path: mdiWaterPercent, codepoint: 0xf058e },
  { id: 'mdi:flash-outline', label: 'Power', path: mdiFlashOutline, codepoint: 0xf06d5 },
  { id: 'mdi:sine-wave', label: 'Voltage', path: mdiSineWave, codepoint: 0xf095b },
  { id: 'mdi:current-ac', label: 'Current (AC)', path: mdiCurrentAc, codepoint: 0xf1480 },
  { id: 'mdi:cash', label: 'Cost / Monetary', path: mdiCash, codepoint: 0xf0114 },
  { id: 'mdi:database-outline', label: 'Data Size', path: mdiDatabaseOutline, codepoint: 0xf1632 },
  { id: 'mdi:clock-outline', label: 'Clock / Timestamp', path: mdiClockOutline, codepoint: 0xf0150 },
  { id: 'mdi:battery', label: 'Battery', path: mdiBattery, codepoint: 0xf0079 },
  { id: 'mdi:battery-60', label: 'Battery 60%', path: mdiBattery60, codepoint: 0xf007f },
  { id: 'mdi:battery-minus', label: 'Battery Discharging', path: mdiBatteryMinus, codepoint: 0xf008c },
  { id: 'mdi:battery-alert-variant-outline', label: 'Battery Low', path: mdiBatteryAlertVariantOutline, codepoint: 0xf10cd },
  { id: 'mdi:cpu-64-bit', label: 'CPU', path: mdiCpu64Bit, codepoint: 0xf0ee0 },
  { id: 'mdi:memory', label: 'Memory', path: mdiMemory, codepoint: 0xf035b },
  { id: 'mdi:server-network', label: 'Server / Disk', path: mdiServerNetwork, codepoint: 0xf048d },
  { id: 'mdi:zigbee', label: 'Zigbee', path: mdiZigbee, codepoint: 0xf0d41 },
  { id: 'mdi:lan-connect', label: 'Connectivity', path: mdiLanConnect, codepoint: 0xf0318 },
  { id: 'mdi:lan-disconnect', label: 'Disconnected', path: mdiLanDisconnect, codepoint: 0xf0319 },
  { id: 'mdi:wifi', label: 'Wi-Fi', path: mdiWifi, codepoint: 0xf05a9 },
  { id: 'mdi:wifi-off', label: 'Wi-Fi Off', path: mdiWifiOff, codepoint: 0xf05aa },
  { id: 'mdi:wifi-strength-4', label: 'Wi-Fi 4 Bars', path: mdiWifiStrength4, codepoint: 0xf0928 },
  { id: 'mdi:wifi-strength-3', label: 'Wi-Fi 3 Bars', path: mdiWifiStrength3, codepoint: 0xf0925 },
  { id: 'mdi:wifi-strength-2', label: 'Wi-Fi 2 Bars', path: mdiWifiStrength2, codepoint: 0xf0922 },
  { id: 'mdi:wifi-strength-1', label: 'Wi-Fi 1 Bar', path: mdiWifiStrength1, codepoint: 0xf091f },
  { id: 'mdi:wifi-strength-off', label: 'Wi-Fi Disconnected', path: mdiWifiStrengthOff, codepoint: 0xf092d },
  { id: 'mdi:calendar-blank-outline', label: 'Calendar', path: mdiCalendarBlankOutline, codepoint: 0xf0b66 },
  { id: 'mdi:power-sleep', label: 'Sleep', path: mdiPowerSleep, codepoint: 0xf0904 },
  { id: 'mdi:motion-sensor', label: 'Motion', path: mdiMotionSensor, codepoint: 0xf0d91 },
  { id: 'mdi:vibrate', label: 'Vibration', path: mdiVibrate, codepoint: 0xf0566 },
  { id: 'mdi:door-open', label: 'Door', path: mdiDoorOpen, codepoint: 0xf081c },
  { id: 'mdi:home', label: 'Home', path: mdiHome, codepoint: 0xf02dc },
  { id: 'mdi:home-outline', label: 'Home Outline', path: mdiHomeOutline, codepoint: 0xf06a1 },
  { id: 'mdi:account-lock', label: 'Lock / Child Lock', path: mdiAccountLock, codepoint: 0xf115e },
  { id: 'mdi:palette-outline', label: 'Scene', path: mdiPaletteOutline, codepoint: 0xf0e0c },
  { id: 'mdi:play-circle-outline', label: 'Play / Run', path: mdiPlayCircleOutline, codepoint: 0xf040d },
  { id: 'mdi:script-text-outline', label: 'Script', path: mdiScriptTextOutline, codepoint: 0xf0bc3 },
  { id: 'mdi:gesture-tap-button', label: 'Button Press', path: mdiGestureTapButton, codepoint: 0xf12a8 },
  { id: 'mdi:restart', label: 'Restart', path: mdiRestart, codepoint: 0xf0709 },
  { id: 'mdi:robot-outline', label: 'Automation', path: mdiRobotOutline, codepoint: 0xf167a },
  { id: 'mdi:weather-night', label: 'Night', path: mdiWeatherNight, codepoint: 0xf0594 },
  { id: 'mdi:white-balance-sunny', label: 'Sunny', path: mdiWhiteBalanceSunny, codepoint: 0xf05a8 },
  { id: 'mdi:sleep', label: 'Sleep', path: mdiSleep, codepoint: 0xf04b2 },
  { id: 'mdi:television', label: 'TV', path: mdiTelevision, codepoint: 0xf0502 },
  { id: 'mdi:speaker', label: 'Speaker', path: mdiSpeaker, codepoint: 0xf04c3 },
  { id: 'mdi:coffee-maker-outline', label: 'Coffee', path: mdiCoffeeMakerOutline, codepoint: 0xf181b },
  { id: 'mdi:shield-home', label: 'Shield Home', path: mdiShieldHome, codepoint: 0xf068a },
  { id: 'mdi:shield-home-outline', label: 'Home Guard', path: mdiShieldHomeOutline, codepoint: 0xf0ccb },
  { id: 'mdi:shield-alert-outline', label: 'Tamper / Security', path: mdiShieldAlertOutline, codepoint: 0xf0ecd },
  { id: 'mdi:alarm-light', label: 'Alarm Light', path: mdiAlarmLight, codepoint: 0xf078f },
  { id: 'mdi:bell-outline', label: 'Alert', path: mdiBellOutline, codepoint: 0xf009c },
  { id: 'mdi:alert-circle-outline', label: 'Unavailable', path: mdiAlertCircleOutline, codepoint: 0xf05d6 },
  { id: 'mdi:close', label: 'Close', path: mdiClose, codepoint: 0xf0156 },
  { id: 'mdi:chevron-left', label: 'Chevron Left', path: mdiChevronLeft, codepoint: 0xf0141 },
  { id: 'mdi:chevron-right', label: 'Chevron Right', path: mdiChevronRight, codepoint: 0xf0142 },
  { id: 'mdi:arrow-left', label: 'Arrow Left', path: mdiArrowLeft, codepoint: 0xf004d },
  { id: 'mdi:arrow-right', label: 'Arrow Right', path: mdiArrowRight, codepoint: 0xf0054 },
  { id: 'mdi:view-grid-outline', label: 'Page Grid', path: mdiViewGridOutline, codepoint: 0xf11d9 },
  { id: 'mdi:thermostat', label: 'Thermostat', path: mdiThermostat, codepoint: 0xf0393 },
  { id: 'mdi:fire', label: 'Heat', path: mdiFire, codepoint: 0xf0238 },
  { id: 'mdi:snowflake', label: 'Cool', path: mdiSnowflake, codepoint: 0xf0717 },
  { id: 'mdi:autorenew', label: 'Auto Cycle', path: mdiAutorenew, codepoint: 0xf006a },
  { id: 'mdi:power', label: 'Power', path: mdiPower, codepoint: 0xf0425 },
  { id: 'mdi:plus', label: 'Plus', path: mdiPlus, codepoint: 0xf0415 },
  { id: 'mdi:minus', label: 'Minus', path: mdiMinus, codepoint: 0xf0374 },
  { id: 'mdi:tune-variant', label: 'Tune / Controls', path: mdiTuneVariant, codepoint: 0xf1542 },
  { id: 'mdi:fan-off', label: 'Fan Off', path: mdiFanOff, codepoint: 0xf081d },
  { id: 'mdi:swap-horizontal', label: 'Oscillate', path: mdiSwapHorizontal, codepoint: 0xf04e1 },
  { id: 'mdi:lock', label: 'Locked', path: mdiLock, codepoint: 0xf033e },
  { id: 'mdi:lock-open-variant-outline', label: 'Unlocked', path: mdiLockOpenVariantOutline, codepoint: 0xf0fc7 },
  { id: 'mdi:backspace-outline', label: 'Backspace', path: mdiBackspaceOutline, codepoint: 0xf0b5c },
  { id: 'mdi:play', label: 'Play', path: mdiPlay, codepoint: 0xf040a },
  { id: 'mdi:pause', label: 'Pause', path: mdiPause, codepoint: 0xf03e4 },
  { id: 'mdi:skip-previous', label: 'Previous Track', path: mdiSkipPrevious, codepoint: 0xf04ae },
  { id: 'mdi:skip-next', label: 'Next Track', path: mdiSkipNext, codepoint: 0xf04ad },
  { id: 'mdi:volume-high', label: 'Volume', path: mdiVolumeHigh, codepoint: 0xf057e },
  { id: 'mdi:volume-off', label: 'Muted', path: mdiVolumeOff, codepoint: 0xf0581 },
  { id: 'mdi:music-note', label: 'Music', path: mdiMusicNote, codepoint: 0xf0387 },
  { id: 'mdi:molecule-co2', label: 'CO2', path: mdiMoleculeCo2, codepoint: 0xf07e4 },
  { id: 'mdi:gauge', label: 'Gauge', path: mdiGauge, codepoint: 0xf029a },
  { id: 'mdi:circle-outline', label: 'Default', path: mdiCircleOutline, codepoint: 0xf0766 },
];

const DEFAULT_MDI_ENTRY = CURATED_MDI_ICONS[CURATED_MDI_ICONS.length - 1];

const MDI_ENTRY_MAP = new Map<string, MdiIconEntry>(
  CURATED_MDI_ICONS.map((entry) => [entry.id, entry])
);

const MDI_ICON_ALIASES: Record<string, string> = {
  'mdi:palette': 'mdi:palette-outline',
  'mdi:power-plug': 'mdi:power-plug-outline',
  'mdi:toggle-switch': 'mdi:toggle-switch-outline',
  'mdi:flash': 'mdi:flash-outline',
  'mdi:bell': 'mdi:bell-outline',
  'mdi:alert-circle': 'mdi:alert-circle-outline',
  'mdi:alarm-light-outline': 'mdi:alarm-light',
  'mdi:robot': 'mdi:robot-outline',
  'mdi:timer': 'mdi:clock-outline',
  'mdi:timer-outline': 'mdi:clock-outline',
  'mdi:av-timer': 'mdi:clock-outline',
  'mdi:database': 'mdi:database-outline',
  'mdi:battery-outline': 'mdi:battery',
  'mdi:battery-10': 'mdi:battery-alert-variant-outline',
  'mdi:battery-20': 'mdi:battery-alert-variant-outline',
  'mdi:battery-30': 'mdi:battery-60',
  'mdi:battery-40': 'mdi:battery-60',
  'mdi:battery-50': 'mdi:battery-60',
  'mdi:battery-70': 'mdi:battery-60',
  'mdi:battery-80': 'mdi:battery',
  'mdi:battery-90': 'mdi:battery',
  'mdi:battery-100': 'mdi:battery',
  'mdi:battery-low': 'mdi:battery-alert-variant-outline',
  'mdi:battery-alert': 'mdi:battery-alert-variant-outline',
  'mdi:door': 'mdi:door-open',
  'mdi:door-closed': 'mdi:door-open',
  'mdi:curtains-closed': 'mdi:curtains',
  'mdi:window-shutter-open': 'mdi:window-shutter',
  'mdi:script-text': 'mdi:script-text-outline',
  'mdi:play-circle': 'mdi:play-circle-outline',
  'mdi:coffee-maker': 'mdi:coffee-maker-outline',
  'mdi:shield-alert': 'mdi:shield-alert-outline',
  'mdi:calendar': 'mdi:calendar-blank-outline',
  'mdi:calendar-outline': 'mdi:calendar-blank-outline',
  'mdi:human-greeting-proximity': 'mdi:motion-sensor',
  'mdi:lock-open': 'mdi:lock-open-variant-outline',
  'mdi:lock-open-outline': 'mdi:lock-open-variant-outline',
  'mdi:lock-outline': 'mdi:lock',
  'mdi:air-conditioner': 'mdi:snowflake',
  'mdi:heat-wave': 'mdi:fire',
  'mdi:cast': 'mdi:speaker',
  'mdi:cast-audio': 'mdi:speaker',
};

/**
 * Normalizes an `mdi:*` icon ID, resolving known solid/outline/level aliases.
 */
export function normalizeMdiIconId(iconId: string): string {
  const normalized = iconId.trim().toLowerCase();
  return MDI_ICON_ALIASES[normalized] ?? normalized;
}

/**
 * Checks whether an `mdi:*` icon string resolves to a supported curated entry.
 */
export function hasMdiEntry(iconId: string): boolean {
  return MDI_ENTRY_MAP.has(normalizeMdiIconId(iconId));
}

/**
 * Resolves an `mdi:*` icon string to its curated entry (SVG path + Plane 15 codepoint).
 */
export function resolveMdiEntry(iconId: string): MdiIconEntry {
  const normalized = normalizeMdiIconId(iconId);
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
    if (
      tile.type === 'dimmer' &&
      ((tile.colSpan === 1 && tile.rowSpan === 1) ||
        tile.options?.supportsColorTemp ||
        tile.options?.supportsRgb)
    ) {
      addEntry(resolveMdiEntry('mdi:close'));
    }
    if (tile.type === 'climate') {
      addEntry(resolveMdiEntry('mdi:close'));
      addEntry(resolveMdiEntry('mdi:plus'));
      addEntry(resolveMdiEntry('mdi:minus'));
      addEntry(resolveMdiEntry('mdi:fire'));
      addEntry(resolveMdiEntry('mdi:snowflake'));
      addEntry(resolveMdiEntry('mdi:autorenew'));
      addEntry(resolveMdiEntry('mdi:power'));
    }
    if (tile.type === 'fan') {
      addEntry(resolveMdiEntry('mdi:swap-horizontal'));
    }
    if (tile.type === 'lock') {
      addEntry(resolveMdiEntry('mdi:lock'));
      addEntry(resolveMdiEntry('mdi:lock-open-variant-outline'));
    }
    if (tile.options?.safetyMode === 'pin') {
      addEntry(resolveMdiEntry('mdi:lock'));
      addEntry(resolveMdiEntry('mdi:close'));
      addEntry(resolveMdiEntry('mdi:backspace-outline'));
    }
    if (tile.type === 'media') {
      addEntry(resolveMdiEntry('mdi:play'));
      addEntry(resolveMdiEntry('mdi:pause'));
      addEntry(resolveMdiEntry('mdi:skip-previous'));
      addEntry(resolveMdiEntry('mdi:skip-next'));
      addEntry(resolveMdiEntry('mdi:volume-high'));
      addEntry(resolveMdiEntry('mdi:volume-off'));
    }
    if (tile.type === 'page_nav') {
      addEntry(resolveMdiEntry('mdi:chevron-left'));
      addEntry(resolveMdiEntry('mdi:chevron-right'));
    }
  }

  if (tiles.length > 0) {
    addEntry(resolveMdiEntry('mdi:alert-circle-outline'));
  }

  return Array.from(byCodepoint.values()).sort((a, b) => a.codepoint - b.codepoint);
}
