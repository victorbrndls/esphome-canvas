import { useEffect, useState } from 'react';
import {
  mdiAlertCircleOutline,
  mdiArrowLeft,
  mdiCheckCircleOutline,
  mdiCodeTags,
  mdiDownload,
  mdiPackageVariantClosed,
} from '@mdi/js';
import { getBoardPreset } from '../../data/boards';
import { HaCatalogEntity, findMockEntity } from '../../data/mockEntities';
import { downloadProjectAsJson } from '../../storage/projectStorage';
import { HaCatalogState } from '../../hooks/useHaCatalog';
import { CanvasMode } from '../../hooks/usePanelSimulation';
import { CanvasProject, TileInstance } from '../../types/project';
import { downloadFirmwareZip, downloadPanelYaml } from '../../utils/firmwareExport';
import { canPlaceTile } from '../../utils/gridLayout';
import {
  materializeTileAtCell,
  materializeTileAutoSlot,
  resolveEntityTileBlueprint,
} from '../../utils/tileCatalog';
import { MdiIcon } from '../MdiIcon';
import { CanvasStage } from './CanvasStage';
import { CatalogSidebar } from './CatalogSidebar';
import { RightSidebar } from './RightSidebar';
import { CanvasDragItem } from './dragTypes';

interface CanvasEditorProps {
  project: CanvasProject;
  haCatalog: HaCatalogState;
  onProjectChange: (nextProject: CanvasProject) => void;
  onBack: () => void;
}

export function CanvasEditor({ project, haCatalog, onProjectChange, onBack }: CanvasEditorProps) {
  const [selectedTileId, setSelectedTileId] = useState<string | null>(null);
  const [canvasMode, setCanvasMode] = useState<CanvasMode>('edit');
  const [activeDrag, setActiveDrag] = useState<CanvasDragItem | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [isExportingZip, setIsExportingZip] = useState(false);

  const handleModeChange = (nextMode: CanvasMode) => {
    if (nextMode === 'simulate') {
      setActiveDrag(null);
    }
    setCanvasMode(nextMode);
  };

  const board = getBoardPreset(project.boardId);
  const activePage = project.pages[0];
  const tiles = activePage?.tiles ?? [];
  const selectedTile = tiles.find((tile) => tile.id === selectedTileId) ?? null;

  const updatePageTiles = (updater: (prevTiles: TileInstance[]) => TileInstance[]) => {
    onProjectChange({
      ...project,
      pages: project.pages.map((page, index) =>
        index === 0 ? { ...page, tiles: updater(page.tiles) } : page
      ),
    });
  };

  const showTransientNotice = (message: string) => {
    setStatusNotice(message);
    window.setTimeout(() => {
      setStatusNotice((current) => (current === message ? null : current));
    }, 2800);
  };

  const handleDeleteTile = (tileId: string) => {
    updatePageTiles((prev) => prev.filter((tile) => tile.id !== tileId));
    if (selectedTileId === tileId) {
      setSelectedTileId(null);
    }
  };

  // Delete / Backspace shortcut removes the selected tile when in Edit mode and not editing an input
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (canvasMode === 'simulate' || !selectedTileId) {
        return;
      }
      if (event.key !== 'Delete' && event.key !== 'Backspace') {
        return;
      }
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      event.preventDefault();
      updatePageTiles((prev) => prev.filter((tile) => tile.id !== selectedTileId));
      setSelectedTileId(null);
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  });

  const handleQuickAddEntity = (entity: HaCatalogEntity) => {
    const blueprint = resolveEntityTileBlueprint(entity);
    const created = materializeTileAutoSlot(blueprint, tiles, project.grid);
    if (!created) {
      showTransientNotice('No free grid cells available. Delete a tile or expand the grid.');
      return;
    }
    updatePageTiles((prev) => [...prev, created]);
    setSelectedTileId(created.id);
  };

  const handleDropCatalogItem = (
    item: CanvasDragItem,
    cell: { col: number; row: number }
  ) => {
    let blueprint = null;

    if (item.kind === 'catalog-entity') {
      const entity = haCatalog.entitiesById.get(item.entityId) ?? findMockEntity(item.entityId);
      if (entity) {
        blueprint = resolveEntityTileBlueprint(entity);
      }
    }

    if (!blueprint) {
      return;
    }

    const created = materializeTileAtCell(blueprint, cell, tiles, project.grid);
    if (!created) {
      showTransientNotice('Cannot place tile there — cell is occupied or out of bounds.');
      return;
    }

    updatePageTiles((prev) => [...prev, created]);
    setSelectedTileId(created.id);
  };

  const handleMoveTile = (tileId: string, col: number, row: number) => {
    const target = tiles.find((tile) => tile.id === tileId);
    if (!target) {
      return;
    }

    const candidate = {
      col,
      row,
      colSpan: target.colSpan,
      rowSpan: target.rowSpan,
    };

    if (!canPlaceTile(tiles, candidate, project.grid, tileId)) {
      showTransientNotice('Cannot move tile there — overlaps another tile or exceeds grid.');
      return;
    }

    updatePageTiles((prev) =>
      prev.map((tile) => (tile.id === tileId ? { ...tile, col, row } : tile))
    );
    setSelectedTileId(tileId);
  };

  const handleUpdateTile = (
    tileId: string,
    updater: (tile: TileInstance) => TileInstance
  ) => {
    updatePageTiles((prev) =>
      prev.map((tile) => (tile.id === tileId ? updater(tile) : tile))
    );
  };

  const handleUpdateProject = (updater: (prev: CanvasProject) => CanvasProject) => {
    onProjectChange(updater(project));
  };

  const handleExportZip = async () => {
    if (isExportingZip) {
      return;
    }
    setIsExportingZip(true);
    try {
      await downloadFirmwareZip(project);
    } catch {
      showTransientNotice('Could not generate firmware ZIP bundle.');
    } finally {
      setIsExportingZip(false);
    }
  };

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[#0b0c0f] text-zinc-100">
      {/* Top Editor Header */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-zinc-800/90 bg-zinc-950 px-4">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-zinc-700 hover:bg-zinc-800"
          >
            <MdiIcon path={mdiArrowLeft} size={15} />
            Projects
          </button>

          <div className="h-5 w-px bg-zinc-800" />

          <div className="flex min-w-0 items-center gap-2">
            <h1 className="truncate text-sm font-semibold text-zinc-100">{project.name}</h1>
            <span className="hidden rounded-md bg-zinc-900 px-2 py-0.5 font-mono text-[11px] text-zinc-400 sm:inline-block">
              {project.deviceName}
            </span>
            <span className="hidden rounded-md border border-zinc-800 bg-zinc-900/70 px-2 py-0.5 text-[11px] text-zinc-400 md:inline-block">
              {board.model} · {board.width}×{board.height}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          {statusNotice ? (
            <span
              role="status"
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-xs text-amber-200"
            >
              <MdiIcon path={mdiAlertCircleOutline} size={14} />
              {statusNotice}
            </span>
          ) : (
            <span className="hidden items-center gap-1.5 text-xs text-emerald-400/90 sm:inline-flex">
              <MdiIcon path={mdiCheckCircleOutline} size={15} />
              Auto-saved
            </span>
          )}

          <button
            type="button"
            onClick={() => downloadProjectAsJson(project)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700/80 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-zinc-600 hover:bg-zinc-800"
          >
            <MdiIcon path={mdiDownload} size={15} />
            Export JSON
          </button>

          <button
            type="button"
            onClick={() => downloadPanelYaml(project)}
            title="Download standalone panel.yaml"
            className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700/80 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-zinc-600 hover:bg-zinc-800"
          >
            <MdiIcon path={mdiCodeTags} size={15} />
            Export YAML
          </button>

          <button
            type="button"
            onClick={handleExportZip}
            disabled={isExportingZip}
            title="Download panel.yaml and secrets.yaml.example as a ZIP bundle"
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-semibold text-zinc-950 transition hover:bg-amber-400 disabled:cursor-wait disabled:opacity-70"
          >
            <MdiIcon path={mdiPackageVariantClosed} size={15} />
            {isExportingZip ? 'Exporting...' : 'Export ZIP'}
          </button>
        </div>
      </header>

      {/* 3-Pane Editor Workspace */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <CatalogSidebar
          haCatalog={haCatalog}
          onStartDrag={setActiveDrag}
          onEndDrag={() => setActiveDrag(null)}
          onQuickAddEntity={handleQuickAddEntity}
        />

        <CanvasStage
          project={project}
          tiles={tiles}
          entitiesById={haCatalog.entitiesById}
          selectedTileId={selectedTileId}
          theme={project.theme}
          mode={canvasMode}
          activeDrag={activeDrag}
          onModeChange={handleModeChange}
          onThemeChange={(theme) => handleUpdateProject((prev) => ({ ...prev, theme }))}
          onSelectTile={setSelectedTileId}
          onStartDragTile={setActiveDrag}
          onEndDrag={() => setActiveDrag(null)}
          onDropCatalogItem={handleDropCatalogItem}
          onMoveTile={handleMoveTile}
        />

        <RightSidebar
          project={project}
          tiles={tiles}
          catalogEntities={haCatalog.entities}
          selectedTile={selectedTile}
          onSelectTile={setSelectedTileId}
          onUpdateTile={handleUpdateTile}
          onDeleteTile={handleDeleteTile}
          onUpdateProject={handleUpdateProject}
        />
      </div>
    </div>
  );
}
