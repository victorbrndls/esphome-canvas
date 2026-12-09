import { act, useState } from 'react';
import { Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useHaCatalog } from '../../hooks/useHaCatalog';
import { CanvasProject, createNewProject } from '../../types/project';
import { CanvasEditor } from './CanvasEditor';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

interface MockDataTransfer {
  effectAllowed: string;
  dropEffect: string;
  types: string[];
  setData: (type: string, value: string) => void;
  getData: (type: string) => string;
}

function createMockDataTransfer(): MockDataTransfer {
  const data = new Map<string, string>();
  return {
    effectAllowed: 'uninitialized',
    dropEffect: 'none',
    get types() {
      return Array.from(data.keys());
    },
    setData(type: string, value: string) {
      data.set(type, value);
    },
    getData(type: string) {
      return data.get(type) ?? '';
    },
  };
}

function isDropEffectAllowed(effectAllowed: string, dropEffect: string): boolean {
  if (dropEffect === 'none') {
    return true;
  }
  switch (effectAllowed) {
    case 'copy':
      return dropEffect === 'copy';
    case 'move':
      return dropEffect === 'move';
    case 'copyMove':
      return dropEffect === 'copy' || dropEffect === 'move';
    case 'all':
      return true;
    default:
      return false;
  }
}

function dispatchDragEvent(
  target: EventTarget,
  type: 'dragstart' | 'dragover' | 'drop' | 'dragend',
  dataTransfer: MockDataTransfer,
  coords: { clientX?: number; clientY?: number } = {}
): Event {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'dataTransfer', { value: dataTransfer, configurable: true });
  Object.defineProperty(event, 'clientX', { value: coords.clientX ?? 0, configurable: true });
  Object.defineProperty(event, 'clientY', { value: coords.clientY ?? 0, configurable: true });
  target.dispatchEvent(event);
  return event;
}

function EditorHarness() {
  const haCatalog = useHaCatalog();
  const [project, setProject] = useState<CanvasProject>(() =>
    createNewProject({
      name: 'DnD Panel',
      deviceName: 'dnd-panel',
      cols: 4,
      rows: 4,
      showHeader: true,
      theme: 'dark',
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

describe('CanvasEditor drag-and-drop placement', () => {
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

  it('places an entity onto the canvas with compatible copy dropEffect and highlights the preview', async () => {
    await act(async () => {
      root.render(<EditorHarness />);
    });

    const entityCard = Array.from(container.querySelectorAll<HTMLElement>('[draggable="true"]')).find(
      (el) => el.textContent?.includes('Ceiling Light')
    )!;
    const slot = container.querySelector<HTMLElement>('[data-grid-slot="1,2"]')!;

    const dataTransfer = createMockDataTransfer();

    await act(async () => {
      dispatchDragEvent(entityCard, 'dragstart', dataTransfer);
    });

    let dragOverEvent!: Event;
    await act(async () => {
      dragOverEvent = dispatchDragEvent(slot, 'dragover', dataTransfer);
    });

    expect(dragOverEvent.defaultPrevented).toBe(true);
    expect(dataTransfer.dropEffect).toBe('copy');
    expect(isDropEffectAllowed(dataTransfer.effectAllowed, dataTransfer.dropEffect)).toBe(true);
    expect(slot.className).toContain('border-emerald-500/80');

    await act(async () => {
      dispatchDragEvent(slot, 'drop', dataTransfer);
      dispatchDragEvent(entityCard, 'dragend', dataTransfer);
    });

    const placedTile = container.querySelector<HTMLElement>('[data-tile-id]');
    expect(placedTile).not.toBeNull();
    expect(placedTile!.textContent).toContain('Ceiling Light');
    expect(placedTile!.style.gridColumn).toBe('2 / span 1');
    expect(placedTile!.style.gridRow).toBe('3 / span 1');
    // Auto-selected in inspector
    expect(container.textContent).toContain('Slot (1, 2) · 1×1');
  });

  it('places a 2x1 entity when dropped over an inter-cell grid gap', async () => {
    await act(async () => {
      root.render(<EditorHarness />);
    });

    const lampCard = Array.from(container.querySelectorAll<HTMLElement>('[draggable="true"]')).find(
      (el) => el.textContent?.includes('Floor Lamp')
    )!;
    const gridEl = container.querySelector('[data-grid-slot="0,0"]')!.parentElement as HTMLElement;

    // 480x444 grid area (480x480 screen with 36px header)
    vi.spyOn(gridEl, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      right: 480,
      bottom: 444,
      width: 480,
      height: 444,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    const dataTransfer = createMockDataTransfer();

    await act(async () => {
      dispatchDragEvent(lampCard, 'dragstart', dataTransfer);
    });

    // Drop in the 8px gap right after col 0 (col 0 spans x=12..120; x=122 is in the gap near col 0)
    await act(async () => {
      dispatchDragEvent(gridEl, 'dragover', dataTransfer, { clientX: 122, clientY: 20 });
      dispatchDragEvent(gridEl, 'drop', dataTransfer, { clientX: 122, clientY: 20 });
      dispatchDragEvent(lampCard, 'dragend', dataTransfer);
    });

    const placedTile = container.querySelector<HTMLElement>('[data-tile-id]');
    expect(placedTile).not.toBeNull();
    expect(placedTile!.textContent).toContain('Floor Lamp');
    expect(placedTile!.style.gridColumn).toBe('1 / span 2');
    expect(placedTile!.style.gridRow).toBe('1 / span 1');
  });

  it('allows nudging an existing 2x1 tile by 1 column even when dropping over its own TileCard', async () => {
    await act(async () => {
      root.render(<EditorHarness />);
    });

    const lampCard = Array.from(container.querySelectorAll<HTMLElement>('[draggable="true"]')).find(
      (el) => el.textContent?.includes('Floor Lamp')
    )!;
    const slot00 = container.querySelector<HTMLElement>('[data-grid-slot="0,0"]')!;

    const catalogDt = createMockDataTransfer();
    await act(async () => {
      dispatchDragEvent(lampCard, 'dragstart', catalogDt);
      dispatchDragEvent(slot00, 'dragover', catalogDt);
      dispatchDragEvent(slot00, 'drop', catalogDt);
      dispatchDragEvent(lampCard, 'dragend', catalogDt);
    });

    const tileEl = container.querySelector<HTMLElement>('[data-tile-id]')!;
    const gridEl = tileEl.parentElement as HTMLElement;

    vi.spyOn(tileEl, 'getBoundingClientRect').mockReturnValue({
      left: 12,
      top: 12,
      right: 236,
      bottom: 111,
      width: 224,
      height: 99,
      x: 12,
      y: 12,
      toJSON: () => ({}),
    });
    vi.spyOn(gridEl, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      right: 480,
      bottom: 444,
      width: 480,
      height: 444,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    // Grab left half of the 2x1 tile (grabOffsetCol = 0) and drop onto col 1 (x = 160) over tileEl
    const moveDt = createMockDataTransfer();
    await act(async () => {
      dispatchDragEvent(tileEl, 'dragstart', moveDt, { clientX: 40, clientY: 40 });
    });

    await act(async () => {
      dispatchDragEvent(tileEl, 'dragover', moveDt, { clientX: 160, clientY: 40 });
    });
    expect(moveDt.dropEffect).toBe('move');

    await act(async () => {
      dispatchDragEvent(tileEl, 'drop', moveDt, { clientX: 160, clientY: 40 });
      dispatchDragEvent(tileEl, 'dragend', moveDt);
    });

    const movedTile = container.querySelector<HTMLElement>('[data-tile-id]')!;
    expect(movedTile.style.gridColumn).toBe('2 / span 2');
    expect(movedTile.style.gridRow).toBe('1 / span 1');
  });

  it('opens the Header Inspector on header click and pins a catalog entity dropped onto the header bar', async () => {
    await act(async () => {
      root.render(<EditorHarness />);
    });

    const headerEl = container.querySelector<HTMLElement>('[data-testid="panel-header"]')!;
    await act(async () => {
      headerEl.click();
    });

    expect(headerEl.getAttribute('data-header-selected')).toBe('true');
    expect(container.textContent).toContain('Top Header Bar');
    expect(container.textContent).toContain('1 / 4 right-side items');

    const tempCard = Array.from(container.querySelectorAll<HTMLElement>('[draggable="true"]')).find(
      (el) => el.textContent?.includes('Temperature')
    )!;
    const dataTransfer = createMockDataTransfer();

    await act(async () => {
      dispatchDragEvent(tempCard, 'dragstart', dataTransfer);
    });

    let dragOverEvent!: Event;
    await act(async () => {
      dragOverEvent = dispatchDragEvent(headerEl, 'dragover', dataTransfer);
    });
    expect(dragOverEvent.defaultPrevented).toBe(true);
    expect(dataTransfer.dropEffect).toBe('copy');

    await act(async () => {
      dispatchDragEvent(headerEl, 'drop', dataTransfer);
      dispatchDragEvent(tempCard, 'dragend', dataTransfer);
    });

    expect(container.textContent).toContain('2 / 4 right-side items');
    expect(headerEl.textContent).toContain('22.4°C');
    // Inserted before trailing clock
    const headerItems = Array.from(
      headerEl.querySelectorAll<HTMLElement>('[data-header-item-type]')
    ).map((el) => el.getAttribute('data-header-item-type'));
    expect(headerItems).toEqual(['entity', 'clock']);
  });
});
