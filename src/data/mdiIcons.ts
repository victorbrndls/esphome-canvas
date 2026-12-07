import {
  mdiBellOutline,
  mdiBlinds,
  mdiBlindsOpen,
  mdiBrightness6,
  mdiCeilingLight,
  mdiCircleOutline,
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

export interface MdiIconEntry {
  id: string;
  label: string;
  path: string;
}

export const CURATED_MDI_ICONS: MdiIconEntry[] = [
  { id: 'mdi:lightbulb', label: 'Lightbulb', path: mdiLightbulb },
  { id: 'mdi:lightbulb-outline', label: 'Light Outline', path: mdiLightbulbOutline },
  { id: 'mdi:brightness-6', label: 'Dimmer', path: mdiBrightness6 },
  { id: 'mdi:ceiling-light', label: 'Ceiling Light', path: mdiCeilingLight },
  { id: 'mdi:lamp', label: 'Table Lamp', path: mdiLamp },
  { id: 'mdi:floor-lamp', label: 'Floor Lamp', path: mdiFloorLamp },
  { id: 'mdi:led-strip-variant', label: 'LED Strip', path: mdiLedStripVariant },
  { id: 'mdi:toggle-switch-outline', label: 'Toggle Switch', path: mdiToggleSwitchOutline },
  { id: 'mdi:power-plug-outline', label: 'Smart Plug', path: mdiPowerPlugOutline },
  { id: 'mdi:fan', label: 'Fan', path: mdiFan },
  { id: 'mdi:radiator', label: 'Heater', path: mdiRadiator },
  { id: 'mdi:blinds', label: 'Blinds', path: mdiBlinds },
  { id: 'mdi:blinds-open', label: 'Blinds Open', path: mdiBlindsOpen },
  { id: 'mdi:window-shutter', label: 'Shutter', path: mdiWindowShutter },
  { id: 'mdi:curtains', label: 'Curtains', path: mdiCurtains },
  { id: 'mdi:garage-variant', label: 'Garage', path: mdiGarageVariant },
  { id: 'mdi:thermometer', label: 'Temperature', path: mdiThermometer },
  { id: 'mdi:water-percent', label: 'Humidity', path: mdiWaterPercent },
  { id: 'mdi:flash-outline', label: 'Power', path: mdiFlashOutline },
  { id: 'mdi:motion-sensor', label: 'Motion', path: mdiMotionSensor },
  { id: 'mdi:door-open', label: 'Door', path: mdiDoorOpen },
  { id: 'mdi:palette-outline', label: 'Scene', path: mdiPaletteOutline },
  { id: 'mdi:play-circle-outline', label: 'Play / Run', path: mdiPlayCircleOutline },
  { id: 'mdi:script-text-outline', label: 'Script', path: mdiScriptTextOutline },
  { id: 'mdi:theme-light-dark', label: 'Theme Toggle', path: mdiThemeLightDark },
  { id: 'mdi:weather-night', label: 'Night', path: mdiWeatherNight },
  { id: 'mdi:white-balance-sunny', label: 'Sunny', path: mdiWhiteBalanceSunny },
  { id: 'mdi:sleep', label: 'Sleep', path: mdiSleep },
  { id: 'mdi:television', label: 'TV', path: mdiTelevision },
  { id: 'mdi:speaker', label: 'Speaker', path: mdiSpeaker },
  { id: 'mdi:coffee-maker-outline', label: 'Coffee', path: mdiCoffeeMakerOutline },
  { id: 'mdi:shield-home-outline', label: 'Home Guard', path: mdiShieldHomeOutline },
  { id: 'mdi:bell-outline', label: 'Alert', path: mdiBellOutline },
  { id: 'mdi:circle-outline', label: 'Default', path: mdiCircleOutline },
];

const MDI_PATH_MAP = new Map<string, string>(
  CURATED_MDI_ICONS.map((entry) => [entry.id, entry.path])
);

/**
 * Resolves an `mdi:*` icon string to a curated SVG path.
 * TODO: map full MDI glyph codepoints for LVGL font subsetting during firmware export.
 */
export function resolveMdiPath(iconId: string): string {
  const normalized = iconId.trim().toLowerCase();
  return MDI_PATH_MAP.get(normalized) ?? mdiCircleOutline;
}
