import { useEffect, useState } from 'react';
import { resolveMdiPath } from '../../data/mdiIcons';
import {
  GEOMETRY_TOKENS,
  INTER_FONT_TOKENS,
  MDI_FONT_TOKENS,
  THEME_PALETTES,
  fontTokenToCss,
} from '../../tokens/designTokens';
import { ThemeMode } from '../../types/project';
import { MdiIcon } from '../MdiIcon';

interface SafetyPinModalProps {
  title: string;
  actionLabel: string;
  panelTheme: ThemeMode;
  expectedPin?: string;
  onConfirm: () => void;
  onClose: () => void;
}

const KEYPAD_BUTTONS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'clear', '0', 'back'] as const;

export function SafetyPinModal({
  title,
  actionLabel,
  panelTheme,
  expectedPin = '1234',
  onConfirm,
  onClose,
}: SafetyPinModalProps) {
  const palette = THEME_PALETTES[panelTheme];
  const [entered, setEntered] = useState('');
  const [isError, setIsError] = useState(false);

  const lockPath = resolveMdiPath('mdi:lock');
  const closePath = resolveMdiPath('mdi:close');
  const backspacePath = resolveMdiPath('mdi:backspace-outline');

  useEffect(() => {
    if (!isError) {
      return;
    }
    const timer = window.setTimeout(() => setIsError(false), 1100);
    return () => window.clearTimeout(timer);
  }, [isError]);

  const handleDigit = (digit: string) => {
    setIsError(false);
    const next = (entered + digit).slice(0, 4);
    if (next.length === 4) {
      if (next === expectedPin) {
        onConfirm();
      } else {
        setEntered('');
        setIsError(true);
      }
      return;
    }
    setEntered(next);
  };

  return (
    <div
      onClick={onClose}
      className="absolute inset-0 z-40 flex items-center justify-center p-4"
      style={{ backgroundColor: palette.modalBackdropCss }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`${title} PIN`}
        onClick={(event) => event.stopPropagation()}
        className="flex flex-col gap-3 shadow-2xl"
        style={{
          width: GEOMETRY_TOKENS.modalWidthPx,
          padding: GEOMETRY_TOKENS.modalPadPx,
          borderRadius: GEOMETRY_TOKENS.modalRadiusPx,
          backgroundColor: palette.modalBg,
          border: `${GEOMETRY_TOKENS.tileBorderWidthPx}px solid ${palette.modalBorder}`,
          color: palette.textPrimary,
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <div
              className="flex shrink-0 items-center justify-center"
              style={{
                width: GEOMETRY_TOKENS.iconBoxWidePx,
                height: GEOMETRY_TOKENS.iconBoxWidePx,
                borderRadius: GEOMETRY_TOKENS.iconBoxRadiusPx,
                backgroundColor: palette.sky.softBg,
                color: palette.sky.text,
              }}
            >
              <MdiIcon path={lockPath} size={MDI_FONT_TOKENS.xl.sizePx} />
            </div>
            <div className="min-w-0">
              <div className="truncate" style={fontTokenToCss(INTER_FONT_TOKENS.modalTitle)}>
                {title}
              </div>
              <div
                style={{
                  ...fontTokenToCss(INTER_FONT_TOKENS.caption),
                  color: isError ? palette.rose.text : palette.textMuted,
                }}
              >
                {isError ? 'Wrong PIN' : actionLabel}
              </div>
            </div>
          </div>

          <button
            type="button"
            aria-label="Close PIN modal"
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

        {/* 4-dot PIN indicator */}
        <div className="flex items-center justify-center gap-3 py-1" aria-label="PIN entry progress">
          {Array.from({ length: 4 }).map((_, index) => {
            const filled = index < entered.length;
            return (
              <span
                key={index}
                className="h-3 w-3 rounded-full transition"
                style={{
                  backgroundColor: isError
                    ? palette.rose.solid
                    : filled
                      ? palette.sky.solid
                      : palette.subPillBg,
                  border: `1px solid ${isError ? palette.rose.solid : palette.tileBorder}`,
                }}
              />
            );
          })}
        </div>

        {/* Numeric keypad */}
        <div className="grid grid-cols-3 gap-1.5">
          {KEYPAD_BUTTONS.map((key) => {
            if (key === 'clear') {
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setEntered('');
                    setIsError(false);
                  }}
                  className="h-10 rounded-xl transition hover:opacity-85"
                  style={{
                    ...fontTokenToCss(INTER_FONT_TOKENS.caption),
                    backgroundColor: palette.subPillBg,
                    color: palette.textMuted,
                  }}
                >
                  Clear
                </button>
              );
            }
            if (key === 'back') {
              return (
                <button
                  key={key}
                  type="button"
                  aria-label="Backspace PIN digit"
                  onClick={() => {
                    setEntered((prev) => prev.slice(0, -1));
                    setIsError(false);
                  }}
                  className="flex h-10 items-center justify-center rounded-xl transition hover:opacity-85"
                  style={{
                    backgroundColor: palette.subPillBg,
                    color: palette.subPillText,
                  }}
                >
                  <MdiIcon path={backspacePath} size={MDI_FONT_TOKENS.sm.sizePx} />
                </button>
              );
            }
            return (
              <button
                key={key}
                type="button"
                onClick={() => handleDigit(key)}
                className="h-10 rounded-xl transition hover:opacity-85 active:scale-95"
                style={{
                  ...fontTokenToCss(INTER_FONT_TOKENS.labelWide),
                  backgroundColor: palette.subPillBg,
                  color: palette.textPrimary,
                }}
              >
                {key}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
