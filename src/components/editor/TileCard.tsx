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
  PanelPage,
  SensorGaugeType,
  ThemeMode,
  TileInstance,
  TileSlotContent,
} from '../../types/project';
import {
  evaluateSensorThreshold,
  formatEntityTimestamp,
  formatSensorDisplayValue,
  isEntityStateUnavailable,
  isTimestampSlotContent,
  resolveActionTarget,
  resolveEntityTimestampMs,
} from '../../utils/haEntityHelpers';
import {
  lightSupportsColorTemp,
  lightSupportsRgb,
} from '../../utils/tileCatalog';
import { MdiIcon } from '../MdiIcon';
import { ArcGauge } from './ArcGauge';
import { InlineSlider } from './InlineSlider';
import { getClimateModeMeta } from './ThermostatModal';

interface TileCardProps {
  tile: TileInstance;
  entity?: HaCatalogEntity;
  pages?: PanelPage[];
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
  onSimNavigatePage?: (tile: TileInstance) => void;
  onSimOpenClimateModal?: () => void;
  onSimClimateStep?: (delta: number) => void;
  onSimClimateTempChange?: (nextTemp: number) => void;
  onSimClimateModeChange?: (nextMode: string) => void;
  onSimFanToggle?: () => void;
  onSimFanSpeedChange?: (pct: number) => void;
  onSimFanOscillateToggle?: () => void;
  onSimFanPresetCycle?: () => void;
  onSimLockToggle?: () => void;
  onSimRequestPin?: (command: CoverCommand | 'toggle_lock') => void;
  onSimMediaPlayPause?: () => void;
  onSimMediaVolumeChange?: (vol: number) => void;
  onSimMediaMuteToggle?: () => void;
}

const COVER_COMMANDS: Array<{ command: CoverCommand; label: string; shortLabel: string }> = [
  { command: 'open', label: 'Open', shortLabel: 'O' },
  { command: 'stop', label: 'Stop', shortLabel: 'S' },
  { command: 'close', label: 'Close', shortLabel: 'C' },
];

export function TileCard({
  tile,
  entity,
  pages = [],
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
  onSimNavigatePage,
  onSimOpenClimateModal,
  onSimClimateStep,
  onSimClimateTempChange,
  onSimClimateModeChange,
  onSimFanToggle,
  onSimFanSpeedChange,
  onSimFanOscillateToggle,
  onSimFanPresetCycle,
  onSimLockToggle,
  onSimRequestPin,
  onSimMediaPlayPause,
  onSimMediaVolumeChange,
  onSimMediaMuteToggle,
}: TileCardProps) {
  const palette = THEME_PALETTES[panelTheme];
  const resolvedEntity = entity ?? findMockEntity(tile.entityId);
  const isCompact = tile.colSpan === 1 && tile.rowSpan === 1;
  const isSimulate = mode === 'simulate';

  const [isPressed, setIsPressed] = useState(false);
  const [pressedCoverCmd, setPressedCoverCmd] = useState<CoverCommand | null>(null);
  const [showHoldHint, setShowHoldHint] = useState(false);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressTriggeredRef = useRef(false);
  const coverHoldTimerRef = useRef<number | null>(null);
  const coverHoldTriggeredRef = useRef(false);
  const holdHintTimerRef = useRef<number | null>(null);
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);

  const clearLongPressTimer = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const clearCoverHoldTimer = () => {
    if (coverHoldTimerRef.current !== null) {
      window.clearTimeout(coverHoldTimerRef.current);
      coverHoldTimerRef.current = null;
    }
  };

  const triggerHoldHint = () => {
    setShowHoldHint(true);
    if (holdHintTimerRef.current !== null) {
      window.clearTimeout(holdHintTimerRef.current);
    }
    holdHintTimerRef.current = window.setTimeout(() => {
      setShowHoldHint(false);
      holdHintTimerRef.current = null;
    }, 1400);
  };

  useEffect(() => {
    return () => {
      clearLongPressTimer();
      clearCoverHoldTimer();
      if (holdHintTimerRef.current !== null) {
        window.clearTimeout(holdHintTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!isSimulate) {
      clearLongPressTimer();
      clearCoverHoldTimer();
      setIsPressed(false);
      setPressedCoverCmd(null);
      setShowHoldHint(false);
      longPressTriggeredRef.current = false;
      coverHoldTriggeredRef.current = false;
      pointerStartRef.current = null;
    }
  }, [isSimulate]);

  const effectiveEntityId = tile.entityId ?? resolvedEntity?.entityId;
  const unavailable =
    tile.type === 'page_nav'
      ? false
      : isSimulate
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
  const climateHvacMode = isSimulate
    ? (simState?.hvacMode ?? 'heat')
    : (resolvedEntity?.domain === 'climate' ? resolvedEntity.state.toLowerCase() : 'heat');
  const climateCurrentTemp = isSimulate
    ? (simState?.currentTemp ?? 22.4)
    : (resolvedEntity?.attributes.currentTemperature ?? 22.4);
  const climateTargetTemp = isSimulate
    ? (simState?.targetTemp ?? 21.0)
    : (resolvedEntity?.attributes.targetTemperature ?? 21.0);
  const climateUnit = tile.options?.unit ?? resolvedEntity?.attributes.unitOfMeasurement ?? '°C';
  const climateMinTemp = tile.options?.minTemp ?? resolvedEntity?.attributes.minTemp ?? 16;
  const climateMaxTemp = tile.options?.maxTemp ?? resolvedEntity?.attributes.maxTemp ?? 30;
  const climateTempStep = tile.options?.tempStep ?? resolvedEntity?.attributes.tempStep ?? 0.5;
  const climateModes = (
    tile.options?.hvacModes ??
    resolvedEntity?.attributes.hvacModes ?? ['heat', 'cool', 'auto', 'off']
  ).slice(0, 4);

  const fanPercentage = isSimulate
    ? (simState?.fanPercentage ?? 66)
    : isOn
      ? (resolvedEntity?.attributes.percentage ?? 66)
      : 0;
  const fanOscillating = isSimulate
    ? Boolean(simState?.fanOscillating)
    : Boolean(resolvedEntity?.attributes.oscillating);
  const fanPresetModes =
    tile.options?.presetModes ?? resolvedEntity?.attributes.presetModes ?? [];
  const fanPresetMode = isSimulate
    ? (simState?.fanPresetMode ?? fanPresetModes[0] ?? null)
    : (resolvedEntity?.attributes.presetMode ?? fanPresetModes[0] ?? null);
  const lockState: 'locked' | 'unlocked' | 'jammed' = isSimulate
    ? (simState?.lockState ?? 'locked')
    : resolvedEntity?.state === 'unlocked'
      ? 'unlocked'
      : resolvedEntity?.state === 'jammed'
        ? 'jammed'
        : 'locked';
  const safetyMode =
    tile.type === 'lock'
      ? (tile.options?.safetyMode ?? 'hold')
      : (tile.options?.safetyMode ?? 'none');
  const mediaPlaying = isSimulate
    ? Boolean(simState?.mediaPlaying)
    : resolvedEntity?.state === 'playing';
  const mediaVolume = isSimulate
    ? (simState?.mediaVolume ?? 45)
    : (resolvedEntity?.attributes.volumePercent ?? 45);
  const mediaMuted = isSimulate
    ? Boolean(simState?.mediaMuted)
    : Boolean(resolvedEntity?.attributes.isVolumeMuted);
  const mediaTitle = isSimulate
    ? (simState?.mediaTitle ?? resolvedEntity?.attributes.mediaTitle ?? tile.label)
    : (resolvedEntity?.attributes.mediaTitle ?? 'Idle');
  const mediaArtist = isSimulate
    ? (simState?.mediaArtist ?? resolvedEntity?.attributes.mediaArtist ?? '')
    : (resolvedEntity?.attributes.mediaArtist ?? '');

  const binaryHighlightAlert =
    tile.type === 'sensor' &&
    Boolean(effectiveEntityId?.startsWith('binary_sensor.')) &&
    Boolean(tile.options?.highlightActiveAlert) &&
    isOn;

  const isActiveSurface =
    !unavailable &&
    ((tile.type === 'toggle' && isOn) ||
      (tile.type === 'dimmer' && isOn) ||
      (tile.type === 'fan' && isOn) ||
      (tile.type === 'lock' && lockState === 'unlocked') ||
      (tile.type === 'media' && mediaPlaying) ||
      (tile.type === 'climate' && climateHvacMode !== 'off') ||
      (tile.type === 'action' && isActionFeedbackActive) ||
      binaryHighlightAlert);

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
    } else if (tile.type === 'fan' && isCompact) {
      onSimFanToggle?.();
    } else if (tile.type === 'lock') {
      if (safetyMode === 'pin') {
        onSimRequestPin?.('toggle_lock');
      } else if (safetyMode === 'hold') {
        triggerHoldHint();
      } else {
        onSimLockToggle?.();
      }
    } else if (tile.type === 'media' && isCompact) {
      onSimMediaPlayPause?.();
    } else if (tile.type === 'action') {
      onSimAction?.();
    } else if (tile.type === 'page_nav') {
      onSimNavigatePage?.(tile);
    } else if (tile.type === 'climate' && isCompact) {
      onSimOpenClimateModal?.();
    }
  };

  const supportsWholeTileTap =
    tile.type === 'toggle' ||
    tile.type === 'dimmer' ||
    tile.type === 'lock' ||
    (tile.type === 'fan' && isCompact) ||
    (tile.type === 'media' && isCompact) ||
    tile.type === 'action' ||
    tile.type === 'page_nav' ||
    (tile.type === 'climate' && isCompact);

  const isDimmerExtended =
    tile.type === 'dimmer' &&
    (lightSupportsColorTemp(resolvedEntity, tile) || lightSupportsRgb(resolvedEntity, tile));

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (!isSimulate || unavailable || !supportsWholeTileTap) {
      return;
    }
    event.stopPropagation();
    pointerStartRef.current = { x: event.clientX, y: event.clientY };
    longPressTriggeredRef.current = false;
    setIsPressed(true);

    if (
      (tile.type === 'dimmer' && (isCompact || isDimmerExtended)) ||
      (tile.type === 'climate' && isCompact) ||
      (tile.type === 'lock' && safetyMode === 'hold')
    ) {
      clearLongPressTimer();
      longPressTimerRef.current = window.setTimeout(() => {
        longPressTriggeredRef.current = true;
        longPressTimerRef.current = null;
        setIsPressed(false);
        setShowHoldHint(false);
        if (tile.type === 'climate') {
          onSimOpenClimateModal?.();
        } else if (tile.type === 'lock') {
          onSimLockToggle?.();
        } else {
          onSimOpenDimmerModal?.();
        }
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
      const supportsCt = lightSupportsColorTemp(resolvedEntity, tile);
      const supportsRgb = lightSupportsRgb(resolvedEntity, tile);
      const hasExtendedLight = supportsCt || supportsRgb;
      const colorTempKelvin = isSimulate
        ? (simState?.colorTempKelvin ?? resolvedEntity?.attributes.colorTempKelvin ?? 3200)
        : (resolvedEntity?.attributes.colorTempKelvin ?? 3200);
      const rgbColor = isSimulate
        ? (simState?.rgbColor ?? resolvedEntity?.attributes.rgbColor)
        : resolvedEntity?.attributes.rgbColor;
      const rgbCss = rgbColor ? `rgb(${rgbColor[0]}, ${rgbColor[1]}, ${rgbColor[2]})` : null;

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
      const extendedSubHint = supportsCt ? `${colorTempKelvin}K` : 'Color';
      const dimmerSubtitleText =
        subtitleContent === 'none'
          ? null
          : unavailable
            ? isCompact
              ? 'Offline'
              : 'Entity offline'
            : subtitleContent === 'default'
              ? isCompact
                ? hasExtendedLight
                  ? 'Hold for color'
                  : 'Hold to dim'
                : hasExtendedLight
                  ? `Hold · ${extendedSubHint}`
                  : 'Brightness'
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
              <div className="flex shrink-0 items-center gap-1.5">
                {supportsRgb && rgbCss && isOn && (
                  <span
                    aria-hidden="true"
                    className="h-2.5 w-2.5 rounded-full border border-white/25"
                    style={{ backgroundColor: rgbCss }}
                  />
                )}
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
              </div>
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
          : showHoldHint
            ? 'Hold to confirm'
            : subtitleContent === 'default'
              ? supportsPosition
                ? `Position · ${coverPosition}%`
                : safetyMode === 'hold'
                  ? 'Hold Open / Close'
                  : safetyMode === 'pin'
                    ? 'PIN protected'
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
                      if (unavailable) {
                        return;
                      }
                      setPressedCoverCmd(command);
                      coverHoldTriggeredRef.current = false;
                      if (safetyMode === 'hold' && (command === 'open' || command === 'close')) {
                        clearCoverHoldTimer();
                        coverHoldTimerRef.current = window.setTimeout(() => {
                          coverHoldTriggeredRef.current = true;
                          coverHoldTimerRef.current = null;
                          setPressedCoverCmd(null);
                          setShowHoldHint(false);
                          onSimCoverCommand?.(command);
                        }, INTERACTION_TOKENS.longPressMs);
                      }
                    }}
                    onPointerUp={(event) => {
                      event.stopPropagation();
                      clearCoverHoldTimer();
                      setPressedCoverCmd(null);
                    }}
                    onPointerLeave={() => {
                      clearCoverHoldTimer();
                      setPressedCoverCmd(null);
                    }}
                    onPointerCancel={() => {
                      clearCoverHoldTimer();
                      setPressedCoverCmd(null);
                    }}
                    onClick={(event) => {
                      event.stopPropagation();
                      if (unavailable) {
                        return;
                      }
                      if (safetyMode === 'hold' && (command === 'open' || command === 'close')) {
                        if (coverHoldTriggeredRef.current) {
                          coverHoldTriggeredRef.current = false;
                          return;
                        }
                        triggerHoldHint();
                        return;
                      }
                      if (safetyMode === 'pin' && (command === 'open' || command === 'close')) {
                        onSimRequestPin?.(command);
                        return;
                      }
                      onSimCoverCommand?.(command);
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
      const gaugeType: SensorGaugeType = isBinarySensor
        ? 'none'
        : (tile.options?.gaugeType ?? 'none');
      const gaugeMin = tile.options?.gaugeMin ?? 0;
      const gaugeMax = tile.options?.gaugeMax ?? 100;
      const numericVal = Number.parseFloat(sensorValue);
      const gaugePct =
        Number.isFinite(numericVal) && gaugeMax > gaugeMin
          ? Math.min(100, Math.max(0, ((numericVal - gaugeMin) / (gaugeMax - gaugeMin)) * 100))
          : 0;
      const thresholdLevel =
        !isBinarySensor && !unavailable
          ? evaluateSensorThreshold(Number.isFinite(numericVal) ? numericVal : null, tile.options)
          : 'normal';
      const sensorAccent =
        thresholdLevel === 'crit'
          ? palette.rose
          : thresholdLevel === 'warn'
            ? palette.amber
            : gaugeType !== 'none'
              ? palette.sky
              : null;
      const sensorAccentKey =
        thresholdLevel === 'crit'
          ? 'rose'
          : thresholdLevel === 'warn'
            ? 'amber'
            : 'sky';
      const isSafetyBinary =
        isBinarySensor &&
        ['smoke', 'gas', 'carbon_monoxide', 'moisture', 'tamper', 'problem', 'safety'].includes(
          tile.options?.deviceClass ?? resolvedEntity?.attributes.deviceClass ?? ''
        );
      const binaryAccent = isSafetyBinary ? palette.rose : palette.amber;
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

      const isLargeSensor = tile.colSpan === 2 && tile.rowSpan === 2;

      return (
        <>
          <div className="flex items-center justify-between gap-1">
            <div
              className="flex shrink-0 items-center justify-center"
              style={{
                width: GEOMETRY_TOKENS.iconBoxSensorPx,
                height: GEOMETRY_TOKENS.iconBoxSensorPx,
                borderRadius: GEOMETRY_TOKENS.iconBoxRadiusPx,
                backgroundColor: binaryActive
                  ? binaryAccent.softBg
                  : !unavailable && sensorAccent
                    ? sensorAccent.softBg
                    : palette.subPillBg,
                color: unavailable
                  ? palette.textUnavailable
                  : binaryActive
                    ? binaryAccent.text
                    : sensorAccent
                      ? sensorAccent.text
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

          {!isBinarySensor && gaugeType === 'arc' && isLargeSensor ? (
            <>
              <div className="my-auto flex items-center justify-center">
                <ArcGauge
                  value={Number.isFinite(numericVal) ? numericVal : gaugeMin}
                  min={gaugeMin}
                  max={gaugeMax}
                  sizePx={104}
                  strokeWidthPx={8}
                  accent={sensorAccentKey}
                  panelTheme={panelTheme}
                  interactive={false}
                  disabled={unavailable}
                  ariaLabel={`${tile.label} gauge`}
                >
                  {primaryDisplayText !== null && (
                    <span
                      style={{
                        ...fontTokenToCss(INTER_FONT_TOKENS.sensorValue),
                        color: unavailable
                          ? palette.textUnavailable
                          : thresholdLevel !== 'normal' && sensorAccent
                            ? sensorAccent.text
                            : palette.textPrimary,
                      }}
                    >
                      {primaryDisplayText}
                    </span>
                  )}
                  {!unavailable && !isPrimaryTimestamp && unit && (
                    <span style={{ ...fontTokenToCss(INTER_FONT_TOKENS.caption), color: palette.textMuted }}>
                      {unit}
                    </span>
                  )}
                </ArcGauge>
              </div>
              <div
                className="truncate text-center"
                style={{
                  ...fontTokenToCss(INTER_FONT_TOKENS.caption),
                  fontWeight: 500,
                  color: unavailable ? palette.textUnavailable : palette.textMuted,
                }}
              >
                {tile.label}
              </div>
            </>
          ) : (
            <div className="mt-auto min-w-0 space-y-1.5">
              <div className="flex items-end justify-between gap-1.5">
                <div className="min-w-0 flex-1">
                  {primaryDisplayText !== null && (
                    <div className="flex min-w-0 items-baseline gap-0.5">
                      <span
                        className="min-w-0 truncate"
                        style={{
                          ...fontTokenToCss(INTER_FONT_TOKENS.sensorValue),
                          letterSpacing: '-0.02em',
                          color: unavailable
                            ? palette.textUnavailable
                            : thresholdLevel !== 'normal' && sensorAccent
                              ? sensorAccent.text
                              : palette.textPrimary,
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

                {!isBinarySensor && gaugeType === 'arc' && !isLargeSensor && (
                  <ArcGauge
                    value={Number.isFinite(numericVal) ? numericVal : gaugeMin}
                    min={gaugeMin}
                    max={gaugeMax}
                    sizePx={36}
                    strokeWidthPx={4}
                    accent={sensorAccentKey}
                    panelTheme={panelTheme}
                    interactive={false}
                    disabled={unavailable}
                    ariaLabel={`${tile.label} gauge`}
                  />
                )}
              </div>

              {!isBinarySensor && gaugeType === 'bar' && (
                <div
                  className="w-full overflow-hidden rounded-full"
                  style={{
                    height: isCompact
                      ? GEOMETRY_TOKENS.gaugeBarHeightCompactPx
                      : GEOMETRY_TOKENS.gaugeBarHeightWidePx,
                    backgroundColor: palette.sliderTrackBg,
                  }}
                >
                  <div
                    className="h-full rounded-full transition-all"
                    style={{
                      width: `${unavailable ? 0 : gaugePct}%`,
                      backgroundColor: unavailable
                        ? palette.textUnavailable
                        : (sensorAccent?.solid ?? palette.sky.solid),
                    }}
                  />
                </div>
              )}
            </div>
          )}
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

    if (tile.type === 'climate') {
      const modeMeta = getClimateModeMeta(climateHvacMode);
      const isOff = climateHvacMode === 'off';
      const accentColors = palette[modeMeta.accent];
      const modeIconPath = resolveMdiPath(modeMeta.iconId);
      const minusPath = resolveMdiPath('mdi:minus');
      const plusPath = resolveMdiPath('mdi:plus');
      const iconBg = unavailable || isOff ? palette.subPillBg : accentColors.softBg;
      const iconColor = unavailable
        ? palette.textUnavailable
        : isOff
          ? palette.subPillText
          : accentColors.text;

      if (isCompact) {
        return (
          <>
            <div className="flex items-start justify-between gap-1">
              <div
                className="flex shrink-0 items-center justify-center"
                style={{
                  width: GEOMETRY_TOKENS.iconBoxSensorPx,
                  height: GEOMETRY_TOKENS.iconBoxSensorPx,
                  borderRadius: GEOMETRY_TOKENS.iconBoxRadiusPx,
                  backgroundColor: iconBg,
                  color: iconColor,
                }}
              >
                <MdiIcon path={modeIconPath} size={MDI_FONT_TOKENS.sm.sizePx} />
              </div>
              {unavailable ? (
                renderUnavailableBadge()
              ) : (
                <span
                  className="uppercase"
                  style={{
                    ...fontTokenToCss(INTER_FONT_TOKENS.caption),
                    borderRadius: GEOMETRY_TOKENS.badgeRadiusPx,
                    paddingInline: GEOMETRY_TOKENS.badgePadXPx,
                    paddingBlock: GEOMETRY_TOKENS.badgePadYPx,
                    backgroundColor: iconBg,
                    color: isOff ? palette.textMuted : accentColors.text,
                  }}
                >
                  {modeMeta.label}
                </span>
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-baseline gap-0.5">
                <span
                  className="truncate"
                  style={{
                    ...fontTokenToCss(INTER_FONT_TOKENS.sensorValue),
                    color: unavailable ? palette.textUnavailable : palette.textPrimary,
                  }}
                >
                  {unavailable ? '—' : climateCurrentTemp.toFixed(1)}
                </span>
                {!unavailable && (
                  <span style={{ ...fontTokenToCss(INTER_FONT_TOKENS.caption), color: palette.textMuted }}>
                    {climateUnit}
                  </span>
                )}
              </div>
              <div
                className="truncate"
                style={{
                  ...fontTokenToCss(INTER_FONT_TOKENS.caption),
                  color: unavailable ? palette.textUnavailable : palette.textMuted,
                }}
              >
                {unavailable ? 'Offline' : isOff ? tile.label : `Set ${climateTargetTemp.toFixed(1)}°`}
              </div>
            </div>
          </>
        );
      }

      const renderModePills = () => (
        <div
          className="grid gap-1"
          style={{ gridTemplateColumns: `repeat(${climateModes.length}, minmax(0, 1fr))` }}
        >
          {climateModes.map((modeOption) => {
            const optMeta = getClimateModeMeta(modeOption);
            const active = !unavailable && climateHvacMode === modeOption;
            const optColors = palette[optMeta.accent];
            return (
              <button
                key={modeOption}
                type="button"
                disabled={unavailable || !isSimulate}
                aria-label={`${tile.label} ${optMeta.label}`}
                aria-pressed={active}
                onClick={(event) => {
                  event.stopPropagation();
                  if (isSimulate && !unavailable) {
                    onSimClimateModeChange?.(modeOption);
                  }
                }}
                className={`flex items-center justify-center transition ${
                  isSimulate && !unavailable ? 'cursor-pointer' : 'pointer-events-none'
                }`}
                style={{
                  ...fontTokenToCss(INTER_FONT_TOKENS.caption),
                  height: GEOMETRY_TOKENS.coverButtonHeightPx,
                  borderRadius: GEOMETRY_TOKENS.coverButtonRadiusPx,
                  backgroundColor:
                    active && modeOption !== 'off'
                      ? optColors.softBg
                      : active
                        ? palette.subPillPressedBg
                        : palette.subPillBg,
                  color: unavailable
                    ? palette.textUnavailable
                    : active && modeOption !== 'off'
                      ? optColors.text
                      : palette.subPillText,
                }}
              >
                {optMeta.label}
              </button>
            );
          })}
        </div>
      );

      if (tile.colSpan === 2 && tile.rowSpan === 1) {
        return (
          <>
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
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
                  <MdiIcon path={modeIconPath} size={MDI_FONT_TOKENS.md.sizePx} />
                </div>
                <div className="min-w-0">
                  <div className="truncate" style={fontTokenToCss(INTER_FONT_TOKENS.labelCompact)}>
                    {tile.label}
                  </div>
                  <div
                    className="truncate"
                    style={{
                      ...fontTokenToCss(INTER_FONT_TOKENS.caption),
                      color: unavailable ? palette.textUnavailable : palette.textMuted,
                    }}
                  >
                    {unavailable
                      ? 'Entity offline'
                      : `Now ${climateCurrentTemp.toFixed(1)}${climateUnit}`}
                  </div>
                </div>
              </div>

              {unavailable ? (
                renderUnavailableBadge()
              ) : (
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    aria-label={`Decrease ${tile.label} temperature`}
                    disabled={!isSimulate}
                    onClick={(event) => {
                      event.stopPropagation();
                      if (isSimulate) onSimClimateStep?.(-climateTempStep);
                    }}
                    className={`flex h-6 w-6 items-center justify-center rounded-md ${
                      isSimulate ? 'cursor-pointer' : 'pointer-events-none'
                    }`}
                    style={{ backgroundColor: palette.subPillBg, color: palette.textPrimary }}
                  >
                    <MdiIcon path={minusPath} size={MDI_FONT_TOKENS.xs.sizePx} />
                  </button>
                  <span
                    className="min-w-[38px] text-center"
                    style={{
                      ...fontTokenToCss(INTER_FONT_TOKENS.labelWide),
                      color: isOff ? palette.textMuted : accentColors.text,
                    }}
                  >
                    {isOff ? 'OFF' : `${climateTargetTemp.toFixed(1)}°`}
                  </span>
                  <button
                    type="button"
                    aria-label={`Increase ${tile.label} temperature`}
                    disabled={!isSimulate}
                    onClick={(event) => {
                      event.stopPropagation();
                      if (isSimulate) onSimClimateStep?.(climateTempStep);
                    }}
                    className={`flex h-6 w-6 items-center justify-center rounded-md ${
                      isSimulate ? 'cursor-pointer' : 'pointer-events-none'
                    }`}
                    style={{ backgroundColor: palette.subPillBg, color: palette.textPrimary }}
                  >
                    <MdiIcon path={plusPath} size={MDI_FONT_TOKENS.xs.sizePx} />
                  </button>
                </div>
              )}
            </div>

            <div className="mt-auto pt-1">{renderModePills()}</div>
          </>
        );
      }

      // 2x2 Large Climate with interactive ArcGauge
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
                  backgroundColor: iconBg,
                  color: iconColor,
                }}
              >
                <MdiIcon path={modeIconPath} size={MDI_FONT_TOKENS.lg.sizePx} />
              </div>
              <div className="min-w-0">
                <div className="truncate" style={fontTokenToCss(INTER_FONT_TOKENS.labelWide)}>
                  {tile.label}
                </div>
                <div
                  className="truncate"
                  style={{
                    ...fontTokenToCss(INTER_FONT_TOKENS.caption),
                    color: unavailable ? palette.textUnavailable : palette.textMuted,
                  }}
                >
                  {unavailable ? 'Entity offline' : `Now ${climateCurrentTemp.toFixed(1)}${climateUnit}`}
                </div>
              </div>
            </div>
            {unavailable ? (
              renderUnavailableBadge()
            ) : (
              <span
                className="shrink-0 uppercase"
                style={{
                  ...fontTokenToCss(INTER_FONT_TOKENS.caption),
                  borderRadius: GEOMETRY_TOKENS.badgeRadiusPx,
                  paddingInline: GEOMETRY_TOKENS.badgePadXPx,
                  paddingBlock: GEOMETRY_TOKENS.badgePadYPx,
                  backgroundColor: iconBg,
                  color: isOff ? palette.textMuted : accentColors.text,
                }}
              >
                {modeMeta.label}
              </span>
            )}
          </div>

          <div className="my-auto flex items-center justify-center gap-2">
            <button
              type="button"
              aria-label={`Decrease ${tile.label} temperature`}
              disabled={unavailable || !isSimulate}
              onClick={(event) => {
                event.stopPropagation();
                if (isSimulate && !unavailable) onSimClimateStep?.(-climateTempStep);
              }}
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                isSimulate && !unavailable ? 'cursor-pointer' : 'pointer-events-none'
              }`}
              style={{
                backgroundColor: palette.subPillBg,
                color: unavailable ? palette.textUnavailable : palette.textPrimary,
              }}
            >
              <MdiIcon path={minusPath} size={MDI_FONT_TOKENS.sm.sizePx} />
            </button>

            <ArcGauge
              value={climateTargetTemp}
              min={climateMinTemp}
              max={climateMaxTemp}
              step={climateTempStep}
              sizePx={104}
              strokeWidthPx={8}
              accent={modeMeta.accent}
              panelTheme={panelTheme}
              interactive={isSimulate}
              disabled={unavailable || isOff}
              ariaLabel={`${tile.label} target temperature`}
              onChange={onSimClimateTempChange}
            >
              <span
                style={{
                  ...fontTokenToCss(INTER_FONT_TOKENS.sensorValue),
                  color: unavailable
                    ? palette.textUnavailable
                    : isOff
                      ? palette.textMuted
                      : palette.textPrimary,
                }}
              >
                {unavailable ? '—' : isOff ? 'OFF' : `${climateTargetTemp.toFixed(1)}°`}
              </span>
              <span
                style={{
                  ...fontTokenToCss(INTER_FONT_TOKENS.caption),
                  color: palette.textMuted,
                }}
              >
                Target
              </span>
            </ArcGauge>

            <button
              type="button"
              aria-label={`Increase ${tile.label} temperature`}
              disabled={unavailable || !isSimulate}
              onClick={(event) => {
                event.stopPropagation();
                if (isSimulate && !unavailable) onSimClimateStep?.(climateTempStep);
              }}
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                isSimulate && !unavailable ? 'cursor-pointer' : 'pointer-events-none'
              }`}
              style={{
                backgroundColor: palette.subPillBg,
                color: unavailable ? palette.textUnavailable : palette.textPrimary,
              }}
            >
              <MdiIcon path={plusPath} size={MDI_FONT_TOKENS.sm.sizePx} />
            </button>
          </div>

          {renderModePills()}
        </>
      );
    }

    if (tile.type === 'page_nav') {
      const dir = tile.options?.pageNavDirection ?? 'target';
      const targetPage = tile.options?.targetPageId
        ? pages.find((p) => p.id === tile.options?.targetPageId)
        : undefined;
      const dirIcon = resolveMdiPath(
        dir === 'previous' ? 'mdi:chevron-left' : 'mdi:chevron-right'
      );
      const navSubtitle =
        subtitleContent === 'none'
          ? null
          : dir === 'next'
            ? 'Next page'
            : dir === 'previous'
              ? 'Previous page'
              : targetPage
                ? `Open ${targetPage.name}`
                : 'Next page';

      return (
        <>
          <div className="flex items-start justify-between gap-1">
            <div
              className="flex shrink-0 items-center justify-center"
              style={{
                width: GEOMETRY_TOKENS.iconBoxCompactPx,
                height: GEOMETRY_TOKENS.iconBoxCompactPx,
                borderRadius: GEOMETRY_TOKENS.iconBoxRadiusPx,
                backgroundColor: palette.indigo.softBg,
                color: palette.indigo.text,
              }}
            >
              <MdiIcon path={iconPath} size={MDI_FONT_TOKENS.md.sizePx} />
            </div>
            {badgeContent !== 'none' && (
              <span
                className="inline-flex shrink-0 items-center gap-0.5"
                style={{
                  ...fontTokenToCss(INTER_FONT_TOKENS.caption),
                  borderRadius: GEOMETRY_TOKENS.badgeRadiusPx,
                  paddingInline: 5,
                  paddingBlock: GEOMETRY_TOKENS.badgePadYPx,
                  backgroundColor: palette.indigo.softBg,
                  color: palette.indigo.text,
                }}
              >
                <MdiIcon path={dirIcon} size={MDI_FONT_TOKENS.xs.sizePx} />
              </span>
            )}
          </div>
          <div className="min-w-0">
            <div className="truncate" style={fontTokenToCss(INTER_FONT_TOKENS.labelCompact)}>
              {tile.label}
            </div>
            {navSubtitle !== null && (
              <div
                className="mt-0.5 truncate"
                style={{
                  ...fontTokenToCss(INTER_FONT_TOKENS.caption),
                  fontWeight: 500,
                  color: palette.textMuted,
                }}
              >
                {navSubtitle}
              </div>
            )}
          </div>
        </>
      );
    }

    if (tile.type === 'fan') {
      const supportsSpeed = tile.options?.supportsSpeed ?? true;
      const supportsOscillate = Boolean(
        tile.options?.supportsOscillate || resolvedEntity?.attributes.supportsOscillate
      );
      const fanIconBg = unavailable
        ? palette.subPillBg
        : isOn
          ? palette.sky.softBg
          : palette.subPillBg;
      const fanIconColor = unavailable
        ? palette.textUnavailable
        : isOn
          ? palette.sky.text
          : palette.subPillText;
      const badgeText = unavailable ? null : isOn ? `${fanPercentage}%` : 'OFF';
      const fanSub = unavailable
        ? isCompact
          ? 'Offline'
          : 'Entity offline'
        : fanPresetMode
          ? fanOscillating
            ? `${fanPresetMode} · Osc`
            : fanPresetMode
          : fanOscillating
            ? 'Oscillating'
            : isOn
              ? 'Running'
              : 'Off';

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
                  backgroundColor: fanIconBg,
                  color: fanIconColor,
                }}
              >
                <MdiIcon path={iconPath} size={MDI_FONT_TOKENS.md.sizePx} />
              </div>
              {unavailable ? (
                renderUnavailableBadge()
              ) : (
                <span
                  className="uppercase"
                  style={{
                    ...fontTokenToCss(INTER_FONT_TOKENS.caption),
                    borderRadius: GEOMETRY_TOKENS.badgeRadiusPx,
                    paddingInline: GEOMETRY_TOKENS.badgePadXPx,
                    paddingBlock: GEOMETRY_TOKENS.badgePadYPx,
                    backgroundColor: isOn ? palette.sky.softBg : palette.subPillBg,
                    color: isOn ? palette.sky.text : palette.textMuted,
                  }}
                >
                  {badgeText}
                </span>
              )}
            </div>
            <div className="min-w-0">
              <div className="truncate" style={fontTokenToCss(INTER_FONT_TOKENS.labelCompact)}>
                {tile.label}
              </div>
              <div
                className="mt-0.5 truncate"
                style={{
                  ...fontTokenToCss(INTER_FONT_TOKENS.caption),
                  color: unavailable ? palette.textUnavailable : palette.textMuted,
                }}
              >
                {fanSub}
              </div>
            </div>
          </>
        );
      }

      const isLargeFan = tile.colSpan === 2 && tile.rowSpan === 2;
      const oscPath = resolveMdiPath('mdi:swap-horizontal');

      return (
        <>
          <div className="flex items-start justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <button
                type="button"
                aria-label={`Toggle ${tile.label}`}
                disabled={unavailable || !isSimulate}
                onClick={(event) => {
                  event.stopPropagation();
                  if (isSimulate && !unavailable) {
                    onSimFanToggle?.();
                  }
                }}
                className={`flex shrink-0 items-center justify-center ${
                  isSimulate && !unavailable ? 'cursor-pointer' : 'pointer-events-none'
                }`}
                style={{
                  width: GEOMETRY_TOKENS.iconBoxWidePx,
                  height: GEOMETRY_TOKENS.iconBoxWidePx,
                  borderRadius: GEOMETRY_TOKENS.iconBoxRadiusPx,
                  backgroundColor: fanIconBg,
                  color: fanIconColor,
                }}
              >
                <MdiIcon path={iconPath} size={MDI_FONT_TOKENS.lg.sizePx} />
              </button>
              <div className="min-w-0">
                <div className="truncate" style={fontTokenToCss(INTER_FONT_TOKENS.labelWide)}>
                  {tile.label}
                </div>
                <div
                  className="truncate"
                  style={{
                    ...fontTokenToCss(INTER_FONT_TOKENS.caption),
                    color: unavailable ? palette.textUnavailable : palette.textMuted,
                  }}
                >
                  {fanSub}
                </div>
              </div>
            </div>
            {unavailable ? (
              renderUnavailableBadge()
            ) : (
              <span
                className="shrink-0 uppercase"
                style={{
                  ...fontTokenToCss(INTER_FONT_TOKENS.labelCompact),
                  borderRadius: GEOMETRY_TOKENS.badgeRadiusPx,
                  paddingInline: GEOMETRY_TOKENS.badgePadXPx,
                  paddingBlock: GEOMETRY_TOKENS.badgePadYPx,
                  backgroundColor: isOn ? palette.sky.softBg : palette.subPillBg,
                  color: isOn ? palette.sky.text : palette.textMuted,
                }}
              >
                {badgeText}
              </span>
            )}
          </div>

          {supportsSpeed && (
            <div className="my-auto pt-1">
              <InlineSlider
                value={isOn ? fanPercentage : 0}
                panelTheme={panelTheme}
                accent="sky"
                trackHeightPx={GEOMETRY_TOKENS.sliderTrackHeightDimmerPx}
                interactive={isSimulate}
                disabled={unavailable}
                ariaLabel={`${tile.label} speed`}
                onChange={onSimFanSpeedChange}
              />
            </div>
          )}

          {(isLargeFan || !supportsSpeed) && (supportsOscillate || fanPresetModes.length > 0) && (
            <div className="mt-auto flex items-center gap-1.5 pt-1">
              {supportsOscillate && (
                <button
                  type="button"
                  disabled={unavailable || !isSimulate}
                  aria-pressed={fanOscillating}
                  onClick={(event) => {
                    event.stopPropagation();
                    if (isSimulate && !unavailable) {
                      onSimFanOscillateToggle?.();
                    }
                  }}
                  className={`flex flex-1 items-center justify-center gap-1 rounded-lg px-2 transition ${
                    isSimulate && !unavailable ? 'cursor-pointer' : 'pointer-events-none'
                  }`}
                  style={{
                    ...fontTokenToCss(INTER_FONT_TOKENS.caption),
                    height: 26,
                    backgroundColor: !unavailable && fanOscillating ? palette.sky.softBg : palette.subPillBg,
                    color: unavailable
                      ? palette.textUnavailable
                      : fanOscillating
                        ? palette.sky.text
                        : palette.subPillText,
                  }}
                >
                  <MdiIcon path={oscPath} size={MDI_FONT_TOKENS.xs.sizePx} />
                  <span>Oscillate</span>
                </button>
              )}
              {fanPresetModes.length > 0 && (
                <button
                  type="button"
                  disabled={unavailable || !isSimulate}
                  onClick={(event) => {
                    event.stopPropagation();
                    if (isSimulate && !unavailable) {
                      onSimFanPresetCycle?.();
                    }
                  }}
                  className={`flex flex-1 items-center justify-center rounded-lg px-2 capitalize transition ${
                    isSimulate && !unavailable ? 'cursor-pointer' : 'pointer-events-none'
                  }`}
                  style={{
                    ...fontTokenToCss(INTER_FONT_TOKENS.caption),
                    height: 26,
                    backgroundColor: palette.subPillBg,
                    color: unavailable ? palette.textUnavailable : palette.subPillText,
                  }}
                >
                  {fanPresetMode ?? 'Preset'}
                </button>
              )}
            </div>
          )}
        </>
      );
    }

    if (tile.type === 'lock') {
      const stateIconPath = resolveMdiPath(
        lockState === 'unlocked' ? 'mdi:lock-open-variant-outline' : 'mdi:lock'
      );
      const lockAccent =
        lockState === 'jammed'
          ? palette.rose
          : lockState === 'unlocked'
            ? palette.amber
            : palette.emerald;
      const badgeLabel =
        lockState === 'jammed' ? 'JAMMED' : lockState === 'unlocked' ? 'OPEN' : 'LOCKED';
      const safetyHint = showHoldHint
        ? 'Hold to confirm'
        : safetyMode === 'pin'
          ? 'Tap for PIN'
          : safetyMode === 'hold'
            ? lockState === 'locked'
              ? 'Hold to unlock'
              : 'Hold to lock'
            : lockState === 'locked'
              ? 'Tap to unlock'
              : 'Tap to lock';

      return (
        <>
          <div className="flex items-start justify-between gap-1">
            <div
              className="flex shrink-0 items-center justify-center"
              style={{
                width: isCompact ? GEOMETRY_TOKENS.iconBoxCompactPx : GEOMETRY_TOKENS.iconBoxWidePx,
                height: isCompact ? GEOMETRY_TOKENS.iconBoxCompactPx : GEOMETRY_TOKENS.iconBoxWidePx,
                borderRadius: GEOMETRY_TOKENS.iconBoxRadiusPx,
                backgroundColor: unavailable ? palette.subPillBg : lockAccent.softBg,
                color: unavailable ? palette.textUnavailable : lockAccent.text,
              }}
            >
              <MdiIcon
                path={tile.icon && tile.icon !== 'mdi:lock' ? iconPath : stateIconPath}
                size={isCompact ? MDI_FONT_TOKENS.md.sizePx : MDI_FONT_TOKENS.lg.sizePx}
              />
            </div>
            {unavailable ? (
              renderUnavailableBadge()
            ) : (
              <span
                className="uppercase"
                style={{
                  ...fontTokenToCss(INTER_FONT_TOKENS.caption),
                  borderRadius: GEOMETRY_TOKENS.badgeRadiusPx,
                  paddingInline: GEOMETRY_TOKENS.badgePadXPx,
                  paddingBlock: GEOMETRY_TOKENS.badgePadYPx,
                  backgroundColor: lockAccent.softBg,
                  color: lockAccent.text,
                }}
              >
                {badgeLabel}
              </span>
            )}
          </div>
          <div className="min-w-0">
            <div
              className="truncate"
              style={fontTokenToCss(
                isCompact ? INTER_FONT_TOKENS.labelCompact : INTER_FONT_TOKENS.labelWide
              )}
            >
              {tile.label}
            </div>
            <div
              className="mt-0.5 truncate"
              style={{
                ...fontTokenToCss(INTER_FONT_TOKENS.caption),
                color: unavailable
                  ? palette.textUnavailable
                  : showHoldHint
                    ? palette.amber.text
                    : palette.textMuted,
              }}
            >
              {unavailable ? 'Offline' : safetyHint}
            </div>
          </div>
        </>
      );
    }

    if (tile.type === 'media') {
      const prevPath = resolveMdiPath('mdi:skip-previous');
      const playPausePath = resolveMdiPath(mediaPlaying ? 'mdi:pause' : 'mdi:play');
      const nextPath = resolveMdiPath('mdi:skip-next');
      const volPath = resolveMdiPath(mediaMuted ? 'mdi:volume-off' : 'mdi:volume-high');
      const mediaBadgeText = unavailable ? null : mediaPlaying ? 'PLAY' : 'PAUSE';
      const mediaSubText = unavailable
        ? isCompact
          ? 'Offline'
          : 'Entity offline'
        : mediaArtist
          ? `${mediaTitle} · ${mediaArtist}`
          : mediaTitle;
      const isLargeMedia = tile.colSpan === 2 && tile.rowSpan === 2;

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
                  backgroundColor: !unavailable && mediaPlaying ? palette.indigo.softBg : palette.subPillBg,
                  color: unavailable
                    ? palette.textUnavailable
                    : mediaPlaying
                      ? palette.indigo.text
                      : palette.subPillText,
                }}
              >
                <MdiIcon path={iconPath} size={MDI_FONT_TOKENS.md.sizePx} />
              </div>
              {unavailable ? (
                renderUnavailableBadge()
              ) : (
                <span
                  className="uppercase"
                  style={{
                    ...fontTokenToCss(INTER_FONT_TOKENS.caption),
                    borderRadius: GEOMETRY_TOKENS.badgeRadiusPx,
                    paddingInline: GEOMETRY_TOKENS.badgePadXPx,
                    paddingBlock: GEOMETRY_TOKENS.badgePadYPx,
                    backgroundColor: mediaPlaying ? palette.indigo.softBg : palette.subPillBg,
                    color: mediaPlaying ? palette.indigo.text : palette.textMuted,
                  }}
                >
                  {mediaBadgeText}
                </span>
              )}
            </div>
            <div className="min-w-0">
              <div className="truncate" style={fontTokenToCss(INTER_FONT_TOKENS.labelCompact)}>
                {tile.label}
              </div>
              <div
                className="mt-0.5 truncate"
                style={{
                  ...fontTokenToCss(INTER_FONT_TOKENS.caption),
                  color: unavailable ? palette.textUnavailable : palette.textMuted,
                }}
              >
                {mediaSubText}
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
                className="flex shrink-0 items-center justify-center"
                style={{
                  width: GEOMETRY_TOKENS.iconBoxWidePx,
                  height: GEOMETRY_TOKENS.iconBoxWidePx,
                  borderRadius: GEOMETRY_TOKENS.iconBoxRadiusPx,
                  backgroundColor: !unavailable && mediaPlaying ? palette.indigo.softBg : palette.subPillBg,
                  color: unavailable
                    ? palette.textUnavailable
                    : mediaPlaying
                      ? palette.indigo.text
                      : palette.subPillText,
                }}
              >
                <MdiIcon path={iconPath} size={MDI_FONT_TOKENS.lg.sizePx} />
              </div>
              <div className="min-w-0">
                <div className="truncate" style={fontTokenToCss(INTER_FONT_TOKENS.labelWide)}>
                  {tile.label}
                </div>
                <div
                  className="truncate"
                  style={{
                    ...fontTokenToCss(INTER_FONT_TOKENS.caption),
                    color: unavailable ? palette.textUnavailable : palette.textMuted,
                  }}
                >
                  {mediaSubText}
                </div>
              </div>
            </div>
            {unavailable ? (
              renderUnavailableBadge()
            ) : (
              <span
                className="shrink-0 uppercase"
                style={{
                  ...fontTokenToCss(INTER_FONT_TOKENS.caption),
                  borderRadius: GEOMETRY_TOKENS.badgeRadiusPx,
                  paddingInline: GEOMETRY_TOKENS.badgePadXPx,
                  paddingBlock: GEOMETRY_TOKENS.badgePadYPx,
                  backgroundColor: mediaPlaying ? palette.indigo.softBg : palette.subPillBg,
                  color: mediaPlaying ? palette.indigo.text : palette.textMuted,
                }}
              >
                {mediaBadgeText}
              </span>
            )}
          </div>

          {isLargeMedia && (
            <div className="my-auto flex items-center gap-2 pt-2">
              <button
                type="button"
                aria-label={mediaMuted ? `Unmute ${tile.label}` : `Mute ${tile.label}`}
                disabled={unavailable || !isSimulate}
                onClick={(event) => {
                  event.stopPropagation();
                  if (isSimulate && !unavailable) {
                    onSimMediaMuteToggle?.();
                  }
                }}
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                  isSimulate && !unavailable ? 'cursor-pointer' : 'pointer-events-none'
                }`}
                style={{
                  backgroundColor: !unavailable && mediaMuted ? palette.rose.softBg : palette.subPillBg,
                  color: unavailable
                    ? palette.textUnavailable
                    : mediaMuted
                      ? palette.rose.text
                      : palette.subPillText,
                }}
              >
                <MdiIcon path={volPath} size={MDI_FONT_TOKENS.sm.sizePx} />
              </button>
              <div className="min-w-0 flex-1">
                <InlineSlider
                  value={mediaMuted ? 0 : mediaVolume}
                  panelTheme={panelTheme}
                  accent="sky"
                  trackHeightPx={GEOMETRY_TOKENS.sliderTrackHeightDimmerPx}
                  interactive={isSimulate}
                  disabled={unavailable}
                  ariaLabel={`${tile.label} volume`}
                  onChange={onSimMediaVolumeChange}
                />
              </div>
              <span
                className="min-w-[30px] text-right"
                style={{
                  ...fontTokenToCss(INTER_FONT_TOKENS.caption),
                  color: unavailable ? palette.textUnavailable : palette.textMuted,
                }}
              >
                {mediaVolume}%
              </span>
            </div>
          )}

          <div
            className="mt-auto grid grid-cols-3"
            style={{ gap: GEOMETRY_TOKENS.coverButtonGapPx }}
          >
            <button
              type="button"
              aria-label={`${tile.label} previous track`}
              disabled={unavailable || !isSimulate}
              onClick={(event) => {
                event.stopPropagation();
                if (isSimulate && !unavailable) {
                  onSimAction?.();
                }
              }}
              className={`flex items-center justify-center rounded-lg transition ${
                isSimulate && !unavailable ? 'cursor-pointer' : 'pointer-events-none'
              }`}
              style={{
                height: isLargeMedia ? 32 : GEOMETRY_TOKENS.coverButtonHeightPx,
                backgroundColor: palette.subPillBg,
                color: unavailable ? palette.textUnavailable : palette.subPillText,
              }}
            >
              <MdiIcon path={prevPath} size={MDI_FONT_TOKENS.sm.sizePx} />
            </button>
            <button
              type="button"
              aria-label={`${tile.label} ${mediaPlaying ? 'pause' : 'play'}`}
              disabled={unavailable || !isSimulate}
              onClick={(event) => {
                event.stopPropagation();
                if (isSimulate && !unavailable) {
                  onSimMediaPlayPause?.();
                }
              }}
              className={`flex items-center justify-center rounded-lg transition ${
                isSimulate && !unavailable ? 'cursor-pointer' : 'pointer-events-none'
              }`}
              style={{
                height: isLargeMedia ? 32 : GEOMETRY_TOKENS.coverButtonHeightPx,
                backgroundColor:
                  !unavailable && mediaPlaying ? palette.indigo.softBg : palette.subPillBg,
                color: unavailable
                  ? palette.textUnavailable
                  : mediaPlaying
                    ? palette.indigo.text
                    : palette.textPrimary,
              }}
            >
              <MdiIcon path={playPausePath} size={MDI_FONT_TOKENS.md.sizePx} />
            </button>
            <button
              type="button"
              aria-label={`${tile.label} next track`}
              disabled={unavailable || !isSimulate}
              onClick={(event) => {
                event.stopPropagation();
                if (isSimulate && !unavailable) {
                  onSimAction?.();
                }
              }}
              className={`flex items-center justify-center rounded-lg transition ${
                isSimulate && !unavailable ? 'cursor-pointer' : 'pointer-events-none'
              }`}
              style={{
                height: isLargeMedia ? 32 : GEOMETRY_TOKENS.coverButtonHeightPx,
                backgroundColor: palette.subPillBg,
                color: unavailable ? palette.textUnavailable : palette.subPillText,
              }}
            >
              <MdiIcon path={nextPath} size={MDI_FONT_TOKENS.sm.sizePx} />
            </button>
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
      ? 'ring-2 ring-[#7c74ff] ring-offset-2 ring-offset-transparent'
      : !isSimulate
        ? 'hover:ring-1 hover:ring-[#7c74ff]/55'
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
