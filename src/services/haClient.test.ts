import { describe, expect, it, vi } from 'vitest';
import { resolveEntityTileBlueprint } from '../utils/tileCatalog';
import {
  HA_COVER_SUPPORT_SET_POSITION,
  buildCorsYamlSnippet,
  fetchHaStates,
  normalizeHaState,
  normalizeHaStatesPayload,
} from './haClient';

describe('haClient normalization & REST fetching', () => {
  it('normalizes all 7 supported domains and filters out unsupported domains', () => {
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
        entity_id: 'person.victor',
        state: 'home',
        attributes: { friendly_name: 'Victor' },
      },
    ];

    const normalized = normalizeHaStatesPayload(payload);
    expect(normalized).not.toBeNull();
    expect(normalized?.totalRawStates).toBe(12);
    expect(normalized?.entities).toHaveLength(10);

    const byId = new Map(normalized!.entities.map((e) => [e.entityId, e]));
    expect(byId.has('climate.living_room_ac')).toBe(false);
    expect(byId.has('person.victor')).toBe(false);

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
    expect(tempSensor.icon).toBe('mdi:thermometer');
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
});
