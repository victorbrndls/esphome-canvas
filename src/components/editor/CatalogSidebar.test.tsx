import { act } from 'react';
import { Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useHaCatalog } from '../../hooks/useHaCatalog';
import { HA_TOKEN_STORAGE_KEY, HA_URL_STORAGE_KEY } from '../../storage/haCredentialsStorage';
import { CatalogSidebar } from './CatalogSidebar';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function setInputValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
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
      onQuickAddControl={vi.fn()}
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

    // Starts in Mock HA Catalog mode
    expect(container.textContent).toContain('Mock HA Catalog');
    expect(container.textContent).toContain('Ceiling Light');

    // Open Connect HA form and submit credentials
    await act(async () => {
      findButtonByText(container, 'Connect HA').click();
    });

    const urlInput = container.querySelector('#sidebar-ha-url') as HTMLInputElement;
    const tokenInput = container.querySelector('#sidebar-ha-token') as HTMLInputElement;

    await act(async () => {
      setInputValue(urlInput, 'http://homeassistant.local:8123');
      setInputValue(tokenInput, 'live-token-abc');
    });

    await act(async () => {
      findButtonByText(container, 'Connect').click();
    });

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
});
