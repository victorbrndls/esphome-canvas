export const HA_ENTITY_DOMAINS = [
  'light',
  'switch',
  'input_boolean',
  'cover',
  'sensor',
  'binary_sensor',
  'button',
  'automation',
  'scene',
  'script',
] as const;

export type HaEntityDomain = (typeof HA_ENTITY_DOMAINS)[number];

export interface HaCatalogEntity {
  entityId: string;
  domain: HaEntityDomain;
  friendlyName: string;
  icon: string;
  state: string;
  attributes: {
    supportedColorModes?: string[];
    brightnessPercent?: number;
    supportsPosition?: boolean;
    currentPosition?: number;
    unitOfMeasurement?: string;
    deviceClass?: string;
    isDiagnostic?: boolean;
  };
}

export const DOMAIN_DISPLAY_LABELS: Record<HaEntityDomain, string> = {
  light: 'Light',
  switch: 'Switch',
  input_boolean: 'Boolean',
  cover: 'Cover',
  sensor: 'Sensor',
  binary_sensor: 'Binary',
  button: 'Button',
  automation: 'Automation',
  scene: 'Scene',
  script: 'Script',
};

export const MOCK_HA_ENTITIES: HaCatalogEntity[] = [
  {
    entityId: 'light.living_room_ceiling',
    domain: 'light',
    friendlyName: 'Ceiling Light',
    icon: 'mdi:ceiling-light',
    state: 'on',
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
    attributes: {},
  },
  {
    entityId: 'switch.patio_fan',
    domain: 'switch',
    friendlyName: 'Patio Fan',
    icon: 'mdi:fan',
    state: 'on',
    attributes: {},
  },
  {
    entityId: 'input_boolean.guest_mode',
    domain: 'input_boolean',
    friendlyName: 'Guest Mode',
    icon: 'mdi:toggle-switch-outline',
    state: 'off',
    attributes: {},
  },
  {
    entityId: 'input_boolean.night_quiet_hours',
    domain: 'input_boolean',
    friendlyName: 'Quiet Hours',
    icon: 'mdi:sleep',
    state: 'on',
    attributes: {},
  },
  {
    entityId: 'cover.living_room_blinds',
    domain: 'cover',
    friendlyName: 'Window Blinds',
    icon: 'mdi:blinds',
    state: 'open',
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
    attributes: {},
  },
  {
    entityId: 'scene.bright_morning',
    domain: 'scene',
    friendlyName: 'Bright Morning',
    icon: 'mdi:white-balance-sunny',
    state: 'scening',
    attributes: {},
  },
  {
    entityId: 'script.goodnight_routine',
    domain: 'script',
    friendlyName: 'Goodnight Routine',
    icon: 'mdi:script-text-outline',
    state: 'off',
    attributes: {},
  },
  {
    entityId: 'script.close_all_blinds',
    domain: 'script',
    friendlyName: 'Close All Blinds',
    icon: 'mdi:blinds-open',
    state: 'off',
    attributes: {},
  },
  {
    entityId: 'binary_sensor.front_door_contact',
    domain: 'binary_sensor',
    friendlyName: 'Front Door',
    icon: 'mdi:door-open',
    state: 'off',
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
    attributes: {},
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
