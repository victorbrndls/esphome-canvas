import { useEffect, useMemo, useRef, useState } from 'react';
import {
  mdiArrowRight,
  mdiRefresh,
  mdiWeatherNight,
  mdiWhiteBalanceSunny,
} from '@mdi/js';
import { getBoardPreset } from '../data/boards';
import { HaCatalogEntity } from '../data/mockEntities';
import { createShowcaseRoomProject } from '../data/sampleProjects';
import { usePanelSimulation } from '../hooks/usePanelSimulation';
import {
  GEOMETRY_TOKENS,
  INTER_FONT_TOKENS,
  THEME_PALETTES,
  computeCanvasGeometry,
  fontTokenToCss,
} from '../tokens/designTokens';
import { ThemeMode } from '../types/project';
import { MdiIcon } from './MdiIcon';
import { DimmerModal } from './editor/DimmerModal';
import { TileCard } from './editor/TileCard';

interface InteractiveHeroPanelProps {
  entitiesById: ReadonlyMap<string, HaCatalogEntity>;
  onOpenInEditor: (theme: ThemeMode) => void;
}

const BEZEL_PAD_PX = 12;

export function InteractiveHeroPanel({
  entitiesById,
  onOpenInEditor,
}: InteractiveHeroPanelProps) {
  const [panelTheme, setPanelTheme] = useState<ThemeMode>('dark');
  const [containerWidth, setContainerWidth] = useState<number>(0);
  const measureRef = useRef<HTMLDivElement | null>(null);

  const project = useMemo(() => createShowcaseRoomProject(panelTheme), [panelTheme]);
  const board = useMemo(() => getBoardPreset(project.boardId), [project.boardId]);
  const geometry = useMemo(
    () => computeCanvasGeometry(board, project.grid, project.showHeader),
    [board, project.grid, project.showHeader]
  );

  const activePage = project.pages[0];
  const tiles = activePage?.tiles ?? [];
  const palette = THEME_PALETTES[panelTheme];

  const simulation = usePanelSimulation({
    tiles,
    entitiesById,
  });

  useEffect(() => {
    const node = measureRef.current;
    if (!node || typeof ResizeObserver === 'undefined') {
      return;
    }

    const updateWidth = () => {
      if (node.clientWidth > 0) {
        setContainerWidth(node.clientWidth);
      }
    };

    updateWidth();
    const observer = new ResizeObserver((entries) => {
      const entryWidth = entries[0]?.contentRect.width ?? node.clientWidth;
      if (entryWidth > 0) {
        setContainerWidth(entryWidth);
      }
    });
    observer.observe(node);

    return () => observer.disconnect();
  }, []);

  const bezelWidth = geometry.screenWidth + BEZEL_PAD_PX * 2;
  const bezelHeight = geometry.screenHeight + BEZEL_PAD_PX * 2;
  const scale =
    containerWidth > 0 ? Math.min(1, containerWidth / bezelWidth) : 1;
  const scaledWidth = Math.round(bezelWidth * scale);
  const scaledHeight = Math.round(bezelHeight * scale);

  const activeModalTile = simulation.activeDimmerModalTileId
    ? tiles.find((tile) => tile.id === simulation.activeDimmerModalTileId) ?? null
    : null;
  const activeModalEntity = activeModalTile?.entityId
    ? entitiesById.get(activeModalTile.entityId)
    : undefined;
  const activeModalSimState = activeModalTile
    ? simulation.getTileSimState(activeModalTile, activeModalEntity)
    : null;

  return (
    <div className="rounded-[24px] border border-[#07060c]/12 bg-[#e5e7ea] p-4 sm:p-5">
      {/* Top spec + Dark/Light LVGL theme switcher */}
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-[#4f44e1]" aria-hidden="true" />
          <span className="stitch-mono text-[11px] uppercase tracking-[0.14em] text-[#07060c]/75">
            GUITION 4.0&quot; · {board.width}×{board.height} · LIVE SIMULATOR
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <div
            role="group"
            aria-label="Preview panel theme"
            className="inline-flex items-center rounded-full border border-[#07060c]/12 bg-[#f2f3f5] p-0.5"
          >
            <button
              type="button"
              aria-pressed={panelTheme === 'dark'}
              onClick={() => setPanelTheme('dark')}
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium transition ${
                panelTheme === 'dark'
                  ? 'bg-[#07060c] text-[#f2f3f5]'
                  : 'text-[#07060c]/65 hover:text-[#07060c]'
              }`}
            >
              <MdiIcon path={mdiWeatherNight} size={13} />
              Dark
            </button>
            <button
              type="button"
              aria-pressed={panelTheme === 'light'}
              onClick={() => setPanelTheme('light')}
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium transition ${
                panelTheme === 'light'
                  ? 'bg-[#07060c] text-[#f2f3f5]'
                  : 'text-[#07060c]/65 hover:text-[#07060c]'
              }`}
            >
              <MdiIcon path={mdiWhiteBalanceSunny} size={13} />
              Light
            </button>
          </div>

          <button
            type="button"
            onClick={simulation.resetSimulation}
            title="Reset simulated tile states"
            aria-label="Reset panel preview"
            className="inline-flex items-center gap-1 rounded-full border border-[#07060c]/12 bg-[#f2f3f5] px-2.5 py-1 text-xs font-medium text-[#07060c]/75 transition hover:border-[#07060c]/25 hover:text-[#07060c]"
          >
            <MdiIcon path={mdiRefresh} size={13} />
            Reset
          </button>
        </div>
      </div>

      {/* Responsive 1:1 Hardware Bezel Wrapper */}
      <div ref={measureRef} className="flex w-full justify-center">
        <div
          style={{
            width: scaledWidth,
            height: scaledHeight,
          }}
          className="relative shrink-0"
        >
          <div
            style={{
              width: bezelWidth,
              height: bezelHeight,
              padding: BEZEL_PAD_PX,
              transform: scale < 1 ? `scale(${scale})` : undefined,
              transformOrigin: 'top left',
            }}
            className="rounded-[26px] border border-black/25 bg-[#17181c] shadow-[0_16px_38px_rgba(7,6,12,0.18)]"
          >
            <div
              data-testid="hero-panel-screen"
              data-panel-theme={panelTheme}
              style={{
                width: geometry.screenWidth,
                height: geometry.screenHeight,
                borderRadius: GEOMETRY_TOKENS.screenRadiusPx,
                backgroundColor: palette.screenBg,
                borderColor: palette.screenBorder,
                borderWidth: GEOMETRY_TOKENS.tileBorderWidthPx,
                borderStyle: 'solid',
                color: palette.textPrimary,
              }}
              className="relative flex flex-col overflow-hidden transition-colors"
            >
              {/* Slim Hardware Top Header */}
              <header
                style={{
                  height: geometry.headerHeight,
                  paddingInline: GEOMETRY_TOKENS.headerPadXPx,
                  backgroundColor: palette.headerBg,
                  borderBottom: `${GEOMETRY_TOKENS.headerBorderBottomPx}px solid ${palette.headerBorder}`,
                  color: palette.headerText,
                }}
                className="flex shrink-0 items-center justify-between"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className="shrink-0 rounded-full"
                    style={{
                      width: GEOMETRY_TOKENS.headerStatusDotPx,
                      height: GEOMETRY_TOKENS.headerStatusDotPx,
                      backgroundColor: palette.statusOnline,
                    }}
                  />
                  <span
                    className="truncate"
                    style={fontTokenToCss(INTER_FONT_TOKENS.labelWide)}
                  >
                    {project.name}
                  </span>
                </div>
                <span
                  className="font-mono"
                  style={{
                    ...fontTokenToCss(INTER_FONT_TOKENS.labelCompact),
                    color: palette.headerMutedText,
                  }}
                >
                  14:30
                </span>
              </header>

              {/* 4x4 Interactive Tile Grid */}
              <div
                className="relative grid min-h-0 flex-1"
                style={{
                  padding: geometry.gridPad,
                  gap: geometry.gridGap,
                  gridTemplateColumns: geometry.colWidths
                    .map((width) => `${width}px`)
                    .join(' '),
                  gridTemplateRows: geometry.rowHeights
                    .map((height) => `${height}px`)
                    .join(' '),
                }}
              >
                {tiles.map((tile) => {
                  const entity = tile.entityId
                    ? entitiesById.get(tile.entityId)
                    : undefined;
                  const simState = simulation.getTileSimState(tile, entity);

                  return (
                    <TileCard
                      key={tile.id}
                      tile={tile}
                      entity={entity}
                      panelTheme={panelTheme}
                      mode="simulate"
                      isSelected={false}
                      simState={simState}
                      onSelect={() => {}}
                      onDragStartTile={() => {}}
                      onDragEndTile={() => {}}
                      onSimToggle={() => simulation.toggleTile(tile, entity)}
                      onSimOpenDimmerModal={() =>
                        simulation.openDimmerModal(tile, entity)
                      }
                      onSimBrightnessChange={(value) =>
                        simulation.setBrightness(tile, entity, value)
                      }
                      onSimCoverPositionChange={(value) =>
                        simulation.setCoverPosition(tile, entity, value)
                      }
                      onSimCoverCommand={(command) =>
                        simulation.runCoverCommand(tile, entity, command)
                      }
                      onSimAction={() => simulation.runAction(tile, entity)}
                    />
                  );
                })}
              </div>

              {/* 1x1 Long-Press Dimmer Modal */}
              {activeModalTile && activeModalSimState && (
                <DimmerModal
                  tile={activeModalTile}
                  panelTheme={panelTheme}
                  isOn={activeModalSimState.isOn}
                  brightness={activeModalSimState.brightness}
                  onToggle={() =>
                    simulation.toggleTile(activeModalTile, activeModalEntity)
                  }
                  onBrightnessChange={(value) =>
                    simulation.setBrightness(
                      activeModalTile,
                      activeModalEntity,
                      value
                    )
                  }
                  onClose={simulation.closeDimmerModal}
                />
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Interactive Footer Hint + Editor Launch */}
      <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2.5 px-1">
        <p className="text-xs text-[#07060c]/62">
          Tap tiles · Drag sliders · Hold Island for dimmer
        </p>

        <button
          type="button"
          onClick={() => onOpenInEditor(panelTheme)}
          className="inline-flex items-center gap-1.5 rounded-full border border-[#07060c]/15 bg-[#f2f3f5] px-3.5 py-1.5 text-xs font-medium text-[#07060c] transition hover:border-[#07060c]/30 hover:bg-white"
        >
          Edit this room
          <MdiIcon path={mdiArrowRight} size={14} />
        </button>
      </div>
    </div>
  );
}
