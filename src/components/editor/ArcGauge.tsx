import { KeyboardEvent, PointerEvent, ReactNode, useRef, useState } from 'react';
import { GEOMETRY_TOKENS, PanelAccent, THEME_PALETTES } from '../../tokens/designTokens';
import { ThemeMode } from '../../types/project';

interface ArcGaugeProps {
  value: number;
  min: number;
  max: number;
  step?: number;
  sizePx: number;
  strokeWidthPx?: number;
  accent: PanelAccent;
  panelTheme: ThemeMode;
  interactive: boolean;
  disabled?: boolean;
  ariaLabel: string;
  onChange?: (nextValue: number) => void;
  children?: ReactNode;
}

const START_ANGLE_DEG = 135;
const SWEEP_ANGLE_DEG = 270;

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeArc(
  cx: number,
  cy: number,
  r: number,
  startAngleDeg: number,
  endAngleDeg: number
): string {
  const start = polarToCartesian(cx, cy, r, startAngleDeg);
  const end = polarToCartesian(cx, cy, r, endAngleDeg);
  const sweep = endAngleDeg - startAngleDeg;
  const largeArcFlag = sweep > 180 ? 1 : 0;
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r.toFixed(2)} ${r.toFixed(2)} 0 ${largeArcFlag} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

function snapAndClamp(val: number, min: number, max: number, step: number): number {
  const safeMin = Math.min(min, max);
  const safeMax = Math.max(min, max);
  const safeStep = step > 0 ? step : 1;
  const clamped = Math.min(safeMax, Math.max(safeMin, val));
  const snapped = Math.round((clamped - safeMin) / safeStep) * safeStep + safeMin;
  return Math.min(safeMax, Math.max(safeMin, Number(snapped.toFixed(2))));
}

export function ArcGauge({
  value,
  min,
  max,
  step = 1,
  sizePx,
  strokeWidthPx = GEOMETRY_TOKENS.arcTrackWidthPx,
  accent,
  panelTheme,
  interactive,
  disabled = false,
  ariaLabel,
  onChange,
  children,
}: ArcGaugeProps) {
  const palette = THEME_PALETTES[panelTheme];
  const svgRef = useRef<SVGSVGElement | null>(null);
  const isDraggingRef = useRef(false);
  const [isDragging, setIsDragging] = useState(false);

  const safeMax = max > min ? max : min + 1;
  const clampedValue = snapAndClamp(value, min, safeMax, step);
  const ratio = Math.min(1, Math.max(0, (clampedValue - min) / (safeMax - min)));
  const activeEndAngle = START_ANGLE_DEG + ratio * SWEEP_ANGLE_DEG;

  const cx = sizePx / 2;
  const cy = sizePx / 2;
  const knobRadius = Math.max(5, Math.round(strokeWidthPx * 0.65));
  const radius = Math.max(8, sizePx / 2 - Math.max(strokeWidthPx / 2, knobRadius) - 2);

  const trackPath = describeArc(cx, cy, radius, START_ANGLE_DEG, START_ANGLE_DEG + SWEEP_ANGLE_DEG);
  const activePath =
    ratio > 0.005 ? describeArc(cx, cy, radius, START_ANGLE_DEG, activeEndAngle) : '';
  const knobPos = polarToCartesian(cx, cy, radius, activeEndAngle);
  const accentColors = palette[accent];

  const computeValueFromPointer = (clientX: number, clientY: number): number => {
    const svgEl = svgRef.current;
    if (!svgEl) {
      return clampedValue;
    }
    const rect = svgEl.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    const deg = ((Math.atan2(clientY - centerY, clientX - centerX) * 180) / Math.PI + 360) % 360;
    const offset = (deg - START_ANGLE_DEG + 360) % 360;
    const nextRatio =
      offset <= SWEEP_ANGLE_DEG
        ? offset / SWEEP_ANGLE_DEG
        : offset > SWEEP_ANGLE_DEG + (360 - SWEEP_ANGLE_DEG) / 2
          ? 0
          : 1;
    return snapAndClamp(min + nextRatio * (safeMax - min), min, safeMax, step);
  };

  const handlePointerDown = (event: PointerEvent<SVGSVGElement>) => {
    if (!interactive || disabled) {
      return;
    }
    event.stopPropagation();
    if (typeof event.currentTarget.setPointerCapture === 'function') {
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    isDraggingRef.current = true;
    setIsDragging(true);
    onChange?.(computeValueFromPointer(event.clientX, event.clientY));
  };

  const handlePointerMove = (event: PointerEvent<SVGSVGElement>) => {
    if (!interactive || !isDraggingRef.current || disabled) {
      return;
    }
    event.stopPropagation();
    onChange?.(computeValueFromPointer(event.clientX, event.clientY));
  };

  const handlePointerUp = (event: PointerEvent<SVGSVGElement>) => {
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

  const handleKeyDown = (event: KeyboardEvent<SVGSVGElement>) => {
    if (!interactive || disabled) {
      return;
    }
    if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
      event.preventDefault();
      event.stopPropagation();
      onChange?.(snapAndClamp(clampedValue - step, min, safeMax, step));
    } else if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
      event.preventDefault();
      event.stopPropagation();
      onChange?.(snapAndClamp(clampedValue + step, min, safeMax, step));
    }
  };

  return (
    <div
      data-no-page-swipe={interactive ? 'true' : undefined}
      className="relative inline-flex shrink-0 items-center justify-center"
      style={{ width: sizePx, height: sizePx }}
    >
      <svg
        ref={svgRef}
        width={sizePx}
        height={sizePx}
        viewBox={`0 0 ${sizePx} ${sizePx}`}
        role={interactive ? 'slider' : 'img'}
        tabIndex={interactive && !disabled ? 0 : -1}
        aria-label={ariaLabel}
        aria-valuemin={interactive ? min : undefined}
        aria-valuemax={interactive ? safeMax : undefined}
        aria-valuenow={interactive ? clampedValue : undefined}
        aria-disabled={interactive && disabled ? true : undefined}
        onClick={(event) => {
          if (interactive) event.stopPropagation();
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onKeyDown={handleKeyDown}
        className={`touch-none outline-none ${
          interactive ? (disabled ? 'cursor-not-allowed' : 'cursor-pointer') : 'pointer-events-none'
        }`}
      >
        <path
          d={trackPath}
          fill="none"
          stroke={palette.sliderTrackBg}
          strokeWidth={strokeWidthPx}
          strokeLinecap="round"
        />
        {activePath && (
          <path
            d={activePath}
            fill="none"
            stroke={disabled ? palette.textUnavailable : accentColors.solid}
            strokeWidth={strokeWidthPx}
            strokeLinecap="round"
          />
        )}
        {interactive && !disabled && (
          <circle
            cx={knobPos.x}
            cy={knobPos.y}
            r={isDragging ? knobRadius + 1 : knobRadius}
            fill={palette.sliderKnobBg}
            stroke={accentColors.solid}
            strokeWidth={2}
          />
        )}
      </svg>

      {children && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          {children}
        </div>
      )}
    </div>
  );
}
