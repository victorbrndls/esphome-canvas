import { slugifyProjectName } from '../storage/projectStorage';
import { CanvasProject } from '../types/project';
import {
  generateApiEncryptionKey,
  isValidBase64NoiseKey,
  normalizeNoiseKeyInput,
  sanitizeSecretName,
} from './encryptionKey';
import { generatePanelYaml } from './yamlGenerator';
import { createZipArchive } from './zipArchive';

export const PANEL_YAML_FILENAME = 'panel.yaml';
export const SECRETS_EXAMPLE_FILENAME = 'secrets.yaml.example';

/**
 * Generates a template `secrets.yaml.example` matching the `!secret` keys referenced
 * in `panel.yaml`. Never includes Home Assistant URLs or access tokens.
 */
export function generateSecretsYamlExample(project?: CanvasProject): string {
  const usesSecretEncryption = project?.apiEncryptionMode === 'secret';
  const usesSafetyPin = Boolean(
    project?.pages.some((page) => page.tiles.some((tile) => tile.options?.safetyMode === 'pin'))
  );
  const lines = [
    '# ESPHome Secrets Template',
    '# 1. Copy or rename this file to secrets.yaml in the same folder as panel.yaml.',
    usesSecretEncryption
      ? '# 2. Replace the placeholder Wi-Fi credentials below (and keep or update the generated API encryption key).'
      : '# 2. Replace the placeholder values below with your 2.4 GHz Wi-Fi credentials.',
    '# 3. Keep secrets.yaml private and out of version control.',
    '',
    'wifi_ssid: "YOUR_WIFI_SSID"',
    'wifi_password: "YOUR_WIFI_PASSWORD"',
  ];

  if (usesSecretEncryption && project) {
    const secretName = sanitizeSecretName(project.apiEncryptionSecretName);
    const key = isValidBase64NoiseKey(project.apiEncryptionKey)
      ? normalizeNoiseKeyInput(project.apiEncryptionKey)
      : generateApiEncryptionKey();
    lines.push(`${secretName}: "${key}"`);
  }

  if (usesSafetyPin) {
    lines.push('panel_pin: "1234"');
  }

  lines.push('');
  return lines.join('\n');
}

export function getFirmwareZipFilename(project: CanvasProject): string {
  return `${slugifyProjectName(project.name)}-firmware.zip`;
}

/**
 * Packages `panel.yaml` and `secrets.yaml.example` into a client-side PKZIP archive.
 */
export async function createFirmwareZipBytes(project: CanvasProject): Promise<Uint8Array> {
  const panelYaml = generatePanelYaml(project);
  const secretsExample = generateSecretsYamlExample(project);

  return createZipArchive([
    { path: PANEL_YAML_FILENAME, data: panelYaml },
    { path: SECRETS_EXAMPLE_FILENAME, data: secretsExample },
  ]);
}

function triggerBrowserDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Downloads the generated ESPHome configuration as a standalone `panel.yaml` file.
 */
export function downloadPanelYaml(project: CanvasProject): void {
  const yaml = generatePanelYaml(project);
  const blob = new Blob([yaml], { type: 'text/yaml;charset=utf-8' });
  triggerBrowserDownload(blob, PANEL_YAML_FILENAME);
}

/**
 * Generates and downloads `<project-slug>-firmware.zip` containing `panel.yaml`
 * and `secrets.yaml.example`.
 */
export async function downloadFirmwareZip(project: CanvasProject): Promise<void> {
  const zipBytes = await createFirmwareZipBytes(project);
  const arrayBuffer = zipBytes.buffer.slice(
    zipBytes.byteOffset,
    zipBytes.byteOffset + zipBytes.byteLength
  ) as ArrayBuffer;
  const blob = new Blob([arrayBuffer], { type: 'application/zip' });
  triggerBrowserDownload(blob, getFirmwareZipFilename(project));
}
