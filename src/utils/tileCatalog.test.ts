import { describe, expect, it } from 'vitest';
import { MOCK_HA_ENTITIES, PANEL_CONTROLS } from '../data/mockEntities';
import {
  materializeTileAtCell,
  resolveEntityTileBlueprint,
  resolvePanelControlBlueprint,
} from './tileCatalog';

describe('tileCatalog capability mapping', () => {
  it('maps all 7 HA domains and panel controls to compatible tile blueprints', () => {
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

    const scene = resolveEntityTileBlueprint(byId.get('scene.movie_night')!);
    expect(scene.type).toBe('action');

    const script = resolveEntityTileBlueprint(byId.get('script.goodnight_routine')!);
    expect(script.type).toBe('action');

    const themeControl = resolvePanelControlBlueprint(PANEL_CONTROLS[0]);
    expect(themeControl.type).toBe('theme_toggle');
    expect(themeControl.entityId).toBeUndefined();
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
});
