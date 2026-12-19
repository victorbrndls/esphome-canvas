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

interface ScriptedWsResponse {
  states?: unknown[];
  areas?: unknown[];
  devices?: unknown[];
  entities?: unknown;
  failOnOpen?: boolean;
}

function installMockWebSocket(scripts: ScriptedWsResponse[]) {
  let callIndex = 0;
  const instances: Array<{ url: string; close: () => void }> = [];

  class ScriptedWebSocket {
    readyState = 0;
    onopen: ((event: unknown) => void) | null = null;
    onmessage: ((event: { data: string }) => void) | null = null;
    onerror: ((event: unknown) => void) | null = null;
    onclose: ((event: { code?: number }) => void) | null = null;
    private instanceIndex: number;

    constructor(url: string) {
      this.instanceIndex = Math.min(callIndex, scripts.length - 1);
      callIndex += 1;
      instances.push({ url, close: () => this.close() });

      queueMicrotask(() => {
        const script = scripts[this.instanceIndex] ?? { states: [] };
        if (script.failOnOpen) {
          this.onerror?.({});
          this.readyState = 3;
          this.onclose?.({ code: 1006 });
          return;
        }
        this.readyState = 1;
        this.onopen?.({});
        this.onmessage?.({ data: JSON.stringify({ type: 'auth_required' }) });
      });
    }

    send(raw: string): void {
      const msg = JSON.parse(raw) as { id?: number; type?: string };
      if (msg.type === 'auth') {
        queueMicrotask(() => {
          this.onmessage?.({ data: JSON.stringify({ type: 'auth_ok' }) });
        });
        return;
      }
      if (typeof msg.id !== 'number') {
        return;
      }

      const id = msg.id;
      const script = scripts[this.instanceIndex] ?? { states: [] };
      let result: unknown = [];
      if (msg.type === 'get_states') {
        result = script.states ?? [];
      } else if (msg.type === 'config/area_registry/list') {
        result = script.areas ?? [];
      } else if (msg.type === 'config/device_registry/list') {
        result = script.devices ?? [];
      } else if (msg.type === 'config/entity_registry/list_for_display') {
        result = script.entities ?? { entity_categories: {}, entities: [] };
      } else if (msg.type === 'subscribe_events') {
        result = null;
      }

      queueMicrotask(() => {
        this.onmessage?.({
          data: JSON.stringify({ id, type: 'result', success: true, result }),
        });
      });
    }

    close(): void {
      this.readyState = 3;
      this.onclose?.({ code: 1000 });
    }
  }

  globalThis.WebSocket = ScriptedWebSocket as unknown as typeof WebSocket;
  return {
    getInstances: () => instances,
    setNextScript: (nextScript: ScriptedWsResponse) => {
      scripts[Math.max(0, callIndex - 1)] = nextScript;
      scripts.push(nextScript);
    },
  };
}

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
  const originalWebSocket = globalThis.WebSocket;

  beforeEach(() => {
    localStorage.clear();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    globalThis.WebSocket = originalWebSocket;
    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('connects to live HA via WebSocket without CORS prompts, refreshes entities, handles errors, and disconnects back to mock catalog', async () => {
    const wsControl = installMockWebSocket([
      {
        areas: [{ area_id: 'patio', name: 'Patio' }],
        entities: {
          entity_categories: {},
          entities: [{ ei: 'light.churrasqueira_dimmer', ai: 'patio' }],
        },
        states: [
          {
            entity_id: 'light.churrasqueira_dimmer',
            state: 'on',
            attributes: {
              friendly_name: 'Churrasqueira Dimmer',
              supported_color_modes: ['brightness'],
              brightness: 204,
            },
          },
        ],
      },
    ]);

    await act(async () => {
      root.render(<SidebarHarness />);
    });

    // Starts in Mock HA Catalog mode without Panel Controls / Theme Toggle
    expect(container.textContent).not.toContain('Panel Controls');
    expect(container.textContent).not.toContain('Theme Toggle');
    expect(container.textContent).toContain('Mock HA Catalog');
    expect(container.textContent).toContain('Ceiling Light');

    // Open Connect HA picker modal and submit live WebSocket credentials
    await act(async () => {
      findButtonByText(container, 'Connect HA').click();
    });

    const dialog = container.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull();
    expect(dialog!.textContent).toContain('ZERO CORS');
    expect(dialog!.textContent).not.toContain('configuration.yaml');

    const urlInput = container.querySelector('#sidebar-ha-url') as HTMLInputElement;
    const tokenInput = container.querySelector('#sidebar-ha-token') as HTMLInputElement;

    await act(async () => {
      setInputValue(urlInput, 'http://homeassistant.local:8123');
      setInputValue(tokenInput, 'live-token-abc');
    });

    await act(async () => {
      findButtonByText(dialog as HTMLElement, 'Connect').click();
      await new Promise((r) => setTimeout(r, 15));
    });

    expect(wsControl.getInstances()[0].url).toBe('ws://homeassistant.local:8123/api/websocket');
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(container.textContent).toContain('Live HA (1)');
    expect(container.textContent).toContain('Churrasqueira Dimmer');
    expect(container.textContent).toContain('Patio');
    expect(localStorage.getItem(HA_URL_STORAGE_KEY)).toBe('http://homeassistant.local:8123');
    expect(localStorage.getItem(HA_TOKEN_STORAGE_KEY)).toBe('live-token-abc');

    // Refresh loads updated entities over the active WebSocket session
    wsControl.setNextScript({
      areas: [{ area_id: 'patio', name: 'Patio' }],
      entities: {
        entity_categories: {},
        entities: [
          { ei: 'light.churrasqueira_dimmer', ai: 'patio' },
          { ei: 'sensor.patio_temp', ai: 'patio' },
        ],
      },
      states: [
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
      ],
    });

    const refreshBtn = container.querySelector(
      'button[aria-label="Refresh Home Assistant entities"]'
    ) as HTMLButtonElement;
    await act(async () => {
      refreshBtn.click();
      await new Promise((r) => setTimeout(r, 15));
    });

    expect(container.textContent).toContain('Live HA (2)');
    expect(container.textContent).toContain('Patio Temp');
    expect(container.textContent).toContain('26.1 °C');

    // Subsequent network failure shows error card with Entity Snapshot fallback and no CORS snippet
    installMockWebSocket([{ failOnOpen: true }]);
    await act(async () => {
      findButtonByText(container, 'Disconnect').click();
    });
    await act(async () => {
      findButtonByText(container, 'Connect HA').click();
    });
    const retryDialog = container.querySelector('[role="dialog"]') as HTMLElement;
    await act(async () => {
      setInputValue(container.querySelector('#sidebar-ha-url') as HTMLInputElement, 'http://homeassistant.local:8123');
      setInputValue(container.querySelector('#sidebar-ha-token') as HTMLInputElement, 'live-token-abc');
    });
    await act(async () => {
      findButtonByText(retryDialog, 'Connect').click();
      await new Promise((r) => setTimeout(r, 15));
    });
    const errorAlerts = Array.from(container.querySelectorAll('[role="alert"]'));
    expect(errorAlerts.length).toBeGreaterThan(0);
    expect(errorAlerts[0].textContent).toContain('Could not connect to Home Assistant WebSocket');
    expect(errorAlerts[0].textContent).toContain('Use Entity Snapshot');
    expect(errorAlerts[0].textContent).not.toContain('cors_allowed_origins');
    expect(errorAlerts[0].textContent).not.toContain('configuration.yaml');

    // Disconnect clears stored credentials and restores Mock HA Catalog
    await act(async () => {
      findButtonByText(container, 'Disconnect').click();
    });
    const closeModalBtn = container.querySelector(
      'button[aria-label="Close connection modal"]'
    ) as HTMLButtonElement | null;
    if (closeModalBtn) {
      await act(async () => {
        closeModalBtn.click();
      });
    }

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
    installMockWebSocket([
      {
        states: [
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
        ],
      },
    ]);
    localStorage.setItem(HA_URL_STORAGE_KEY, 'http://homeassistant.local:8123');
    localStorage.setItem(HA_TOKEN_STORAGE_KEY, 'live-token-abc');

    await act(async () => {
      root.render(<SidebarHarness />);
      await new Promise((r) => setTimeout(r, 20));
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

  it('imports an Entity Snapshot from the connection picker modal, persists it, shows HACS planned tab, and disconnects back to mock', async () => {
    await act(async () => {
      root.render(<SidebarHarness />);
    });

    await act(async () => {
      findButtonByText(container, 'Connect HA').click();
    });

    const dialog = container.querySelector('[role="dialog"]') as HTMLElement;
    expect(dialog).not.toBeNull();
    expect(dialog.textContent).toContain('Live WebSocket');
    expect(dialog.textContent).toContain('Entity Snapshot');
    expect(dialog.textContent).toContain('HACS');

    // Inspect HACS Planned tab
    await act(async () => {
      findButtonByText(dialog, 'HACS').click();
    });
    expect(dialog.textContent).toContain('HACS CUSTOM PANEL');
    expect(dialog.textContent).not.toContain('TODO');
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

  it('groups entities by room (alphabetical with Unassigned last), supports collapsing/expanding, and composes Room + Domain filters', async () => {
    await act(async () => {
      root.render(<SidebarHarness />);
    });

    // Room headers are expanded by default and ordered alphabetically with Unassigned last
    const roomHeaders = Array.from(
      container.querySelectorAll<HTMLButtonElement>('section > button[aria-expanded]')
    );
    const roomLabels = roomHeaders.map((btn) => btn.textContent?.trim() ?? '');
    expect(roomLabels.length).toBeGreaterThanOrEqual(6);
    expect(roomLabels[0]).toContain('Bedroom');
    expect(roomLabels[roomLabels.length - 1]).toContain('Unassigned');
    expect(roomHeaders.every((btn) => btn.getAttribute('aria-expanded') === 'true')).toBe(true);

    // Collapse Kitchen section
    const kitchenBtn = roomHeaders.find((btn) => btn.textContent?.includes('Kitchen'))!;
    await act(async () => {
      kitchenBtn.click();
    });
    expect(kitchenBtn.getAttribute('aria-expanded')).toBe('false');
    expect(container.textContent).not.toContain('Espresso Machine');

    // Search force-expands matching collapsed room
    const searchInput = container.querySelector('input[aria-label="Search entities"]') as HTMLInputElement;
    await act(async () => {
      setInputValue(searchInput, 'Espresso');
    });
    expect(container.textContent).toContain('Espresso Machine');

    await act(async () => {
      setInputValue(searchInput, '');
    });
    expect(container.textContent).not.toContain('Espresso Machine');

    // Collapse all / Expand all toggle
    await act(async () => {
      findButtonByText(container, 'Collapse all').click();
    });
    expect(container.textContent).not.toContain('Ceiling Light');

    await act(async () => {
      findButtonByText(container, 'Expand all').click();
    });
    expect(container.textContent).toContain('Ceiling Light');

    // Compose Room filter + Domain filter
    const roomSelect = container.querySelector('select[aria-label="Filter by room"]') as HTMLSelectElement;
    await act(async () => {
      roomSelect.value = 'living_room';
      roomSelect.dispatchEvent(new Event('change', { bubbles: true }));
    });

    expect(container.textContent).toContain('Ceiling Light');
    expect(container.textContent).not.toContain('Espresso Machine');
    // Domain counts reflect only Living Room entities (2 lights)
    expect(container.textContent).toContain('Light (2)');

    await act(async () => {
      findButtonByText(container, 'Cover (1)').click();
    });
    expect(container.textContent).toContain('Window Blinds');
    expect(container.textContent).not.toContain('Ceiling Light');
  });
});
