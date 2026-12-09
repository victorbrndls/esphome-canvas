import { afterEach, describe, expect, it } from 'vitest';
import { clearHaCredentials, saveHaCredentials } from '../storage/haCredentialsStorage';
import { createNewProject } from '../types/project';
import {
  PANEL_YAML_FILENAME,
  SECRETS_EXAMPLE_FILENAME,
  createFirmwareZipBytes,
  generateSecretsYamlExample,
  getFirmwareZipFilename,
} from './firmwareExport';
import { generatePanelYaml } from './yamlGenerator';
import { computeCrc32, createZipArchive, readZipArchive } from './zipArchive';

const textDecoder = new TextDecoder();

afterEach(() => {
  localStorage.clear();
  clearHaCredentials();
});

describe('zipArchive PKZIP builder & reader', () => {
  it('computes standard IEEE 802.3 CRC-32 checksums', () => {
    const bytes = new TextEncoder().encode('123456789');
    expect(computeCrc32(bytes)).toBe(0xcbf43926);
  });

  it('round-trips compressible (DEFLATE), tiny (STORE), and empty entries with CRC-32 verification', async () => {
    const repetitive = 'esphome-lvgl-line\n'.repeat(120);
    const tiny = 'hi';
    const empty = '';

    const archive = await createZipArchive([
      { path: 'nested/large.txt', data: repetitive },
      { path: 'tiny.txt', data: tiny },
      { path: 'empty.txt', data: empty },
    ]);

    // PKZIP Local File Header magic bytes ("PK\x03\x04")
    expect(archive[0]).toBe(0x50);
    expect(archive[1]).toBe(0x4b);
    expect(archive[2]).toBe(0x03);
    expect(archive[3]).toBe(0x04);

    const unpacked = await readZipArchive(archive);
    expect(Array.from(unpacked.keys())).toEqual(['nested/large.txt', 'tiny.txt', 'empty.txt']);
    expect(textDecoder.decode(unpacked.get('nested/large.txt'))).toBe(repetitive);
    expect(textDecoder.decode(unpacked.get('tiny.txt'))).toBe(tiny);
    expect(textDecoder.decode(unpacked.get('empty.txt'))).toBe(empty);

    // Corrupting a payload byte must fail CRC-32 verification
    const corrupted = archive.slice();
    const tinyMarkerOffset = corrupted.indexOf('hi'.charCodeAt(0));
    expect(tinyMarkerOffset).toBeGreaterThan(0);
    corrupted[tinyMarkerOffset] ^= 0xff;
    await expect(readZipArchive(corrupted)).rejects.toThrow(/CRC-32 mismatch/i);
  });
});

describe('firmwareExport ZIP & YAML bundle', () => {
  it('packages panel.yaml and secrets.yaml.example with matching !secret keys', async () => {
    const project = createNewProject({
      name: 'Churrasqueira Panel',
      deviceName: 'churrasqueira-panel',
      cols: 4,
      rows: 4,
    });
    project.pages[0].tiles = [
      {
        id: 't-light',
        type: 'dimmer',
        entityId: 'light.pergola',
        label: 'Pergola',
        icon: 'mdi:lightbulb',
        col: 0,
        row: 0,
        colSpan: 2,
        rowSpan: 1,
      },
    ];

    expect(getFirmwareZipFilename(project)).toBe('churrasqueira-panel-firmware.zip');

    const zipBytes = await createFirmwareZipBytes(project);
    const files = await readZipArchive(zipBytes);

    expect(Array.from(files.keys())).toEqual([PANEL_YAML_FILENAME, SECRETS_EXAMPLE_FILENAME]);

    const panelYaml = textDecoder.decode(files.get(PANEL_YAML_FILENAME));
    const secretsExample = textDecoder.decode(files.get(SECRETS_EXAMPLE_FILENAME));

    expect(panelYaml).toBe(generatePanelYaml(project));
    expect(secretsExample).toBe(generateSecretsYamlExample());

    // Every !secret <key> referenced in panel.yaml must appear in secrets.yaml.example
    const referencedSecrets = Array.from(panelYaml.matchAll(/!secret\s+([a-zA-Z0-9_]+)/g)).map(
      (match) => match[1]
    );
    expect(referencedSecrets.length).toBeGreaterThan(0);
    for (const secretKey of new Set(referencedSecrets)) {
      expect(secretsExample).toMatch(new RegExp(`^${secretKey}:`, 'm'));
    }
  });

  it('never leaks stored HA_URL or HA_TOKEN into panel.yaml, secrets.yaml.example, or the ZIP', async () => {
    const haUrl = 'http://192.168.1.50:8123';
    const haToken = 'super-secret-ha-token-999';
    saveHaCredentials({ url: haUrl, token: haToken });

    const project = createNewProject({
      name: 'Kitchen Panel',
      deviceName: 'kitchen-panel',
    });

    const zipBytes = await createFirmwareZipBytes(project);
    const files = await readZipArchive(zipBytes);
    const panelYaml = textDecoder.decode(files.get(PANEL_YAML_FILENAME));
    const secretsExample = textDecoder.decode(files.get(SECRETS_EXAMPLE_FILENAME));

    expect(panelYaml).not.toContain(haUrl);
    expect(panelYaml).not.toContain(haToken);
    expect(secretsExample).not.toContain(haUrl);
    expect(secretsExample).not.toContain(haToken);

    const rawArchiveText = textDecoder.decode(zipBytes);
    expect(rawArchiveText).not.toContain(haUrl);
    expect(rawArchiveText).not.toContain(haToken);
  });

  it('includes the generated API encryption key in secrets.yaml.example when using !secret mode', async () => {
    const project = createNewProject({
      name: 'Office Panel',
      deviceName: 'office-victor',
      apiEncryptionMode: 'secret',
      apiEncryptionSecretName: 'office_panel_key',
    });

    const zipBytes = await createFirmwareZipBytes(project);
    const files = await readZipArchive(zipBytes);
    const panelYaml = textDecoder.decode(files.get(PANEL_YAML_FILENAME));
    const secretsExample = textDecoder.decode(files.get(SECRETS_EXAMPLE_FILENAME));

    expect(panelYaml).toContain('key: !secret office_panel_key');
    expect(secretsExample).toContain(`office_panel_key: "${project.apiEncryptionKey}"`);

    const referencedSecrets = Array.from(panelYaml.matchAll(/!secret\s+([a-zA-Z0-9_]+)/g)).map(
      (match) => match[1]
    );
    expect(referencedSecrets).toContain('office_panel_key');
    for (const secretKey of new Set(referencedSecrets)) {
      expect(secretsExample).toMatch(new RegExp(`^${secretKey}:`, 'm'));
    }
  });

  it('includes panel_pin in secrets.yaml.example only when a PIN-protected tile exists', () => {
    expect(generateSecretsYamlExample()).not.toContain('panel_pin:');

    const project = createNewProject({
      name: 'Secure Panel',
      deviceName: 'secure-panel',
    });
    project.pages[0].tiles = [
      {
        id: 't-lock',
        type: 'lock',
        entityId: 'lock.front_door_deadbolt',
        label: 'Front Door',
        icon: 'mdi:lock',
        col: 0,
        row: 0,
        colSpan: 1,
        rowSpan: 1,
        options: { safetyMode: 'pin' },
      },
    ];

    const secrets = generateSecretsYamlExample(project);
    expect(secrets).toContain('panel_pin: "1234"');
  });
});
