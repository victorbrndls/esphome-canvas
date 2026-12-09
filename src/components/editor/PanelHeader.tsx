import { DragEvent, useState } from 'react';
import { resolveMdiPath } from '../../data/mdiIcons';
import { HaCatalogEntity, findMockEntity } from '../../data/mockEntities';
import { CanvasMode, SimWifiPreset, usePanelSimulation } from '../../hooks/usePanelSimulation';
import {
  GEOMETRY_TOKENS,
  INTER_FONT_TOKENS,
  MDI_FONT_TOKENS,
  THEME_PALETTES,
  fontTokenToCss,
} from '../../tokens/designTokens';
import {
  CanvasProject,
  HeaderItem,
  MAX_HEADER_ITEMS,
  ThemeMode,
} from '../../types/project';
import {
  formatHeaderClockPreview,
  formatHeaderDatePreview,
  formatHeaderEntityText,
  normalizeHeaderEntityTapAction,
  resolveHeaderConfig,
  resolveHeaderTitle,
  resolveWifiSignalState,
} from '../../utils/headerHelpers';
import { MdiIcon } from '../MdiIcon';
import { CanvasDragItem, DRAG_MIME_TYPE, isCanvasDragItem } from './dragTypes';

interface PanelHeaderProps {
  project: CanvasProject;
  pageIndex?: number;
  panelTheme: ThemeMode;
  mode: CanvasMode;
  entitiesById: ReadonlyMap<string, HaCatalogEntity>;
  simulation: ReturnType<typeof usePanelSimulation>;
  isSelected?: boolean;
  activeDrag?: CanvasDragItem | null;
  onSelectHeader?: () => void;
  onSelectPage?: (pageIndex: number) => void;
  onDropCatalogEntity?: (entityId: string) => void;
  onEndDrag?: () => void;
}

const WIFI_PRESET_DBM: Record<SimWifiPreset, number | null> = {
  strong: -52,
  weak: -78,
  offline: null,
};

function parseDragData(event: DragEvent): CanvasDragItem | null {
  try {
    const raw =
      event.dataTransfer.getData(DRAG_MIME_TYPE) || event.dataTransfer.getData('text/plain');
    if (!raw) {
      return null;
    }
    const parsed: unknown = JSON.parse(raw);
    return isCanvasDragItem(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function PanelHeader({
  project,
  pageIndex = 0,
  panelTheme,
  mode,
  entitiesById,
  simulation,
  isSelected = false,
  activeDrag = null,
  onSelectHeader,
  onSelectPage,
  onDropCatalogEntity,
  onEndDrag,
}: PanelHeaderProps) {
  const [dragState, setDragState] = useState<'none' | 'valid' | 'full'>('none');
  const [pressedItemId, setPressedItemId] = useState<string | null>(null);

  const isSimulate = mode === 'simulate';
  const palette = THEME_PALETTES[panelTheme];
  const headerConfig = resolveHeaderConfig(project);
  const titleText = resolveHeaderTitle(project, pageIndex);
  const hasCapacity = headerConfig.items.length < MAX_HEADER_ITEMS;

  const isHaOfflineSimulated = isSimulate && simulation.faultSelectionValue === 'all';
  const wifiDbm = isSimulate ? WIFI_PRESET_DBM[simulation.simWifiPreset] : -52;
  const wifiState = resolveWifiSignalState(wifiDbm);

  const handleDragOver = (event: DragEvent<HTMLElement>) => {
    if (isSimulate || !onDropCatalogEntity) {
      return;
    }
    if (activeDrag && activeDrag.kind !== 'catalog-entity') {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    if (hasCapacity) {
      event.dataTransfer.dropEffect = 'copy';
      setDragState('valid');
    } else {
      event.dataTransfer.dropEffect = 'none';
      setDragState('full');
    }
  };

  const handleDragLeave = (event: DragEvent<HTMLElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setDragState('none');
    }
  };

  const handleDrop = (event: DragEvent<HTMLElement>) => {
    if (isSimulate || !onDropCatalogEntity) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    const item = parseDragData(event) ?? activeDrag;
    setDragState('none');
    onEndDrag?.();
    if (item && item.kind === 'catalog-entity') {
      onDropCatalogEntity(item.entityId);
    }
  };

  const dropHighlightClass =
    dragState === 'valid'
      ? 'ring-2 ring-inset ring-emerald-500/80 bg-emerald-500/10'
      : dragState === 'full'
        ? 'ring-2 ring-inset ring-rose-500/80 bg-rose-500/10'
        : !isSimulate && isSelected
          ? 'ring-2 ring-inset ring-[#7c74ff]'
          : '';

  const renderApiIndicator = () => {
    if (headerConfig.apiStatusMode === 'none') {
      return null;
    }
    if (headerConfig.apiStatusMode === 'warn_offline') {
      if (isSimulate && !isHaOfflineSimulated) {
        return null;
      }
      const isGhost = !isSimulate;
      return (
        <span
          data-testid="header-api-warning"
          title={isGhost ? 'Shows when Home Assistant is disconnected' : 'Home Assistant offline'}
          style={{
            height: GEOMETRY_TOKENS.headerChipHeightPx,
            paddingInline: 6,
            borderRadius: GEOMETRY_TOKENS.headerChipRadiusPx,
            backgroundColor: palette.amber.softBg,
            color: palette.amber.text,
          }}
          className={`inline-flex shrink-0 items-center justify-center ${
            isGhost ? 'border border-dashed border-current/35 opacity-45' : ''
          }`}
        >
          <MdiIcon path={resolveMdiPath('mdi:lan-disconnect')} size={MDI_FONT_TOKENS.xs.sizePx} />
        </span>
      );
    }

    return (
      <span
        data-testid="header-status-dot"
        className="shrink-0 rounded-full"
        style={{
          width: GEOMETRY_TOKENS.headerStatusDotPx,
          height: GEOMETRY_TOKENS.headerStatusDotPx,
          backgroundColor: isHaOfflineSimulated
            ? palette.headerMutedText
            : palette.statusOnline,
        }}
      />
    );
  };

  const renderHeaderItem = (item: HeaderItem) => {
    switch (item.type) {
      case 'clock': {
        return (
          <span
            key={item.id}
            data-header-item-id={item.id}
            data-header-item-type="clock"
            className="shrink-0 font-mono"
            style={{
              ...fontTokenToCss(INTER_FONT_TOKENS.labelCompact),
              color: palette.headerMutedText,
            }}
          >
            {formatHeaderClockPreview(item.format)}
          </span>
        );
      }

      case 'date': {
        const text = formatHeaderDatePreview(item.format);
        return (
          <span
            key={item.id}
            data-header-item-id={item.id}
            data-header-item-type="date"
            className="inline-flex shrink-0 items-center"
            style={{
              gap: GEOMETRY_TOKENS.headerChipGapPx,
              color: palette.headerMutedText,
            }}
          >
            {item.showIcon && (
              <MdiIcon
                path={resolveMdiPath('mdi:calendar-blank-outline')}
                size={MDI_FONT_TOKENS.xs.sizePx}
              />
            )}
            <span style={fontTokenToCss(INTER_FONT_TOKENS.labelCompact)}>{text}</span>
          </span>
        );
      }

      case 'wifi': {
        const isWeakOnly = item.visibility === 'weak';
        if (isSimulate && isWeakOnly && !wifiState.isWeak) {
          return null;
        }
        const isGhost = !isSimulate && isWeakOnly;
        const readoutText =
          item.display === 'percent'
            ? wifiState.connected
              ? `${wifiState.percent}%`
              : 'Off'
            : item.display === 'dbm'
              ? wifiState.connected && wifiState.dbm !== null
                ? `${wifiState.dbm} dBm`
                : 'Off'
              : '';
        const iconColor = !wifiState.connected || wifiState.isWeak
          ? palette.amber.text
          : palette.headerMutedText;

        return (
          <span
            key={item.id}
            data-header-item-id={item.id}
            data-header-item-type="wifi"
            title={isGhost ? 'Only visible when Wi-Fi signal is weak or offline' : undefined}
            style={{
              gap: GEOMETRY_TOKENS.headerChipGapPx,
              color: iconColor,
            }}
            className={`inline-flex shrink-0 items-center ${
              isGhost ? 'rounded-full border border-dashed border-current/35 px-1.5 py-0.5 opacity-45' : ''
            }`}
          >
            <MdiIcon path={resolveMdiPath(wifiState.iconId)} size={MDI_FONT_TOKENS.sm.sizePx} />
            {readoutText && (
              <span style={fontTokenToCss(INTER_FONT_TOKENS.caption)}>{readoutText}</span>
            )}
          </span>
        );
      }

      case 'sleep': {
        const iconPath = resolveMdiPath(item.icon || 'mdi:power-sleep');
        const isPressed = pressedItemId === item.id;
        return (
          <button
            key={item.id}
            type="button"
            data-header-item-id={item.id}
            data-header-item-type="sleep"
            aria-label="Turn screen off"
            title={isSimulate ? 'Sleep screen (tap screen to wake)' : 'Quick sleep button'}
            onClick={(event) => {
              if (!isSimulate) {
                return;
              }
              event.stopPropagation();
              simulation.sleepPanel();
            }}
            onPointerDown={() => {
              if (isSimulate) setPressedItemId(item.id);
            }}
            onPointerUp={() => setPressedItemId(null)}
            onPointerLeave={() => setPressedItemId(null)}
            onPointerCancel={() => setPressedItemId(null)}
            style={{
              width: GEOMETRY_TOKENS.headerSleepBtnSizePx,
              height: GEOMETRY_TOKENS.headerSleepBtnSizePx,
              borderRadius: GEOMETRY_TOKENS.headerChipRadiusPx,
              backgroundColor: isPressed ? palette.subPillPressedBg : palette.subPillBg,
              color: palette.subPillText,
            }}
            className={`inline-flex shrink-0 items-center justify-center transition-colors ${
              isSimulate ? 'cursor-pointer' : 'pointer-events-none'
            }`}
          >
            <MdiIcon path={iconPath} size={MDI_FONT_TOKENS.xs.sizePx} />
          </button>
        );
      }

      case 'entity': {
        const entityId = item.entityId?.trim();
        const entity =
          (entityId ? entitiesById.get(entityId) : undefined) ?? findMockEntity(entityId);
        const simState = simulation.getHeaderEntitySimState(item, entity);
        const tapAction = normalizeHeaderEntityTapAction(entityId, item.tapAction);
        const display = item.display ?? 'icon_value';
        const showIcon =
          display === 'icon_value' || display === 'icon' || display === 'icon_timestamp';
        const text = formatHeaderEntityText(item, entity, simState, isSimulate);
        const unavailable = isSimulate && simState.unavailable;
        const isInteractive = isSimulate && tapAction !== 'none';
        const isActive =
          !unavailable &&
          ((tapAction === 'toggle' && simState.isOn) ||
            (tapAction === 'trigger' && simState.isActionFeedbackActive));
        const isPressed = pressedItemId === item.id;

        const bg = unavailable
          ? palette.tileUnavailableBg
          : isPressed
            ? palette.subPillPressedBg
            : isActive
              ? palette.amber.softBg
              : palette.subPillBg;
        const fg = unavailable
          ? palette.textUnavailable
          : isActive
            ? palette.amber.text
            : palette.subPillText;
        const iconPath = resolveMdiPath(
          unavailable ? 'mdi:alert-circle-outline' : item.icon || entity?.icon || 'mdi:circle-outline'
        );

        const commonStyle = {
          height: GEOMETRY_TOKENS.headerChipHeightPx,
          paddingInline: GEOMETRY_TOKENS.headerChipPadXPx,
          gap: GEOMETRY_TOKENS.headerChipGapPx,
          borderRadius: GEOMETRY_TOKENS.headerChipRadiusPx,
          backgroundColor: bg,
          color: fg,
        };

        const inner = (
          <>
            {showIcon && <MdiIcon path={iconPath} size={MDI_FONT_TOKENS.xs.sizePx} />}
            {text && (
              <span className="truncate" style={fontTokenToCss(INTER_FONT_TOKENS.caption)}>
                {text}
              </span>
            )}
          </>
        );

        if (isInteractive) {
          return (
            <button
              key={item.id}
              type="button"
              disabled={unavailable}
              data-header-item-id={item.id}
              data-header-item-type="entity"
              data-header-entity-id={entityId ?? ''}
              data-active={isActive ? 'true' : 'false'}
              onClick={(event) => {
                event.stopPropagation();
                if (tapAction === 'toggle') {
                  simulation.toggleHeaderEntity(item, entity);
                } else if (tapAction === 'trigger') {
                  simulation.triggerHeaderEntity(item, entity);
                }
              }}
              onPointerDown={() => {
                if (!unavailable) setPressedItemId(item.id);
              }}
              onPointerUp={() => setPressedItemId(null)}
              onPointerLeave={() => setPressedItemId(null)}
              onPointerCancel={() => setPressedItemId(null)}
              style={commonStyle}
              className="inline-flex max-w-[110px] shrink-0 cursor-pointer items-center transition-colors disabled:cursor-not-allowed"
            >
              {inner}
            </button>
          );
        }

        return (
          <span
            key={item.id}
            data-header-item-id={item.id}
            data-header-item-type="entity"
            data-header-entity-id={entityId ?? ''}
            style={commonStyle}
            className="inline-flex max-w-[110px] shrink-0 items-center"
          >
            {inner}
          </span>
        );
      }
    }
  };

  return (
    <header
      data-testid="panel-header"
      data-header-selected={!isSimulate && isSelected ? 'true' : 'false'}
      onClick={(event) => {
        if (!isSimulate && onSelectHeader) {
          event.stopPropagation();
          onSelectHeader();
        }
      }}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      style={{
        height: GEOMETRY_TOKENS.headerHeightPx,
        paddingInline: GEOMETRY_TOKENS.headerPadXPx,
        gap: GEOMETRY_TOKENS.headerItemGapPx,
        backgroundColor: palette.headerBg,
        borderBottom: `${GEOMETRY_TOKENS.headerBorderBottomPx}px solid ${palette.headerBorder}`,
        color: palette.headerText,
      }}
      className={`flex shrink-0 items-center justify-between transition-shadow ${
        !isSimulate && onSelectHeader ? 'cursor-pointer' : ''
      } ${dropHighlightClass}`}
    >
      <div
        className="flex min-w-0 flex-1 items-center"
        style={{ gap: GEOMETRY_TOKENS.headerItemGapPx }}
      >
        {renderApiIndicator()}
        {titleText !== null && (
          <span className="truncate" style={fontTokenToCss(INTER_FONT_TOKENS.labelWide)}>
            {titleText}
          </span>
        )}
      </div>

      {project.pages.length > 1 && (
        <div
          data-testid="header-page-nav"
          className="flex shrink-0 items-center"
          style={{ gap: 4 }}
        >
          <button
            type="button"
            aria-label="Previous page"
            onClick={(event) => {
              if (!onSelectPage) return;
              event.stopPropagation();
              onSelectPage((pageIndex - 1 + project.pages.length) % project.pages.length);
            }}
            style={{
              width: 18,
              height: 18,
              borderRadius: GEOMETRY_TOKENS.headerChipRadiusPx,
              backgroundColor: palette.subPillBg,
              color: palette.subPillText,
            }}
            className={`inline-flex items-center justify-center ${
              onSelectPage ? 'cursor-pointer' : 'pointer-events-none'
            }`}
          >
            <MdiIcon path={resolveMdiPath('mdi:chevron-left')} size={MDI_FONT_TOKENS.xs.sizePx} />
          </button>

          {project.pages.length <= 4 && headerConfig.items.length < 3 ? (
            <div className="flex items-center" style={{ gap: 3 }}>
              {project.pages.map((page, idx) => {
                const isCurrent = idx === pageIndex;
                return (
                  <button
                    key={page.id}
                    type="button"
                    aria-label={`Page ${idx + 1}: ${page.name}`}
                    aria-current={isCurrent ? 'page' : undefined}
                    onClick={(event) => {
                      if (!onSelectPage) return;
                      event.stopPropagation();
                      onSelectPage(idx);
                    }}
                    style={{
                      width: isCurrent ? 6 : 4,
                      height: isCurrent ? 6 : 4,
                      borderRadius: 999,
                      backgroundColor: isCurrent ? palette.headerText : palette.headerMutedText,
                      opacity: isCurrent ? 1 : 0.45,
                    }}
                    className={onSelectPage ? 'cursor-pointer' : 'pointer-events-none'}
                  />
                );
              })}
            </div>
          ) : (
            <span
              className="font-mono"
              style={{
                ...fontTokenToCss(INTER_FONT_TOKENS.caption),
                color: palette.headerMutedText,
              }}
            >
              {pageIndex + 1}/{project.pages.length}
            </span>
          )}

          <button
            type="button"
            aria-label="Next page"
            onClick={(event) => {
              if (!onSelectPage) return;
              event.stopPropagation();
              onSelectPage((pageIndex + 1) % project.pages.length);
            }}
            style={{
              width: 18,
              height: 18,
              borderRadius: GEOMETRY_TOKENS.headerChipRadiusPx,
              backgroundColor: palette.subPillBg,
              color: palette.subPillText,
            }}
            className={`inline-flex items-center justify-center ${
              onSelectPage ? 'cursor-pointer' : 'pointer-events-none'
            }`}
          >
            <MdiIcon path={resolveMdiPath('mdi:chevron-right')} size={MDI_FONT_TOKENS.xs.sizePx} />
          </button>
        </div>
      )}

      {headerConfig.items.length > 0 && (
        <div
          className="flex shrink-0 items-center"
          style={{ gap: GEOMETRY_TOKENS.headerItemGapPx }}
        >
          {headerConfig.items.map(renderHeaderItem)}
        </div>
      )}
    </header>
  );
}
