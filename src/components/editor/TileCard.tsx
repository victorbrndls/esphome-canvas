import { DragEvent } from 'react';
import { mdiWeatherNight, mdiWhiteBalanceSunny } from '@mdi/js';
import { resolveMdiPath } from '../../data/mdiIcons';
import { HaCatalogEntity, findMockEntity } from '../../data/mockEntities';
import { ThemeMode, TileInstance } from '../../types/project';
import { MdiIcon } from '../MdiIcon';

interface TileCardProps {
  tile: TileInstance;
  entity?: HaCatalogEntity;
  panelTheme: ThemeMode;
  isSelected: boolean;
  onSelect: (tileId: string) => void;
  onDragStartTile: (
    tile: TileInstance,
    grabOffsetCol: number,
    grabOffsetRow: number,
    event: DragEvent<HTMLDivElement>
  ) => void;
  onDragEndTile: () => void;
}

export function TileCard({
  tile,
  entity,
  panelTheme,
  isSelected,
  onSelect,
  onDragStartTile,
  onDragEndTile,
}: TileCardProps) {
  const isDark = panelTheme === 'dark';
  const resolvedEntity = entity ?? findMockEntity(tile.entityId);
  const isCompact = tile.colSpan === 1 && tile.rowSpan === 1;
  const isLarge = tile.colSpan === 2 && tile.rowSpan === 2;

  const isActive =
    tile.type === 'dimmer' ||
    (tile.type === 'toggle' && (resolvedEntity ? resolvedEntity.state === 'on' : true)) ||
    tile.type === 'theme_toggle';

  const iconPath =
    tile.type === 'theme_toggle'
      ? isDark
        ? mdiWeatherNight
        : mdiWhiteBalanceSunny
      : resolveMdiPath(tile.icon);

  const surfaceClass = isDark
    ? isActive && (tile.type === 'toggle' || tile.type === 'dimmer')
      ? 'bg-[#25241e] border-[#4b4228] text-zinc-100'
      : 'bg-[#1a1c21] border-[#2a2d35] text-zinc-100'
    : isActive && (tile.type === 'toggle' || tile.type === 'dimmer')
      ? 'bg-amber-50 border-amber-300/80 text-zinc-900'
      : 'bg-white border-zinc-200 text-zinc-900 shadow-xs';

  const mutedTextClass = isDark ? 'text-zinc-400' : 'text-zinc-500';
  const subPillClass = isDark
    ? 'bg-zinc-800/90 text-zinc-300'
    : 'bg-zinc-100 text-zinc-700';

  const handleDragStart = (event: DragEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const relX = Math.max(0, event.clientX - rect.left);
    const relY = Math.max(0, event.clientY - rect.top);
    const grabOffsetCol = Math.min(
      tile.colSpan - 1,
      Math.max(0, Math.floor((relX / Math.max(1, rect.width)) * tile.colSpan))
    );
    const grabOffsetRow = Math.min(
      tile.rowSpan - 1,
      Math.max(0, Math.floor((relY / Math.max(1, rect.height)) * tile.rowSpan))
    );
    onDragStartTile(tile, grabOffsetCol, grabOffsetRow, event);
  };

  const renderTileBody = () => {
    if (tile.type === 'dimmer') {
      const brightness = resolvedEntity?.attributes.brightnessPercent ?? 75;
      // Compact 1x1 uses tap-toggle + hold-dimmer modal; 2x1 / 2x2 shows inline slider.
      // TODO: interactive tap toggle, long-press dimmer modal, and slider drag simulation.
      if (isCompact) {
        return (
          <>
            <div className="flex items-start justify-between gap-1">
              <div
                className={`flex h-7 w-7 items-center justify-center rounded-lg ${
                  isDark ? 'bg-amber-500/20 text-amber-400' : 'bg-amber-500/15 text-amber-600'
                }`}
              >
                <MdiIcon path={iconPath} size={17} />
              </div>
              <span className="rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-400">
                {brightness}%
              </span>
            </div>
            <div className="min-w-0">
              <div className="truncate text-[11px] font-semibold leading-tight">{tile.label}</div>
              <div className={`mt-0.5 truncate text-[9px] ${mutedTextClass}`}>
                Tap · Hold dimmer
              </div>
            </div>
          </>
        );
      }

      return (
        <>
          <div className="flex items-start justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <div
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                  isDark ? 'bg-amber-500/20 text-amber-400' : 'bg-amber-500/15 text-amber-600'
                }`}
              >
                <MdiIcon path={iconPath} size={18} />
              </div>
              <div className="min-w-0">
                <div className="truncate text-xs font-semibold leading-tight">{tile.label}</div>
                <div className={`mt-0.5 text-[10px] ${mutedTextClass}`}>
                  {isLarge ? 'Large Dimmer' : 'Inline Brightness'}
                </div>
              </div>
            </div>
            <span className="shrink-0 rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-semibold text-amber-400">
              {brightness}%
            </span>
          </div>
          <div className="mt-auto pt-1.5">
            <div
              className={`h-2.5 w-full overflow-hidden rounded-full ${
                isDark ? 'bg-zinc-800' : 'bg-zinc-200'
              }`}
            >
              <div
                className="h-full rounded-full bg-amber-500"
                style={{ width: `${brightness}%` }}
              />
            </div>
          </div>
        </>
      );
    }

    if (tile.type === 'cover') {
      const supportsPosition = Boolean(tile.options?.supportsPosition);
      const position = resolvedEntity?.attributes.currentPosition ?? 65;
      // TODO: interactive open/stop/close and cover slider simulation.
      return (
        <>
          <div className="flex items-start justify-between gap-1.5">
            <div className="flex min-w-0 items-center gap-1.5">
              <div
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${subPillClass}`}
              >
                <MdiIcon path={iconPath} size={16} />
              </div>
              <div className="min-w-0">
                <div className="truncate text-[11px] font-semibold leading-tight">{tile.label}</div>
                {!isCompact && (
                  <div className={`text-[9px] ${mutedTextClass}`}>
                    {supportsPosition ? `Position · ${position}%` : 'Open / Stop / Close'}
                  </div>
                )}
              </div>
            </div>
            {supportsPosition && isCompact && (
              <span className={`shrink-0 rounded px-1 py-0.5 text-[9px] font-semibold ${subPillClass}`}>
                {position}%
              </span>
            )}
          </div>

          <div className="mt-auto space-y-1.5">
            {supportsPosition && !isCompact && (
              <div
                className={`h-1.5 w-full overflow-hidden rounded-full ${
                  isDark ? 'bg-zinc-800' : 'bg-zinc-200'
                }`}
              >
                <div
                  className="h-full rounded-full bg-sky-500"
                  style={{ width: `${position}%` }}
                />
              </div>
            )}
            <div className="grid grid-cols-3 gap-1">
              {['Open', 'Stop', 'Close'].map((cmd) => (
                <span
                  key={cmd}
                  className={`rounded-md py-0.5 text-center text-[9px] font-medium ${subPillClass}`}
                >
                  {isCompact ? cmd[0] : cmd}
                </span>
              ))}
            </div>
          </div>
        </>
      );
    }

    if (tile.type === 'sensor') {
      const value = resolvedEntity?.state ?? '22.4';
      const unit = tile.options?.unit ?? resolvedEntity?.attributes.unitOfMeasurement ?? '';
      return (
        <>
          <div className="flex items-center justify-between gap-1">
            <div
              className={`flex h-6 w-6 items-center justify-center rounded-lg ${subPillClass}`}
            >
              <MdiIcon path={iconPath} size={15} />
            </div>
            <span className={`truncate text-[9px] font-medium uppercase ${mutedTextClass}`}>
              Sensor
            </span>
          </div>
          <div className="mt-auto">
            <div className="flex items-baseline gap-0.5">
              <span className="text-lg font-bold tracking-tight">{value}</span>
              {unit && <span className={`text-[11px] font-medium ${mutedTextClass}`}>{unit}</span>}
            </div>
            <div className={`truncate text-[10px] font-medium ${mutedTextClass}`}>
              {tile.label}
            </div>
          </div>
        </>
      );
    }

    if (tile.type === 'action') {
      return (
        <>
          <div className="flex items-start justify-between gap-1">
            <div
              className={`flex h-7 w-7 items-center justify-center rounded-lg ${
                isDark ? 'bg-indigo-500/20 text-indigo-300' : 'bg-indigo-500/15 text-indigo-600'
              }`}
            >
              <MdiIcon path={iconPath} size={17} />
            </div>
            <span
              className={`rounded-md px-1.5 py-0.5 text-[9px] font-semibold ${
                isDark ? 'bg-indigo-500/20 text-indigo-300' : 'bg-indigo-100 text-indigo-700'
              }`}
            >
              Run
            </span>
          </div>
          <div className="min-w-0">
            <div className="truncate text-[11px] font-semibold leading-tight">{tile.label}</div>
            <div className={`mt-0.5 truncate text-[9px] ${mutedTextClass}`}>
              {tile.entityId?.startsWith('script.') ? 'Script' : 'Scene'}
            </div>
          </div>
        </>
      );
    }

    if (tile.type === 'theme_toggle') {
      return (
        <>
          <div className="flex items-start justify-between gap-1">
            <div
              className={`flex h-7 w-7 items-center justify-center rounded-lg ${
                isDark ? 'bg-zinc-800 text-amber-300' : 'bg-amber-100 text-amber-600'
              }`}
            >
              <MdiIcon path={iconPath} size={17} />
            </div>
            <span className={`rounded-md px-1.5 py-0.5 text-[9px] font-medium ${subPillClass}`}>
              Panel
            </span>
          </div>
          <div className="min-w-0">
            <div className="truncate text-[11px] font-semibold leading-tight">{tile.label}</div>
            <div className={`mt-0.5 truncate text-[9px] ${mutedTextClass}`}>
              {isDark ? 'Dark mode' : 'Light mode'}
            </div>
          </div>
        </>
      );
    }

    // Default: toggle
    const isOn = resolvedEntity ? resolvedEntity.state === 'on' : true;
    return (
      <>
        <div className="flex items-start justify-between gap-1">
          <div
            className={`flex h-7 w-7 items-center justify-center rounded-lg ${
              isOn
                ? isDark
                  ? 'bg-amber-500/20 text-amber-400'
                  : 'bg-amber-500/15 text-amber-600'
                : subPillClass
            }`}
          >
            <MdiIcon path={iconPath} size={17} />
          </div>
          <span
            className={`rounded-md px-1.5 py-0.5 text-[9px] font-semibold uppercase ${
              isOn
                ? 'bg-amber-500/20 text-amber-400'
                : subPillClass
            }`}
          >
            {isOn ? 'On' : 'Off'}
          </span>
        </div>
        <div className="min-w-0">
          <div className="truncate text-[11px] font-semibold leading-tight">{tile.label}</div>
          <div className={`mt-0.5 truncate text-[9px] ${mutedTextClass}`}>
            {isOn ? 'Tap to turn off' : 'Tap to turn on'}
          </div>
        </div>
      </>
    );
  };

  return (
    <div
      role="button"
      tabIndex={0}
      draggable
      onClick={(event) => {
        event.stopPropagation();
        onSelect(tile.id);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          event.stopPropagation();
          onSelect(tile.id);
        }
      }}
      onDragStart={handleDragStart}
      onDragEnd={onDragEndTile}
      style={{
        gridColumn: `${tile.col + 1} / span ${tile.colSpan}`,
        gridRow: `${tile.row + 1} / span ${tile.rowSpan}`,
      }}
      className={`relative z-10 flex cursor-grab flex-col justify-between overflow-hidden rounded-2xl border p-2.5 text-left transition select-none active:cursor-grabbing ${surfaceClass} ${
        isSelected
          ? 'ring-2 ring-amber-500 ring-offset-2 ring-offset-transparent'
          : 'hover:border-amber-500/50'
      }`}
    >
      {renderTileBody()}
    </div>
  );
}
