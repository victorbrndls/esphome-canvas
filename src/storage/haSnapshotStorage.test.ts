import { beforeEach, describe, expect, it } from 'vitest';
import { HaCatalogEntity } from '../data/mockEntities';
import {
  HA_SNAPSHOT_STORAGE_KEY,
  clearHaSnapshot,
  readHaSnapshot,
  saveHaSnapshot,
} from './haSnapshotStorage';

const SAMPLE_ENTITIES: HaCatalogEntity[] = [
  {
    entityId: 'light.churrasqueira_spots',
    domain: 'light',
    friendlyName: 'Churrasqueira Spots',
    icon: 'mdi:brightness-6',
    state: 'on',
    areaId: 'patio',
    areaName: 'Patio',
    attributes: {
      supportedColorModes: ['brightness'],
      brightnessPercent: 80,
    },
  },
  {
    entityId: 'sensor.patio_temp',
    domain: 'sensor',
    friendlyName: 'Patio Temp',
    icon: 'mdi:thermometer',
    state: '24.5',
    attributes: {
      unitOfMeasurement: '°C',
      deviceClass: 'temperature',
    },
  },
];

describe('haSnapshotStorage', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('saves, reads, and clears entity snapshots in dedicated localStorage key', () => {
    expect(readHaSnapshot()).toBeNull();

    const saved = saveHaSnapshot({
      entities: SAMPLE_ENTITIES,
      totalRawStates: 12,
      importedAt: '2026-12-08T16:00:00.000Z',
    });

    expect(saved.version).toBe(1);
    expect(saved.totalRawStates).toBe(12);
    expect(saved.entities).toHaveLength(2);

    const restored = readHaSnapshot();
    expect(restored).toEqual(saved);
    expect(restored?.entities[0].areaId).toBe('patio');
    expect(restored?.entities[0].areaName).toBe('Patio');
    expect(restored?.entities[1].areaId).toBeUndefined();

    clearHaSnapshot();
    expect(localStorage.getItem(HA_SNAPSHOT_STORAGE_KEY)).toBeNull();
    expect(readHaSnapshot()).toBeNull();
  });

  it('returns null when stored snapshot JSON is corrupted, wrong version, or empty', () => {
    localStorage.setItem(HA_SNAPSHOT_STORAGE_KEY, '{bad-json');
    expect(readHaSnapshot()).toBeNull();

    localStorage.setItem(
      HA_SNAPSHOT_STORAGE_KEY,
      JSON.stringify({
        version: 2,
        importedAt: '2026-12-08T16:00:00.000Z',
        totalRawStates: 1,
        entities: SAMPLE_ENTITIES,
      })
    );
    expect(readHaSnapshot()).toBeNull();

    localStorage.setItem(
      HA_SNAPSHOT_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        importedAt: '2026-12-08T16:00:00.000Z',
        totalRawStates: 0,
        entities: [],
      })
    );
    expect(readHaSnapshot()).toBeNull();

    localStorage.setItem(
      HA_SNAPSHOT_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        importedAt: '2026-12-08T16:00:00.000Z',
        totalRawStates: 1,
        entities: [{ entityId: 'invalid.domain', domain: 'weather' }],
      })
    );
    expect(readHaSnapshot()).toBeNull();

    // Reject invalid non-string areaId
    localStorage.setItem(
      HA_SNAPSHOT_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        importedAt: '2026-12-08T16:00:00.000Z',
        totalRawStates: 1,
        entities: [{ ...SAMPLE_ENTITIES[0], areaId: 123 }],
      })
    );
    expect(readHaSnapshot()).toBeNull();
  });
});
