import { describe, expect, it } from 'vitest';
import { findMockEntity } from '../data/mockEntities';
import { HeaderItem, createNewProject } from '../types/project';
import {
  createHeaderEntityItem,
  formatHeaderEntityText,
  formatHeaderUnitSuffix,
  headerHasSleepItem,
  headerUsesHaTime,
  insertHeaderItemSmart,
  resolveHeaderConfig,
  resolveHeaderTitle,
  resolveWifiSignalState,
} from './headerHelpers';

describe('headerHelpers', () => {
  it('resolves default header configuration and title display modes', () => {
    const project = createNewProject({
      name: 'Living Room',
      deviceName: 'living-room',
    });
    project.pages[0].name = 'Main Controls';

    expect(resolveHeaderConfig(project)).toEqual({
      titleMode: 'project',
      customTitle: '',
      apiStatusMode: 'dot',
      items: [{ id: 'hdr-clock', type: 'clock', format: '24h' }],
    });
    expect(resolveHeaderTitle(project)).toBe('Living Room');

    project.header = { titleMode: 'page', items: [] };
    expect(resolveHeaderTitle(project)).toBe('Main Controls');

    project.header = { titleMode: 'custom', customTitle: 'Kitchen', items: [] };
    expect(resolveHeaderTitle(project)).toBe('Kitchen');

    project.header = { titleMode: 'none', items: [] };
    expect(resolveHeaderTitle(project)).toBeNull();
  });

  it('creates domain-appropriate entity items and inserts before trailing clock/sleep items', () => {
    const tempEntity = findMockEntity('sensor.living_room_temperature')!;
    const fanEntity = findMockEntity('switch.patio_fan')!;
    const sceneEntity = findMockEntity('scene.movie_night')!;

    const tempItem = createHeaderEntityItem(tempEntity);
    const fanItem = createHeaderEntityItem(fanEntity);
    const sceneItem = createHeaderEntityItem(sceneEntity);

    expect(tempItem.unit).toBe('°C');
    expect(tempItem.tapAction).toBeUndefined();
    expect(fanItem.tapAction).toBe('toggle');
    expect(sceneItem.tapAction).toBe('trigger');

    let items: HeaderItem[] = [
      { id: 'hdr-clock', type: 'clock' },
      { id: 'hdr-sleep', type: 'sleep' },
    ];
    items = insertHeaderItemSmart(items, tempItem);
    items = insertHeaderItemSmart(items, { id: 'hdr-wifi', type: 'wifi' });
    expect(items.map((item) => item.type)).toEqual(['entity', 'wifi', 'clock', 'sleep']);
  });

  it('computes Wi-Fi bar thresholds, percentage, and weak-signal flag', () => {
    expect(resolveWifiSignalState(-50)).toEqual({
      connected: true,
      bars: 4,
      iconId: 'mdi:wifi-strength-4',
      percent: 100,
      isWeak: false,
      dbm: -50,
    });
    expect(resolveWifiSignalState(-64)).toMatchObject({
      connected: true,
      bars: 3,
      iconId: 'mdi:wifi-strength-3',
      isWeak: false,
    });
    expect(resolveWifiSignalState(-75)).toMatchObject({
      connected: true,
      bars: 2,
      iconId: 'mdi:wifi-strength-2',
      isWeak: true,
    });
    expect(resolveWifiSignalState(-85)).toMatchObject({
      connected: true,
      bars: 1,
      iconId: 'mdi:wifi-strength-1',
      isWeak: true,
    });
    expect(resolveWifiSignalState(null)).toEqual({
      connected: false,
      bars: 0,
      iconId: 'mdi:wifi-strength-off',
      percent: 0,
      isWeak: true,
      dbm: null,
    });
  });

  it('detects ha_time and sleep requirements and formats compact chip values', () => {
    const project = createNewProject({
      name: 'Test',
      showHeader: true,
      header: {
        items: [{ id: 'w1', type: 'wifi' }, { id: 's1', type: 'sleep' }],
      },
    });
    expect(headerUsesHaTime(project)).toBe(false);
    expect(headerHasSleepItem(project)).toBe(true);

    expect(formatHeaderUnitSuffix('°C')).toBe('°C');
    expect(formatHeaderUnitSuffix('%')).toBe('%');
    expect(formatHeaderUnitSuffix('W')).toBe(' W');

    const tempEntity = findMockEntity('sensor.living_room_temperature')!;
    const tempChip = createHeaderEntityItem(tempEntity);
    expect(formatHeaderEntityText(tempChip, tempEntity, undefined, false)).toBe('22.4°C');

    const solarEntity = findMockEntity('sensor.solar_power')!;
    const solarChip = createHeaderEntityItem(solarEntity);
    expect(formatHeaderEntityText(solarChip, solarEntity, undefined, false)).toBe('1420 W');
  });
});
