import { act } from 'react';
import { Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HaCatalogEntity, MOCK_HA_ENTITIES } from '../../data/mockEntities';
import { CanvasMode } from '../../hooks/usePanelSimulation';
import { CanvasProject, ThemeMode, TileInstance, createNewProject } from '../../types/project';
import { CanvasStage } from './CanvasStage';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function createPointerEvent(
  type: string,
  coords: { clientX?: number; clientY?: number } = {}
): Event {
  const EventCtor = window.PointerEvent ?? window.MouseEvent;
  const event = new EventCtor(type, {
    bubbles: true,
    cancelable: true,
    clientX: coords.clientX ?? 0,
    clientY: coords.clientY ?? 0,
  });
  Object.defineProperty(event, 'pointerId', { value: 1, configurable: true });
  return event;
}

function buildTestStageData(): {
  project: CanvasProject;
  entitiesById: Map<string, HaCatalogEntity>;
} {
  const project = createNewProject({
    name: 'Test Panel',
    deviceName: 'test-panel',
    cols: 4,
    rows: 4,
    showHeader: true,
    theme: 'dark',
  });

  const tiles: TileInstance[] = [
    {
      id: 'tile-toggle',
      type: 'toggle',
      entityId: 'light.living_room_ceiling',
      label: 'Ceiling Light',
      icon: 'mdi:ceiling-light',
      col: 0,
      row: 0,
      colSpan: 1,
      rowSpan: 1,
    },
    {
      id: 'tile-compact-dimmer',
      type: 'dimmer',
      entityId: 'light.kitchen_island',
      label: 'Kitchen Spot',
      icon: 'mdi:lightbulb',
      col: 1,
      row: 0,
      colSpan: 1,
      rowSpan: 1,
    },
    {
      id: 'tile-wide-dimmer',
      type: 'dimmer',
      entityId: 'light.living_room_lamp',
      label: 'Floor Lamp',
      icon: 'mdi:floor-lamp',
      col: 2,
      row: 0,
      colSpan: 2,
      rowSpan: 1,
    },
    {
      id: 'tile-cover',
      type: 'cover',
      entityId: 'cover.living_room_blinds',
      label: 'Window Blinds',
      icon: 'mdi:blinds',
      col: 0,
      row: 1,
      colSpan: 2,
      rowSpan: 1,
      options: { supportsPosition: true },
    },
    {
      id: 'tile-sensor',
      type: 'sensor',
      entityId: 'sensor.living_room_temperature',
      label: 'Temperature',
      icon: 'mdi:thermometer',
      col: 2,
      row: 1,
      colSpan: 1,
      rowSpan: 1,
      options: { unit: '°C' },
    },
  ];

  project.pages[0].tiles = tiles;
  const entitiesById = new Map(MOCK_HA_ENTITIES.map((e) => [e.entityId, e]));
  return { project, entitiesById };
}

function StageHarness({ initialTheme = 'dark' }: { initialTheme?: ThemeMode }) {
  const [{ project, entitiesById }] = [buildTestStageData()];
  return (
    <StatefulStage project={project} entitiesById={entitiesById} initialTheme={initialTheme} />
  );
}

import { useState } from 'react';

function StatefulStage({
  project,
  entitiesById,
  initialTheme,
  isLiveStreamActive = false,
}: {
  project: CanvasProject;
  entitiesById: Map<string, HaCatalogEntity>;
  initialTheme: ThemeMode;
  isLiveStreamActive?: boolean;
}) {
  const [theme, setTheme] = useState<ThemeMode>(initialTheme);
  const [mode, setMode] = useState<CanvasMode>('edit');
  const [selectedTileId, setSelectedTileId] = useState<string | null>(null);

  return (
    <CanvasStage
      project={project}
      tiles={project.pages[0].tiles}
      entitiesById={entitiesById}
      selectedTileId={selectedTileId}
      theme={theme}
      mode={mode}
      isLiveStreamActive={isLiveStreamActive}
      activeDrag={null}
      onModeChange={setMode}
      onThemeChange={setTheme}
      onSelectTile={setSelectedTileId}
      onStartDragTile={vi.fn()}
      onEndDrag={vi.fn()}
      onDropCatalogItem={vi.fn()}
      onMoveTile={vi.fn()}
    />
  );
}

function findButton(container: HTMLElement, text: string): HTMLButtonElement {
  const btn = Array.from(container.querySelectorAll('button')).find((b) =>
    b.textContent?.trim().includes(text)
  );
  if (!btn) {
    throw new Error(`Button "${text}" not found`);
  }
  return btn;
}

function getTileEl(container: HTMLElement, tileId: string): HTMLElement {
  const el = container.querySelector<HTMLElement>(`[data-tile-id="${tileId}"]`);
  if (!el) {
    throw new Error(`Tile "${tileId}" not found`);
  }
  return el;
}

describe('CanvasStage Edit / Simulate interactive parity', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    vi.useRealTimers();
    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('switches between Edit and Simulate modes, toggling drop slots and draggability', async () => {
    await act(async () => {
      root.render(<StageHarness />);
    });

    expect(container.querySelectorAll('[data-grid-slot]').length).toBe(16);
    expect(getTileEl(container, 'tile-toggle').getAttribute('draggable')).toBe('true');

    await act(async () => {
      findButton(container, 'Simulate').click();
    });

    expect(container.querySelectorAll('[data-grid-slot]').length).toBe(0);
    expect(getTileEl(container, 'tile-toggle').getAttribute('draggable')).toBe('false');
  });

  it('supports tap-to-toggle, pressed state, and 400ms long-press dimmer modal on 1x1 dimmers', async () => {
    vi.useFakeTimers();

    await act(async () => {
      root.render(<StageHarness />);
    });

    await act(async () => {
      findButton(container, 'Simulate').click();
    });

    const toggleEl = getTileEl(container, 'tile-toggle');
    expect(toggleEl.textContent).toContain('On');

    // Pressed feedback on pointerdown -> cleared on pointerup
    await act(async () => {
      toggleEl.dispatchEvent(createPointerEvent('pointerdown', { clientX: 20, clientY: 20 }));
    });
    expect(toggleEl.getAttribute('data-pressed')).toBe('true');

    await act(async () => {
      toggleEl.dispatchEvent(createPointerEvent('pointerup', { clientX: 20, clientY: 20 }));
      toggleEl.click();
    });
    expect(toggleEl.getAttribute('data-pressed')).toBe('false');
    expect(toggleEl.textContent).toContain('Off');

    // 1x1 dimmer tap (<400ms) toggles On -> OFF
    const compactDimmer = getTileEl(container, 'tile-compact-dimmer');
    expect(compactDimmer.textContent).toContain('60%');

    await act(async () => {
      compactDimmer.dispatchEvent(createPointerEvent('pointerdown', { clientX: 150, clientY: 20 }));
      vi.advanceTimersByTime(150);
      compactDimmer.dispatchEvent(createPointerEvent('pointerup', { clientX: 150, clientY: 20 }));
      compactDimmer.click();
    });
    expect(compactDimmer.textContent).toContain('OFF');
    expect(container.querySelector('[role="dialog"]')).toBeNull();

    // Toggle back On
    await act(async () => {
      compactDimmer.click();
    });
    expect(compactDimmer.textContent).toContain('60%');

    // Long-press (>= 400ms) opens DimmerModal and suppresses release toggle
    await act(async () => {
      compactDimmer.dispatchEvent(createPointerEvent('pointerdown', { clientX: 150, clientY: 20 }));
      vi.advanceTimersByTime(420);
    });

    const dialog = container.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull();
    expect(dialog?.textContent).toContain('Kitchen Spot');
    expect(dialog?.textContent).toContain('60%');

    await act(async () => {
      compactDimmer.dispatchEvent(createPointerEvent('pointerup', { clientX: 150, clientY: 20 }));
      compactDimmer.click();
    });
    // Still open and still ON (not toggled off on release)
    expect(container.querySelector('[role="dialog"]')).not.toBeNull();
    expect(compactDimmer.textContent).toContain('60%');

    // Click preset 25% inside modal
    await act(async () => {
      const preset25 = Array.from(dialog!.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === '25%'
      )!;
      preset25.click();
    });
    expect(compactDimmer.textContent).toContain('25%');

    // Close modal
    await act(async () => {
      const closeBtn = container.querySelector<HTMLButtonElement>(
        'button[aria-label="Close dimmer modal"]'
      )!;
      closeBtn.click();
    });
    expect(container.querySelector('[role="dialog"]')).toBeNull();
  });

  it('supports draggable inline sliders on 2x1 dimmers and positioned covers plus Open/Stop/Close', async () => {
    await act(async () => {
      root.render(<StageHarness />);
    });

    await act(async () => {
      findButton(container, 'Simulate').click();
    });

    // 2x1 dimmer slider
    const dimmerSlider = container.querySelector<HTMLElement>(
      '[role="slider"][aria-label="Floor Lamp brightness"]'
    )!;
    vi.spyOn(dimmerSlider, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      right: 200,
      bottom: 20,
      width: 200,
      height: 20,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    await act(async () => {
      dimmerSlider.dispatchEvent(createPointerEvent('pointerdown', { clientX: 50 }));
      dimmerSlider.dispatchEvent(createPointerEvent('pointermove', { clientX: 160 }));
      dimmerSlider.dispatchEvent(createPointerEvent('pointerup', { clientX: 160 }));
    });

    const wideDimmer = getTileEl(container, 'tile-wide-dimmer');
    expect(wideDimmer.textContent).toContain('80%');

    // Positioned cover slider + Open/Stop/Close buttons
    const coverSlider = container.querySelector<HTMLElement>(
      '[role="slider"][aria-label="Window Blinds position"]'
    )!;
    vi.spyOn(coverSlider, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      right: 200,
      bottom: 20,
      width: 200,
      height: 20,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    await act(async () => {
      coverSlider.dispatchEvent(createPointerEvent('pointerdown', { clientX: 40 }));
      coverSlider.dispatchEvent(createPointerEvent('pointerup', { clientX: 40 }));
    });
    const coverEl = getTileEl(container, 'tile-cover');
    expect(coverEl.textContent).toContain('20%');

    await act(async () => {
      container.querySelector<HTMLButtonElement>('button[aria-label="Window Blinds Open"]')?.click();
    });
    expect(coverEl.textContent).toContain('100%');

    await act(async () => {
      container.querySelector<HTMLButtonElement>('button[aria-label="Window Blinds Close"]')?.click();
    });
    expect(coverEl.textContent).toContain('0%');
  });

  it('switches compile-time Light/Dark theme from the toolbar and blocks unavailable tiles', async () => {
    await act(async () => {
      root.render(<StageHarness initialTheme="dark" />);
    });

    const toggleEl = getTileEl(container, 'tile-toggle');
    expect(toggleEl.style.backgroundColor).toBe('rgb(37, 35, 28)');

    await act(async () => {
      findButton(container, 'Light').click();
    });
    expect(toggleEl.style.backgroundColor).toBe('rgb(255, 251, 235)');

    await act(async () => {
      findButton(container, 'Simulate').click();
    });

    // Trigger unavailable fault on all entity tiles
    const faultSelect = container.querySelector<HTMLSelectElement>('#sim-unavailable-select')!;
    await act(async () => {
      faultSelect.value = 'all';
      faultSelect.dispatchEvent(new Event('change', { bubbles: true }));
    });

    const sensorEl = getTileEl(container, 'tile-sensor');
    expect(toggleEl.getAttribute('data-unavailable')).toBe('true');
    expect(toggleEl.getAttribute('aria-disabled')).toBe('true');
    expect(toggleEl.textContent).toContain('N/A');
    expect(sensorEl.textContent).toContain('—');

    // Clicking an unavailable tile does not change its state
    await act(async () => {
      toggleEl.click();
    });
    expect(toggleEl.textContent).toContain('N/A');
  });

  it('renders configurable slots and relative/clock timestamps and updates them to Just now -> 1m ago on interaction', async () => {
    vi.useFakeTimers();
    const fixedNow = new Date(2026, 11, 8, 14, 30, 0);
    vi.setSystemTime(fixedNow);

    const changedAt = new Date(fixedNow.getTime() - 10 * 60_000);
    const reportedAt = new Date(fixedNow.getTime() - 3 * 60_000);
    const pad2 = (n: number) => String(n).padStart(2, '0');
    const expectedClock = `${pad2(changedAt.getHours())}:${pad2(changedAt.getMinutes())}`;

    const project = createNewProject({
      name: 'Slots & Timestamps',
      deviceName: 'slots-panel',
      cols: 4,
      rows: 4,
      showHeader: true,
      theme: 'dark',
    });

    project.pages[0].tiles = [
      {
        id: 't-sensor-swapped',
        type: 'sensor',
        entityId: 'sensor.temp',
        label: 'Patio Temp',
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
        id: 't-toggle-ts',
        type: 'toggle',
        entityId: 'light.porch',
        label: 'Porch',
        icon: 'mdi:lightbulb',
        col: 1,
        row: 0,
        colSpan: 1,
        rowSpan: 1,
        options: {
          badgeContent: 'none',
          subtitleContent: 'last_reported',
          timestampFormat: 'relative',
        },
      },
      {
        id: 't-action-ts',
        type: 'action',
        entityId: 'button.restart_zigbee',
        label: 'Restart Z2M',
        icon: 'mdi:restart',
        col: 2,
        row: 0,
        colSpan: 1,
        rowSpan: 1,
        options: {
          badgeContent: 'last_changed',
          subtitleContent: 'none',
          timestampFormat: 'relative',
        },
      },
      {
        id: 't-dimmer-ts',
        type: 'dimmer',
        entityId: 'light.strip',
        label: 'Strip',
        icon: 'mdi:led-strip-variant',
        col: 0,
        row: 1,
        colSpan: 2,
        rowSpan: 1,
        options: {
          subtitleContent: 'last_updated',
          timestampFormat: 'relative',
        },
      },
    ];

    const entitiesById = new Map<string, HaCatalogEntity>([
      [
        'sensor.temp',
        {
          entityId: 'sensor.temp',
          domain: 'sensor',
          friendlyName: 'Patio Temp',
          icon: 'mdi:thermometer',
          state: '24.5',
          lastChanged: changedAt.toISOString(),
          lastUpdated: changedAt.toISOString(),
          lastReported: reportedAt.toISOString(),
          attributes: { unitOfMeasurement: '°C' },
        },
      ],
      [
        'light.porch',
        {
          entityId: 'light.porch',
          domain: 'light',
          friendlyName: 'Porch',
          icon: 'mdi:lightbulb',
          state: 'off',
          lastChanged: changedAt.toISOString(),
          lastUpdated: changedAt.toISOString(),
          lastReported: reportedAt.toISOString(),
          attributes: { supportedColorModes: ['onoff'] },
        },
      ],
      [
        'button.restart_zigbee',
        {
          entityId: 'button.restart_zigbee',
          domain: 'button',
          friendlyName: 'Restart Z2M',
          icon: 'mdi:restart',
          state: 'unknown',
          lastChanged: changedAt.toISOString(),
          lastUpdated: changedAt.toISOString(),
          lastReported: reportedAt.toISOString(),
          attributes: { deviceClass: 'restart' },
        },
      ],
      [
        'light.strip',
        {
          entityId: 'light.strip',
          domain: 'light',
          friendlyName: 'Strip',
          icon: 'mdi:led-strip-variant',
          state: 'on',
          lastChanged: changedAt.toISOString(),
          lastUpdated: reportedAt.toISOString(),
          lastReported: reportedAt.toISOString(),
          attributes: { supportedColorModes: ['brightness'], brightnessPercent: 50 },
        },
      ],
    ]);

    await act(async () => {
      root.render(<StatefulStage project={project} entitiesById={entitiesById} initialTheme="dark" />);
    });

    const sensorEl = getTileEl(container, 't-sensor-swapped');
    expect(sensorEl.textContent).toContain('24.5 °C');
    expect(sensorEl.textContent).toContain(expectedClock);
    expect(sensorEl.textContent).not.toContain('Sensor');

    const toggleEl = getTileEl(container, 't-toggle-ts');
    expect(toggleEl.textContent).toContain('3m ago');
    expect(toggleEl.textContent).not.toContain('Off');
    expect(toggleEl.textContent).not.toContain('Tap to turn');

    const actionEl = getTileEl(container, 't-action-ts');
    expect(actionEl.textContent).toContain('10m ago');
    expect(actionEl.textContent).not.toContain('Button');

    const dimmerEl = getTileEl(container, 't-dimmer-ts');
    expect(dimmerEl.textContent).toContain('3m ago');

    await act(async () => {
      findButton(container, 'Simulate').click();
    });

    // Tapping toggle updates timestamp to Just now
    await act(async () => {
      toggleEl.click();
    });
    expect(toggleEl.textContent).toContain('Just now');

    // Tapping action briefly shows Activated feedback, then settles to Just now
    await act(async () => {
      actionEl.click();
    });
    expect(actionEl.textContent).toContain('Activated');
    await act(async () => {
      vi.advanceTimersByTime(1500);
    });
    expect(actionEl.textContent).toContain('Just now');

    // Dragging dimmer slider updates timestamp to Just now
    const dimmerSlider = container.querySelector<HTMLElement>(
      '[role="slider"][aria-label="Strip brightness"]'
    )!;
    vi.spyOn(dimmerSlider, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      right: 200,
      bottom: 20,
      width: 200,
      height: 20,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    await act(async () => {
      dimmerSlider.dispatchEvent(createPointerEvent('pointerdown', { clientX: 120 }));
      dimmerSlider.dispatchEvent(createPointerEvent('pointerup', { clientX: 120 }));
    });
    expect(dimmerEl.textContent).toContain('Just now');

    // Advancing timers by 60s advances Just now -> 1m ago
    await act(async () => {
      vi.advanceTimersByTime(60_000);
    });
    expect(toggleEl.textContent).toContain('1m ago');

    // Unavailable fault on hidden badge toggle still surfaces N/A
    const faultSelect = container.querySelector<HTMLSelectElement>('#sim-unavailable-select')!;
    await act(async () => {
      faultSelect.value = 'light.porch';
      faultSelect.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(toggleEl.textContent).toContain('N/A');
  });

  it('streams read-only live HA updates into Simulate mode while preserving untouched local preview overrides', async () => {
    const { project, entitiesById } = buildTestStageData();

    await act(async () => {
      root.render(
        <StatefulStage
          project={project}
          entitiesById={entitiesById}
          initialTheme="dark"
          isLiveStreamActive
        />
      );
    });

    await act(async () => {
      findButton(container, 'Simulate').click();
    });

    expect(container.textContent).toContain('Live HA stream · Read-only');

    const toggleEl = getTileEl(container, 'tile-toggle');
    const compactDimmer = getTileEl(container, 'tile-compact-dimmer');
    const sensorEl = getTileEl(container, 'tile-sensor');

    // User toggles both Ceiling Light and Kitchen Spot locally in Simulate mode
    await act(async () => {
      toggleEl.click();
      compactDimmer.click();
    });
    expect(toggleEl.textContent).toContain('Off');
    expect(compactDimmer.textContent).toContain('OFF');

    // Incoming WebSocket state_changed update arrives for Ceiling Light (now 'on') and Temperature (now 25.8)
    const nextEntities = new Map(entitiesById);
    nextEntities.set('light.living_room_ceiling', {
      ...entitiesById.get('light.living_room_ceiling')!,
      state: 'on',
    });
    nextEntities.set('sensor.living_room_temperature', {
      ...entitiesById.get('sensor.living_room_temperature')!,
      state: '25.8',
    });

    await act(async () => {
      root.render(
        <StatefulStage
          project={project}
          entitiesById={nextEntities}
          initialTheme="dark"
          isLiveStreamActive
        />
      );
    });

    // Streamed entities supersede stale local overrides on those entities,
    // while untouched Kitchen Spot keeps its local OFF preview override
    expect(toggleEl.textContent).toContain('On');
    expect(sensorEl.textContent).toContain('25.8');
    expect(compactDimmer.textContent).toContain('OFF');
  });

  it('supports interactive header entity chips synced with grid tiles, weak Wi-Fi conditional visibility, and quick sleep tap-to-wake', async () => {
    const { project, entitiesById } = buildTestStageData();
    project.header = {
      titleMode: 'project',
      apiStatusMode: 'warn_offline',
      items: [
        {
          id: 'hdr-ceiling',
          type: 'entity',
          entityId: 'light.living_room_ceiling',
          icon: 'mdi:ceiling-light',
          display: 'icon_value',
          tapAction: 'toggle',
        },
        {
          id: 'hdr-wifi',
          type: 'wifi',
          display: 'percent',
          visibility: 'weak',
        },
        {
          id: 'hdr-sleep',
          type: 'sleep',
          icon: 'mdi:power-sleep',
        },
      ],
    };

    await act(async () => {
      root.render(<StatefulStage project={project} entitiesById={entitiesById} initialTheme="dark" />);
    });

    // In Edit mode, conditional items render as ghost previews so they can be inspected
    expect(container.querySelector('[data-testid="header-api-warning"]')).not.toBeNull();
    expect(container.querySelector('[data-header-item-type="wifi"]')).not.toBeNull();

    await act(async () => {
      findButton(container, 'Simulate').click();
    });

    // In Simulate mode when online & strong Wi-Fi, conditional items stay hidden
    expect(container.querySelector('[data-testid="header-api-warning"]')).toBeNull();
    expect(container.querySelector('[data-header-item-type="wifi"]')).toBeNull();

    // Tapping interactive header chip toggles both the header chip and the grid tile sharing light.living_room_ceiling
    const hdrChip = container.querySelector<HTMLButtonElement>('[data-header-item-id="hdr-ceiling"]')!;
    const gridTile = getTileEl(container, 'tile-toggle');
    expect(hdrChip.textContent).toContain('ON');
    expect(gridTile.textContent).toContain('On');

    await act(async () => {
      hdrChip.click();
    });
    expect(hdrChip.textContent).toContain('OFF');
    expect(gridTile.textContent).toContain('Off');

    // Switching Wi-Fi preset to Weak reveals the weak-only Wi-Fi indicator
    const wifiSelect = container.querySelector<HTMLSelectElement>('#sim-wifi-select')!;
    await act(async () => {
      wifiSelect.value = 'weak';
      wifiSelect.dispatchEvent(new Event('change', { bubbles: true }));
    });
    const wifiEl = container.querySelector('[data-header-item-type="wifi"]');
    expect(wifiEl).not.toBeNull();
    expect(wifiEl!.textContent).toContain('44%');

    // Clicking quick sleep button opens sleep veil, and tapping veil wakes the panel
    const sleepBtn = container.querySelector<HTMLButtonElement>('[data-header-item-type="sleep"]')!;
    await act(async () => {
      sleepBtn.click();
    });
    const sleepVeil = container.querySelector<HTMLButtonElement>('[data-testid="panel-sleep-veil"]');
    expect(sleepVeil).not.toBeNull();

    await act(async () => {
      sleepVeil!.click();
    });
    expect(container.querySelector('[data-testid="panel-sleep-veil"]')).toBeNull();
  });

  it('supports multi-page navigation, ThermostatModal, SafetyPinModal, hold-to-confirm lock, and extended DimmerModal', async () => {
    vi.useFakeTimers();

    const entitiesById = new Map<string, HaCatalogEntity>(
      MOCK_HA_ENTITIES.map((entity) => [entity.entityId, entity])
    );
    const project = createNewProject({
      name: 'Smart Villa',
      deviceName: 'smart-villa',
    });
    project.pages = [
      {
        id: 'page-a',
        name: 'Controls',
        tiles: [
          {
            id: 'tile-nav',
            type: 'page_nav',
            label: 'Go Security',
            icon: 'mdi:view-grid-outline',
            col: 0,
            row: 0,
            colSpan: 1,
            rowSpan: 1,
            options: { pageNavDirection: 'target', targetPageId: 'page-b' },
          },
          {
            id: 'tile-clim',
            type: 'climate',
            entityId: 'climate.living_room_thermostat',
            label: 'Living HVAC',
            icon: 'mdi:thermostat',
            col: 1,
            row: 0,
            colSpan: 1,
            rowSpan: 1,
            options: { minTemp: 16, maxTemp: 28, tempStep: 0.5, unit: '°C' },
          },
          {
            id: 'tile-rgb',
            type: 'dimmer',
            entityId: 'light.studio_rgb_strip',
            label: 'Studio RGB',
            icon: 'mdi:led-strip-variant',
            col: 2,
            row: 0,
            colSpan: 2,
            rowSpan: 1,
            options: { supportsColorTemp: true, supportsRgb: true, minKelvin: 2200, maxKelvin: 6500 },
          },
          {
            id: 'tile-lock-hold',
            type: 'lock',
            entityId: 'lock.front_door_deadbolt',
            label: 'Hold Lock',
            icon: 'mdi:lock',
            col: 0,
            row: 1,
            colSpan: 1,
            rowSpan: 1,
            options: { safetyMode: 'hold' },
          },
        ],
      },
      {
        id: 'page-b',
        name: 'Security',
        tiles: [
          {
            id: 'tile-lock-pin',
            type: 'lock',
            entityId: 'lock.front_door_deadbolt',
            label: 'PIN Lock',
            icon: 'mdi:lock',
            col: 0,
            row: 0,
            colSpan: 1,
            rowSpan: 1,
            options: { safetyMode: 'pin' },
          },
        ],
      },
    ];

    await act(async () => {
      root.render(<StatefulStage project={project} entitiesById={entitiesById} initialTheme="dark" />);
    });

    await act(async () => {
      findButton(container, 'Simulate').click();
    });

    // 1. Short tap on hold-safety lock shows "Hold to confirm" hint without unlocking
    const holdLock = getTileEl(container, 'tile-lock-hold');
    expect(holdLock.textContent).toContain('LOCKED');
    await act(async () => {
      holdLock.click();
    });
    expect(holdLock.textContent).toContain('Hold to confirm');
    expect(holdLock.textContent).toContain('LOCKED');

    // 2. Tap 1x1 climate tile opens ThermostatModal
    const climTile = getTileEl(container, 'tile-clim');
    await act(async () => {
      climTile.click();
    });
    expect(container.querySelector('[role="dialog"]')?.getAttribute('aria-label')).toContain('thermostat');
    await act(async () => {
      findButton(container, 'Cool').click();
    });
    await act(async () => {
      container.querySelector<HTMLButtonElement>('[aria-label="Close thermostat modal"]')?.click();
    });
    expect(container.querySelector('[role="dialog"]')).toBeNull();

    // 3. Long-press extended RGB/CT dimmer opens DimmerModal with Kelvin slider + RGB swatches
    const rgbTile = getTileEl(container, 'tile-rgb');
    await act(async () => {
      rgbTile.dispatchEvent(createPointerEvent('pointerdown', { clientX: 250, clientY: 20 }));
      vi.advanceTimersByTime(420);
    });
    const dimmerDialog = container.querySelector('[role="dialog"]');
    expect(dimmerDialog).not.toBeNull();
    expect(dimmerDialog?.querySelector('[aria-label="Studio RGB color temperature"]')).not.toBeNull();
    expect(dimmerDialog?.querySelector('[aria-label="Coral color preset"]')).not.toBeNull();
    await act(async () => {
      rgbTile.dispatchEvent(createPointerEvent('pointerup', { clientX: 250, clientY: 20 }));
      container.querySelector<HTMLButtonElement>('[aria-label="Close dimmer modal"]')?.click();
    });

    // 4. Tap page_nav tile navigates to Security page and unlocks PIN lock with 1234
    await act(async () => {
      getTileEl(container, 'tile-nav').click();
    });
    const pinLock = getTileEl(container, 'tile-lock-pin');
    expect(pinLock.textContent).toContain('LOCKED');

    await act(async () => {
      pinLock.click();
    });
    const pinDialog = container.querySelector('[role="dialog"]');
    expect(pinDialog?.getAttribute('aria-label')).toContain('PIN');

    // Enter wrong PIN 9999 -> shows "Wrong PIN"
    for (const d of ['9', '9', '9', '9']) {
      await act(async () => {
        findButton(pinDialog as HTMLElement, d).click();
      });
    }
    expect(pinDialog?.textContent).toContain('Wrong PIN');

    // Enter correct PIN 1234 -> unlocks and closes modal
    for (const d of ['1', '2', '3', '4']) {
      await act(async () => {
        findButton(pinDialog as HTMLElement, d).click();
      });
    }
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(getTileEl(container, 'tile-lock-pin').textContent).toContain('OPEN');
  });
});
