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
import {
  CanvasProject,
  MAX_HEADER_ITEMS,
  MAX_PANEL_PAGES,
  TileInstance,
  generateId,
} from '../../types/project';
import { downloadFirmwareZip, downloadPanelYaml } from '../../utils/firmwareExport';
import { canPlaceTile } from '../../utils/gridLayout';
import {
  createHeaderEntityItem,
  insertHeaderItemSmart,
  resolveHeaderConfig,
} from '../../utils/headerHelpers';
import {
  createPageNavBlueprint,
  materializeTileAtCell,
  materializeTileAutoSlot,
  resolveEntityTileBlueprint,
} from '../../utils/tileCatalog';
import { MdiIcon } from '../MdiIcon';
import { CanvasStage } from './CanvasStage';
import { CatalogSidebar } from './CatalogSidebar';
import { RightSidebar } from './RightSidebar';
import { CanvasDragItem, CatalogWidgetType } from './dragTypes';

interface CanvasEditorProps {
  project: CanvasProject;
  haCatalog: HaCatalogState;
  onProjectChange: (nextProject: CanvasProject) => void;
  onBack: () => void;
}

export function CanvasEditor({ project, haCatalog, onProjectChange, onBack }: CanvasEditorProps) {
  const [activePageId, setActivePageId] = useState<string>(() => project.pages[0]?.id ?? '');
  const [selectedTileId, setSelectedTileId] = useState<string | null>(null);
  const [isHeaderSelected, setIsHeaderSelected] = useState(false);
  const [canvasMode, setCanvasMode] = useState<CanvasMode>('edit');
  const [activeDrag, setActiveDrag] = useState<CanvasDragItem | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [isExportingZip, setIsExportingZip] = useState(false);

  const activePageIndex = Math.max(
    0,
    project.pages.findIndex((page) => page.id === activePageId)
  );
  const activePage = project.pages[activePageIndex] ?? project.pages[0];
  const resolvedActivePageId = activePage?.id ?? '';

  useEffect(() => {
    if (resolvedActivePageId && resolvedActivePageId !== activePageId) {
      setActivePageId(resolvedActivePageId);
      setSelectedTileId(null);
    }
  }, [activePageId, resolvedActivePageId]);

  const selectTile = (tileId: string | null) => {
    setSelectedTileId(tileId);
    setIsHeaderSelected(false);
  };

  const selectHeader = () => {
    setSelectedTileId(null);
    setIsHeaderSelected(true);
  };

  const handleSelectPage = (pageId: string) => {
    if (pageId === resolvedActivePageId) {
      return;
    }
    setActivePageId(pageId);
    setSelectedTileId(null);
  };

  useEffect(() => {
    if (!project.showHeader && isHeaderSelected) {
      setIsHeaderSelected(false);
    }
  }, [project.showHeader, isHeaderSelected]);

  const handleModeChange = (nextMode: CanvasMode) => {
    if (nextMode === 'simulate') {
      setActiveDrag(null);
    }
    setCanvasMode(nextMode);
  };

  const board = getBoardPreset(project.boardId);
  const tiles = activePage?.tiles ?? [];
  const selectedTile = tiles.find((tile) => tile.id === selectedTileId) ?? null;

  const updatePageTiles = (updater: (prevTiles: TileInstance[]) => TileInstance[]) => {
    onProjectChange({
      ...project,
      pages: project.pages.map((page) =>
        page.id === resolvedActivePageId ? { ...page, tiles: updater(page.tiles) } : page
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
      selectTile(null);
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
      showTransientNotice('No space left on the grid. Remove a tile or add rows/columns.');
      return;
    }
    updatePageTiles((prev) => [...prev, created]);
    selectTile(created.id);
  };

  const handleQuickAddWidget = (widgetType: CatalogWidgetType) => {
    if (widgetType !== 'page_nav') {
      return;
    }
    const blueprint = createPageNavBlueprint(project.pages, resolvedActivePageId);
    const created = materializeTileAutoSlot(blueprint, tiles, project.grid);
    if (!created) {
      showTransientNotice('No space left on the grid. Remove a tile or add rows/columns.');
      return;
    }
    updatePageTiles((prev) => [...prev, created]);
    selectTile(created.id);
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
    } else if (item.kind === 'catalog-widget' && item.widgetType === 'page_nav') {
      blueprint = createPageNavBlueprint(project.pages, resolvedActivePageId);
    }

    if (!blueprint) {
      return;
    }

    const created = materializeTileAtCell(blueprint, cell, tiles, project.grid);
    if (!created) {
      showTransientNotice('Tile does not fit in that spot.');
      return;
    }

    updatePageTiles((prev) => [...prev, created]);
    selectTile(created.id);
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
      showTransientNotice('Tile overlaps another tile or exceeds the grid.');
      return;
    }

    updatePageTiles((prev) =>
      prev.map((tile) => (tile.id === tileId ? { ...tile, col, row } : tile))
    );
    selectTile(tileId);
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

  const handleAddPage = () => {
    if (project.pages.length >= MAX_PANEL_PAGES) {
      showTransientNotice(`Up to ${MAX_PANEL_PAGES} pages supported.`);
      return;
    }
    const newPageId = generateId('page');
    const newPage = {
      id: newPageId,
      name: `Page ${project.pages.length + 1}`,
      tiles: [],
    };
    onProjectChange({
      ...project,
      pages: [...project.pages, newPage],
    });
    setActivePageId(newPageId);
    setSelectedTileId(null);
  };

  const handleRenamePage = (pageId: string, nextName: string) => {
    const trimmed = nextName.trim();
    if (!trimmed) {
      return;
    }
    onProjectChange({
      ...project,
      pages: project.pages.map((page) => (page.id === pageId ? { ...page, name: trimmed } : page)),
    });
  };

  const handleReorderPage = (pageId: string, direction: -1 | 1) => {
    const idx = project.pages.findIndex((page) => page.id === pageId);
    if (idx < 0) {
      return;
    }
    const nextIdx = idx + direction;
    if (nextIdx < 0 || nextIdx >= project.pages.length) {
      return;
    }
    const nextPages = [...project.pages];
    const [moved] = nextPages.splice(idx, 1);
    nextPages.splice(nextIdx, 0, moved);
    onProjectChange({
      ...project,
      pages: nextPages,
    });
  };

  const handleDuplicatePage = (pageId: string) => {
    if (project.pages.length >= MAX_PANEL_PAGES) {
      showTransientNotice(`Up to ${MAX_PANEL_PAGES} pages supported.`);
      return;
    }
    const idx = project.pages.findIndex((page) => page.id === pageId);
    if (idx < 0) {
      return;
    }
    const source = project.pages[idx];
    const duplicatedId = generateId('page');
    const duplicatedPage = {
      id: duplicatedId,
      name: `${source.name} Copy`,
      tiles: source.tiles.map((tile) => ({
        ...tile,
        id: generateId('tile'),
        ...(tile.options ? { options: { ...tile.options } } : {}),
      })),
    };
    const nextPages = [...project.pages];
    nextPages.splice(idx + 1, 0, duplicatedPage);
    onProjectChange({
      ...project,
      pages: nextPages,
    });
    setActivePageId(duplicatedId);
    setSelectedTileId(null);
  };

  const handleDeletePage = (pageId: string) => {
    if (project.pages.length <= 1) {
      return;
    }
    const idx = project.pages.findIndex((page) => page.id === pageId);
    if (idx < 0) {
      return;
    }
    const remaining = project.pages.filter((page) => page.id !== pageId);
    const fallbackPage = remaining[Math.max(0, idx - 1)] ?? remaining[0];
    const cleanedPages = remaining.map((page) => ({
      ...page,
      tiles: page.tiles.map((tile) => {
        if (tile.type !== 'page_nav' || tile.options?.targetPageId !== pageId) {
          return tile;
        }
        return {
          ...tile,
          options: {
            ...tile.options,
            targetPageId: fallbackPage?.id,
          },
        };
      }),
    }));
    onProjectChange({
      ...project,
      pages: cleanedPages,
    });
    if (resolvedActivePageId === pageId && fallbackPage) {
      setActivePageId(fallbackPage.id);
      setSelectedTileId(null);
    }
  };

  const handleDropCatalogEntityOnHeader = (entityId: string) => {
    const entity = haCatalog.entitiesById.get(entityId) ?? findMockEntity(entityId);
    if (!entity) {
      return;
    }
    const currentHeader = resolveHeaderConfig(project);
    if (currentHeader.items.length >= MAX_HEADER_ITEMS) {
      showTransientNotice('Top header fits up to 4 items. Remove an item first.');
      selectHeader();
      return;
    }
    const newItem = createHeaderEntityItem(entity);
    const nextItems = insertHeaderItemSmart(currentHeader.items, newItem);
    onProjectChange({
      ...project,
      header: {
        ...currentHeader,
        items: nextItems,
      },
    });
    selectHeader();
  };

  const handleExportZip = async () => {
    if (isExportingZip) {
      return;
    }
    setIsExportingZip(true);
    try {
      await downloadFirmwareZip(project);
    } catch {
      showTransientNotice('Could not create firmware ZIP.');
    } finally {
      setIsExportingZip(false);
    }
  };

  return (
    <div className="stitch-dark-shell flex h-screen flex-col gap-2.5 overflow-hidden bg-[#090a0d] p-2.5 text-[#f2f3f5]">
      {/* Floating Capsule Top Bar */}
      <header className="flex h-13 shrink-0 items-center justify-between gap-3 rounded-full border border-white/[0.09] bg-[#12141a]/95 px-3 backdrop-blur-md">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.12] bg-[#191c24] px-3.5 py-1.5 text-xs font-medium text-[#f2f3f5] transition hover:border-white/25 hover:bg-[#222631]"
          >
            <MdiIcon path={mdiArrowLeft} size={15} />
            Projects
          </button>

          <div className="h-4 w-px bg-white/10" />

          <div className="flex min-w-0 items-center gap-2">
            <h1 className="truncate text-[15px] font-normal tracking-[-0.015em] text-[#f2f3f5]">
              {project.name}
            </h1>
            <span className="stitch-mono hidden rounded-full border border-white/[0.09] bg-[#191c24] px-2.5 py-0.5 text-[11px] text-[#f2f3f5]/70 sm:inline-block">
              {project.deviceName}
            </span>
            <span className="stitch-mono hidden rounded-full border border-white/[0.08] bg-white/[0.03] px-2.5 py-0.5 text-[10px] uppercase tracking-[0.1em] text-[#f2f3f5]/58 md:inline-block">
              {board.model} · {board.width}×{board.height}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {statusNotice ? (
            <span
              role="status"
              className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/35 bg-amber-400/10 px-3 py-1 text-xs text-amber-200"
            >
              <MdiIcon path={mdiAlertCircleOutline} size={14} />
              {statusNotice}
            </span>
          ) : (
            <span className="stitch-mono hidden items-center gap-1.5 px-1.5 text-[11px] uppercase tracking-[0.12em] text-[#f2f3f5]/58 sm:inline-flex">
              <MdiIcon path={mdiCheckCircleOutline} size={14} className="text-emerald-400" />
              Auto-saved
            </span>
          )}

          <button
            type="button"
            onClick={() => downloadProjectAsJson(project)}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.12] bg-[#191c24] px-3.5 py-1.5 text-xs font-medium text-[#f2f3f5] transition hover:border-white/25 hover:bg-[#222631]"
          >
            <MdiIcon path={mdiDownload} size={15} />
            Export JSON
          </button>

          <button
            type="button"
            onClick={() => downloadPanelYaml(project)}
            title="Download standalone panel.yaml"
            className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.12] bg-[#191c24] px-3.5 py-1.5 text-xs font-medium text-[#f2f3f5] transition hover:border-white/25 hover:bg-[#222631]"
          >
            <MdiIcon path={mdiCodeTags} size={15} />
            Export YAML
          </button>

          <button
            type="button"
            onClick={handleExportZip}
            disabled={isExportingZip}
            title="Download panel.yaml and secrets.yaml.example as a ZIP bundle"
            className="stitch-cta-glow inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium disabled:cursor-wait disabled:opacity-70"
          >
            <MdiIcon path={mdiPackageVariantClosed} size={15} />
            {isExportingZip ? 'Exporting...' : 'Export ZIP'}
          </button>
        </div>
      </header>

      {/* 3-Pane Floating Bento Workspace */}
      <div className="flex min-h-0 flex-1 gap-2.5 overflow-hidden">
        <CatalogSidebar
          haCatalog={haCatalog}
          onStartDrag={setActiveDrag}
          onEndDrag={() => setActiveDrag(null)}
          onQuickAddEntity={handleQuickAddEntity}
          onQuickAddWidget={handleQuickAddWidget}
        />

        <CanvasStage
          project={project}
          activePageId={resolvedActivePageId}
          tiles={tiles}
          entitiesById={haCatalog.entitiesById}
          selectedTileId={selectedTileId}
          isHeaderSelected={isHeaderSelected}
          theme={project.theme}
          mode={canvasMode}
          isLiveStreamActive={haCatalog.mode === 'live' && haCatalog.status === 'connected'}
          activeDrag={activeDrag}
          onSelectPage={handleSelectPage}
          onAddPage={handleAddPage}
          onRenamePage={handleRenamePage}
          onReorderPage={handleReorderPage}
          onDuplicatePage={handleDuplicatePage}
          onDeletePage={handleDeletePage}
          onModeChange={handleModeChange}
          onThemeChange={(theme) => handleUpdateProject((prev) => ({ ...prev, theme }))}
          onSelectTile={selectTile}
          onSelectHeader={selectHeader}
          onStartDragTile={setActiveDrag}
          onEndDrag={() => setActiveDrag(null)}
          onDropCatalogItem={handleDropCatalogItem}
          onDropCatalogEntityOnHeader={handleDropCatalogEntityOnHeader}
          onMoveTile={handleMoveTile}
        />

        <RightSidebar
          project={project}
          tiles={tiles}
          catalogEntities={haCatalog.entities}
          selectedTile={selectedTile}
          isHeaderSelected={isHeaderSelected}
          onSelectTile={selectTile}
          onSelectHeader={(selected) => {
            if (selected) {
              selectHeader();
            } else {
              setIsHeaderSelected(false);
            }
          }}
          onUpdateTile={handleUpdateTile}
          onDeleteTile={handleDeleteTile}
          onUpdateProject={handleUpdateProject}
        />
      </div>
    </div>
  );
}
