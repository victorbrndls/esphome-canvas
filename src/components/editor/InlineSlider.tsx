import { KeyboardEvent, PointerEvent, useRef, useState } from 'react';
import { GEOMETRY_TOKENS, PanelAccent, THEME_PALETTES } from '../../tokens/designTokens';
import { ThemeMode } from '../../types/project';

interface InlineSliderProps {
  value: number;
  min?: number;
  max?: number;
  step?: number;
  panelTheme: ThemeMode;
  accent: PanelAccent;
  trackHeightPx: number;
  trackBackgroundCss?: string;
  interactive: boolean;
  disabled?: boolean;
  ariaLabel: string;
  onChange?: (nextValue: number) => void;
}

function snapRangeValue(value: number, min: number, max: number, step: number): number {
  const safeMax = max > min ? max : min + 1;
  const safeStep = step > 0 ? step : 1;
  const clamped = Math.min(safeMax, Math.max(min, value));
  const snapped = min + Math.round((clamped - min) / safeStep) * safeStep;
  return Math.min(safeMax, Math.max(min, Math.round(snapped * 1000) / 1000));
}

export function InlineSlider({
  value,
  min = 0,
  max = 100,
  step = 1,
  panelTheme,
  accent,
  trackHeightPx,
  trackBackgroundCss,
  interactive,
  disabled = false,
  ariaLabel,
  onChange,
}: InlineSliderProps) {
  const palette = THEME_PALETTES[panelTheme];
  const trackRef = useRef<HTMLDivElement | null>(null);
  const isDraggingRef = useRef(false);
  const [isDragging, setIsDragging] = useState(false);

  const clampedValue = snapRangeValue(value, min, max, step);
  const range = max > min ? max - min : 1;
  const fillPct = disabled ? 0 : Math.min(100, Math.max(0, ((clampedValue - min) / range) * 100));
  const accentColors = palette[accent];

  const computeValueFromClientX = (clientX: number): number => {
    const trackEl = trackRef.current;
    if (!trackEl) {
      return clampedValue;
    }
    const rect = trackEl.getBoundingClientRect();
    const width = rect.width > 0 ? rect.width : 1;
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / width));
    return snapRangeValue(min + ratio * range, min, max, step);
  };

  if (!interactive) {
    return (
      <div
        ref={trackRef}
        className="pointer-events-none relative w-full overflow-hidden"
        style={{
          height: trackHeightPx,
          borderRadius: GEOMETRY_TOKENS.sliderRadiusPx,
          backgroundColor: trackBackgroundCss ? undefined : palette.sliderTrackBg,
          backgroundImage: trackBackgroundCss,
        }}
      >
        {!trackBackgroundCss && (
          <div
            style={{
              height: '100%',
              width: `${fillPct}%`,
              borderRadius: GEOMETRY_TOKENS.sliderRadiusPx,
              backgroundColor: disabled ? palette.textUnavailable : accentColors.solid,
            }}
          />
        )}
      </div>
    );
  }

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    event.stopPropagation();
    if (disabled) {
      return;
    }
    if (typeof event.currentTarget.setPointerCapture === 'function') {
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    isDraggingRef.current = true;
    setIsDragging(true);
    onChange?.(computeValueFromClientX(event.clientX));
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!isDraggingRef.current || disabled) {
      return;
    }
    event.stopPropagation();
    onChange?.(computeValueFromClientX(event.clientX));
  };

  const handlePointerUp = (event: PointerEvent<HTMLDivElement>) => {
    if (!isDraggingRef.current) {
      return;
    }
    event.stopPropagation();
    isDraggingRef.current = false;
    setIsDragging(false);
    if (
      typeof event.currentTarget.hasPointerCapture === 'function' &&
      event.currentTarget.hasPointerCapture(event.pointerId) &&
      typeof event.currentTarget.releasePointerCapture === 'function'
    ) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const keyStep = step > 1 ? step : Math.max(1, Math.round(range / 20));
  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (disabled) {
      return;
    }
    if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
      event.preventDefault();
      event.stopPropagation();
      onChange?.(snapRangeValue(clampedValue - keyStep, min, max, step));
    } else if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
      event.preventDefault();
      event.stopPropagation();
      onChange?.(snapRangeValue(clampedValue + keyStep, min, max, step));
    }
  };

  const thumbSize = GEOMETRY_TOKENS.sliderThumbPx;

  return (
    <div
      ref={trackRef}
      role="slider"
      tabIndex={disabled ? -1 : 0}
      aria-label={ariaLabel}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={clampedValue}
      aria-disabled={disabled || undefined}
      onClick={(event) => event.stopPropagation()}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onKeyDown={handleKeyDown}
      className={`relative flex w-full touch-none items-center outline-none ${
        disabled ? 'cursor-not-allowed' : 'cursor-pointer'
      }`}
      style={{
        height: Math.max(trackHeightPx, thumbSize) + 6,
      }}
    >
      <div
        className="relative w-full overflow-hidden"
        style={{
          height: trackHeightPx,
          borderRadius: GEOMETRY_TOKENS.sliderRadiusPx,
          backgroundColor: trackBackgroundCss ? undefined : palette.sliderTrackBg,
          backgroundImage: trackBackgroundCss,
          opacity: disabled && trackBackgroundCss ? 0.45 : 1,
        }}
      >
        {!trackBackgroundCss && (
          <div
            style={{
              height: '100%',
              width: `${fillPct}%`,
              borderRadius: GEOMETRY_TOKENS.sliderRadiusPx,
              backgroundColor: disabled ? palette.textUnavailable : accentColors.solid,
            }}
          />
        )}
      </div>

      {!disabled && (
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            left: `calc(${fillPct}% - ${thumbSize / 2}px)`,
            width: thumbSize,
            height: thumbSize,
            borderRadius: GEOMETRY_TOKENS.sliderRadiusPx,
            backgroundColor: palette.sliderKnobBg,
            border: `2px solid ${accentColors.solid}`,
            boxShadow: '0 1px 3px rgba(0, 0, 0, 0.35)',
            transform: isDragging ? 'scale(1.12)' : 'scale(1)',
            transition: isDragging ? 'none' : 'transform 120ms ease',
            pointerEvents: 'none',
          }}
        />
      )}
    </div>
  );
}
