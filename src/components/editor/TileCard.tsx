import { DragEvent, KeyboardEvent, PointerEvent, useEffect, useRef, useState } from 'react';
import { resolveMdiPath } from '../../data/mdiIcons';
import { HaCatalogEntity, findMockEntity } from '../../data/mockEntities';
import { CanvasMode, CoverCommand, ResolvedTileSimState } from '../../hooks/usePanelSimulation';
import {
  GEOMETRY_TOKENS,
  INTERACTION_TOKENS,
  INTER_FONT_TOKENS,
  MDI_FONT_TOKENS,
  THEME_PALETTES,
  fontTokenToCss,
} from '../../tokens/designTokens';
import {
  EntityTimestampField,
  ThemeMode,
  TileInstance,
  TileSlotContent,
} from '../../types/project';
import {
  formatEntityTimestamp,
  formatSensorDisplayValue,
  isEntityStateUnavailable,
  isTimestampSlotContent,
  resolveActionTarget,
  resolveEntityTimestampMs,
} from '../../utils/haEntityHelpers';
import { MdiIcon } from '../MdiIcon';
import { InlineSlider } from './InlineSlider';

interface TileCardProps {
  tile: TileInstance;
  entity?: HaCatalogEntity;
  panelTheme: ThemeMode;
  mode?: CanvasMode;
  isSelected: boolean;
  simState?: ResolvedTileSimState;
  onSelect: (tileId: string) => void;
  onDragStartTile: (
    tile: TileInstance,
    grabOffsetCol: number,
    grabOffsetRow: number,
    event: DragEvent<HTMLDivElement>
  ) => void;
  onDragEndTile: () => void;
  onSimToggle?: () => void;
  onSimOpenDimmerModal?: () => void;
  onSimBrightnessChange?: (value: number) => void;
  onSimCoverPositionChange?: (value: number) => void;
  onSimCoverCommand?: (command: CoverCommand) => void;
  onSimAction?: () => void;
}

const COVER_COMMANDS: Array<{ command: CoverCommand; label: string; shortLabel: string }> = [
  { command: 'open', label: 'Open', shortLabel: 'O' },
  { command: 'stop', label: 'Stop', shortLabel: 'S' },
  { command: 'close', label: 'Close', shortLabel: 'C' },
];

export function TileCard({
  tile,
  entity,
  panelTheme,
  mode = 'edit',
  isSelected,
  simState,
  onSelect,
  onDragStartTile,
  onDragEndTile,
  onSimToggle,
  onSimOpenDimmerModal,
  onSimBrightnessChange,
  onSimCoverPositionChange,
  onSimCoverCommand,
  onSimAction,
}: TileCardProps) {
  const palette = THEME_PALETTES[panelTheme];
  const resolvedEntity = entity ?? findMockEntity(tile.entityId);
  const isCompact = tile.colSpan === 1 && tile.rowSpan === 1;
  const isLarge = tile.colSpan === 2 && tile.rowSpan === 2;
  const isSimulate = mode === 'simulate';

  const [isPressed, setIsPressed] = useState(false);
  const [pressedCoverCmd, setPressedCoverCmd] = useState<CoverCommand | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressTriggeredRef = useRef(false);
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);

  const clearLongPressTimer = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => clearLongPressTimer();
  }, []);

  useEffect(() => {
    if (!isSimulate) {
      clearLongPressTimer();
      setIsPressed(false);
      setPressedCoverCmd(null);
      longPressTriggeredRef.current = false;
      pointerStartRef.current = null;
    }
  }, [isSimulate]);

  const effectiveEntityId = tile.entityId ?? resolvedEntity?.entityId;
  const unavailable = isSimulate
    ? Boolean(simState?.unavailable)
    : resolvedEntity !== undefined &&
      isEntityStateUnavailable(resolvedEntity.state, effectiveEntityId);

  const isOn = isSimulate
    ? (simState?.isOn ?? true)
    : resolvedEntity
      ? resolvedEntity.state === 'on'
      : true;

  const brightness = isSimulate
    ? (simState?.brightness ?? 75)
    : isOn
      ? (resolvedEntity?.attributes.brightnessPercent ?? 75)
      : 0;

  const coverPosition = isSimulate
    ? (simState?.coverPosition ?? 65)
    : (resolvedEntity?.attributes.currentPosition ??
      (resolvedEntity?.state === 'closed' ? 0 : 65));

  const activeCoverCommand = isSimulate ? (simState?.coverCommand ?? null) : null;
  const sensorValue = isSimulate
    ? (simState?.sensorValue ?? '22.4')
    : unavailable
      ? '—'
      : resolvedEntity
        ? formatSensorDisplayValue(resolvedEntity.state, {
            entityId: effectiveEntityId,
            deviceClass: tile.options?.deviceClass ?? resolvedEntity.attributes.deviceClass,
            decimals: tile.options?.decimals,
          })
        : '22.4';
  const isActionFeedbackActive = isSimulate && Boolean(simState?.isActionFeedbackActive);

  const isActiveSurface =
    !unavailable &&
    ((tile.type === 'toggle' && isOn) ||
      (tile.type === 'dimmer' && isOn) ||
      (tile.type === 'action' && isActionFeedbackActive));

  const surfaceBackground = unavailable
    ? palette.tileUnavailableBg
    : isPressed
      ? isActiveSurface
        ? palette.tileActivePressedBg
        : palette.tilePressedBg
      : isActiveSurface
        ? palette.tileActiveBg
        : palette.tileBg;

  const surfaceBorderColor = unavailable
    ? palette.tileUnavailableBorder
    : isPressed
      ? isActiveSurface
        ? palette.tileActiveBorder
        : palette.tilePressedBorder
      : isActiveSurface
        ? palette.tileActiveBorder
        : palette.tileBorder;

  const surfaceBorderWidth =
    !unavailable && isPressed
      ? GEOMETRY_TOKENS.tilePressedBorderWidthPx
      : GEOMETRY_TOKENS.tileBorderWidthPx;

  const iconPath = resolveMdiPath(tile.icon);

  const unavailableIconPath = resolveMdiPath('mdi:alert-circle-outline');
  const timestampFormat = tile.options?.timestampFormat ?? 'relative';
  const getFormattedTimestamp = (field: EntityTimestampField): string => {
    const ms = resolveEntityTimestampMs(resolvedEntity, field, isSimulate ? simState : undefined);
    return formatEntityTimestamp(ms, timestampFormat);
  };
  const badgeContent: TileSlotContent = tile.options?.badgeContent ?? 'default';
  const subtitleContent: TileSlotContent = tile.options?.subtitleContent ?? 'default';
  const primaryContent: TileSlotContent = tile.options?.primaryContent ?? 'default';

  const handleDragStart = (event: DragEvent<HTMLDivElement>) => {
    if (isSimulate) {
      event.preventDefault();
      return;
    }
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

  const triggerSimulatedPrimaryAction = () => {
    if (unavailable) {
      return;
    }
    if (tile.type === 'toggle' || tile.type === 'dimmer') {
      onSimToggle?.();
    } else if (tile.type === 'action') {
      onSimAction?.();
    }
  };

  const supportsWholeTileTap =
    tile.type === 'toggle' ||
    tile.type === 'dimmer' ||
    tile.type === 'action';

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (!isSimulate || unavailable || !supportsWholeTileTap) {
      return;
    }
    event.stopPropagation();
    pointerStartRef.current = { x: event.clientX, y: event.clientY };
    longPressTriggeredRef.current = false;
    setIsPressed(true);

    if (tile.type === 'dimmer' && isCompact) {
      clearLongPressTimer();
      longPressTimerRef.current = window.setTimeout(() => {
        longPressTriggeredRef.current = true;
        longPressTimerRef.current = null;
        setIsPressed(false);
        onSimOpenDimmerModal?.();
      }, INTERACTION_TOKENS.longPressMs);
    }
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!isSimulate || !pointerStartRef.current) {
      return;
    }
    const dx = event.clientX - pointerStartRef.current.x;
    const dy = event.clientY - pointerStartRef.current.y;
    if (Math.hypot(dx, dy) > INTERACTION_TOKENS.longPressMoveSlopPx) {
      clearLongPressTimer();
      setIsPressed(false);
      pointerStartRef.current = null;
    }
  };

  const handlePointerRelease = () => {
    clearLongPressTimer();
    setIsPressed(false);
    pointerStartRef.current = null;
  };

  const handleClick = (event: React.MouseEvent<HTMLDivElement>) => {
    event.stopPropagation();
    if (!isSimulate) {
      onSelect(tile.id);
      return;
    }
    if (unavailable || !supportsWholeTileTap) {
      return;
    }
    if (longPressTriggeredRef.current) {
      longPressTriggeredRef.current = false;
      return;
    }
    triggerSimulatedPrimaryAction();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Enter' && event.key !== ' ') {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    if (!isSimulate) {
      onSelect(tile.id);
      return;
    }
    if (unavailable || !supportsWholeTileTap) {
      return;
    }
    triggerSimulatedPrimaryAction();
  };

  const renderUnavailableBadge = () => (
    <span
      className="inline-flex shrink-0 items-center gap-1"
      style={{
        ...fontTokenToCss(INTER_FONT_TOKENS.caption),
        borderRadius: GEOMETRY_TOKENS.badgeRadiusPx,
        paddingInline: GEOMETRY_TOKENS.badgePadXPx,
        paddingBlock: GEOMETRY_TOKENS.badgePadYPx,
        backgroundColor: palette.subPillBg,
        color: palette.textUnavailable,
      }}
    >
      <MdiIcon path={unavailableIconPath} size={MDI_FONT_TOKENS.xs.sizePx} />
      <span>{isCompact ? 'N/A' : 'Unavailable'}</span>
    </span>
  );

  const renderTileBody = () => {
    if (tile.type === 'dimmer') {
      const amberIconBg = unavailable
        ? palette.subPillBg
        : isOn
          ? palette.amber.softBg
          : palette.subPillBg;
      const amberIconColor = unavailable
        ? palette.textUnavailable
        : isOn
          ? palette.amber.text
          : palette.subPillText;
      const badgeBg = unavailable
        ? palette.subPillBg
        : isOn
          ? palette.amber.softBg
          : palette.subPillBg;
      const badgeColor = unavailable
        ? palette.textUnavailable
        : isOn
          ? palette.amber.text
          : palette.textMuted;

      const dimmerBadgeText = isTimestampSlotContent(badgeContent)
        ? getFormattedTimestamp(badgeContent)
        : isOn
          ? `${brightness}%`
          : 'OFF';
      const dimmerSubtitleText =
        subtitleContent === 'none'
          ? null
          : unavailable
            ? isCompact
              ? 'Offline'
              : 'Entity offline'
            : subtitleContent === 'default'
              ? isCompact
                ? 'Tap · Hold dimmer'
                : isLarge
                  ? 'Large Dimmer'
                  : 'Inline Brightness'
              : subtitleContent === 'state'
                ? isOn
                  ? `${brightness}%`
                  : 'Off'
                : getFormattedTimestamp(subtitleContent);

      if (isCompact) {
        return (
          <>
            <div className="flex items-start justify-between gap-1">
              <div
                className="flex shrink-0 items-center justify-center"
                style={{
                  width: GEOMETRY_TOKENS.iconBoxCompactPx,
                  height: GEOMETRY_TOKENS.iconBoxCompactPx,
                  borderRadius: GEOMETRY_TOKENS.iconBoxRadiusPx,
                  backgroundColor: amberIconBg,
                  color: amberIconColor,
                }}
              >
                <MdiIcon path={iconPath} size={MDI_FONT_TOKENS.md.sizePx} />
              </div>
              {unavailable ? (
                renderUnavailableBadge()
              ) : badgeContent === 'none' ? null : (
                <span
                  className="truncate"
                  style={{
                    ...fontTokenToCss(INTER_FONT_TOKENS.caption),
                    borderRadius: GEOMETRY_TOKENS.badgeRadiusPx,
                    paddingInline: GEOMETRY_TOKENS.badgePadXPx,
                    paddingBlock: GEOMETRY_TOKENS.badgePadYPx,
                    backgroundColor: badgeBg,
                    color: badgeColor,
                  }}
                >
                  {dimmerBadgeText}
                </span>
              )}
            </div>
            <div className="min-w-0">
              <div className="truncate" style={fontTokenToCss(INTER_FONT_TOKENS.labelCompact)}>
                {tile.label}
              </div>
              {dimmerSubtitleText !== null && (
                <div
                  className="mt-0.5 truncate"
                  style={{
                    ...fontTokenToCss(INTER_FONT_TOKENS.caption),
                    fontWeight: 500,
                    color: unavailable ? palette.textUnavailable : palette.textMuted,
                  }}
                >
                  {dimmerSubtitleText}
                </div>
              )}
            </div>
          </>
        );
      }

      return (
        <>
          <div className="flex items-start justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <div
                className="flex shrink-0 items-center justify-center"
                style={{
                  width: GEOMETRY_TOKENS.iconBoxWidePx,
                  height: GEOMETRY_TOKENS.iconBoxWidePx,
                  borderRadius: GEOMETRY_TOKENS.iconBoxRadiusPx,
                  backgroundColor: amberIconBg,
                  color: amberIconColor,
                }}
              >
                <MdiIcon path={iconPath} size={MDI_FONT_TOKENS.lg.sizePx} />
              </div>
              <div className="min-w-0">
                <div className="truncate" style={fontTokenToCss(INTER_FONT_TOKENS.labelWide)}>
                  {tile.label}
                </div>
                {dimmerSubtitleText !== null && (
                  <div
                    className="mt-0.5 truncate"
                    style={{
                      ...fontTokenToCss(INTER_FONT_TOKENS.caption),
                      fontWeight: 500,
                      color: unavailable ? palette.textUnavailable : palette.textMuted,
                    }}
                  >
                    {dimmerSubtitleText}
                  </div>
                )}
              </div>
            </div>
            {unavailable ? (
              renderUnavailableBadge()
            ) : badgeContent === 'none' ? null : (
              <span
                className="shrink-0"
                style={{
                  ...fontTokenToCss(
                    isTimestampSlotContent(badgeContent)
                      ? INTER_FONT_TOKENS.caption
                      : INTER_FONT_TOKENS.labelCompact
                  ),
                  borderRadius: GEOMETRY_TOKENS.badgeRadiusPx,
                  paddingInline: GEOMETRY_TOKENS.badgePadXPx,
                  paddingBlock: GEOMETRY_TOKENS.badgePadYPx,
                  backgroundColor: badgeBg,
                  color: badgeColor,
                }}
              >
                {dimmerBadgeText}
              </span>
            )}
          </div>
          <div className="mt-auto pt-1.5">
            <InlineSlider
              value={isOn ? brightness : 0}
              panelTheme={panelTheme}
              accent="amber"
              trackHeightPx={GEOMETRY_TOKENS.sliderTrackHeightDimmerPx}
              interactive={isSimulate}
              disabled={unavailable}
              ariaLabel={`${tile.label} brightness`}
              onChange={onSimBrightnessChange}
            />
          </div>
        </>
      );
    }

    if (tile.type === 'cover') {
      const supportsPosition = Boolean(tile.options?.supportsPosition);
      const coverIconBg = unavailable ? palette.subPillBg : palette.sky.softBg;
      const coverIconColor = unavailable ? palette.textUnavailable : palette.sky.text;
      const isClosed = isSimulate
        ? coverPosition === 0
        : resolvedEntity?.state === 'closed' || coverPosition === 0;

      const coverBadgeText =
        badgeContent === 'none'
          ? null
          : badgeContent === 'default'
            ? supportsPosition
              ? `${coverPosition}%`
              : null
            : badgeContent === 'state'
              ? supportsPosition
                ? `${coverPosition}%`
                : isClosed
                  ? 'Closed'
                  : 'Open'
              : getFormattedTimestamp(badgeContent);

      const showCoverSubtitle =
        subtitleContent === 'default' ? !isCompact : subtitleContent !== 'none';
      const coverSubtitleText = !showCoverSubtitle
        ? null
        : unavailable
          ? isCompact
            ? 'Offline'
            : 'Entity offline'
          : subtitleContent === 'default'
            ? supportsPosition
              ? `Position · ${coverPosition}%`
              : 'Open / Stop / Close'
            : subtitleContent === 'state'
              ? supportsPosition
                ? isCompact
                  ? `${coverPosition}%`
                  : `Position · ${coverPosition}%`
                : isClosed
                  ? 'Closed'
                  : 'Open'
              : isTimestampSlotContent(subtitleContent)
                ? getFormattedTimestamp(subtitleContent)
                : null;

      const coverBadgePill = unavailable ? (
        renderUnavailableBadge()
      ) : coverBadgeText !== null ? (
        <span
          className="shrink-0 truncate"
          style={{
            ...fontTokenToCss(INTER_FONT_TOKENS.caption),
            borderRadius: GEOMETRY_TOKENS.badgeRadiusPx,
            paddingInline: GEOMETRY_TOKENS.badgePadXPx,
            paddingBlock: GEOMETRY_TOKENS.badgePadYPx,
            backgroundColor: supportsPosition ? palette.sky.softBg : palette.subPillBg,
            color: supportsPosition ? palette.sky.text : palette.subPillText,
          }}
        >
          {coverBadgeText}
        </span>
      ) : null;

      return (
        <>
          {isCompact ? (
            <>
              <div className="flex items-start justify-between gap-1">
                <div
                  className="flex shrink-0 items-center justify-center"
                  style={{
                    width: GEOMETRY_TOKENS.iconBoxSensorPx,
                    height: GEOMETRY_TOKENS.iconBoxSensorPx,
                    borderRadius: GEOMETRY_TOKENS.iconBoxRadiusPx,
                    backgroundColor: supportsPosition ? coverIconBg : palette.subPillBg,
                    color: supportsPosition ? coverIconColor : palette.subPillText,
                  }}
                >
                  <MdiIcon path={iconPath} size={MDI_FONT_TOKENS.sm.sizePx} />
                </div>
                {coverBadgePill}
              </div>
              <div className="min-w-0">
                <div className="truncate" style={fontTokenToCss(INTER_FONT_TOKENS.labelCompact)}>
                  {tile.label}
                </div>
                {coverSubtitleText !== null && (
                  <div
                    className="truncate"
                    style={{
                      ...fontTokenToCss(INTER_FONT_TOKENS.caption),
                      fontWeight: 500,
                      color: unavailable ? palette.textUnavailable : palette.textMuted,
                    }}
                  >
                    {coverSubtitleText}
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="flex items-start justify-between gap-1.5">
              <div className="flex min-w-0 items-center gap-1.5">
                <div
                  className="flex shrink-0 items-center justify-center"
                  style={{
                    width: GEOMETRY_TOKENS.iconBoxCompactPx,
                    height: GEOMETRY_TOKENS.iconBoxCompactPx,
                    borderRadius: GEOMETRY_TOKENS.iconBoxRadiusPx,
                    backgroundColor: supportsPosition ? coverIconBg : palette.subPillBg,
                    color: supportsPosition ? coverIconColor : palette.subPillText,
                  }}
                >
                  <MdiIcon path={iconPath} size={MDI_FONT_TOKENS.md.sizePx} />
                </div>
                <div className="min-w-0">
                  <div className="truncate" style={fontTokenToCss(INTER_FONT_TOKENS.labelCompact)}>
                    {tile.label}
                  </div>
                  {coverSubtitleText !== null && (
                    <div
                      className="truncate"
                      style={{
                        ...fontTokenToCss(INTER_FONT_TOKENS.caption),
                        fontWeight: 500,
                        color: unavailable ? palette.textUnavailable : palette.textMuted,
                      }}
                    >
                      {coverSubtitleText}
                    </div>
                  )}
                </div>
              </div>
              {coverBadgePill}
            </div>
          )}

          <div className="mt-auto space-y-1.5">
            {supportsPosition && !isCompact && (
              <InlineSlider
                value={coverPosition}
                panelTheme={panelTheme}
                accent="sky"
                trackHeightPx={GEOMETRY_TOKENS.sliderTrackHeightCoverPx}
                interactive={isSimulate}
                disabled={unavailable}
                ariaLabel={`${tile.label} position`}
                onChange={onSimCoverPositionChange}
              />
            )}
            <div
              className="grid grid-cols-3"
              style={{ gap: GEOMETRY_TOKENS.coverButtonGapPx }}
            >
              {COVER_COMMANDS.map(({ command, label, shortLabel }) => {
                const isCmdActive = !unavailable && activeCoverCommand === command;
                const isCmdPressed = !unavailable && pressedCoverCmd === command;
                const btnBg = isCmdActive
                  ? palette.sky.softBg
                  : isCmdPressed
                    ? palette.subPillPressedBg
                    : palette.subPillBg;
                const btnColor = unavailable
                  ? palette.textUnavailable
                  : isCmdActive
                    ? palette.sky.text
                    : palette.subPillText;

                if (!isSimulate) {
                  return (
                    <span
                      key={command}
                      className="flex items-center justify-center text-center"
                      style={{
                        ...fontTokenToCss(INTER_FONT_TOKENS.caption),
                        height: GEOMETRY_TOKENS.coverButtonHeightPx,
                        borderRadius: GEOMETRY_TOKENS.coverButtonRadiusPx,
                        backgroundColor: btnBg,
                        color: btnColor,
                      }}
                    >
                      {isCompact ? shortLabel : label}
                    </span>
                  );
                }

                return (
                  <button
                    key={command}
                    type="button"
                    disabled={unavailable}
                    aria-label={`${tile.label} ${label}`}
                    onPointerDown={(event) => {
                      event.stopPropagation();
                      if (!unavailable) {
                        setPressedCoverCmd(command);
                      }
                    }}
                    onPointerUp={(event) => {
                      event.stopPropagation();
                      setPressedCoverCmd(null);
                    }}
                    onPointerLeave={() => setPressedCoverCmd(null)}
                    onPointerCancel={() => setPressedCoverCmd(null)}
                    onClick={(event) => {
                      event.stopPropagation();
                      if (!unavailable) {
                        onSimCoverCommand?.(command);
                      }
                    }}
                    className={`flex items-center justify-center text-center transition ${
                      unavailable ? 'cursor-not-allowed' : 'cursor-pointer'
                    }`}
                    style={{
                      ...fontTokenToCss(INTER_FONT_TOKENS.caption),
                      height: GEOMETRY_TOKENS.coverButtonHeightPx,
                      borderRadius: GEOMETRY_TOKENS.coverButtonRadiusPx,
                      backgroundColor: btnBg,
                      color: btnColor,
                      transform: isCmdPressed ? 'scale(0.95)' : 'scale(1)',
                    }}
                  >
                    {isCompact ? shortLabel : label}
                  </button>
                );
              })}
            </div>
          </div>
        </>
      );
    }

    if (tile.type === 'sensor') {
      const isBinarySensor = Boolean(effectiveEntityId?.startsWith('binary_sensor.'));
      const unit = isBinarySensor
        ? ''
        : (tile.options?.unit ?? resolvedEntity?.attributes.unitOfMeasurement ?? '');
      const binaryActive = isBinarySensor && !unavailable && isOn;
      const isPrimaryTimestamp = isTimestampSlotContent(primaryContent);
      const isBadgeTimestamp = isTimestampSlotContent(badgeContent);
      const topRightText =
        badgeContent === 'none'
          ? null
          : badgeContent === 'default'
            ? isBinarySensor
              ? 'Binary'
              : 'Sensor'
            : badgeContent === 'state'
              ? unavailable
                ? '—'
                : unit
                  ? `${sensorValue} ${unit}`
                  : sensorValue
              : unavailable
                ? '—'
                : getFormattedTimestamp(badgeContent);
      const primaryDisplayText =
        primaryContent === 'none'
          ? null
          : isPrimaryTimestamp
            ? unavailable
              ? '—'
              : getFormattedTimestamp(primaryContent)
            : sensorValue;

      return (
        <>
          <div className="flex items-center justify-between gap-1">
            <div
              className="flex shrink-0 items-center justify-center"
              style={{
                width: GEOMETRY_TOKENS.iconBoxSensorPx,
                height: GEOMETRY_TOKENS.iconBoxSensorPx,
                borderRadius: GEOMETRY_TOKENS.iconBoxRadiusPx,
                backgroundColor: binaryActive ? palette.amber.softBg : palette.subPillBg,
                color: unavailable
                  ? palette.textUnavailable
                  : binaryActive
                    ? palette.amber.text
                    : palette.subPillText,
              }}
            >
              <MdiIcon path={iconPath} size={MDI_FONT_TOKENS.sm.sizePx} />
            </div>
            {unavailable ? (
              renderUnavailableBadge()
            ) : topRightText !== null ? (
              <span
                className={`truncate ${badgeContent === 'default' && !isBadgeTimestamp ? 'uppercase' : ''}`}
                style={{
                  ...fontTokenToCss(INTER_FONT_TOKENS.caption),
                  color: palette.textMuted,
                }}
              >
                {topRightText}
              </span>
            ) : null}
          </div>
          <div className="mt-auto min-w-0">
            {primaryDisplayText !== null && (
              <div className="flex min-w-0 items-baseline gap-0.5">
                <span
                  className="min-w-0 truncate"
                  style={{
                    ...fontTokenToCss(INTER_FONT_TOKENS.sensorValue),
                    letterSpacing: '-0.02em',
                    color: unavailable ? palette.textUnavailable : palette.textPrimary,
                  }}
                >
                  {primaryDisplayText}
                </span>
                {!unavailable && !isPrimaryTimestamp && unit && (
                  <span
                    className="shrink-0"
                    style={{
                      ...fontTokenToCss(INTER_FONT_TOKENS.labelCompact),
                      fontWeight: 500,
                      color: palette.textMuted,
                    }}
                  >
                    {unit}
                  </span>
                )}
              </div>
            )}
            <div
              className="truncate"
              style={{
                ...fontTokenToCss(INTER_FONT_TOKENS.caption),
                fontWeight: 500,
                color: unavailable ? palette.textUnavailable : palette.textMuted,
              }}
            >
              {tile.label}
            </div>
          </div>
        </>
      );
    }

    if (tile.type === 'action') {
      const iconBg = unavailable ? palette.subPillBg : palette.indigo.softBg;
      const iconColor = unavailable ? palette.textUnavailable : palette.indigo.text;
      const actionStateLabel =
        resolvedEntity &&
        !isEntityStateUnavailable(resolvedEntity.state, effectiveEntityId) &&
        resolvedEntity.state !== 'unknown' &&
        resolvedEntity.state !== 'scening'
          ? formatSensorDisplayValue(resolvedEntity.state, { entityId: effectiveEntityId })
          : null;
      const actionBadgeText = isActionFeedbackActive
        ? 'Activated'
        : badgeContent === 'default'
          ? 'Run'
          : badgeContent === 'state'
            ? (actionStateLabel ?? 'Run')
            : isTimestampSlotContent(badgeContent)
              ? getFormattedTimestamp(badgeContent)
              : 'Run';
      const actionSubtitleText =
        subtitleContent === 'none'
          ? null
          : unavailable
            ? 'Offline'
            : isActionFeedbackActive && !isTimestampSlotContent(subtitleContent)
              ? 'Triggered'
              : subtitleContent === 'default'
                ? resolveActionTarget(tile.entityId).subtitle
                : subtitleContent === 'state'
                  ? (actionStateLabel ?? resolveActionTarget(tile.entityId).subtitle)
                  : getFormattedTimestamp(subtitleContent);

      return (
        <>
          <div className="flex items-start justify-between gap-1">
            <div
              className="flex shrink-0 items-center justify-center"
              style={{
                width: GEOMETRY_TOKENS.iconBoxCompactPx,
                height: GEOMETRY_TOKENS.iconBoxCompactPx,
                borderRadius: GEOMETRY_TOKENS.iconBoxRadiusPx,
                backgroundColor: iconBg,
                color: iconColor,
              }}
            >
              <MdiIcon path={iconPath} size={MDI_FONT_TOKENS.md.sizePx} />
            </div>
            {unavailable ? (
              renderUnavailableBadge()
            ) : badgeContent === 'none' ? null : (
              <span
                className="truncate"
                style={{
                  ...fontTokenToCss(INTER_FONT_TOKENS.caption),
                  borderRadius: GEOMETRY_TOKENS.badgeRadiusPx,
                  paddingInline: GEOMETRY_TOKENS.badgePadXPx,
                  paddingBlock: GEOMETRY_TOKENS.badgePadYPx,
                  backgroundColor: isActionFeedbackActive
                    ? palette.indigo.solid
                    : palette.indigo.softBg,
                  color: isActionFeedbackActive ? '#FFFFFF' : palette.indigo.text,
                }}
              >
                {actionBadgeText}
              </span>
            )}
          </div>
          <div className="min-w-0">
            <div className="truncate" style={fontTokenToCss(INTER_FONT_TOKENS.labelCompact)}>
              {tile.label}
            </div>
            {actionSubtitleText !== null && (
              <div
                className="mt-0.5 truncate"
                style={{
                  ...fontTokenToCss(INTER_FONT_TOKENS.caption),
                  fontWeight: 500,
                  color: unavailable ? palette.textUnavailable : palette.textMuted,
                }}
              >
                {actionSubtitleText}
              </div>
            )}
          </div>
        </>
      );
    }

    // Default: toggle
    const isToggleBadgeTimestamp = isTimestampSlotContent(badgeContent);
    const toggleBadgeText = isToggleBadgeTimestamp
      ? getFormattedTimestamp(badgeContent)
      : isOn
        ? 'On'
        : 'Off';
    const toggleSubtitleText =
      subtitleContent === 'none'
        ? null
        : unavailable
          ? 'Offline'
          : subtitleContent === 'default'
            ? isOn
              ? 'Tap to turn off'
              : 'Tap to turn on'
            : subtitleContent === 'state'
              ? isOn
                ? 'On'
                : 'Off'
              : getFormattedTimestamp(subtitleContent);

    return (
      <>
        <div className="flex items-start justify-between gap-1">
          <div
            className="flex shrink-0 items-center justify-center"
            style={{
              width: GEOMETRY_TOKENS.iconBoxCompactPx,
              height: GEOMETRY_TOKENS.iconBoxCompactPx,
              borderRadius: GEOMETRY_TOKENS.iconBoxRadiusPx,
              backgroundColor:
                !unavailable && isOn ? palette.amber.softBg : palette.subPillBg,
              color: unavailable
                ? palette.textUnavailable
                : isOn
                  ? palette.amber.text
                  : palette.subPillText,
            }}
          >
            <MdiIcon path={iconPath} size={MDI_FONT_TOKENS.md.sizePx} />
          </div>
          {unavailable ? (
            renderUnavailableBadge()
          ) : badgeContent === 'none' ? null : (
            <span
              className={isToggleBadgeTimestamp ? 'truncate' : 'uppercase'}
              style={{
                ...fontTokenToCss(INTER_FONT_TOKENS.caption),
                borderRadius: GEOMETRY_TOKENS.badgeRadiusPx,
                paddingInline: GEOMETRY_TOKENS.badgePadXPx,
                paddingBlock: GEOMETRY_TOKENS.badgePadYPx,
                backgroundColor: isOn ? palette.amber.softBg : palette.subPillBg,
                color: isOn ? palette.amber.text : palette.subPillText,
              }}
            >
              {toggleBadgeText}
            </span>
          )}
        </div>
        <div className="min-w-0">
          <div className="truncate" style={fontTokenToCss(INTER_FONT_TOKENS.labelCompact)}>
            {tile.label}
          </div>
          {toggleSubtitleText !== null && (
            <div
              className="mt-0.5 truncate"
              style={{
                ...fontTokenToCss(INTER_FONT_TOKENS.caption),
                fontWeight: 500,
                color: unavailable ? palette.textUnavailable : palette.textMuted,
              }}
            >
              {toggleSubtitleText}
            </div>
          )}
        </div>
      </>
    );
  };

  const tilePadding = isCompact
    ? GEOMETRY_TOKENS.tilePadCompactPx
    : GEOMETRY_TOKENS.tilePadWidePx;

  const cursorClass = isSimulate
    ? unavailable
      ? 'cursor-not-allowed'
      : tile.type === 'sensor'
        ? 'cursor-default'
        : 'cursor-pointer'
    : 'cursor-grab active:cursor-grabbing';

  const selectionRingClass =
    !isSimulate && isSelected
      ? 'ring-2 ring-amber-500 ring-offset-2 ring-offset-transparent'
      : !isSimulate
        ? 'hover:ring-1 hover:ring-amber-500/50'
        : '';

  return (
    <div
      role={isSimulate && tile.type === 'sensor' ? 'region' : 'button'}
      aria-label={tile.label}
      aria-disabled={isSimulate && unavailable ? true : undefined}
      tabIndex={isSimulate && tile.type === 'sensor' ? -1 : 0}
      draggable={!isSimulate}
      data-tile-id={tile.id}
      data-pressed={isPressed ? 'true' : 'false'}
      data-unavailable={unavailable ? 'true' : 'false'}
      onClick={handleClick}
      onKeyDown={handleKeyDown}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerRelease}
      onPointerCancel={handlePointerRelease}
      onPointerLeave={handlePointerRelease}
      onDragStart={handleDragStart}
      onDragEnd={onDragEndTile}
      style={{
        gridColumn: `${tile.col + 1} / span ${tile.colSpan}`,
        gridRow: `${tile.row + 1} / span ${tile.rowSpan}`,
        backgroundColor: surfaceBackground,
        borderColor: surfaceBorderColor,
        borderWidth: surfaceBorderWidth,
        borderStyle: unavailable ? 'dashed' : 'solid',
        borderRadius: GEOMETRY_TOKENS.tileRadiusPx,
        padding: tilePadding,
        color: unavailable ? palette.textUnavailable : palette.textPrimary,
        transform: isPressed ? 'scale(0.97)' : 'scale(1)',
        transition: 'background-color 120ms ease, border-color 120ms ease, transform 90ms ease',
      }}
      className={`relative z-10 flex flex-col justify-between overflow-hidden text-left select-none outline-none ${cursorClass} ${selectionRingClass}`}
    >
      {renderTileBody()}
    </div>
  );
}
