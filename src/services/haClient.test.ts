import { describe, expect, it, vi } from 'vitest';
import { resolveEntityTileBlueprint } from '../utils/tileCatalog';
import {
  HA_COVER_SUPPORT_SET_POSITION,
  HA_STATES_JINJA_TEMPLATE,
  buildCorsYamlSnippet,
  buildCurlStatesSnippet,
  fetchHaStates,
  normalizeHaState,
  normalizeHaStatesPayload,
  parseHaStatesSnapshotJson,
} from './haClient';

describe('haClient normalization & REST fetching', () => {
  it('normalizes all 10 supported domains and filters out unsupported domains', () => {
    const payload = [
      {
        entity_id: 'light.churrasqueira_spots',
        state: 'off',
        attributes: {
          friendly_name: 'Churrasqueira Spots',
          supported_color_modes: ['brightness'],
          brightness: null,
        },
      },
      {
        entity_id: 'light.porch_sconce',
        state: 'on',
        attributes: {
          friendly_name: 'Porch Sconce',
          supported_color_modes: ['onoff'],
        },
      },
      {
        entity_id: 'light.desk_strip',
        state: 'on',
        attributes: {
          friendly_name: 'Desk Strip',
          supported_color_modes: ['hs', 'color_temp'],
          brightness: 128,
          icon: 'mdi:led-strip-variant',
        },
      },
      {
        entity_id: 'switch.grill_exhaust',
        state: 'on',
        attributes: {
          friendly_name: 'Grill Exhaust',
          device_class: 'outlet',
        },
      },
      {
        entity_id: 'input_boolean.party_mode',
        state: 'off',
        attributes: {},
      },
      {
        entity_id: 'cover.patio_blinds',
        state: 'open',
        attributes: {
          friendly_name: 'Patio Blinds',
          supported_features: 1 | 2 | HA_COVER_SUPPORT_SET_POSITION | 8, // 15 -> SET_POSITION bit set
          current_position: 42,
        },
      },
      {
        entity_id: 'cover.gate_shutter',
        state: 'closed',
        attributes: {
          friendly_name: 'Gate Shutter',
          supported_features: 1 | 2 | 8, // 11 -> no SET_POSITION bit
          device_class: 'shutter',
        },
      },
      {
        entity_id: 'sensor.outdoor_temp',
        state: '24.6',
        attributes: {
          friendly_name: 'Outdoor Temp',
          unit_of_measurement: '°C',
          device_class: 'temperature',
        },
      },
      {
        entity_id: 'binary_sensor.0xa4c138e4d9b0f214_contact',
        state: 'on',
        attributes: {
          friendly_name: 'Door Sensor (C)',
          device_class: 'door',
        },
      },
      {
        entity_id: 'binary_sensor.0xa4c138fea3fbe8f8_presence',
        state: 'on',
        attributes: {
          friendly_name: 'Motion Sensor MM B Occupancy',
          device_class: 'occupancy',
        },
      },
      {
        entity_id: 'button.zigbee2mqtt_bridge_restart',
        state: 'unknown',
        attributes: {
          friendly_name: 'Zigbee2MQTT Bridge Restart',
          device_class: 'restart',
        },
      },
      {
        entity_id: 'automation.led_victor_s_office',
        state: 'on',
        attributes: {
          friendly_name: "Led Victor's Office",
        },
      },
      {
        entity_id: 'scene.evening_relax',
        state: 'scening',
        attributes: {
          friendly_name: 'Evening Relax',
        },
      },
      {
        entity_id: 'script.shutdown_patio',
        state: 'off',
        attributes: {
          friendly_name: 'Shutdown Patio',
        },
      },
      {
        entity_id: 'climate.living_room_ac',
        state: 'cool',
        attributes: { friendly_name: 'Living Room AC' },
      },
      {
        entity_id: 'person.anna',
        state: 'home',
        attributes: { friendly_name: 'anna' },
      },
      {
        entity_id: 'weather.forecast_home',
        state: 'clear-night',
        attributes: { friendly_name: 'Home' },
      },
      {
        entity_id: 'input_number.energy_price',
        state: '0.68',
        attributes: { friendly_name: 'Energy Price' },
      },
      {
        entity_id: 'number.0xa4c138888ee4f26d_countdown',
        state: '0',
        attributes: { friendly_name: 'Switch A Countdown' },
      },
      {
        entity_id: 'select.zigbee2mqtt_bridge_log_level',
        state: 'debug',
        attributes: { friendly_name: 'Zigbee2MQTT Log Level' },
      },
      {
        entity_id: 'update.mushroom_update',
        state: 'off',
        attributes: { friendly_name: 'Mushroom' },
      },
    ];

    const normalized = normalizeHaStatesPayload(payload);
    expect(normalized).not.toBeNull();
    expect(normalized?.totalRawStates).toBe(21);
    expect(normalized?.entities).toHaveLength(14);

    const byId = new Map(normalized!.entities.map((e) => [e.entityId, e]));
    expect(byId.has('climate.living_room_ac')).toBe(false);
    expect(byId.has('person.anna')).toBe(false);
    expect(byId.has('weather.forecast_home')).toBe(false);
    expect(byId.has('input_number.energy_price')).toBe(false);
    expect(byId.has('number.0xa4c138888ee4f26d_countdown')).toBe(false);
    expect(byId.has('select.zigbee2mqtt_bridge_log_level')).toBe(false);
    expect(byId.has('update.mushroom_update')).toBe(false);

    // Off dimmable light keeps supportedColorModes so it resolves as a dimmer tile
    const offDimmer = byId.get('light.churrasqueira_spots')!;
    expect(offDimmer.attributes.supportedColorModes).toEqual(['brightness']);
    expect(offDimmer.attributes.brightnessPercent).toBeUndefined();
    expect(resolveEntityTileBlueprint(offDimmer).type).toBe('dimmer');

    // On/Off light resolves to toggle
    const onOffLight = byId.get('light.porch_sconce')!;
    expect(resolveEntityTileBlueprint(onOffLight).type).toBe('toggle');

    // Brightness 128/255 rounds to 50% and preserves explicit icon
    const deskStrip = byId.get('light.desk_strip')!;
    expect(deskStrip.attributes.brightnessPercent).toBe(50);
    expect(deskStrip.icon).toBe('mdi:led-strip-variant');

    // Fallback friendlyName for input_boolean without friendly_name
    expect(byId.get('input_boolean.party_mode')!.friendlyName).toBe('Party Mode');

    // Switch outlet icon inference
    expect(byId.get('switch.grill_exhaust')!.icon).toBe('mdi:power-plug-outline');

    // Cover bitmask position detection
    const patioBlinds = byId.get('cover.patio_blinds')!;
    expect(patioBlinds.attributes.supportsPosition).toBe(true);
    expect(patioBlinds.attributes.currentPosition).toBe(42);
    expect(resolveEntityTileBlueprint(patioBlinds).options?.supportsPosition).toBe(true);

    const gateShutter = byId.get('cover.gate_shutter')!;
    expect(gateShutter.attributes.supportsPosition).toBe(false);
    expect(gateShutter.icon).toBe('mdi:window-shutter');

    // Sensor unit normalization
    const tempSensor = byId.get('sensor.outdoor_temp')!;
    expect(tempSensor.attributes.unitOfMeasurement).toBe('°C');
    expect(tempSensor.attributes.deviceClass).toBe('temperature');
    expect(tempSensor.icon).toBe('mdi:thermometer');

    // Newly supported domains
    const doorSensor = byId.get('binary_sensor.0xa4c138e4d9b0f214_contact')!;
    expect(doorSensor.icon).toBe('mdi:door-open');
    expect(doorSensor.attributes.deviceClass).toBe('door');

    const mmPresence = byId.get('binary_sensor.0xa4c138fea3fbe8f8_presence')!;
    expect(mmPresence.icon).toBe('mdi:motion-sensor');

    const restartBtn = byId.get('button.zigbee2mqtt_bridge_restart')!;
    expect(restartBtn.icon).toBe('mdi:restart');

    const officeAuto = byId.get('automation.led_victor_s_office')!;
    expect(officeAuto.icon).toBe('mdi:robot-outline');
  });

  it('classifies battery/Z2M icons accurately, falls back from dots-square/unknown icons, and marks diagnostic entities', () => {
    const payload = [
      {
        entity_id: 'sensor.button_battery',
        state: '56',
        attributes: {
          friendly_name: 'Button (A) Battery',
          device_class: 'battery',
          unit_of_measurement: '%',
        },
      },
      {
        entity_id: 'sensor.iphone_de_anna_battery_level',
        state: 'unavailable',
        attributes: {
          friendly_name: 'iPhone de Anna Battery Level',
          device_class: 'battery',
          unit_of_measurement: '%',
          icon: 'mdi:dots-square',
        },
      },
      {
        entity_id: 'input_boolean.alarm_state',
        state: 'off',
        attributes: {
          friendly_name: 'Alarm State',
          icon: 'mdi:shield-home',
        },
      },
      {
        entity_id: 'input_boolean.alarm_triggered',
        state: 'off',
        attributes: {
          friendly_name: 'Alarm Triggered',
          icon: 'mdi:alarm-light',
        },
      },
      {
        entity_id: 'sensor.cpu_temperature',
        state: '42',
        attributes: {
          friendly_name: 'CPU Temperature',
          unit_of_measurement: '°C',
          icon: 'mdi:temperature-celsius',
        },
      },
      {
        entity_id: 'sensor.cpu_usage',
        state: '1',
        attributes: {
          friendly_name: 'CPU Usage',
          unit_of_measurement: '%',
          icon: 'mdi:cpu-64-bit',
        },
      },
      {
        entity_id: 'sensor.redmi_pad_2_victor_battery_level',
        state: '60',
        attributes: {
          friendly_name: 'Redmi Pad 2 Victor Battery level',
          device_class: 'battery',
          unit_of_measurement: '%',
          icon: 'mdi:battery-60',
        },
      },
      {
        entity_id: 'cover.0xa4c138c8db935421',
        state: 'open',
        attributes: {
          friendly_name: 'Living Room Curtain A',
          supported_features: 15,
          current_position: 0,
        },
      },
      {
        entity_id: 'light.0xa4c1380da6155067',
        state: 'on',
        attributes: {
          friendly_name: 'LED Strip A',
          supported_color_modes: ['color_temp'],
          brightness: 255,
        },
      },
      {
        entity_id: 'light.0xa4c138dbe26650d7',
        state: 'off',
        attributes: {
          friendly_name: 'Kitchen Ceiling Lamp 9w White Hall 2',
          supported_color_modes: ['color_temp'],
        },
      },
      {
        entity_id: 'switch.0xa4c13803ae3d33cb',
        state: 'off',
        attributes: {
          friendly_name: 'Plug (A)',
        },
      },
      // Diagnostic / config / ghost entities
      {
        entity_id: 'button.plug_a_identify',
        state: 'unknown',
        attributes: {
          friendly_name: 'Plug (A) Identify',
          device_class: 'identify',
        },
      },
      {
        entity_id: 'switch.0xa4c13803ae3d33cb_child_lock',
        state: 'off',
        attributes: {
          friendly_name: 'Plug (A) Child lock',
          icon: 'mdi:account-lock',
        },
      },
      {
        entity_id: 'switch.0xa4c138c28d5e960e_backlight_mode',
        state: 'on',
        attributes: {
          friendly_name: 'Wall Switch Backlight mode',
        },
      },
      {
        entity_id: 'switch.0xa4c138e900504465_do_not_disturb',
        state: 'unknown',
        attributes: {
          friendly_name: 'Light Bulb A Do not disturb',
        },
      },
      {
        entity_id: 'switch.0xa4c138fea3fbe8f8_indicator',
        state: 'off',
        attributes: {
          friendly_name: 'Motion Sensor MM B Indicator',
        },
      },
      {
        entity_id: 'switch.zigbee2mqtt_bridge_permit_join',
        state: 'off',
        attributes: {
          friendly_name: 'Zigbee2MQTT Bridge Permit join',
        },
      },
      {
        entity_id: 'binary_sensor.door_sensor_g_tamper',
        state: 'on',
        attributes: {
          friendly_name: 'Door Sensor (G) Tamper',
          device_class: 'tamper',
        },
      },
      {
        entity_id: 'binary_sensor.door_sensor_g_battery_low',
        state: 'off',
        attributes: {
          friendly_name: 'Door Sensor (G) Battery',
          device_class: 'battery',
        },
      },
      {
        entity_id: 'sensor.device_linkquality',
        state: '120',
        attributes: {
          friendly_name: 'Device Linkquality',
        },
      },
      {
        entity_id: 'sensor.0xa4c138fea3fbe8f8_temperature',
        state: 'unavailable',
        attributes: {
          friendly_name: 'Motion Sensor MM B Temperature',
          device_class: 'temperature',
          unit_of_measurement: '°C',
          restored: true,
        },
      },
    ];

    const normalized = normalizeHaStatesPayload(payload)!;
    const byId = new Map(normalized.entities.map((e) => [e.entityId, e]));

    expect(byId.get('sensor.button_battery')!.icon).toBe('mdi:battery');
    expect(byId.get('sensor.iphone_de_anna_battery_level')!.icon).toBe('mdi:battery');
    expect(byId.get('input_boolean.alarm_state')!.icon).toBe('mdi:shield-home');
    expect(byId.get('input_boolean.alarm_triggered')!.icon).toBe('mdi:alarm-light');
    expect(byId.get('sensor.cpu_temperature')!.icon).toBe('mdi:temperature-celsius');
    expect(byId.get('sensor.cpu_usage')!.icon).toBe('mdi:cpu-64-bit');
    expect(byId.get('sensor.redmi_pad_2_victor_battery_level')!.icon).toBe('mdi:battery-60');
    expect(byId.get('cover.0xa4c138c8db935421')!.icon).toBe('mdi:curtains');
    expect(byId.get('light.0xa4c1380da6155067')!.icon).toBe('mdi:led-strip-variant');
    expect(byId.get('light.0xa4c138dbe26650d7')!.icon).toBe('mdi:ceiling-light');
    expect(byId.get('switch.0xa4c13803ae3d33cb')!.icon).toBe('mdi:power-plug-outline');

    // Diagnostic flags
    expect(byId.get('switch.0xa4c13803ae3d33cb')!.attributes.isDiagnostic).toBeUndefined();
    expect(byId.get('button.plug_a_identify')!.attributes.isDiagnostic).toBe(true);
    expect(byId.get('switch.0xa4c13803ae3d33cb_child_lock')!.attributes.isDiagnostic).toBe(true);
    expect(byId.get('switch.0xa4c138c28d5e960e_backlight_mode')!.attributes.isDiagnostic).toBe(true);
    expect(byId.get('switch.0xa4c138e900504465_do_not_disturb')!.attributes.isDiagnostic).toBe(true);
    expect(byId.get('switch.0xa4c138fea3fbe8f8_indicator')!.attributes.isDiagnostic).toBe(true);
    expect(byId.get('switch.zigbee2mqtt_bridge_permit_join')!.attributes.isDiagnostic).toBe(true);
    expect(byId.get('binary_sensor.door_sensor_g_tamper')!.attributes.isDiagnostic).toBe(true);
    expect(byId.get('binary_sensor.door_sensor_g_battery_low')!.attributes.isDiagnostic).toBe(true);
    expect(byId.get('sensor.device_linkquality')!.attributes.isDiagnostic).toBe(true);
    expect(byId.get('sensor.0xa4c138fea3fbe8f8_temperature')!.attributes.isDiagnostic).toBe(true);
  });

  it('handles legacy light supported_features brightness bit when supported_color_modes is absent', () => {
    const legacyLight = normalizeHaState({
      entity_id: 'light.legacy_lamp',
      state: 'on',
      attributes: {
        friendly_name: 'Legacy Lamp',
        supported_features: 1,
        brightness: 255,
      },
    });
    expect(legacyLight?.attributes.supportedColorModes).toEqual(['brightness']);
    expect(legacyLight?.attributes.brightnessPercent).toBe(100);
  });

  it('sends Bearer authorization header to normalized /api/states endpoint', async () => {
    const fetchMock = vi.fn(async () => {
      return new Response(
        JSON.stringify([
          {
            entity_id: 'light.kitchen',
            state: 'on',
            attributes: { friendly_name: 'Kitchen', supported_color_modes: ['onoff'] },
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    const result = await fetchHaStates('http://ha.local:8123/', 'my-secret-token', {
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    expect(result.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('http://ha.local:8123/api/states');
    expect(init.method).toBe('GET');
    expect((init.headers as Record<string, string>).Authorization).toBe(
      'Bearer my-secret-token'
    );
  });

  it('classifies 401/403 auth, CORS/network, mixed-content, and payload errors without leaking tokens', async () => {
    const secretToken = 'never-leak-this-token-xyz';

    const authFetch = vi.fn(async () => new Response('Unauthorized', { status: 401 }));
    const authResult = await fetchHaStates('http://ha.local:8123', secretToken, {
      fetchImpl: authFetch as unknown as typeof fetch,
    });
    expect(authResult.ok).toBe(false);
    if (!authResult.ok) {
      expect(authResult.error.kind).toBe('auth');
      expect(authResult.error.statusCode).toBe(401);
      expect(JSON.stringify(authResult.error)).not.toContain(secretToken);
    }

    const corsFetch = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    const corsResult = await fetchHaStates('http://ha.local:8123', secretToken, {
      fetchImpl: corsFetch as unknown as typeof fetch,
      pageOrigin: 'http://localhost:5173',
      pageProtocol: 'http:',
    });
    expect(corsResult.ok).toBe(false);
    if (!corsResult.ok) {
      expect(corsResult.error.kind).toBe('cors_or_network');
      expect(corsResult.error.corsOriginSnippet).toBe(
        buildCorsYamlSnippet('http://localhost:5173')
      );
      expect(JSON.stringify(corsResult.error)).not.toContain(secretToken);
    }

    const mixedResult = await fetchHaStates('http://ha.local:8123', secretToken, {
      fetchImpl: corsFetch as unknown as typeof fetch,
      pageOrigin: 'https://editor.example.com',
      pageProtocol: 'https:',
    });
    expect(mixedResult.ok).toBe(false);
    if (!mixedResult.ok) {
      expect(mixedResult.error.kind).toBe('mixed_content');
      expect(mixedResult.error.corsOriginSnippet).toContain('https://editor.example.com');
    }

    const badPayloadFetch = vi.fn(
      async () => new Response(JSON.stringify({ message: 'not an array' }), { status: 200 })
    );
    const badPayloadResult = await fetchHaStates('http://ha.local:8123', secretToken, {
      fetchImpl: badPayloadFetch as unknown as typeof fetch,
    });
    expect(badPayloadResult.ok).toBe(false);
    if (!badPayloadResult.ok) {
      expect(badPayloadResult.error.kind).toBe('invalid_payload');
    }
  });

  it('extracts valid last_changed, last_updated, and last_reported ISO timestamps and ignores malformed ones', () => {
    const valid = normalizeHaState({
      entity_id: 'sensor.0xa4c138994cf0f7dd_power',
      state: '42.5',
      last_changed: '2026-12-07T23:07:01.598751+00:00',
      last_updated: '2026-12-07T23:08:01.598751+00:00',
      last_reported: '2026-12-07T23:09:01.598751+00:00',
      attributes: {
        friendly_name: 'Plug Power',
        unit_of_measurement: 'W',
      },
    });
    expect(valid?.lastChanged).toBe('2026-12-07T23:07:01.598751+00:00');
    expect(valid?.lastUpdated).toBe('2026-12-07T23:08:01.598751+00:00');
    expect(valid?.lastReported).toBe('2026-12-07T23:09:01.598751+00:00');

    const malformed = normalizeHaState({
      entity_id: 'light.porch',
      state: 'off',
      last_changed: 'not-a-timestamp',
      last_updated: 12345,
      last_reported: '   ',
      attributes: {},
    });
    expect(malformed?.lastChanged).toBeUndefined();
    expect(malformed?.lastUpdated).toBeUndefined();
    expect(malformed?.lastReported).toBeUndefined();
  });

  it('parses /api/states and Jinja template JSON snapshots, strips code fences, and catches common paste mistakes', () => {
    const rawSnapshot = JSON.stringify([
      {
        entity_id: 'light.churrasqueira_dimmer',
        state: 'on',
        attributes: {
          friendly_name: 'Churrasqueira Dimmer',
          supported_color_modes: ['brightness'],
          brightness: 204,
        },
      },
      {
        entity_id: 'cover.living_blind',
        state: 'open',
        attributes: {
          friendly_name: 'Living Blind',
          supported_features: HA_COVER_SUPPORT_SET_POSITION,
          current_position: 55,
        },
      },
      {
        entity_id: 'weather.home',
        state: 'sunny',
        attributes: { friendly_name: 'Home' },
      },
    ]);

    const directResult = parseHaStatesSnapshotJson(rawSnapshot);
    expect(directResult.ok).toBe(true);
    if (directResult.ok) {
      expect(directResult.totalRawStates).toBe(3);
      expect(directResult.entities).toHaveLength(2);
      expect(directResult.entities[0].friendlyName).toBe('Churrasqueira Dimmer');
      expect(directResult.entities[1].attributes.currentPosition).toBe(55);
    }

    const fencedResult = parseHaStatesSnapshotJson(`\`\`\`json\n${rawSnapshot}\n\`\`\``);
    expect(fencedResult.ok).toBe(true);

    const templateMistake = parseHaStatesSnapshotJson(HA_STATES_JINJA_TEMPLATE);
    expect(templateMistake.ok).toBe(false);
    if (!templateMistake.ok) {
      expect(templateMistake.error).toContain('Developer Tools → Template');
    }

    const emptyResult = parseHaStatesSnapshotJson('   ');
    expect(emptyResult.ok).toBe(false);

    const unsupportedOnly = parseHaStatesSnapshotJson(
      JSON.stringify([{ entity_id: 'weather.home', state: 'sunny', attributes: {} }])
    );
    expect(unsupportedOnly.ok).toBe(false);
    if (!unsupportedOnly.ok) {
      expect(unsupportedOnly.error).toContain('No supported entities');
    }

    expect(buildCurlStatesSnippet('')).toContain('http://homeassistant.local:8123/api/states');
    expect(buildCurlStatesSnippet('https://ha.example.com/')).toContain(
      'https://ha.example.com/api/states'
    );
  });
});
