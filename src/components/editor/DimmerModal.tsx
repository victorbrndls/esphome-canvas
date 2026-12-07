import { resolveMdiPath } from '../../data/mdiIcons';
import {
  GEOMETRY_TOKENS,
  INTER_FONT_TOKENS,
  MDI_FONT_TOKENS,
  THEME_PALETTES,
  fontTokenToCss,
} from '../../tokens/designTokens';
import { ThemeMode, TileInstance } from '../../types/project';
import { MdiIcon } from '../MdiIcon';
import { InlineSlider } from './InlineSlider';

interface DimmerModalProps {
  tile: TileInstance;
  panelTheme: ThemeMode;
  isOn: boolean;
  brightness: number;
  onToggle: () => void;
  onBrightnessChange: (value: number) => void;
  onClose: () => void;
}

const DIMMER_PRESETS = [25, 50, 75, 100] as const;

export function DimmerModal({
  tile,
  panelTheme,
  isOn,
  brightness,
  onToggle,
  onBrightnessChange,
  onClose,
}: DimmerModalProps) {
  const palette = THEME_PALETTES[panelTheme];
  const effectiveBrightness = isOn ? brightness : 0;
  const iconPath = resolveMdiPath(tile.icon);
  const closePath = resolveMdiPath('mdi:close');

  return (
    <div
      onClick={onClose}
      className="absolute inset-0 z-40 flex items-center justify-center p-4"
      style={{ backgroundColor: palette.modalBackdropCss }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`${tile.label} dimmer`}
        onClick={(event) => event.stopPropagation()}
        className="flex flex-col gap-4 shadow-2xl"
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
                backgroundColor: isOn ? palette.amber.softBg : palette.subPillBg,
                color: isOn ? palette.amber.text : palette.subPillText,
              }}
            >
              <MdiIcon path={iconPath} size={MDI_FONT_TOKENS.xl.sizePx} />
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
                Hold dimmer modal
              </div>
            </div>
          </div>

          <button
            type="button"
            aria-label="Close dimmer modal"
            onClick={onClose}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition hover:opacity-80"
            style={{
              backgroundColor: palette.subPillBg,
              color: palette.subPillText,
            }}
          >
            <MdiIcon path={closePath} size={MDI_FONT_TOKENS.sm.sizePx} />
          </button>
        </div>

        {/* Brightness Value + Power Toggle */}
        <div className="flex items-center justify-between">
          <span
            style={{
              ...fontTokenToCss(INTER_FONT_TOKENS.modalValue),
              color: isOn ? palette.amber.text : palette.textMuted,
            }}
          >
            {isOn ? `${effectiveBrightness}%` : 'OFF'}
          </span>

          <button
            type="button"
            onClick={onToggle}
            className="px-3 py-1 transition"
            style={{
              ...fontTokenToCss(INTER_FONT_TOKENS.labelCompact),
              borderRadius: GEOMETRY_TOKENS.badgeRadiusPx,
              backgroundColor: isOn ? palette.amber.softBg : palette.subPillBg,
              color: isOn ? palette.amber.text : palette.subPillText,
              border: `1px solid ${isOn ? palette.tileActiveBorder : palette.tileBorder}`,
            }}
          >
            {isOn ? 'Turn Off' : 'Turn On'}
          </button>
        </div>

        {/* Brightness Slider */}
        <InlineSlider
          value={effectiveBrightness}
          panelTheme={panelTheme}
          accent="amber"
          trackHeightPx={GEOMETRY_TOKENS.modalSliderHeightPx}
          interactive
          ariaLabel={`${tile.label} brightness`}
          onChange={onBrightnessChange}
        />

        {/* Quick Presets */}
        <div className="grid grid-cols-4 gap-1.5">
          {DIMMER_PRESETS.map((preset) => {
            const active = isOn && effectiveBrightness === preset;
            return (
              <button
                key={preset}
                type="button"
                onClick={() => onBrightnessChange(preset)}
                className="py-1.5 text-center transition"
                style={{
                  ...fontTokenToCss(INTER_FONT_TOKENS.caption),
                  borderRadius: GEOMETRY_TOKENS.coverButtonRadiusPx,
                  backgroundColor: active ? palette.amber.softBg : palette.subPillBg,
                  color: active ? palette.amber.text : palette.subPillText,
                  border: `1px solid ${active ? palette.tileActiveBorder : 'transparent'}`,
                }}
              >
                {preset}%
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
