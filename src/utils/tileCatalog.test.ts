import { describe, expect, it } from 'vitest';
import { MOCK_HA_ENTITIES } from '../data/mockEntities';
import {
  createPageNavBlueprint,
  materializeTileAtCell,
  resolveEntityTileBlueprint,
} from './tileCatalog';

describe('tileCatalog capability mapping', () => {
  it('maps all 10 HA domains to compatible tile blueprints', () => {
    const byId = new Map(MOCK_HA_ENTITIES.map((entity) => [entity.entityId, entity]));

    const onOffLight = resolveEntityTileBlueprint(byId.get('light.living_room_ceiling')!);
    expect(onOffLight.type).toBe('toggle');
    expect(onOffLight.preferredSpan).toEqual({ colSpan: 1, rowSpan: 1 });

    const dimmableLight = resolveEntityTileBlueprint(byId.get('light.living_room_lamp')!);
    expect(dimmableLight.type).toBe('dimmer');
    expect(dimmableLight.preferredSpan).toEqual({ colSpan: 2, rowSpan: 1 });

    const switchTile = resolveEntityTileBlueprint(byId.get('switch.espresso_machine')!);
    expect(switchTile.type).toBe('toggle');

    const boolTile = resolveEntityTileBlueprint(byId.get('input_boolean.guest_mode')!);
    expect(boolTile.type).toBe('toggle');

    const posCover = resolveEntityTileBlueprint(byId.get('cover.living_room_blinds')!);
    expect(posCover.type).toBe('cover');
    expect(posCover.options?.supportsPosition).toBe(true);
    expect(posCover.preferredSpan).toEqual({ colSpan: 2, rowSpan: 1 });

    const statelessCover = resolveEntityTileBlueprint(byId.get('cover.garage_shutter')!);
    expect(statelessCover.type).toBe('cover');
    expect(statelessCover.options?.supportsPosition).toBe(false);

    const sensor = resolveEntityTileBlueprint(byId.get('sensor.living_room_temperature')!);
    expect(sensor.type).toBe('sensor');
    expect(sensor.options?.unit).toBe('°C');

    const binarySensor = resolveEntityTileBlueprint(byId.get('binary_sensor.front_door_contact')!);
    expect(binarySensor.type).toBe('sensor');
    expect(binarySensor.options?.deviceClass).toBe('door');
    expect(binarySensor.badgeLabel).toBe('Binary');

    const button = resolveEntityTileBlueprint(byId.get('button.restart_zigbee_bridge')!);
    expect(button.type).toBe('action');
    expect(button.badgeLabel).toBe('Button');

    const automation = resolveEntityTileBlueprint(byId.get('automation.office_motion_lights')!);
    expect(automation.type).toBe('toggle');
    expect(automation.badgeLabel).toBe('Automation');

    const scene = resolveEntityTileBlueprint(byId.get('scene.movie_night')!);
    expect(scene.type).toBe('action');

    const script = resolveEntityTileBlueprint(byId.get('script.goodnight_routine')!);
    expect(script.type).toBe('action');
  });

  it('falls back from 2x1 to 1x1 when a dimmer is dropped into a single-column slot', () => {
    const dimmerEntity = MOCK_HA_ENTITIES.find(
      (entity) => entity.entityId === 'light.living_room_lamp'
    )!;
    const blueprint = resolveEntityTileBlueprint(dimmerEntity);

    // Dropping at col=3 on a 4x4 grid has only 1 column of width available
    const placed = materializeTileAtCell(blueprint, { col: 3, row: 0 }, [], {
      cols: 4,
      rows: 4,
    });
    expect(placed).not.toBeNull();
    expect(placed?.col).toBe(3);
    expect(placed?.colSpan).toBe(1);
    expect(placed?.rowSpan).toBe(1);
    expect(placed?.type).toBe('dimmer');
  });

  it('maps climate, RGB/CT light, fan, lock, garage cover, media_player, and page_nav blueprints', () => {
    const byId = new Map(MOCK_HA_ENTITIES.map((entity) => [entity.entityId, entity]));

    const climate = resolveEntityTileBlueprint(byId.get('climate.living_room_thermostat')!);
    expect(climate.type).toBe('climate');
    expect(climate.preferredSpan).toEqual({ colSpan: 2, rowSpan: 2 });

    const rgbLight = resolveEntityTileBlueprint(byId.get('light.studio_rgb_strip')!);
    expect(rgbLight.type).toBe('dimmer');
    expect(rgbLight.options?.supportsColorTemp).toBe(true);
    expect(rgbLight.options?.supportsRgb).toBe(true);

    const fan = resolveEntityTileBlueprint(byId.get('fan.bedroom_ceiling_fan')!);
    expect(fan.type).toBe('fan');
    expect(fan.options?.supportsSpeed).toBe(true);
    expect(fan.options?.supportsOscillate).toBe(true);

    const lock = resolveEntityTileBlueprint(byId.get('lock.front_door_deadbolt')!);
    expect(lock.type).toBe('lock');
    expect(lock.options?.safetyMode).toBe('hold');

    const garage = resolveEntityTileBlueprint(byId.get('cover.double_garage_door')!);
    expect(garage.type).toBe('cover');
    expect(garage.options?.safetyMode).toBe('hold');

    const media = resolveEntityTileBlueprint(byId.get('media_player.living_room_speaker')!);
    expect(media.type).toBe('media');
    expect(media.preferredSpan).toEqual({ colSpan: 2, rowSpan: 1 });

    const nav = createPageNavBlueprint([
      { id: 'p1', name: 'Main', tiles: [] },
      { id: 'p2', name: 'Room 2', tiles: [] },
    ], 'p1');
    expect(nav.type).toBe('page_nav');
    expect(nav.options?.targetPageId).toBe('p2');
    expect(createPageNavBlueprint([]).options?.pageNavDirection).toBe('next');
  });
});
