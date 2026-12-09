export const HA_ENTITY_DOMAINS = [
  'light',
  'switch',
  'input_boolean',
  'cover',
  'climate',
  'fan',
  'lock',
  'media_player',
  'sensor',
  'binary_sensor',
  'button',
  'automation',
  'scene',
  'script',
] as const;

export type HaEntityDomain = (typeof HA_ENTITY_DOMAINS)[number];

export interface HaArea {
  areaId: string;
  name: string;
  icon?: string;
}

export interface HaCatalogEntity {
  entityId: string;
  domain: HaEntityDomain;
  friendlyName: string;
  icon: string;
  state: string;
  areaId?: string;
  areaName?: string;
  lastChanged?: string;
  lastUpdated?: string;
  lastReported?: string;
  attributes: {
    supportedColorModes?: string[];
    brightnessPercent?: number;
    colorTempKelvin?: number;
    minKelvin?: number;
    maxKelvin?: number;
    rgbColor?: [number, number, number];
    supportsPosition?: boolean;
    currentPosition?: number;
    unitOfMeasurement?: string;
    deviceClass?: string;
    isDiagnostic?: boolean;
    hvacModes?: string[];
    currentTemperature?: number;
    targetTemperature?: number;
    minTemp?: number;
    maxTemp?: number;
    tempStep?: number;
    hvacAction?: string;
    percentage?: number;
    oscillating?: boolean;
    presetMode?: string;
    presetModes?: string[];
    supportsSpeed?: boolean;
    supportsOscillate?: boolean;
    volumePercent?: number;
    isVolumeMuted?: boolean;
    mediaTitle?: string;
    mediaArtist?: string;
  };
}

export const DOMAIN_DISPLAY_LABELS: Record<HaEntityDomain, string> = {
  light: 'Light',
  switch: 'Switch',
  input_boolean: 'Boolean',
  cover: 'Cover',
  climate: 'Climate',
  fan: 'Fan',
  lock: 'Lock',
  media_player: 'Media',
  sensor: 'Sensor',
  binary_sensor: 'Binary',
  button: 'Button',
  automation: 'Automation',
  scene: 'Scene',
  script: 'Script',
};

export const MOCK_HA_AREAS: HaArea[] = [
  { areaId: 'bedroom', name: 'Bedroom', icon: 'mdi:sleep' },
  { areaId: 'garage', name: 'Garage', icon: 'mdi:garage-variant' },
  { areaId: 'kitchen', name: 'Kitchen', icon: 'mdi:coffee-maker-outline' },
  { areaId: 'living_room', name: 'Living Room', icon: 'mdi:television' },
  { areaId: 'office', name: 'Office', icon: 'mdi:lamp' },
  { areaId: 'patio', name: 'Patio', icon: 'mdi:fan' },
];

const MOCK_BASE_MS = Date.now();
const minsAgo = (minutes: number): string => new Date(MOCK_BASE_MS - minutes * 60_000).toISOString();

export const MOCK_HA_ENTITIES: HaCatalogEntity[] = [
  {
    entityId: 'light.living_room_ceiling',
    domain: 'light',
    friendlyName: 'Ceiling Light',
    icon: 'mdi:ceiling-light',
    state: 'on',
    areaId: 'living_room',
    areaName: 'Living Room',
    lastChanged: minsAgo(18),
    lastUpdated: minsAgo(18),
    lastReported: minsAgo(4),
    attributes: {
      supportedColorModes: ['onoff'],
    },
  },
  {
    entityId: 'light.living_room_lamp',
    domain: 'light',
    friendlyName: 'Floor Lamp',
    icon: 'mdi:floor-lamp',
    state: 'on',
    areaId: 'living_room',
    areaName: 'Living Room',
    lastChanged: minsAgo(42),
    lastUpdated: minsAgo(12),
    lastReported: minsAgo(3),
    attributes: {
      supportedColorModes: ['brightness'],
      brightnessPercent: 75,
    },
  },
  {
    entityId: 'light.kitchen_island',
    domain: 'light',
    friendlyName: 'Kitchen Island',
    icon: 'mdi:brightness-6',
    state: 'on',
    areaId: 'kitchen',
    areaName: 'Kitchen',
    lastChanged: minsAgo(95),
    lastUpdated: minsAgo(25),
    lastReported: minsAgo(5),
    attributes: {
      supportedColorModes: ['color_temp', 'brightness'],
      brightnessPercent: 60,
    },
  },
  {
    entityId: 'switch.espresso_machine',
    domain: 'switch',
    friendlyName: 'Espresso Machine',
    icon: 'mdi:coffee-maker-outline',
    state: 'off',
    areaId: 'kitchen',
    areaName: 'Kitchen',
    lastChanged: minsAgo(180),
    lastUpdated: minsAgo(180),
    lastReported: minsAgo(15),
    attributes: {},
  },
  {
    entityId: 'switch.patio_fan',
    domain: 'switch',
    friendlyName: 'Patio Fan',
    icon: 'mdi:fan',
    state: 'on',
    areaId: 'patio',
    areaName: 'Patio',
    lastChanged: minsAgo(34),
    lastUpdated: minsAgo(34),
    lastReported: minsAgo(6),
    attributes: {},
  },
  {
    entityId: 'input_boolean.guest_mode',
    domain: 'input_boolean',
    friendlyName: 'Guest Mode',
    icon: 'mdi:toggle-switch-outline',
    state: 'off',
    lastChanged: minsAgo(1500),
    lastUpdated: minsAgo(1500),
    lastReported: minsAgo(1500),
    attributes: {},
  },
  {
    entityId: 'input_boolean.night_quiet_hours',
    domain: 'input_boolean',
    friendlyName: 'Quiet Hours',
    icon: 'mdi:sleep',
    state: 'on',
    lastChanged: minsAgo(420),
    lastUpdated: minsAgo(420),
    lastReported: minsAgo(420),
    attributes: {},
  },
  {
    entityId: 'cover.living_room_blinds',
    domain: 'cover',
    friendlyName: 'Window Blinds',
    icon: 'mdi:blinds',
    state: 'open',
    areaId: 'living_room',
    areaName: 'Living Room',
    lastChanged: minsAgo(65),
    lastUpdated: minsAgo(20),
    lastReported: minsAgo(8),
    attributes: {
      supportsPosition: true,
      currentPosition: 65,
    },
  },
  {
    entityId: 'cover.master_curtains',
    domain: 'cover',
    friendlyName: 'Master Curtains',
    icon: 'mdi:curtains',
    state: 'open',
    areaId: 'bedroom',
    areaName: 'Bedroom',
    lastChanged: minsAgo(130),
    lastUpdated: minsAgo(55),
    lastReported: minsAgo(10),
    attributes: {
      supportsPosition: true,
      currentPosition: 40,
    },
  },
  {
    entityId: 'cover.garage_shutter',
    domain: 'cover',
    friendlyName: 'Garage Shutter',
    icon: 'mdi:window-shutter',
    state: 'closed',
    areaId: 'garage',
    areaName: 'Garage',
    lastChanged: minsAgo(310),
    lastUpdated: minsAgo(310),
    lastReported: minsAgo(22),
    attributes: {
      supportsPosition: false,
    },
  },
  {
    entityId: 'sensor.living_room_temperature',
    domain: 'sensor',
    friendlyName: 'Temperature',
    icon: 'mdi:thermometer',
    state: '22.4',
    areaId: 'living_room',
    areaName: 'Living Room',
    lastChanged: minsAgo(9),
    lastUpdated: minsAgo(9),
    lastReported: minsAgo(2),
    attributes: {
      unitOfMeasurement: '°C',
    },
  },
  {
    entityId: 'sensor.living_room_humidity',
    domain: 'sensor',
    friendlyName: 'Humidity',
    icon: 'mdi:water-percent',
    state: '48',
    areaId: 'living_room',
    areaName: 'Living Room',
    lastChanged: minsAgo(27),
    lastUpdated: minsAgo(27),
    lastReported: minsAgo(3),
    attributes: {
      unitOfMeasurement: '%',
    },
  },
  {
    entityId: 'sensor.solar_power',
    domain: 'sensor',
    friendlyName: 'Solar Power',
    icon: 'mdi:flash-outline',
    state: '1420',
    areaId: 'garage',
    areaName: 'Garage',
    lastChanged: minsAgo(5),
    lastUpdated: minsAgo(5),
    lastReported: minsAgo(2),
    attributes: {
      unitOfMeasurement: 'W',
    },
  },
  {
    entityId: 'scene.movie_night',
    domain: 'scene',
    friendlyName: 'Movie Night',
    icon: 'mdi:television',
    state: 'scening',
    areaId: 'living_room',
    areaName: 'Living Room',
    lastChanged: minsAgo(780),
    lastUpdated: minsAgo(780),
    lastReported: minsAgo(780),
    attributes: {},
  },
  {
    entityId: 'scene.bright_morning',
    domain: 'scene',
    friendlyName: 'Bright Morning',
    icon: 'mdi:white-balance-sunny',
    state: 'scening',
    areaId: 'bedroom',
    areaName: 'Bedroom',
    lastChanged: minsAgo(600),
    lastUpdated: minsAgo(600),
    lastReported: minsAgo(600),
    attributes: {},
  },
  {
    entityId: 'script.goodnight_routine',
    domain: 'script',
    friendlyName: 'Goodnight Routine',
    icon: 'mdi:script-text-outline',
    state: 'off',
    areaId: 'bedroom',
    areaName: 'Bedroom',
    lastChanged: minsAgo(720),
    lastUpdated: minsAgo(720),
    lastReported: minsAgo(720),
    attributes: {},
  },
  {
    entityId: 'script.close_all_blinds',
    domain: 'script',
    friendlyName: 'Close All Blinds',
    icon: 'mdi:blinds-open',
    state: 'off',
    lastChanged: minsAgo(540),
    lastUpdated: minsAgo(540),
    lastReported: minsAgo(540),
    attributes: {},
  },
  {
    entityId: 'binary_sensor.front_door_contact',
    domain: 'binary_sensor',
    friendlyName: 'Front Door',
    icon: 'mdi:door-open',
    state: 'off',
    areaId: 'garage',
    areaName: 'Garage',
    lastChanged: minsAgo(52),
    lastUpdated: minsAgo(52),
    lastReported: minsAgo(7),
    attributes: {
      deviceClass: 'door',
    },
  },
  {
    entityId: 'button.restart_zigbee_bridge',
    domain: 'button',
    friendlyName: 'Restart Zigbee Bridge',
    icon: 'mdi:restart',
    state: 'unknown',
    lastChanged: minsAgo(1440),
    lastUpdated: minsAgo(1440),
    lastReported: minsAgo(1440),
    attributes: {
      deviceClass: 'restart',
    },
  },
  {
    entityId: 'automation.office_motion_lights',
    domain: 'automation',
    friendlyName: 'Office Motion Lights',
    icon: 'mdi:robot-outline',
    state: 'on',
    areaId: 'office',
    areaName: 'Office',
    lastChanged: minsAgo(110),
    lastUpdated: minsAgo(15),
    lastReported: minsAgo(15),
    attributes: {},
  },
  {
    entityId: 'climate.living_room_thermostat',
    domain: 'climate',
    friendlyName: 'Thermostat',
    icon: 'mdi:thermostat',
    state: 'heat',
    areaId: 'living_room',
    areaName: 'Living Room',
    lastChanged: minsAgo(25),
    lastUpdated: minsAgo(4),
    lastReported: minsAgo(4),
    attributes: {
      hvacModes: ['heat', 'cool', 'auto', 'off'],
      currentTemperature: 22.4,
      targetTemperature: 21,
      minTemp: 16,
      maxTemp: 30,
      tempStep: 0.5,
      hvacAction: 'heating',
      unitOfMeasurement: '°C',
    },
  },
  {
    entityId: 'light.studio_rgb_strip',
    domain: 'light',
    friendlyName: 'Studio RGB Strip',
    icon: 'mdi:led-strip-variant',
    state: 'on',
    areaId: 'office',
    areaName: 'Office',
    lastChanged: minsAgo(55),
    lastUpdated: minsAgo(14),
    lastReported: minsAgo(2),
    attributes: {
      supportedColorModes: ['color_temp', 'rgb'],
      brightnessPercent: 80,
      colorTempKelvin: 3200,
      minKelvin: 2000,
      maxKelvin: 6500,
      rgbColor: [14, 165, 233],
    },
  },
  {
    entityId: 'fan.bedroom_ceiling_fan',
    domain: 'fan',
    friendlyName: 'Ceiling Fan',
    icon: 'mdi:fan',
    state: 'on',
    areaId: 'bedroom',
    areaName: 'Bedroom',
    lastChanged: minsAgo(75),
    lastUpdated: minsAgo(12),
    lastReported: minsAgo(12),
    attributes: {
      percentage: 66,
      oscillating: true,
      presetMode: 'breeze',
      presetModes: ['low', 'medium', 'high', 'breeze'],
      supportsSpeed: true,
      supportsOscillate: true,
    },
  },
  {
    entityId: 'lock.front_door_deadbolt',
    domain: 'lock',
    friendlyName: 'Front Door Lock',
    icon: 'mdi:lock',
    state: 'locked',
    areaId: 'living_room',
    areaName: 'Living Room',
    lastChanged: minsAgo(140),
    lastUpdated: minsAgo(140),
    lastReported: minsAgo(30),
    attributes: {},
  },
  {
    entityId: 'cover.double_garage_door',
    domain: 'cover',
    friendlyName: 'Double Garage Door',
    icon: 'mdi:garage-variant',
    state: 'closed',
    areaId: 'garage',
    areaName: 'Garage',
    lastChanged: minsAgo(240),
    lastUpdated: minsAgo(240),
    lastReported: minsAgo(45),
    attributes: {
      deviceClass: 'garage',
      supportsPosition: false,
    },
  },
  {
    entityId: 'media_player.living_room_speaker',
    domain: 'media_player',
    friendlyName: 'Living Room Speaker',
    icon: 'mdi:speaker',
    state: 'playing',
    areaId: 'living_room',
    areaName: 'Living Room',
    lastChanged: minsAgo(15),
    lastUpdated: minsAgo(2),
    lastReported: minsAgo(2),
    attributes: {
      volumePercent: 45,
      isVolumeMuted: false,
      mediaTitle: 'Midnight City',
      mediaArtist: 'M83',
    },
  },
  {
    entityId: 'sensor.office_co2',
    domain: 'sensor',
    friendlyName: 'Office CO2',
    icon: 'mdi:molecule-co2',
    state: '1120',
    areaId: 'office',
    areaName: 'Office',
    lastChanged: minsAgo(6),
    lastUpdated: minsAgo(3),
    lastReported: minsAgo(1),
    attributes: {
      unitOfMeasurement: 'ppm',
      deviceClass: 'carbon_dioxide',
    },
  },
  {
    entityId: 'sensor.front_door_battery',
    domain: 'sensor',
    friendlyName: 'Door Sensor Battery',
    icon: 'mdi:battery-alert-variant-outline',
    state: '18',
    areaId: 'living_room',
    areaName: 'Living Room',
    lastChanged: minsAgo(360),
    lastUpdated: minsAgo(60),
    lastReported: minsAgo(60),
    attributes: {
      unitOfMeasurement: '%',
      deviceClass: 'battery',
    },
  },
];

const MOCK_ENTITY_MAP = new Map<string, HaCatalogEntity>(
  MOCK_HA_ENTITIES.map((entity) => [entity.entityId, entity])
);

export function findMockEntity(entityId?: string): HaCatalogEntity | undefined {
  if (!entityId) {
    return undefined;
  }
  return MOCK_ENTITY_MAP.get(entityId.trim());
}
