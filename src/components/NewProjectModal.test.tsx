import { act } from 'react';
import { Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MOCK_HA_AREAS, MOCK_HA_ENTITIES } from '../data/mockEntities';
import { HaCatalogState } from '../hooks/useHaCatalog';
import { HA_TOKEN_STORAGE_KEY, HA_URL_STORAGE_KEY } from '../storage/haCredentialsStorage';
import { NewProjectFormValues, NewProjectModal } from './NewProjectModal';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function createMockHaCatalog(overrides: Partial<HaCatalogState> = {}): HaCatalogState {
  const entities = overrides.entities ?? MOCK_HA_ENTITIES;
  return {
    status: 'disconnected',
    mode: 'mock',
    haUrl: null,
    entities,
    areas: MOCK_HA_AREAS,
    entitiesById: new Map(entities.map((e) => [e.entityId, e])),
    error: null,
    isReconnecting: false,
    lastSyncedAt: null,
    connect: vi.fn(async () => ({
      ok: true as const,
      url: 'http://ha.local:8123',
      entities: [],
      areas: [],
      totalRawStates: 0,
    })),
    importSnapshot: vi.fn(() => ({
      ok: true as const,
      entities: [],
      totalRawStates: 0,
    })),
    refresh: vi.fn(async () => null),
    disconnect: vi.fn(),
    ...overrides,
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

describe('NewProjectModal 3-step onboarding', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    localStorage.clear();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('walks through Board -> Grid/Header/Theme -> Skip HA and emits customized project values', async () => {
    const onCreate = vi.fn<(values: NewProjectFormValues) => void>();
    const haCatalog = createMockHaCatalog();

    await act(async () => {
      root.render(
        <NewProjectModal
          isOpen
          haCatalog={haCatalog}
          onClose={vi.fn()}
          onCreate={onCreate}
        />
      );
    });

    // Step 1 shows board resolution, aspect ratio, diagonal, and display type
    expect(container.textContent).toContain('480×480');
    expect(container.textContent).toContain('1:1');
    expect(container.textContent).toContain('4.0"');
    expect(container.textContent).toContain('Square RGB IPS');

    const nameInput = container.querySelector('#project-name-input') as HTMLInputElement;
    await act(async () => {
      setInputValue(nameInput, 'Churrasqueira');
    });

    await act(async () => {
      findButtonByText(container, 'Next: Settings').click();
    });

    // Step 2 allows custom grid dimensions, header toggle, and theme selection
    const colsInput = container.querySelector('#wizard-grid-cols') as HTMLInputElement;
    const rowsInput = container.querySelector('#wizard-grid-rows') as HTMLInputElement;
    const headerCheckbox = container.querySelector('input[type="checkbox"]') as HTMLInputElement;

    await act(async () => {
      setInputValue(colsInput, '3');
      setInputValue(rowsInput, '5');
      headerCheckbox.click();
      findButtonByText(container, 'Light').click();
    });

    await act(async () => {
      findButtonByText(container, 'Next: Home Assistant').click();
    });

    // Step 3 is skippable
    expect(container.textContent).toContain('Connect Home Assistant (Optional)');
    await act(async () => {
      findButtonByText(container, 'Skip & Use Mock Catalog').click();
    });

    expect(onCreate).toHaveBeenCalledTimes(1);
    expect(onCreate).toHaveBeenCalledWith({
      name: 'Churrasqueira',
      boardId: 'guition-esp32-4848s040c-i',
      cols: 3,
      rows: 5,
      showHeader: false,
      theme: 'light',
    });
    expect(localStorage.getItem(HA_URL_STORAGE_KEY)).toBeNull();
    expect(localStorage.getItem(HA_TOKEN_STORAGE_KEY)).toBeNull();
  });

  it('stays on Step 3 with error guidance on connection failure and creates project once connection succeeds', async () => {
    const onCreate = vi.fn<(values: NewProjectFormValues) => void>();
    const connectMock = vi
      .fn<HaCatalogState['connect']>()
      .mockResolvedValueOnce({
        ok: false,
        error: {
          kind: 'auth',
          statusCode: 401,
          title: 'Authentication failed (HTTP 401)',
          detail: 'Home Assistant rejected the Bearer token.',
        },
      })
      .mockResolvedValueOnce({
        ok: true,
        url: 'http://ha.local:8123',
        entities: [],
        areas: [],
        totalRawStates: 0,
      });

    const haCatalog = createMockHaCatalog({ connect: connectMock });

    await act(async () => {
      root.render(
        <NewProjectModal
          isOpen
          haCatalog={haCatalog}
          onClose={vi.fn()}
          onCreate={onCreate}
        />
      );
    });

    await act(async () => {
      findButtonByText(container, 'Next: Settings').click();
    });
    await act(async () => {
      findButtonByText(container, 'Next: Home Assistant').click();
    });

    const urlInput = container.querySelector('#wizard-ha-url') as HTMLInputElement;
    const tokenInput = container.querySelector('#wizard-ha-token') as HTMLInputElement;

    await act(async () => {
      setInputValue(urlInput, 'http://ha.local:8123');
      setInputValue(tokenInput, 'bad-token');
    });

    await act(async () => {
      findButtonByText(container, 'Connect & Create Project').click();
    });

    expect(connectMock).toHaveBeenCalledWith('http://ha.local:8123', 'bad-token');
    expect(onCreate).not.toHaveBeenCalled();
    expect(container.textContent).toContain('Authentication failed (HTTP 401)');

    await act(async () => {
      setInputValue(tokenInput, 'valid-token');
    });
    await act(async () => {
      findButtonByText(container, 'Connect & Create Project').click();
    });

    expect(connectMock).toHaveBeenCalledWith('http://ha.local:8123', 'valid-token');
    expect(onCreate).toHaveBeenCalledTimes(1);
  });

  it('supports importing an Entity Snapshot and inspecting the HACS planned tab on Step 3', async () => {
    const onCreate = vi.fn<(values: NewProjectFormValues) => void>();
    const importSnapshotMock = vi
      .fn<HaCatalogState['importSnapshot']>()
      .mockReturnValueOnce({
        ok: false,
        error: 'Invalid JSON.',
      })
      .mockReturnValueOnce({
        ok: true,
        entities: [],
        totalRawStates: 1,
      });

    const haCatalog = createMockHaCatalog({ importSnapshot: importSnapshotMock });

    await act(async () => {
      root.render(
        <NewProjectModal
          isOpen
          haCatalog={haCatalog}
          onClose={vi.fn()}
          onCreate={onCreate}
        />
      );
    });

    await act(async () => {
      findButtonByText(container, 'Next: Settings').click();
    });
    await act(async () => {
      findButtonByText(container, 'Next: Home Assistant').click();
    });

    await act(async () => {
      findButtonByText(container, 'HACS').click();
    });
    expect(container.textContent).toContain('HACS CUSTOM PANEL');
    expect(container.textContent).not.toContain('TODO');

    await act(async () => {
      findButtonByText(container, 'Entity Snapshot').click();
    });

    const textarea = container.querySelector('#ha-snapshot-json') as HTMLTextAreaElement;
    await act(async () => {
      setInputValue(textarea, '{not-json');
    });
    await act(async () => {
      findButtonByText(container, 'Import & Create Project').click();
    });
    expect(onCreate).not.toHaveBeenCalled();
    expect(container.textContent).toContain('Invalid JSON.');

    await act(async () => {
      setInputValue(textarea, '[{"entity_id":"light.hall","state":"on"}]');
    });
    await act(async () => {
      findButtonByText(container, 'Import & Create Project').click();
    });
    expect(importSnapshotMock).toHaveBeenCalledTimes(2);
    expect(onCreate).toHaveBeenCalledTimes(1);
  });
});
