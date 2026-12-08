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

function EditorExportHarness() {
  const haCatalog = useHaCatalog();
  const [project, setProject] = useState<CanvasProject>(() =>
    createNewProject({
      name: 'Hallway Touch',
      deviceName: 'hallway-touch',
      cols: 4,
      rows: 4,
    })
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

    const expectedProject = createNewProject({
      name: 'Hallway Touch',
      deviceName: 'hallway-touch',
      cols: 4,
      rows: 4,
    });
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

    const expectedYaml = generatePanelYaml(
      createNewProject({
        name: 'Hallway Touch',
        deviceName: 'hallway-touch',
        cols: 4,
        rows: 4,
      })
    );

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
});
