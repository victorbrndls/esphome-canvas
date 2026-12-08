import { act } from 'react';
import { Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useHaCatalog } from '../../hooks/useHaCatalog';
import { HA_TOKEN_STORAGE_KEY, HA_URL_STORAGE_KEY } from '../../storage/haCredentialsStorage';
import { HA_SNAPSHOT_STORAGE_KEY } from '../../storage/haSnapshotStorage';
import {
  CatalogSidebar,
  DEFAULT_LEFT_SIDEBAR_WIDTH,
  LEFT_SIDEBAR_WIDTH_STORAGE_KEY,
  MAX_LEFT_SIDEBAR_WIDTH,
  MIN_LEFT_SIDEBAR_WIDTH,
} from './CatalogSidebar';
import { DRAG_MIME_TYPE } from './dragTypes';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function setInputValue(
  input: HTMLInputElement | HTMLTextAreaElement,
  value: string
) {
  const proto =
    input instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

function findButtonByText(container: HTMLElement, text: string): HTMLButtonElement {
  const buttons = Array.from(container.querySelectorAll('button'));
  const match = buttons.find((btn) => btn.textContent?.includes(text));
  if (!match) {
    throw new Error(`Button containing "${text}" not found`);
  }
  return match;
}

function SidebarHarness() {
  const haCatalog = useHaCatalog();
  return (
    <CatalogSidebar
      haCatalog={haCatalog}
      onStartDrag={vi.fn()}
      onEndDrag={vi.fn()}
      onQuickAddEntity={vi.fn()}
    />
  );
}

describe('CatalogSidebar live HA connection controls', () => {
  let container: HTMLDivElement;
  let root: Root;
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    localStorage.clear();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('connects to live HA, refreshes entities, displays CORS guidance on failure, and disconnects back to mock catalog', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify([
            {
              entity_id: 'light.churrasqueira_dimmer',
              state: 'on',
              attributes: {
                friendly_name: 'Churrasqueira Dimmer',
                supported_color_modes: ['brightness'],
                brightness: 204,
              },
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify([
            {
              entity_id: 'light.churrasqueira_dimmer',
              state: 'on',
              attributes: {
                friendly_name: 'Churrasqueira Dimmer',
                supported_color_modes: ['brightness'],
                brightness: 255,
              },
            },
            {
              entity_id: 'sensor.patio_temp',
              state: '26.1',
              attributes: {
                friendly_name: 'Patio Temp',
                unit_of_measurement: '°C',
              },
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      )
      .mockRejectedValueOnce(new TypeError('Failed to fetch'));

    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await act(async () => {
      root.render(<SidebarHarness />);
    });

    // Starts in Mock HA Catalog mode without Panel Controls / Theme Toggle
    expect(container.textContent).not.toContain('Panel Controls');
    expect(container.textContent).not.toContain('Theme Toggle');
    expect(container.textContent).toContain('Mock HA Catalog');
    expect(container.textContent).toContain('Ceiling Light');

    // Open Connect HA picker modal and submit live API credentials
    await act(async () => {
      findButtonByText(container, 'Connect HA').click();
    });

    const dialog = container.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull();

    const urlInput = container.querySelector('#sidebar-ha-url') as HTMLInputElement;
    const tokenInput = container.querySelector('#sidebar-ha-token') as HTMLInputElement;

    await act(async () => {
      setInputValue(urlInput, 'http://homeassistant.local:8123');
      setInputValue(tokenInput, 'live-token-abc');
    });

    await act(async () => {
      findButtonByText(dialog as HTMLElement, 'Connect').click();
    });

    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(container.textContent).toContain('Live HA (1)');
    expect(container.textContent).toContain('Churrasqueira Dimmer');
    expect(localStorage.getItem(HA_URL_STORAGE_KEY)).toBe('http://homeassistant.local:8123');
    expect(localStorage.getItem(HA_TOKEN_STORAGE_KEY)).toBe('live-token-abc');

    // Refresh loads updated entities
    const refreshBtn = container.querySelector(
      'button[aria-label="Refresh Home Assistant entities"]'
    ) as HTMLButtonElement;
    await act(async () => {
      refreshBtn.click();
    });

    expect(container.textContent).toContain('Live HA (2)');
    expect(container.textContent).toContain('Patio Temp');
    expect(container.textContent).toContain('26.1 °C');

    // Subsequent CORS/network failure displays cors_allowed_origins snippet
    await act(async () => {
      refreshBtn.click();
    });
    expect(container.textContent).toContain('cors_allowed_origins');

    // Disconnect clears stored credentials and restores Mock HA Catalog
    const disconnectBtn = container.querySelector(
      'button[aria-label="Disconnect Home Assistant"]'
    ) as HTMLButtonElement;
    await act(async () => {
      disconnectBtn.click();
    });

    expect(container.textContent).toContain('Mock HA Catalog');
    expect(container.textContent).toContain('Ceiling Light');
    expect(localStorage.getItem(HA_URL_STORAGE_KEY)).toBeNull();
    expect(localStorage.getItem(HA_TOKEN_STORAGE_KEY)).toBeNull();
  });

  it('writes drag payload with copyMove effectAllowed when dragging an entity', async () => {
    const onStartDrag = vi.fn();
    function DragHarness() {
      const haCatalog = useHaCatalog();
      return (
        <CatalogSidebar
          haCatalog={haCatalog}
          onStartDrag={onStartDrag}
          onEndDrag={vi.fn()}
          onQuickAddEntity={vi.fn()}
        />
      );
    }

    await act(async () => {
      root.render(<DragHarness />);
    });

    const entityCard = Array.from(container.querySelectorAll<HTMLElement>('[draggable="true"]')).find(
      (el) => el.textContent?.includes('Ceiling Light')
    );
    expect(entityCard).toBeDefined();

    const store = new Map<string, string>();
    const dataTransfer = {
      effectAllowed: 'uninitialized',
      dropEffect: 'none',
      setData: vi.fn((type: string, value: string) => {
        store.set(type, value);
      }),
      getData: vi.fn((type: string) => store.get(type) ?? ''),
    };

    const dragStartEvent = new Event('dragstart', { bubbles: true, cancelable: true });
    Object.defineProperty(dragStartEvent, 'dataTransfer', { value: dataTransfer });

    await act(async () => {
      entityCard!.dispatchEvent(dragStartEvent);
    });

    expect(dataTransfer.effectAllowed).toBe('copyMove');
    expect(store.get(DRAG_MIME_TYPE)).toBe(
      JSON.stringify({ kind: 'catalog-entity', entityId: 'light.living_room_ceiling' })
    );
    expect(store.get('text/plain')).toBe(
      JSON.stringify({ kind: 'catalog-entity', entityId: 'light.living_room_ceiling' })
    );
    expect(onStartDrag).toHaveBeenCalledWith({
      kind: 'catalog-entity',
      entityId: 'light.living_room_ceiling',
    });
  });

  it('supports resizing the left sidebar via pointer drag, keyboard, double-click reset, and persistence', async () => {
    await act(async () => {
      root.render(<SidebarHarness />);
    });

    const aside = container.querySelector('aside') as HTMLElement;
    const separator = container.querySelector('[role="separator"]') as HTMLElement;
    expect(aside.style.width).toBe(`${DEFAULT_LEFT_SIDEBAR_WIDTH}px`);
    expect(separator.getAttribute('aria-valuenow')).toBe(String(DEFAULT_LEFT_SIDEBAR_WIDTH));

    const createPointerEvent = (type: string, clientX: number) => {
      const EventCtor = window.PointerEvent ?? window.MouseEvent;
      const evt = new EventCtor(type, { bubbles: true, cancelable: true, clientX, button: 0 });
      return evt;
    };

    // Drag wider by +120px -> 440px
    await act(async () => {
      separator.dispatchEvent(createPointerEvent('pointerdown', 320));
    });
    await act(async () => {
      window.dispatchEvent(createPointerEvent('pointermove', 440));
    });
    expect(aside.style.width).toBe('440px');
    expect(localStorage.getItem(LEFT_SIDEBAR_WIDTH_STORAGE_KEY)).toBe('440');

    // Clamp above MAX_LEFT_SIDEBAR_WIDTH
    await act(async () => {
      window.dispatchEvent(createPointerEvent('pointermove', 900));
    });
    expect(aside.style.width).toBe(`${MAX_LEFT_SIDEBAR_WIDTH}px`);

    // Clamp below MIN_LEFT_SIDEBAR_WIDTH
    await act(async () => {
      window.dispatchEvent(createPointerEvent('pointermove', 50));
      window.dispatchEvent(createPointerEvent('pointerup', 50));
    });
    expect(aside.style.width).toBe(`${MIN_LEFT_SIDEBAR_WIDTH}px`);

    // Keyboard ArrowRight, Shift+ArrowLeft, End, Home
    await act(async () => {
      separator.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    });
    expect(aside.style.width).toBe(`${MIN_LEFT_SIDEBAR_WIDTH + 16}px`);
    expect(separator.getAttribute('aria-valuenow')).toBe(String(MIN_LEFT_SIDEBAR_WIDTH + 16));

    await act(async () => {
      separator.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowLeft', shiftKey: true, bubbles: true })
      );
    });
    expect(aside.style.width).toBe(`${MIN_LEFT_SIDEBAR_WIDTH}px`);

    await act(async () => {
      separator.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    });
    expect(aside.style.width).toBe(`${MAX_LEFT_SIDEBAR_WIDTH}px`);

    await act(async () => {
      separator.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
    });
    expect(aside.style.width).toBe(`${MIN_LEFT_SIDEBAR_WIDTH}px`);

    // Double-click resets to default width (320px)
    await act(async () => {
      separator.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    });
    expect(aside.style.width).toBe(`${DEFAULT_LEFT_SIDEBAR_WIDTH}px`);

    // Persisted width is restored on remount
    await act(async () => {
      separator.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, bubbles: true }));
    });
    expect(aside.style.width).toBe(`${DEFAULT_LEFT_SIDEBAR_WIDTH + 32}px`);

    act(() => {
      root.unmount();
    });
    root = createRoot(container);
    await act(async () => {
      root.render(<SidebarHarness />);
    });
    const remountedAside = container.querySelector('aside') as HTMLElement;
    expect(remountedAside.style.width).toBe(`${DEFAULT_LEFT_SIDEBAR_WIDTH + 32}px`);
  });

  it('hides diagnostic/config entities by default and allows toggling them visible', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify([
          {
            entity_id: 'switch.0xa4c13803ae3d33cb',
            state: 'off',
            attributes: { friendly_name: 'Plug (A)' },
          },
          {
            entity_id: 'button.plug_a_identify',
            state: 'unknown',
            attributes: { friendly_name: 'Plug (A) Identify', device_class: 'identify' },
          },
          {
            entity_id: 'switch.0xa4c13803ae3d33cb_child_lock',
            state: 'off',
            attributes: { friendly_name: 'Plug (A) Child lock' },
          },
          {
            entity_id: 'binary_sensor.door_sensor_g_tamper',
            state: 'on',
            attributes: { friendly_name: 'Door Sensor (G) Tamper', device_class: 'tamper' },
          },
          {
            entity_id: 'sensor.0xa4c138fea3fbe8f8_temperature',
            state: 'unavailable',
            attributes: {
              friendly_name: 'Motion Sensor MM B Temperature',
              device_class: 'temperature',
              unit_of_measurement: '°C',
              restored: true,
            },
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    localStorage.setItem(HA_URL_STORAGE_KEY, 'http://homeassistant.local:8123');
    localStorage.setItem(HA_TOKEN_STORAGE_KEY, 'live-token-abc');

    await act(async () => {
      root.render(<SidebarHarness />);
    });

    // Header shows total live entities (5), domain All pill shows visible count (1)
    expect(container.textContent).toContain('Live HA (5)');
    expect(container.textContent).toContain('All (1)');
    expect(container.textContent).toContain('Plug (A)');
    expect(container.textContent).not.toContain('Plug (A) Identify');
    expect(container.textContent).not.toContain('Plug (A) Child lock');
    expect(container.textContent).not.toContain('Door Sensor (G) Tamper');
    expect(container.textContent).not.toContain('Motion Sensor MM B Temperature');

    const toggleDiagBtn = container.querySelector(
      'button[aria-label="Toggle diagnostic and config entities"]'
    ) as HTMLButtonElement;
    expect(toggleDiagBtn.textContent).toContain('Config/diag hidden (4)');

    await act(async () => {
      toggleDiagBtn.click();
    });

    expect(container.textContent).toContain('All (5)');
    expect(container.textContent).toContain('Plug (A) Identify');
    expect(container.textContent).toContain('Plug (A) Child lock');
    expect(container.textContent).toContain('Door Sensor (G) Tamper');
    expect(container.textContent).toContain('Motion Sensor MM B Temperature');

    await act(async () => {
      toggleDiagBtn.click();
    });
    expect(container.textContent).toContain('All (1)');
    expect(container.textContent).not.toContain('Plug (A) Identify');
  });

  it('imports an Entity Snapshot from the connection picker modal, persists it, shows HACS TODO tab, and disconnects back to mock', async () => {
    await act(async () => {
      root.render(<SidebarHarness />);
    });

    await act(async () => {
      findButtonByText(container, 'Connect HA').click();
    });

    const dialog = container.querySelector('[role="dialog"]') as HTMLElement;
    expect(dialog).not.toBeNull();
    expect(dialog.textContent).toContain('HTTPS / Live API');
    expect(dialog.textContent).toContain('Entity Snapshot');
    expect(dialog.textContent).toContain('HACS');

    // Inspect HACS Planned tab
    await act(async () => {
      findButtonByText(dialog, 'HACS').click();
    });
    expect(dialog.textContent).toContain('TODO · COMING SOON');
    expect(dialog.textContent).toContain('Run ESPHome Canvas directly inside Home Assistant');

    // Jump to Entity Snapshot via the HACS shortcut button
    await act(async () => {
      findButtonByText(dialog, 'Use Entity Snapshot now').click();
    });

    const snapshotTextarea = dialog.querySelector('#ha-snapshot-json') as HTMLTextAreaElement;
    expect(snapshotTextarea).not.toBeNull();

    await act(async () => {
      setInputValue(
        snapshotTextarea,
        JSON.stringify([
          {
            entity_id: 'light.patio_pergola',
            state: 'on',
            attributes: {
              friendly_name: 'Patio Pergola',
              supported_color_modes: ['brightness'],
              brightness: 153,
            },
          },
        ])
      );
    });

    await act(async () => {
      findButtonByText(dialog, 'Import Entities').click();
    });

    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(container.textContent).toContain('HA Snapshot (1)');
    expect(container.textContent).toContain('Patio Pergola');
    expect(localStorage.getItem(HA_SNAPSHOT_STORAGE_KEY)).not.toBeNull();

    // Remount restores snapshot without hitting network
    act(() => {
      root.unmount();
    });
    root = createRoot(container);
    await act(async () => {
      root.render(<SidebarHarness />);
    });
    expect(container.textContent).toContain('HA Snapshot (1)');
    expect(container.textContent).toContain('Patio Pergola');

    // Disconnect clears snapshot and restores Mock HA Catalog
    const disconnectBtn = container.querySelector(
      'button[aria-label="Disconnect Home Assistant"]'
    ) as HTMLButtonElement;
    await act(async () => {
      disconnectBtn.click();
    });

    expect(container.textContent).toContain('Mock HA Catalog');
    expect(localStorage.getItem(HA_SNAPSHOT_STORAGE_KEY)).toBeNull();
  });
});
