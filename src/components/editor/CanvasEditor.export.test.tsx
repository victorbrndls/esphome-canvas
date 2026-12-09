import { act, useState } from 'react';
import { Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useHaCatalog } from '../../hooks/useHaCatalog';
import { CanvasProject, createNewProject } from '../../types/project';
import { PANEL_YAML_FILENAME, SECRETS_EXAMPLE_FILENAME } from '../../utils/firmwareExport';
import { generatePanelYaml } from '../../utils/yamlGenerator';
import { readZipArchive } from '../../utils/zipArchive';
import { CanvasEditor } from './CanvasEditor';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

interface CapturedDownload {
  filename: string;
  blob: Blob;
}

async function readBlobBytes(blob: Blob): Promise<Uint8Array> {
  if (typeof blob.arrayBuffer === 'function') {
    return new Uint8Array(await blob.arrayBuffer());
  }
  const buffer = await new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read blob'));
    reader.readAsArrayBuffer(blob);
  });
  return new Uint8Array(buffer);
}

function makeDeterministicProject() {
  return createNewProject({
    name: 'Hallway Touch',
    deviceName: 'hallway-touch',
    cols: 4,
    rows: 4,
    apiEncryptionKey: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
  });
}

function EditorExportHarness({ initialProject }: { initialProject?: CanvasProject }) {
  const haCatalog = useHaCatalog();
  const [project, setProject] = useState<CanvasProject>(
    () => initialProject ?? makeDeterministicProject()
  );

  return (
    <CanvasEditor
      project={project}
      haCatalog={haCatalog}
      onProjectChange={setProject}
      onBack={vi.fn()}
    />
  );
}

describe('CanvasEditor YAML & ZIP exports', () => {
  let container: HTMLDivElement;
  let root: Root;
  let downloads: CapturedDownload[];
  let objectUrlBlobs: Map<string, Blob>;
  let urlCounter: number;

  beforeEach(() => {
    localStorage.clear();
    downloads = [];
    objectUrlBlobs = new Map<string, Blob>();
    urlCounter = 0;

    vi.spyOn(URL, 'createObjectURL').mockImplementation((obj: Blob | MediaSource) => {
      urlCounter += 1;
      const url = `blob:test-${urlCounter}`;
      if (obj instanceof Blob) {
        objectUrlBlobs.set(url, obj);
      }
      return url;
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement
    ) {
      const blob = objectUrlBlobs.get(this.href);
      if (blob) {
        downloads.push({ filename: this.download, blob });
      }
    });

    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    vi.restoreAllMocks();
  });

  it('enables Export ZIP and downloads a valid firmware archive with panel.yaml and secrets.yaml.example', async () => {
    await act(async () => {
      root.render(<EditorExportHarness />);
    });

    const buttons = Array.from(container.querySelectorAll<HTMLButtonElement>('button'));
    const exportZipBtn = buttons.find((btn) => btn.textContent?.includes('Export ZIP'));
    expect(exportZipBtn).toBeDefined();
    expect(exportZipBtn!.disabled).toBe(false);
    expect(exportZipBtn!.textContent).not.toContain('TODO');

    await act(async () => {
      exportZipBtn!.click();
      await vi.waitFor(() => {
        expect(downloads).toHaveLength(1);
      });
    });

    expect(exportZipBtn!.disabled).toBe(false);
    expect(downloads[0].filename).toBe('hallway-touch-firmware.zip');
    expect(downloads[0].blob.type).toBe('application/zip');

    const zipBytes = await readBlobBytes(downloads[0].blob);
    const unpacked = await readZipArchive(zipBytes);
    expect(Array.from(unpacked.keys())).toEqual([PANEL_YAML_FILENAME, SECRETS_EXAMPLE_FILENAME]);

    const expectedProject = makeDeterministicProject();
    const decodedYaml = new TextDecoder().decode(unpacked.get(PANEL_YAML_FILENAME));
    expect(decodedYaml).toBe(generatePanelYaml(expectedProject));

    const decodedSecrets = new TextDecoder().decode(unpacked.get(SECRETS_EXAMPLE_FILENAME));
    expect(decodedSecrets).toContain('wifi_ssid:');
    expect(decodedSecrets).toContain('wifi_password:');
  });

  it('downloads standalone panel.yaml from both the header Export YAML button and Live YAML tab', async () => {
    await act(async () => {
      root.render(<EditorExportHarness />);
    });

    const expectedYaml = generatePanelYaml(makeDeterministicProject());

    const headerExportYamlBtn = Array.from(
      container.querySelectorAll<HTMLButtonElement>('button')
    ).find((btn) => btn.textContent?.includes('Export YAML'));
    expect(headerExportYamlBtn).toBeDefined();

    await act(async () => {
      headerExportYamlBtn!.click();
    });

    expect(downloads).toHaveLength(1);
    expect(downloads[0].filename).toBe('panel.yaml');
    expect(new TextDecoder().decode(await readBlobBytes(downloads[0].blob))).toBe(expectedYaml);

    const liveYamlTabBtn = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
      (btn) => btn.textContent?.includes('Live YAML')
    );
    expect(liveYamlTabBtn).toBeDefined();

    await act(async () => {
      liveYamlTabBtn!.click();
    });

    const sidebarDownloadBtn = Array.from(
      container.querySelectorAll<HTMLButtonElement>('button')
    ).find((btn) => btn.textContent?.trim() === 'Download');
    expect(sidebarDownloadBtn).toBeDefined();

    await act(async () => {
      sidebarDownloadBtn!.click();
    });

    expect(downloads).toHaveLength(2);
    expect(downloads[1].filename).toBe('panel.yaml');
    expect(new TextDecoder().decode(await readBlobBytes(downloads[1].blob))).toBe(expectedYaml);
  });

  it('mounts inside .stitch-dark-shell with .stitch-cta-glow reserved for Export ZIP and no TODO placeholders', async () => {
    await act(async () => {
      root.render(<EditorExportHarness />);
    });

    const shell = container.querySelector('.stitch-dark-shell');
    expect(shell).not.toBeNull();

    const glowButtons = Array.from(container.querySelectorAll('.stitch-cta-glow'));
    expect(glowButtons).toHaveLength(1);
    expect(glowButtons[0].textContent).toContain('Export ZIP');
    expect(container.textContent).not.toContain('TODO');

    // Quick-add a tile so it becomes selected and opens the Tile Inspector
    const addCeilingBtn = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Add Ceiling Light to canvas"]'
    );
    expect(addCeilingBtn).not.toBeNull();

    await act(async () => {
      addCeilingBtn!.click();
    });

    expect(container.textContent).toContain('Slot (0, 0) · 1×1');
    expect(container.textContent).not.toContain('TODO');
  });

  it('configures API & OTA encryption key, plaintext migration, !secret ZIP export, and Off mode from Project Settings', async () => {
    const initialProject = makeDeterministicProject();
    await act(async () => {
      root.render(<EditorExportHarness initialProject={initialProject} />);
    });

    const keyInput = container.querySelector<HTMLInputElement>('#settings-encryption-key');
    expect(keyInput).not.toBeNull();
    expect(keyInput!.value).toBe('AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=');

    const pastedKey = 'BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB=';
    const setNativeValue = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value'
    )!.set!;

    await act(async () => {
      setNativeValue.call(keyInput!, `key: "${pastedKey}"`);
      keyInput!.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(keyInput!.value).toBe(pastedKey);

    const migrationCheckbox = container.querySelector<HTMLInputElement>(
      '#settings-ota-plaintext-migration'
    );
    expect(migrationCheckbox).not.toBeNull();
    expect(migrationCheckbox!.checked).toBe(false);

    await act(async () => {
      migrationCheckbox!.click();
    });
    expect(migrationCheckbox!.checked).toBe(true);

    const liveYamlTabBtn = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
      (btn) => btn.textContent?.includes('Live YAML')
    );
    await act(async () => {
      liveYamlTabBtn!.click();
    });
    expect(container.querySelector('pre code')?.textContent).toContain(`key: "${pastedKey}"`);
    expect(container.querySelector('pre code')?.textContent).toContain(
      'allow_plaintext_upload: true'
    );

    const inspectorTabBtn = Array.from(
      container.querySelectorAll<HTMLButtonElement>('button')
    ).find((btn) => btn.textContent?.includes('Inspector'));
    await act(async () => {
      inspectorTabBtn!.click();
    });

    const secretModeBtn = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
      (btn) => btn.textContent?.trim() === '!secret'
    );
    await act(async () => {
      secretModeBtn!.click();
    });

    const secretInput = container.querySelector<HTMLInputElement>('#settings-encryption-secret');
    expect(secretInput).not.toBeNull();
    await act(async () => {
      setNativeValue.call(secretInput!, 'office_victor_key');
      secretInput!.dispatchEvent(new Event('input', { bubbles: true }));
    });

    const exportZipBtn = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
      (btn) => btn.textContent?.includes('Export ZIP')
    );
    await act(async () => {
      exportZipBtn!.click();
      await vi.waitFor(() => {
        expect(downloads).toHaveLength(1);
      });
    });

    const unpacked = await readZipArchive(await readBlobBytes(downloads[0].blob));
    const zipYaml = new TextDecoder().decode(unpacked.get(PANEL_YAML_FILENAME));
    const zipSecrets = new TextDecoder().decode(unpacked.get(SECRETS_EXAMPLE_FILENAME));
    expect(zipYaml).toContain('key: !secret office_victor_key');
    expect(zipYaml).toContain('allow_plaintext_upload: true');
    expect(zipSecrets).toContain(`office_victor_key: "${pastedKey}"`);

    const offModeBtn = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
      (btn) => btn.textContent?.trim() === 'Off'
    );
    await act(async () => {
      offModeBtn!.click();
      liveYamlTabBtn!.click();
    });
    const offYaml = container.querySelector('pre code')?.textContent ?? '';
    expect(offYaml).not.toContain('encryption:');
    expect(offYaml).not.toContain('allow_plaintext_upload');
  });

  it('configures Static IP, Fast Wi-Fi connect, and Wi-Fi Power Save from Project Settings', async () => {
    await act(async () => {
      root.render(<EditorExportHarness />);
    });

    const setNativeValue = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value'
    )!.set!;

    const staticIpBtn = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
      (btn) => btn.textContent?.trim() === 'Static IP'
    );
    expect(staticIpBtn).toBeDefined();

    await act(async () => {
      staticIpBtn!.click();
    });

    const staticIpInput = container.querySelector<HTMLInputElement>('#settings-wifi-static-ip');
    const gatewayInput = container.querySelector<HTMLInputElement>('#settings-wifi-gateway');
    const subnetInput = container.querySelector<HTMLInputElement>('#settings-wifi-subnet');
    const fastConnectCheckbox = container.querySelector<HTMLInputElement>(
      '#settings-wifi-fast-connect'
    );
    expect(staticIpInput).not.toBeNull();
    expect(gatewayInput).not.toBeNull();
    expect(subnetInput).not.toBeNull();
    expect(subnetInput!.value).toBe('255.255.255.0');
    expect(fastConnectCheckbox).not.toBeNull();
    expect(fastConnectCheckbox!.checked).toBe(false);

    await act(async () => {
      setNativeValue.call(staticIpInput!, '192.168.10.50');
      staticIpInput!.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => {
      staticIpInput!.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    });

    // Blur auto-fills .1 gateway when gateway was empty
    expect(gatewayInput!.value).toBe('192.168.10.1');
    expect(container.textContent).toContain('Host: hallway-touch.local · 192.168.10.50');

    await act(async () => {
      fastConnectCheckbox!.click();
    });
    expect(fastConnectCheckbox!.checked).toBe(true);

    const lightPowerBtn = Array.from(
      container.querySelectorAll<HTMLButtonElement>('[aria-label="Wi-Fi Power Save"] button')
    ).find((btn) => btn.textContent?.trim() === 'Light');
    expect(lightPowerBtn).toBeDefined();
    await act(async () => {
      lightPowerBtn!.click();
    });

    expect(container.querySelectorAll('.stitch-cta-glow')).toHaveLength(1);

    const exportZipBtn = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
      (btn) => btn.textContent?.includes('Export ZIP')
    );
    await act(async () => {
      exportZipBtn!.click();
      await vi.waitFor(() => {
        expect(downloads).toHaveLength(1);
      });
    });

    const unpacked = await readZipArchive(await readBlobBytes(downloads[0].blob));
    const zipYaml = new TextDecoder().decode(unpacked.get(PANEL_YAML_FILENAME));
    expect(zipYaml).toContain(
      [
        'wifi:',
        '  ssid: !secret wifi_ssid',
        '  password: !secret wifi_password',
        '  power_save_mode: light',
        '  fast_connect: true',
        '  manual_ip:',
        '    static_ip: 192.168.10.50',
        '    gateway: 192.168.10.1',
        '    subnet: 255.255.255.0',
      ].join('\n')
    );
  });
});
