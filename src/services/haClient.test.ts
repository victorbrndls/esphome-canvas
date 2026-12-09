import { afterEach, describe, expect, it, vi } from 'vitest';
import { resolveEntityTileBlueprint } from '../utils/tileCatalog';
import {
  HA_COVER_SUPPORT_SET_POSITION,
  HA_STATES_JINJA_TEMPLATE,
  HaWebSocketLike,
  buildHaRegistryLookup,
  buildCurlStatesSnippet,
  connectHaWebSocketSession,
  normalizeHaState,
  normalizeHaStatesPayload,
  parseHaStatesSnapshotJson,
} from './haClient';

class MockHaWebSocket implements HaWebSocketLike {
  readonly url: string;
  readyState = 0; // CONNECTING
  sentMessages: Array<Record<string, unknown>> = [];
  onopen: ((event: unknown) => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  onclose: ((event: { code?: number; reason?: string }) => void) | null = null;
  private listeners = new Map<string, Set<(event: any) => void>>();

  constructor(url: string) {
    this.url = url;
  }

  addEventListener(type: string, listener: (event: any) => void): void {
    const set = this.listeners.get(type) ?? new Set();
    set.add(listener);
    this.listeners.set(type, set);
  }

  removeEventListener(type: string, listener: (event: any) => void): void {
    this.listeners.get(type)?.delete(listener);
  }

  private emit(type: string, event: any) {
    if (type === 'open') this.onopen?.(event);
    if (type === 'message') this.onmessage?.(event);
    if (type === 'error') this.onerror?.(event);
    if (type === 'close') this.onclose?.(event);
    for (const listener of this.listeners.get(type) ?? []) {
      listener(event);
    }
  }

  send(data: string): void {
    this.sentMessages.push(JSON.parse(data) as Record<string, unknown>);
  }

  close(code = 1000, reason = ''): void {
    this.readyState = 3;
    this.emit('close', { code, reason });
  }

  serverOpen(): void {
    this.readyState = 1;
    this.emit('open', {});
  }

  serverSend(payload: unknown): void {
    this.emit('message', { data: JSON.stringify(payload) });
  }

  serverError(): void {
    this.emit('error', {});
  }

  serverDrop(code = 1006, reason = 'Abnormal closure'): void {
    this.readyState = 3;
    this.emit('close', { code, reason });
  }
}

async function flushMicrotasks(ticks = 6): Promise<void> {
  for (let i = 0; i < ticks; i += 1) {
    await Promise.resolve();
  }
}

describe('haClient normalization & WebSocket streaming', () => {
  afterEach(() => {
    vi.useRealTimers();
  });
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

  it('connects over /api/websocket, resolves areas from entity/device registries, and never sends call_service', async () => {
    const sockets: MockHaWebSocket[] = [];
    const connectPromise = connectHaWebSocketSession(
      'http://ha.local:8123/',
      'my-secret-token',
      {
        webSocketFactory: (url) => {
          const ws = new MockHaWebSocket(url);
          sockets.push(ws);
          return ws;
        },
        streamBatchMs: 0,
      }
    );

    expect(sockets).toHaveLength(1);
    const ws = sockets[0];
    expect(ws.url).toBe('ws://ha.local:8123/api/websocket');

    ws.serverOpen();
    ws.serverSend({ type: 'auth_required', ha_version: '2026.1.0' });
    expect(ws.sentMessages).toEqual([{ type: 'auth', access_token: 'my-secret-token' }]);

    ws.serverSend({ type: 'auth_ok' });
    await flushMicrotasks();

    const commands = ws.sentMessages.slice(1);
    const byType = new Map(commands.map((msg) => [msg.type as string, msg.id as number]));
    expect(byType.has('get_states')).toBe(true);
    expect(byType.has('config/area_registry/list')).toBe(true);
    expect(byType.has('config/device_registry/list')).toBe(true);
    expect(byType.has('config/entity_registry/list_for_display')).toBe(true);
    expect(byType.has('subscribe_events')).toBe(true);
    expect(byType.has('call_service')).toBe(false);

    ws.serverSend({
      id: byType.get('config/area_registry/list'),
      type: 'result',
      success: true,
      result: [
        { area_id: 'kitchen', name: 'Kitchen', icon: 'mdi:coffee-maker-outline' },
        { area_id: 'living_room', name: 'Living Room', icon: 'mdi:television' },
      ],
    });
    ws.serverSend({
      id: byType.get('config/device_registry/list'),
      type: 'result',
      success: true,
      result: [{ id: 'dev-1', area_id: 'living_room' }],
    });
    ws.serverSend({
      id: byType.get('config/entity_registry/list_for_display'),
      type: 'result',
      success: true,
      result: {
        entity_categories: { '0': 'config', '1': 'diagnostic' },
        entities: [
          { ei: 'light.ceiling', di: 'dev-1', ai: null },
          // Entity area_id overrides device area_id
          { ei: 'light.island', di: 'dev-1', ai: 'kitchen' },
          // Diagnostic entity category flagged from registry
          { ei: 'sensor.ceiling_rssi', di: 'dev-1', ai: null, ec: 1 },
        ],
      },
    });
    ws.serverSend({
      id: byType.get('subscribe_events'),
      type: 'result',
      success: true,
      result: null,
    });
    ws.serverSend({
      id: byType.get('get_states'),
      type: 'result',
      success: true,
      result: [
        {
          entity_id: 'light.ceiling',
          state: 'on',
          attributes: { friendly_name: 'Ceiling', supported_color_modes: ['onoff'] },
        },
        {
          entity_id: 'light.island',
          state: 'off',
          attributes: { friendly_name: 'Island', supported_color_modes: ['brightness'] },
        },
        {
          entity_id: 'sensor.ceiling_rssi',
          state: '-58',
          attributes: { friendly_name: 'Ceiling RSSI', unit_of_measurement: 'dBm' },
        },
        {
          entity_id: 'input_boolean.vacation',
          state: 'off',
          attributes: { friendly_name: 'Vacation Mode' },
        },
      ],
    });

    const result = await connectPromise;
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.url).toBe('http://ha.local:8123');
      expect(result.areas).toEqual([
        { areaId: 'kitchen', name: 'Kitchen', icon: 'mdi:coffee-maker-outline' },
        { areaId: 'living_room', name: 'Living Room', icon: 'mdi:television' },
      ]);
      const entitiesMap = new Map(result.entities.map((e) => [e.entityId, e]));
      expect(entitiesMap.get('light.ceiling')?.areaId).toBe('living_room');
      expect(entitiesMap.get('light.ceiling')?.areaName).toBe('Living Room');
      expect(entitiesMap.get('light.island')?.areaId).toBe('kitchen');
      expect(entitiesMap.get('light.island')?.areaName).toBe('Kitchen');
      expect(entitiesMap.get('sensor.ceiling_rssi')?.attributes.isDiagnostic).toBe(true);
      expect(entitiesMap.get('input_boolean.vacation')?.areaId).toBeUndefined();
      result.session.close();
    }
  });

  it('falls back to config/entity_registry/list and degrades gracefully when registries fail', async () => {
    const sockets: MockHaWebSocket[] = [];
    const connectPromise = connectHaWebSocketSession('https://ha.example.com/hass', 'tok', {
      webSocketFactory: (url) => {
        const ws = new MockHaWebSocket(url);
        sockets.push(ws);
        return ws;
      },
    });

    const ws = sockets[0];
    expect(ws.url).toBe('wss://ha.example.com/hass/api/websocket');
    ws.serverOpen();
    ws.serverSend({ type: 'auth_required' });
    ws.serverSend({ type: 'auth_ok' });
    await flushMicrotasks();

    const listForDisplayMsg = ws.sentMessages.find(
      (m) => m.type === 'config/entity_registry/list_for_display'
    )!;
    ws.serverSend({
      id: listForDisplayMsg.id,
      type: 'result',
      success: false,
      error: { code: 'unknown_command', message: 'Unknown command' },
    });
    await flushMicrotasks();

    const fullListMsg = ws.sentMessages.find((m) => m.type === 'config/entity_registry/list')!;
    expect(fullListMsg).toBeDefined();

    const areaMsg = ws.sentMessages.find((m) => m.type === 'config/area_registry/list')!;
    const deviceMsg = ws.sentMessages.find((m) => m.type === 'config/device_registry/list')!;
    const statesMsg = ws.sentMessages.find((m) => m.type === 'get_states')!;
    const subMsg = ws.sentMessages.find((m) => m.type === 'subscribe_events')!;

    // Simulate failed area/device registries while full entity list has diagnostic flag
    ws.serverSend({
      id: areaMsg.id,
      type: 'result',
      success: false,
      error: { code: 'unauthorized', message: 'Forbidden' },
    });
    ws.serverSend({
      id: deviceMsg.id,
      type: 'result',
      success: false,
      error: { code: 'unauthorized', message: 'Forbidden' },
    });
    ws.serverSend({
      id: fullListMsg.id,
      type: 'result',
      success: true,
      result: [
        {
          entity_id: 'switch.hidden_helper',
          hidden_by: 'user',
          area_id: 'study',
        },
      ],
    });
    ws.serverSend({ id: subMsg.id, type: 'result', success: true, result: null });
    ws.serverSend({
      id: statesMsg.id,
      type: 'result',
      success: true,
      result: [
        {
          entity_id: 'switch.hidden_helper',
          state: 'off',
          attributes: { friendly_name: 'Hidden Helper' },
        },
      ],
    });

    const result = await connectPromise;
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.entities[0].areaId).toBe('study');
      expect(result.entities[0].areaName).toBe('Study');
      expect(result.entities[0].attributes.isDiagnostic).toBe(true);
      result.session.close();
    }

    // Direct unit check of buildHaRegistryLookup
    const lookup = buildHaRegistryLookup(
      [{ area_id: 'office', name: 'Office' }],
      [{ id: 'd1', area_id: 'office' }],
      [{ entity_id: 'light.desk', device_id: 'd1', entity_category: 'config' }]
    );
    expect(lookup.entityRegistry.get('light.desk')).toEqual({
      areaId: 'office',
      areaName: 'Office',
      isDiagnostic: true,
    });
  });

  it('classifies auth_invalid, network, mixed_content, timeout, and invalid_payload errors without CORS snippets or token leaks', async () => {
    const secretToken = 'never-leak-this-token-xyz';

    // auth_invalid
    const authSockets: MockHaWebSocket[] = [];
    const authPromise = connectHaWebSocketSession('http://ha.local:8123', secretToken, {
      webSocketFactory: (url) => {
        const ws = new MockHaWebSocket(url);
        authSockets.push(ws);
        return ws;
      },
    });
    authSockets[0].serverOpen();
    authSockets[0].serverSend({ type: 'auth_required' });
    authSockets[0].serverSend({ type: 'auth_invalid', message: 'Invalid access token' });
    const authResult = await authPromise;
    expect(authResult.ok).toBe(false);
    if (!authResult.ok) {
      expect(authResult.error.kind).toBe('auth');
      expect(JSON.stringify(authResult.error)).not.toContain(secretToken);
      expect('corsOriginSnippet' in authResult.error).toBe(false);
    }

    // network error before handshake completes
    const netSockets: MockHaWebSocket[] = [];
    const netPromise = connectHaWebSocketSession('http://ha.local:8123', secretToken, {
      pageProtocol: 'http:',
      webSocketFactory: (url) => {
        const ws = new MockHaWebSocket(url);
        netSockets.push(ws);
        return ws;
      },
    });
    netSockets[0].serverError();
    netSockets[0].serverDrop();
    const netResult = await netPromise;
    expect(netResult.ok).toBe(false);
    if (!netResult.ok) {
      expect(netResult.error.kind).toBe('network');
      expect(JSON.stringify(netResult.error)).not.toContain(secretToken);
      expect('corsOriginSnippet' in netResult.error).toBe(false);
    }

    // mixed_content on https:// editor with http:// HA URL (short-circuits before opening socket)
    const factorySpy = vi.fn();
    const mixedResult = await connectHaWebSocketSession('http://ha.local:8123', secretToken, {
      pageProtocol: 'https:',
      webSocketFactory: factorySpy,
    });
    expect(factorySpy).not.toHaveBeenCalled();
    expect(mixedResult.ok).toBe(false);
    if (!mixedResult.ok) {
      expect(mixedResult.error.kind).toBe('mixed_content');
      expect('corsOriginSnippet' in mixedResult.error).toBe(false);
    }

    // invalid_payload when get_states returns non-array
    const badSockets: MockHaWebSocket[] = [];
    const badPromise = connectHaWebSocketSession('http://ha.local:8123', secretToken, {
      webSocketFactory: (url) => {
        const ws = new MockHaWebSocket(url);
        badSockets.push(ws);
        return ws;
      },
    });
    badSockets[0].serverOpen();
    badSockets[0].serverSend({ type: 'auth_required' });
    badSockets[0].serverSend({ type: 'auth_ok' });
    await flushMicrotasks();
    for (const msg of badSockets[0].sentMessages) {
      if (msg.type === 'get_states') {
        badSockets[0].serverSend({
          id: msg.id,
          type: 'result',
          success: true,
          result: { not: 'an-array' },
        });
      } else if (typeof msg.id === 'number') {
        badSockets[0].serverSend({ id: msg.id, type: 'result', success: true, result: [] });
      }
    }
    const badResult = await badPromise;
    expect(badResult.ok).toBe(false);
    if (!badResult.ok) {
      expect(badResult.error.kind).toBe('invalid_payload');
    }

    // timeout
    vi.useFakeTimers();
    const timeoutPromise = connectHaWebSocketSession('http://ha.local:8123', secretToken, {
      timeoutMs: 2000,
      webSocketFactory: (url) => new MockHaWebSocket(url),
    });
    await vi.advanceTimersByTimeAsync(2000);
    const timeoutResult = await timeoutPromise;
    expect(timeoutResult.ok).toBe(false);
    if (!timeoutResult.ok) {
      expect(timeoutResult.error.kind).toBe('timeout');
    }
  });

  it('batches live state_changed events, supports refresh, and auto-reconnects after mid-session drop', async () => {
    vi.useFakeTimers();
    const sockets: MockHaWebSocket[] = [];
    const onEntitiesUpdated = vi.fn();
    const onReconnectingChange = vi.fn();

    const respondBootstrap = async (ws: MockHaWebSocket, brightness: number) => {
      await flushMicrotasks();
      for (const msg of ws.sentMessages) {
        if (typeof msg.id !== 'number') continue;
        if (msg.type === 'config/area_registry/list') {
          ws.serverSend({
            id: msg.id,
            type: 'result',
            success: true,
            result: [{ area_id: 'patio', name: 'Patio' }],
          });
        } else if (msg.type === 'config/device_registry/list') {
          ws.serverSend({ id: msg.id, type: 'result', success: true, result: [] });
        } else if (msg.type === 'config/entity_registry/list_for_display') {
          ws.serverSend({
            id: msg.id,
            type: 'result',
            success: true,
            result: {
              entity_categories: {},
              entities: [{ ei: 'light.patio', ai: 'patio' }],
            },
          });
        } else if (msg.type === 'subscribe_events') {
          ws.serverSend({ id: msg.id, type: 'result', success: true, result: null });
        } else if (msg.type === 'get_states') {
          ws.serverSend({
            id: msg.id,
            type: 'result',
            success: true,
            result: [
              {
                entity_id: 'light.patio',
                state: 'on',
                attributes: {
                  friendly_name: 'Patio Spots',
                  supported_color_modes: ['brightness'],
                  brightness,
                },
              },
              {
                entity_id: 'switch.old_plug',
                state: 'off',
                attributes: { friendly_name: 'Old Plug' },
              },
            ],
          });
        }
      }
    };

    const connectPromise = connectHaWebSocketSession('http://ha.local:8123', 'tok', {
      webSocketFactory: (url) => {
        const ws = new MockHaWebSocket(url);
        sockets.push(ws);
        return ws;
      },
      streamBatchMs: 50,
      reconnectBaseDelayMs: 500,
      heartbeatIntervalMs: 30_000,
      onEntitiesUpdated,
      onReconnectingChange,
    });

    const ws1 = sockets[0];
    ws1.serverOpen();
    ws1.serverSend({ type: 'auth_required' });
    ws1.serverSend({ type: 'auth_ok' });
    await respondBootstrap(ws1, 128);

    const res = await connectPromise;
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    // Stream two rapid state_changed events + unsupported domain (weather) + removal (null)
    ws1.serverSend({
      type: 'event',
      event: {
        event_type: 'state_changed',
        data: {
          entity_id: 'weather.home',
          new_state: { entity_id: 'weather.home', state: 'sunny', attributes: {} },
        },
      },
    });
    ws1.serverSend({
      type: 'event',
      event: {
        event_type: 'state_changed',
        data: {
          entity_id: 'light.patio',
          new_state: {
            entity_id: 'light.patio',
            state: 'on',
            attributes: {
              friendly_name: 'Patio Spots',
              supported_color_modes: ['brightness'],
              brightness: 255,
            },
          },
        },
      },
    });
    ws1.serverSend({
      type: 'event',
      event: {
        event_type: 'state_changed',
        data: { entity_id: 'switch.old_plug', new_state: null },
      },
    });

    // Batched: not flushed before 50ms
    expect(onEntitiesUpdated).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(50);
    expect(onEntitiesUpdated).toHaveBeenCalledTimes(1);
    const updatedList = onEntitiesUpdated.mock.calls[0][0];
    expect(updatedList).toHaveLength(1);
    expect(updatedList[0].entityId).toBe('light.patio');
    expect(updatedList[0].areaName).toBe('Patio');
    expect(updatedList[0].attributes.brightnessPercent).toBe(100);

    // Unexpected mid-session drop triggers reconnecting + backoff reconnect
    ws1.serverDrop();
    expect(onReconnectingChange).toHaveBeenCalledWith(true);
    await vi.advanceTimersByTimeAsync(500);
    expect(sockets).toHaveLength(2);

    const ws2 = sockets[1];
    ws2.serverOpen();
    ws2.serverSend({ type: 'auth_required' });
    ws2.serverSend({ type: 'auth_ok' });
    await respondBootstrap(ws2, 51);
    await flushMicrotasks();

    expect(onReconnectingChange).toHaveBeenLastCalledWith(false);
    expect(onEntitiesUpdated).toHaveBeenCalledTimes(2);
    const reconnectedPatio = onEntitiesUpdated.mock.calls[1][0].find(
      (e: { entityId: string }) => e.entityId === 'light.patio'
    );
    expect(reconnectedPatio?.attributes.brightnessPercent).toBe(20);

    // Explicit session.refresh() over active socket
    const refreshPromise = res.session.refresh();
    await respondBootstrap(ws2, 102);
    const refreshResult = await refreshPromise;
    expect(refreshResult.ok).toBe(true);
    if (refreshResult.ok) {
      const refreshedPatio = refreshResult.entities.find((e) => e.entityId === 'light.patio');
      expect(refreshedPatio?.attributes.brightnessPercent).toBe(40);
    }

    res.session.close();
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
        area_id: 'patio',
        area_name: 'Patio',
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
      expect(directResult.entities[0].areaId).toBe('patio');
      expect(directResult.entities[0].areaName).toBe('Patio');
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
