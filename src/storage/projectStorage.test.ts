import { beforeEach, describe, expect, it } from 'vitest';
import { createSampleRoomProject } from '../data/sampleProjects';
import { CanvasProject, createNewProject, validateProjectData } from '../types/project';
import { isValidBase64NoiseKey } from '../utils/encryptionKey';
import {
  STORAGE_KEY,
  deleteProject,
  duplicateProject,
  importProjectFromJsonText,
  listProjects,
  saveProject,
  serializeProjectToJson,
} from './projectStorage';

describe('projectStorage & schema validation', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('saves, lists, duplicates, and deletes projects in localStorage', () => {
    const first = createNewProject({ name: 'Kitchen Panel' });
    const savedFirst = saveProject(first);

    expect(listProjects()).toHaveLength(1);
    expect(listProjects()[0].name).toBe('Kitchen Panel');

    const copy = duplicateProject(savedFirst.id);
    expect(copy).not.toBeNull();
    expect(copy?.name).toBe('Kitchen Panel (Copy)');
    expect(copy?.id).not.toBe(savedFirst.id);
    expect(listProjects()).toHaveLength(2);

    deleteProject(savedFirst.id);
    const remaining = listProjects();
    expect(remaining).toHaveLength(1);
    expect(remaining[0].id).toBe(copy?.id);
  });

  it('exports to JSON and re-imports cleanly without overwriting existing IDs', () => {
    const sample = saveProject(createSampleRoomProject());
    const exportedJson = serializeProjectToJson(sample);

    const imported = importProjectFromJsonText(exportedJson);
    expect(imported.ok).toBe(true);
    if (imported.ok) {
      expect(imported.project.name).toBe('Living Room');
      expect(imported.project.deviceName).toBe('living-room-panel');
      expect(imported.project.sleepTimeoutSeconds).toBe(120);
      expect(imported.project.id).not.toBe(sample.id);
      expect(imported.project.pages[0].tiles).toHaveLength(4);
      expect(imported.project.pages[0].tiles[2].options?.supportsPosition).toBe(true);
      expect(imported.project.pages[0].tiles[3].options?.unit).toBe('°C');
    }

    expect(listProjects()).toHaveLength(2);
  });

  it('validates deviceName and sleepTimeoutSeconds on import', () => {
    const base = createNewProject({
      name: 'Hallway',
      deviceName: 'Hallway Panel!',
      sleepTimeoutSeconds: 300,
    });
    expect(base.deviceName).toBe('hallway-panel');
    expect(base.sleepTimeoutSeconds).toBe(300);

    const badSleep = validateProjectData({
      ...base,
      sleepTimeoutSeconds: -5,
    });
    expect(badSleep.ok).toBe(false);
    if (!badSleep.ok) {
      expect(badSleep.error).toContain('sleepTimeoutSeconds');
    }

    const missingDevice = validateProjectData({
      ...base,
      deviceName: '   ',
    });
    expect(missingDevice.ok).toBe(false);
    if (!missingDevice.ok) {
      expect(missingDevice.error).toContain('deviceName');
    }
  });

  it('rejects malformed JSON and invalid schemas with clear errors', () => {
    const badJson = importProjectFromJsonText('{not valid json');
    expect(badJson.ok).toBe(false);
    if (!badJson.ok) {
      expect(badJson.error).toContain('valid JSON');
    }

    const wrongVersion = validateProjectData({
      schemaVersion: 99,
      name: 'Test',
    });
    expect(wrongVersion.ok).toBe(false);
    if (!wrongVersion.ok) {
      expect(wrongVersion.error).toContain('Unsupported schemaVersion');
    }

    const missingName = importProjectFromJsonText(
      JSON.stringify({
        schemaVersion: 1,
        name: '   ',
        boardId: 'guition-esp32-4848s040c-i',
        grid: { cols: 4, rows: 4 },
        showHeader: true,
        theme: 'dark',
        pages: [{ id: 'p1', name: 'Main', tiles: [] }],
      })
    );
    expect(missingName.ok).toBe(false);
    if (!missingName.ok) {
      expect(missingName.error).toContain('name');
    }
  });

  it('strips any accidental Home Assistant credentials during import and serialization', () => {
    const projectWithSecrets = {
      ...createNewProject({ name: 'Hallway' }),
      haUrl: 'http://homeassistant.local:8123',
      haToken: 'super-secret-token',
      HA_URL: 'http://192.168.1.10:8123',
      HA_TOKEN: 'another-secret',
    };

    const imported = importProjectFromJsonText(JSON.stringify(projectWithSecrets));
    expect(imported.ok).toBe(true);
    if (imported.ok) {
      const record = imported.project as unknown as Record<string, unknown>;
      expect(record.haUrl).toBeUndefined();
      expect(record.haToken).toBeUndefined();
      expect(record.HA_URL).toBeUndefined();
      expect(record.HA_TOKEN).toBeUndefined();

      const serialized = serializeProjectToJson(imported.project);
      expect(serialized).not.toContain('super-secret-token');
      expect(serialized).not.toContain('another-secret');
      expect(serialized).not.toContain('haToken');
    }
  });

  it('returns an empty array gracefully when localStorage contains corrupted data', () => {
    localStorage.setItem(STORAGE_KEY, '{corrupt');
    expect(listProjects()).toEqual([]);

    localStorage.setItem(STORAGE_KEY, JSON.stringify({ notAnArray: true }));
    expect(listProjects()).toEqual([]);
  });

  it('migrates legacy initialTheme and strips retired theme_toggle tiles on import', () => {
    const legacyJson = JSON.stringify({
      schemaVersion: 1,
      id: 'legacy-proj',
      name: 'Legacy Kitchen',
      deviceName: 'legacy-kitchen',
      boardId: 'guition-esp32-4848s040c-i',
      grid: { cols: 4, rows: 4 },
      showHeader: true,
      initialTheme: 'light',
      sleepTimeoutSeconds: 60,
      pages: [
        {
          id: 'page-main',
          name: 'Main',
          tiles: [
            {
              id: 'tile-light',
              type: 'toggle',
              entityId: 'light.kitchen',
              label: 'Kitchen',
              icon: 'mdi:lightbulb',
              col: 0,
              row: 0,
              colSpan: 1,
              rowSpan: 1,
            },
            {
              id: 'tile-theme-toggle',
              type: 'theme_toggle',
              label: 'Theme',
              icon: 'mdi:theme-light-dark',
              col: 1,
              row: 0,
              colSpan: 1,
              rowSpan: 1,
            },
          ],
        },
      ],
    });

    const imported = importProjectFromJsonText(legacyJson);
    expect(imported.ok).toBe(true);
    if (imported.ok) {
      expect(imported.project.theme).toBe('light');
      expect(imported.project.pages[0].tiles).toHaveLength(1);
      expect(imported.project.pages[0].tiles[0].id).toBe('tile-light');
    }
  });

  it('preserves valid display slot options and timestampFormat while normalizing defaults and ignoring invalid slot strings', () => {
    const project = createNewProject({ name: 'Timestamps' });
    project.pages[0].tiles = [
      {
        id: 't-sensor',
        type: 'sensor',
        entityId: 'sensor.living_room_temperature',
        label: 'Temp',
        icon: 'mdi:thermometer',
        col: 0,
        row: 0,
        colSpan: 1,
        rowSpan: 1,
        options: {
          unit: '°C',
          primaryContent: 'last_changed',
          badgeContent: 'state',
          timestampFormat: 'clock',
        },
      },
      {
        id: 't-toggle',
        type: 'toggle',
        entityId: 'light.living_room_ceiling',
        label: 'Light',
        icon: 'mdi:ceiling-light',
        col: 1,
        row: 0,
        colSpan: 1,
        rowSpan: 1,
        options: {
          badgeContent: 'default',
          subtitleContent: 'last_reported',
          timestampFormat: 'relative',
        },
      },
      {
        id: 't-invalid-slot',
        type: 'cover',
        entityId: 'cover.living_room_blinds',
        label: 'Blinds',
        icon: 'mdi:blinds',
        col: 2,
        row: 0,
        colSpan: 1,
        rowSpan: 1,
        options: {
          badgeContent: 'bogus_slot' as unknown as 'none',
          subtitleContent: 'none',
        },
      },
    ];

    const imported = importProjectFromJsonText(serializeProjectToJson(project));
    expect(imported.ok).toBe(true);
    if (imported.ok) {
      const [sensorTile, toggleTile, coverTile] = imported.project.pages[0].tiles;
      expect(sensorTile.options?.primaryContent).toBe('last_changed');
      expect(sensorTile.options?.badgeContent).toBe('state');
      expect(sensorTile.options?.timestampFormat).toBe('clock');

      expect(toggleTile.options?.badgeContent).toBeUndefined();
      expect(toggleTile.options?.subtitleContent).toBe('last_reported');
      expect(toggleTile.options?.timestampFormat).toBeUndefined();

      expect(coverTile.options?.badgeContent).toBeUndefined();
      expect(coverTile.options?.subtitleContent).toBe('none');
    }
  });

  it('auto-generates, backfills and persists Noise encryption keys, and rotates keys on duplicate', () => {
    const created = createNewProject({
      name: 'Office Panel',
      deviceName: 'office-victor',
      otaAllowPlaintextUpload: true,
    });
    expect(created.apiEncryptionMode).toBe('inline');
    expect(isValidBase64NoiseKey(created.apiEncryptionKey)).toBe(true);
    expect(created.otaAllowPlaintextUpload).toBe(true);

    const saved = saveProject(created);
    const copy = duplicateProject(saved.id);
    expect(copy).not.toBeNull();
    expect(isValidBase64NoiseKey(copy!.apiEncryptionKey)).toBe(true);
    expect(copy!.apiEncryptionKey).not.toBe(saved.apiEncryptionKey);
    expect(copy!.otaAllowPlaintextUpload).toBeUndefined();

    // Simulate a legacy project in localStorage lacking encryption fields
    const legacyProject = {
      schemaVersion: 1,
      id: 'proj-legacy-1',
      name: 'Legacy Wall Panel',
      deviceName: 'legacy-wall-panel',
      boardId: 'guition-esp32-4848s040c-i',
      grid: { cols: 4, rows: 4 },
      showHeader: true,
      theme: 'dark',
      sleepTimeoutSeconds: 120,
      pages: [{ id: 'page-main', name: 'Main', tiles: [] }],
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify([legacyProject]));

    const firstRead = listProjects();
    expect(firstRead).toHaveLength(1);
    expect(firstRead[0].apiEncryptionMode).toBe('inline');
    expect(isValidBase64NoiseKey(firstRead[0].apiEncryptionKey)).toBe(true);

    const secondRead = listProjects();
    expect(secondRead[0].apiEncryptionKey).toBe(firstRead[0].apiEncryptionKey);
    expect(secondRead[0].wifiPowerSaveMode).toBeUndefined();
    expect(secondRead[0].wifiIpMode).toBeUndefined();
  });

  it('persists Wi-Fi settings on JSON round-trip, sanitizes malformed IPs, and resets staticIp on duplicate', () => {
    const project = createNewProject({
      name: 'Living Room Panel',
      deviceName: 'living-room-panel',
      wifiPowerSaveMode: 'light',
      wifiFastConnect: true,
      wifiIpMode: 'static',
      wifiManualIp: {
        staticIp: '192.168.1.50',
        gateway: '192.168.1.1',
        subnet: '255.255.255.0',
        dns1: '192.168.1.1',
      },
    });

    const saved = saveProject(project);
    const imported = importProjectFromJsonText(serializeProjectToJson(saved));
    expect(imported.ok).toBe(true);
    if (imported.ok) {
      expect(imported.project.wifiPowerSaveMode).toBe('light');
      expect(imported.project.wifiFastConnect).toBe(true);
      expect(imported.project.wifiIpMode).toBe('static');
      expect(imported.project.wifiManualIp).toEqual({
        staticIp: '192.168.1.50',
        gateway: '192.168.1.1',
        subnet: '255.255.255.0',
        dns1: '192.168.1.1',
      });
    }

    const copy = duplicateProject(saved.id);
    expect(copy).not.toBeNull();
    expect(copy!.wifiPowerSaveMode).toBe('light');
    expect(copy!.wifiFastConnect).toBe(true);
    expect(copy!.wifiIpMode).toBeUndefined();
    expect(copy!.wifiManualIp).toEqual({
      staticIp: '',
      gateway: '192.168.1.1',
      subnet: '255.255.255.0',
      dns1: '192.168.1.1',
    });

    const badIpValidation = validateProjectData({
      ...saved,
      wifiPowerSaveMode: 'turbo',
      wifiManualIp: {
        staticIp: '999.999.1.1',
        gateway: '192.168.1.1\nevil: true',
        subnet: 'bad-subnet',
        dns1: 'not-an-ip',
      },
    });
    expect(badIpValidation.ok).toBe(true);
    if (badIpValidation.ok) {
      expect(badIpValidation.project.wifiPowerSaveMode).toBeUndefined();
      expect(badIpValidation.project.wifiManualIp).toEqual({
        staticIp: '',
        gateway: '',
        subnet: '255.255.255.0',
      });
    }
  });

  it('sanitizes header config (4-item cap, singleton deduplication, credential stripping) and deep-clones on duplicate', () => {
    const project = createNewProject({
      name: 'Header Test',
      deviceName: 'header-test',
      header: {
        titleMode: 'custom',
        customTitle: 'Patio',
        apiStatusMode: 'warn_offline',
        items: [
          {
            id: 'hdr-temp',
            type: 'entity',
            entityId: 'sensor.living_room_temperature',
            icon: 'mdi:thermometer',
            unit: '°C',
            haToken: 'secret-should-strip',
          } as unknown as NonNullable<CanvasProject['header']>['items'][number],
          { id: 'hdr-wifi-1', type: 'wifi', display: 'percent', visibility: 'weak' },
          { id: 'hdr-wifi-dup', type: 'wifi', display: 'dbm' },
          { id: 'hdr-clock-1', type: 'clock', format: '12h' },
          { id: 'hdr-date-1', type: 'date', format: 'month_day', showIcon: true },
          { id: 'hdr-sleep-1', type: 'sleep', icon: 'mdi:power-sleep' },
        ],
      },
    });

    // 2nd wifi deduplicated, then 5th item (sleep) sliced at MAX_HEADER_ITEMS = 4
    expect(project.header?.items).toHaveLength(4);
    expect(project.header?.items.map((item) => item.type)).toEqual([
      'entity',
      'wifi',
      'clock',
      'date',
    ]);
    expect(JSON.stringify(project)).not.toContain('secret-should-strip');

    const saved = saveProject(project);
    const copy = duplicateProject(saved.id);
    expect(copy).not.toBeNull();
    expect(copy!.header).toEqual(saved.header);
    expect(copy!.header).not.toBe(saved.header);
    expect(copy!.header!.items[0]).not.toBe(saved.header!.items[0]);
  });

  it('persists multi-page projects and new tile types/options across JSON roundtrip', () => {
    const project = createNewProject({
      name: 'Multi Page Home',
      deviceName: 'multi-page-home',
    });
    project.pages = [
      {
        id: 'page-1',
        name: 'Main',
        tiles: [
          {
            id: 't-climate',
            type: 'climate',
            entityId: 'climate.living_room_thermostat',
            label: 'HVAC',
            icon: 'mdi:thermostat',
            col: 0,
            row: 0,
            colSpan: 2,
            rowSpan: 2,
            options: { minTemp: 15, maxTemp: 29, tempStep: 0.5, unit: '°C' },
          },
          {
            id: 't-nav',
            type: 'page_nav',
            label: 'Rooms',
            icon: 'mdi:view-grid-outline',
            col: 2,
            row: 0,
            colSpan: 1,
            rowSpan: 1,
            options: { pageNavDirection: 'target', targetPageId: 'page-2' },
          },
        ],
      },
      {
        id: 'page-2',
        name: 'Security',
        tiles: [
          {
            id: 't-lock',
            type: 'lock',
            entityId: 'lock.front_door_deadbolt',
            label: 'Door',
            icon: 'mdi:lock',
            col: 0,
            row: 0,
            colSpan: 1,
            rowSpan: 1,
            options: { safetyMode: 'pin' },
          },
          {
            id: 't-co2',
            type: 'sensor',
            entityId: 'sensor.office_co2',
            label: 'CO2',
            icon: 'mdi:molecule-co2',
            col: 1,
            row: 0,
            colSpan: 1,
            rowSpan: 1,
            options: {
              gaugeType: 'bar',
              gaugeMin: 400,
              gaugeMax: 2000,
              thresholdDirection: 'above',
              warnThreshold: 800,
              critThreshold: 1000,
              highlightActiveAlert: true,
            },
          },
        ],
      },
    ];

    const saved = saveProject(project);
    const imported = importProjectFromJsonText(serializeProjectToJson(saved));
    expect(imported.ok).toBe(true);
    if (imported.ok) {
      expect(imported.project.pages).toHaveLength(2);
      expect(imported.project.pages[0].tiles[0].type).toBe('climate');
      expect(imported.project.pages[0].tiles[1].options?.targetPageId).toBe('page-2');
      expect(imported.project.pages[1].tiles[0].options?.safetyMode).toBe('pin');
      expect(imported.project.pages[1].tiles[1].options?.gaugeType).toBe('bar');
      expect(imported.project.pages[1].tiles[1].options?.critThreshold).toBe(1000);
    }
  });
});
