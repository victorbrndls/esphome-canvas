import { resolveMdiPath } from '../../data/mdiIcons';
import {
  GEOMETRY_TOKENS,
  INTER_FONT_TOKENS,
  MDI_FONT_TOKENS,
  PanelAccent,
  THEME_PALETTES,
  fontTokenToCss,
} from '../../tokens/designTokens';
import { ThemeMode, TileInstance } from '../../types/project';
import { MdiIcon } from '../MdiIcon';
import { ArcGauge } from './ArcGauge';

interface ThermostatModalProps {
  tile: TileInstance;
  panelTheme: ThemeMode;
  hvacMode: string;
  currentTemp: number;
  targetTemp: number;
  hvacModes: string[];
  onStepTemp: (delta: number) => void;
  onTargetTempChange: (nextTemp: number) => void;
  onHvacModeChange: (nextMode: string) => void;
  onClose: () => void;
}

export function getClimateModeMeta(mode: string): {
  label: string;
  accent: PanelAccent;
  iconId: string;
} {
  switch (mode.toLowerCase()) {
    case 'heat':
      return { label: 'Heat', accent: 'amber', iconId: 'mdi:fire' };
    case 'cool':
      return { label: 'Cool', accent: 'sky', iconId: 'mdi:snowflake' };
    case 'auto':
    case 'heat_cool':
      return { label: 'Auto', accent: 'emerald', iconId: 'mdi:autorenew' };
    case 'dry':
      return { label: 'Dry', accent: 'amber', iconId: 'mdi:water-percent' };
    case 'fan_only':
      return { label: 'Fan', accent: 'sky', iconId: 'mdi:fan' };
    default:
      return { label: 'Off', accent: 'indigo', iconId: 'mdi:power' };
  }
}

export function ThermostatModal({
  tile,
  panelTheme,
  hvacMode,
  currentTemp,
  targetTemp,
  hvacModes,
  onStepTemp,
  onTargetTempChange,
  onHvacModeChange,
  onClose,
}: ThermostatModalProps) {
  const palette = THEME_PALETTES[panelTheme];
  const minTemp = tile.options?.minTemp ?? 16;
  const maxTemp = tile.options?.maxTemp ?? 30;
  const tempStep = tile.options?.tempStep ?? 0.5;
  const unit = tile.options?.unit ?? '°C';
  const isOff = hvacMode === 'off';
  const modeMeta = getClimateModeMeta(hvacMode);
  const accentColors = palette[modeMeta.accent];

  const modeButtons = (hvacModes.length > 0 ? hvacModes : ['heat', 'cool', 'auto', 'off']).slice(0, 4);

  return (
    <div
      onClick={onClose}
      className="absolute inset-0 z-40 flex items-center justify-center p-4"
      style={{ backgroundColor: palette.modalBackdropCss }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`${tile.label} thermostat`}
        onClick={(event) => event.stopPropagation()}
        className="flex flex-col gap-3.5 shadow-2xl"
        style={{
          width: GEOMETRY_TOKENS.modalWidthPx,
          padding: GEOMETRY_TOKENS.modalPadPx,
          borderRadius: GEOMETRY_TOKENS.modalRadiusPx,
          backgroundColor: palette.modalBg,
          border: `${GEOMETRY_TOKENS.tileBorderWidthPx}px solid ${palette.modalBorder}`,
          color: palette.textPrimary,
        }}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <div
              className="flex shrink-0 items-center justify-center"
              style={{
                width: GEOMETRY_TOKENS.iconBoxWidePx,
                height: GEOMETRY_TOKENS.iconBoxWidePx,
                borderRadius: GEOMETRY_TOKENS.iconBoxRadiusPx,
                backgroundColor: isOff ? palette.subPillBg : accentColors.softBg,
                color: isOff ? palette.subPillText : accentColors.text,
              }}
            >
              <MdiIcon path={resolveMdiPath(modeMeta.iconId)} size={MDI_FONT_TOKENS.xl.sizePx} />
            </div>
            <div className="min-w-0">
              <div className="truncate" style={fontTokenToCss(INTER_FONT_TOKENS.modalTitle)}>
                {tile.label}
              </div>
              <div
                style={{
                  ...fontTokenToCss(INTER_FONT_TOKENS.caption),
                  color: palette.textMuted,
                }}
              >
                Current {currentTemp.toFixed(1)}
                {unit}
              </div>
            </div>
          </div>

          <button
            type="button"
            aria-label="Close thermostat modal"
            onClick={onClose}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition hover:opacity-80"
            style={{
              backgroundColor: palette.subPillBg,
              color: palette.subPillText,
            }}
          >
            <MdiIcon path={resolveMdiPath('mdi:close')} size={MDI_FONT_TOKENS.sm.sizePx} />
          </button>
        </div>

        {/* Interactive Arc Dial + Steppers */}
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            aria-label={`Decrease ${tile.label} temperature`}
            onClick={() => onStepTemp(-tempStep)}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition hover:opacity-85"
            style={{
              backgroundColor: palette.subPillBg,
              color: palette.textPrimary,
            }}
          >
            <MdiIcon path={resolveMdiPath('mdi:minus')} size={MDI_FONT_TOKENS.md.sizePx} />
          </button>

          <ArcGauge
            value={targetTemp}
            min={minTemp}
            max={maxTemp}
            step={tempStep}
            sizePx={136}
            strokeWidthPx={GEOMETRY_TOKENS.arcTrackWidthPx}
            accent={modeMeta.accent}
            panelTheme={panelTheme}
            interactive
            disabled={isOff}
            ariaLabel={`${tile.label} target temperature`}
            onChange={onTargetTempChange}
          >
            <span
              style={{
                ...fontTokenToCss(INTER_FONT_TOKENS.modalValue),
                color: isOff ? palette.textMuted : accentColors.text,
              }}
            >
              {isOff ? 'OFF' : `${targetTemp.toFixed(1)}°`}
            </span>
            <span
              style={{
                ...fontTokenToCss(INTER_FONT_TOKENS.caption),
                color: palette.textMuted,
              }}
            >
              {modeMeta.label}
            </span>
          </ArcGauge>

          <button
            type="button"
            aria-label={`Increase ${tile.label} temperature`}
            onClick={() => onStepTemp(tempStep)}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition hover:opacity-85"
            style={{
              backgroundColor: palette.subPillBg,
              color: palette.textPrimary,
            }}
          >
            <MdiIcon path={resolveMdiPath('mdi:plus')} size={MDI_FONT_TOKENS.md.sizePx} />
          </button>
        </div>

        {/* HVAC Mode Pills */}
        <div
          className="grid gap-1.5"
          style={{ gridTemplateColumns: `repeat(${modeButtons.length}, minmax(0, 1fr))` }}
        >
          {modeButtons.map((mode) => {
            const meta = getClimateModeMeta(mode);
            const active = hvacMode === mode;
            const pillColors = palette[meta.accent];
            return (
              <button
                key={mode}
                type="button"
                aria-pressed={active}
                onClick={() => onHvacModeChange(mode)}
                className="py-1.5 text-center transition"
                style={{
                  ...fontTokenToCss(INTER_FONT_TOKENS.caption),
                  borderRadius: GEOMETRY_TOKENS.coverButtonRadiusPx,
                  backgroundColor:
                    active && mode !== 'off'
                      ? pillColors.softBg
                      : active
                        ? palette.subPillPressedBg
                        : palette.subPillBg,
                  color:
                    active && mode !== 'off'
                      ? pillColors.text
                      : active
                        ? palette.textPrimary
                        : palette.subPillText,
                  border: `1px solid ${active && mode !== 'off' ? pillColors.solid : 'transparent'}`,
                }}
              >
                {meta.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
