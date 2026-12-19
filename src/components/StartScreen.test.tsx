import { act } from 'react';
import { Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MOCK_HA_AREAS, MOCK_HA_ENTITIES } from '../data/mockEntities';
import { HaCatalogState } from '../hooks/useHaCatalog';
import { listProjects, saveProject } from '../storage/projectStorage';
import { CanvasProject, createNewProject } from '../types/project';
import { StartScreen } from './StartScreen';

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

function findButtonByText(container: HTMLElement, text: string): HTMLButtonElement {
  const buttons = Array.from(container.querySelectorAll('button'));
  const match = buttons.find((btn) => btn.textContent?.includes(text));
  if (!match) {
    throw new Error(`Button containing "${text}" not found`);
  }
  return match;
}

describe('StartScreen', () => {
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

  it('renders the Stitch hero, live 480x480 simulator, workflow steps, controls, and board presets when empty', async () => {
    const onOpenProject = vi.fn<(project: CanvasProject) => void>();

    await act(async () => {
      root.render(
        <StartScreen haCatalog={createMockHaCatalog()} onOpenProject={onOpenProject} />
      );
    });

    expect(container.textContent).toContain(
      'A control panel for every room. Built in your browser.'
    );
    expect(container.textContent).toContain('GUITION 4.0" · 480×480 · LIVE SIMULATOR');
    expect(container.textContent).toContain('Set up a panel in three steps.');
    expect(container.textContent).toContain('Controls that feel familiar from across the room.');
    expect(container.textContent).toContain('Thermostats & HVAC');
    expect(container.textContent).toContain('light · switch · input_boolean · automation');
    expect(
      container.querySelector('a[href="https://github.com/victorbrndls/esphome-canvas"]')
    ).not.toBeNull();
    expect(container.textContent).toContain('Guition 4.0" Square');
    expect(container.textContent).toContain('WT32-SC01 Plus');
    expect(container.textContent).toContain('Waveshare 5.0" Touch');
    expect(container.textContent).toContain('No panels saved in this browser yet.');
    expect(onOpenProject).not.toHaveBeenCalled();
  });

  it('allows toggling the live hero panel theme and opening the showcase project in the editor', async () => {
    const onOpenProject = vi.fn<(project: CanvasProject) => void>();

    await act(async () => {
      root.render(
        <StartScreen haCatalog={createMockHaCatalog()} onOpenProject={onOpenProject} />
      );
    });

    const screenEl = container.querySelector('[data-testid="hero-panel-screen"]') as HTMLElement;
    expect(screenEl.dataset.panelTheme).toBe('dark');

    // Toggle simulated panel to Light theme
    await act(async () => {
      findButtonByText(container, 'Light').click();
    });
    expect(screenEl.dataset.panelTheme).toBe('light');

    // Interact with a tile in the simulator without navigating away
    const ceilingTile = container.querySelector('[data-tile-id="tile-ceiling-light"]') as HTMLElement;
    expect(ceilingTile).toBeTruthy();
    await act(async () => {
      ceilingTile.click();
    });
    expect(onOpenProject).not.toHaveBeenCalled();

    // Open the showcase room in the editor preserving the selected theme
    await act(async () => {
      findButtonByText(container, 'Edit this room').click();
    });

    expect(onOpenProject).toHaveBeenCalledTimes(1);
    const opened = onOpenProject.mock.calls[0][0];
    expect(opened.theme).toBe('light');
    expect(opened.pages[0].tiles).toHaveLength(13);
    expect(listProjects()).toHaveLength(1);
  });

  it('renders saved projects and supports duplicate, open, and delete actions', async () => {
    const saved = saveProject(
      createNewProject({
        name: 'Kitchen Wall',
        cols: 4,
        rows: 4,
        theme: 'dark',
      })
    );
    const onOpenProject = vi.fn<(project: CanvasProject) => void>();

    await act(async () => {
      root.render(
        <StartScreen haCatalog={createMockHaCatalog()} onOpenProject={onOpenProject} />
      );
    });

    expect(container.textContent).toContain('YOUR SAVED PANELS');
    expect(container.textContent).toContain('Kitchen Wall');
    expect(container.textContent).toContain('kitchen-wall.local');

    // Duplicate
    const duplicateBtn = container.querySelector(
      `button[aria-label="Duplicate ${saved.name}"]`
    ) as HTMLButtonElement;
    await act(async () => {
      duplicateBtn.click();
    });
    expect(listProjects()).toHaveLength(2);
    expect(container.textContent).toContain('Kitchen Wall (Copy)');

    // Open original project from the Saved Panels card
    const savedSection = container.querySelector('#saved-projects') as HTMLElement;
    const openBtn = findButtonByText(savedSection, 'Open');
    await act(async () => {
      openBtn.click();
    });
    expect(onOpenProject).toHaveBeenCalledTimes(1);
    expect(onOpenProject.mock.calls[0][0].name).toContain('Kitchen Wall');

    // Delete original project
    const deleteBtn = container.querySelector(
      `button[aria-label="Delete ${saved.name}"]`
    ) as HTMLButtonElement;
    await act(async () => {
      deleteBtn.click();
    });
    expect(listProjects()).toHaveLength(1);
  });

  it('opens the Stitch-styled NewProjectModal from the primary hero CTA', async () => {
    await act(async () => {
      root.render(
        <StartScreen haCatalog={createMockHaCatalog()} onOpenProject={vi.fn()} />
      );
    });

    expect(container.querySelector('[role="dialog"]')).toBeNull();

    await act(async () => {
      findButtonByText(container, 'New panel project').click();
    });

    const dialog = container.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull();
    expect(dialog?.textContent).toContain('New Project');
    expect(dialog?.textContent).toContain('Target Display Board');
  });
});
