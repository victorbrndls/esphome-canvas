import { FormEvent, useEffect, useRef, useState } from 'react';
import {
  mdiArrowLeft,
  mdiArrowRight,
  mdiCheck,
  mdiCheckCircleOutline,
  mdiChip,
  mdiClose,
  mdiEyeOffOutline,
  mdiEyeOutline,
  mdiLinkVariant,
  mdiMinus,
  mdiPlus,
  mdiRefresh,
  mdiShieldLockOutline,
  mdiWeatherNight,
  mdiWhiteBalanceSunny,
} from '@mdi/js';
import { BOARD_PRESETS, DEFAULT_BOARD_ID, getBoardPreset } from '../data/boards';
import { HaCatalogState } from '../hooks/useHaCatalog';
import { HaConnectionError } from '../services/haClient';
import {
  normalizeHaBaseUrl,
  readHaCredentials,
} from '../storage/haCredentialsStorage';
import { ThemeMode, slugifyDeviceName } from '../types/project';
import { HaConnectionErrorCard } from './HaConnectionErrorCard';
import { MdiIcon } from './MdiIcon';

export interface NewProjectFormValues {
  name: string;
  boardId: string;
  cols: number;
  rows: number;
  showHeader: boolean;
  theme: ThemeMode;
}

interface NewProjectModalProps {
  isOpen: boolean;
  haCatalog: HaCatalogState;
  initialBoardId?: string;
  onClose: () => void;
  onCreate: (values: NewProjectFormValues) => void;
}

type WizardStep = 1 | 2 | 3;

const WIZARD_STEPS: Array<{ step: WizardStep; label: string; optional?: boolean }> = [
  { step: 1, label: 'Board' },
  { step: 2, label: 'Settings' },
  { step: 3, label: 'Home Assistant', optional: true },
];

function clampGridValue(value: number): number {
  return Math.min(12, Math.max(1, value));
}

export function NewProjectModal({
  isOpen,
  haCatalog,
  initialBoardId,
  onClose,
  onCreate,
}: NewProjectModalProps) {
  const defaultBoard = getBoardPreset(DEFAULT_BOARD_ID);

  const [step, setStep] = useState<WizardStep>(1);
  const [name, setName] = useState('Room Panel');
  const [boardId, setBoardId] = useState(DEFAULT_BOARD_ID);
  const [cols, setCols] = useState(defaultBoard.defaultGrid.cols);
  const [rows, setRows] = useState(defaultBoard.defaultGrid.rows);
  const [showHeader, setShowHeader] = useState(true);
  const [theme, setTheme] = useState<ThemeMode>('dark');
  const [nameError, setNameError] = useState<string | null>(null);

  const [haUrlInput, setHaUrlInput] = useState('');
  const [haTokenInput, setHaTokenInput] = useState('');
  const [showHaToken, setShowHaToken] = useState(false);
  const [haStepError, setHaStepError] = useState<HaConnectionError | null>(null);
  const [isConnectingHa, setIsConnectingHa] = useState(false);

  const nameInputRef = useRef<HTMLInputElement>(null);

  const selectedBoard = getBoardPreset(boardId);
  const savedCredentials = readHaCredentials();
  const hasExistingConnection = haCatalog.mode === 'live' || savedCredentials !== null;

  const isAlreadyConnectedWithSameCredentials =
    haCatalog.mode === 'live' &&
    savedCredentials !== null &&
    normalizeHaBaseUrl(haUrlInput) === savedCredentials.url &&
    haTokenInput.trim() === savedCredentials.token;

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const requestedBoard = getBoardPreset(initialBoardId ?? DEFAULT_BOARD_ID);
    const initialBoard = requestedBoard.available
      ? requestedBoard
      : getBoardPreset(DEFAULT_BOARD_ID);
    const stored = readHaCredentials();

    setStep(1);
    setName('Room Panel');
    setBoardId(initialBoard.id);
    setCols(initialBoard.defaultGrid.cols);
    setRows(initialBoard.defaultGrid.rows);
    setShowHeader(true);
    setTheme('dark');
    setNameError(null);
    setHaUrlInput(stored?.url ?? '');
    setHaTokenInput(stored?.token ?? '');
    setShowHaToken(false);
    setHaStepError(null);
    setIsConnectingHa(false);

    const focusTimer = window.setTimeout(() => {
      nameInputRef.current?.focus();
      nameInputRef.current?.select();
    }, 20);

    return () => {
      window.clearTimeout(focusTimer);
    };
  }, [isOpen, initialBoardId]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) {
    return null;
  }

  const buildProjectValues = (): NewProjectFormValues => ({
    name: name.trim(),
    boardId: selectedBoard.id,
    cols: clampGridValue(cols),
    rows: clampGridValue(rows),
    showHeader,
    theme,
  });

  const handleSelectBoard = (nextBoardId: string) => {
    const preset = getBoardPreset(nextBoardId);
    if (!preset.available) {
      return;
    }
    setBoardId(preset.id);
    setCols(preset.defaultGrid.cols);
    setRows(preset.defaultGrid.rows);
  };

  const handleAdvanceFromStep1 = (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) {
      setNameError('Please enter a project name.');
      nameInputRef.current?.focus();
      return;
    }
    setNameError(null);
    setStep(2);
  };

  const handleAdvanceFromStep2 = (event: FormEvent) => {
    event.preventDefault();
    setStep(3);
  };

  const handleSkipHaAndCreate = () => {
    if (hasExistingConnection) {
      haCatalog.disconnect();
    }
    onCreate(buildProjectValues());
  };

  const handleConnectAndCreate = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) {
      setStep(1);
      setNameError('Please enter a project name.');
      return;
    }

    if (isAlreadyConnectedWithSameCredentials) {
      onCreate(buildProjectValues());
      return;
    }

    setIsConnectingHa(true);
    setHaStepError(null);
    const result = await haCatalog.connect(haUrlInput, haTokenInput);
    setIsConnectingHa(false);

    if (result.ok) {
      onCreate(buildProjectValues());
      return;
    }

    setHaStepError(result.error);
  };

  const handleStepIndicatorClick = (targetStep: WizardStep) => {
    if (targetStep === step) {
      return;
    }
    if (targetStep > 1 && !name.trim()) {
      setStep(1);
      setNameError('Please enter a project name.');
      return;
    }
    setNameError(null);
    setStep(targetStep);
  };

  const isPreviewDark = theme === 'dark';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#07060c]/40 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-project-modal-title"
      onClick={onClose}
    >
      <div
        className="stitch-shell w-full max-w-2xl overflow-hidden rounded-[24px] border border-[#07060c]/15 bg-[#e5e7ea] text-[#07060c] shadow-[0_24px_64px_rgba(7,6,12,0.22)]"
        onClick={(event) => event.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#07060c]/12 px-6 py-4">
          <div>
            <h2
              id="new-project-modal-title"
              className="text-lg font-normal tracking-[-0.015em] text-[#07060c]"
            >
              New Project
            </h2>
            <p className="mt-0.5 text-xs text-[#07060c]/62">
              Saved locally in browser storage. No backend required.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-full border border-[#07060c]/12 bg-[#f2f3f5] p-1.5 text-[#07060c]/70 transition hover:border-[#07060c]/25 hover:bg-white hover:text-[#07060c]"
          >
            <MdiIcon path={mdiClose} size={18} />
          </button>
        </div>

        {/* 3-Step Indicator */}
        <nav
          aria-label="Project setup steps"
          className="grid grid-cols-3 gap-2 border-b border-[#07060c]/12 bg-[#d9d9d9]/55 px-6 py-3"
        >
          {WIZARD_STEPS.map((item) => {
            const isCurrent = item.step === step;
            const isDone = item.step < step;
            return (
              <button
                key={item.step}
                type="button"
                onClick={() => handleStepIndicatorClick(item.step)}
                className={`flex items-center gap-2 rounded-2xl border px-3 py-2 text-left transition ${
                  isCurrent
                    ? 'border-[#07060c] bg-[#f2f3f5] text-[#07060c] shadow-xs'
                    : isDone
                      ? 'border-emerald-700/30 bg-[#f2f3f5]/80 text-[#07060c] hover:border-emerald-700/50'
                      : 'border-[#07060c]/12 bg-[#e5e7ea] text-[#07060c]/60 hover:border-[#07060c]/25 hover:text-[#07060c]'
                }`}
              >
                <span
                  className={`stitch-mono flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-medium ${
                    isCurrent
                      ? 'bg-[#07060c] text-[#f2f3f5]'
                      : isDone
                        ? 'bg-emerald-600/15 text-emerald-700'
                        : 'bg-[#07060c]/10 text-[#07060c]/65'
                  }`}
                >
                  {isDone ? <MdiIcon path={mdiCheck} size={13} /> : item.step}
                </span>
                <div className="min-w-0">
                  <div className="truncate text-xs font-medium leading-tight">
                    {item.label}
                  </div>
                  {item.optional && (
                    <div className="stitch-mono text-[10px] uppercase tracking-[0.08em] text-[#07060c]/55">
                      Optional
                    </div>
                  )}
                </div>
              </button>
            );
          })}
        </nav>

        {/* Step 1: Board */}
        {step === 1 && (
          <form onSubmit={handleAdvanceFromStep1} className="space-y-5 p-6">
            <div>
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="project-name-input"
                  className="stitch-mono block text-[11px] uppercase tracking-[0.12em] text-[#07060c]/75"
                >
                  Project Name
                </label>
                <span className="stitch-mono text-[11px] text-[#07060c]/55">
                  {slugifyDeviceName(name || 'Room Panel')}.local
                </span>
              </div>
              <input
                ref={nameInputRef}
                id="project-name-input"
                type="text"
                value={name}
                onChange={(event) => {
                  setName(event.target.value);
                  if (nameError) setNameError(null);
                }}
                placeholder="e.g. Room Panel"
                className="mt-1.5 w-full rounded-2xl border border-[#07060c]/16 bg-[#f2f3f5] px-3.5 py-2.5 text-sm text-[#07060c] placeholder-[#07060c]/40 outline-none transition focus:border-[#4f44e1] focus:bg-white focus:ring-2 focus:ring-[#4f44e1]/20"
              />
              {nameError && <p className="mt-1.5 text-xs text-rose-700">{nameError}</p>}
            </div>

            <div>
              <span className="stitch-mono block text-[11px] uppercase tracking-[0.12em] text-[#07060c]/75">
                Target Display Board
              </span>
              <div className="mt-2 space-y-2.5">
                {BOARD_PRESETS.map((board) => {
                  const isSelected = board.id === boardId;
                  return (
                    <button
                      key={board.id}
                      type="button"
                      disabled={!board.available}
                      onClick={() => handleSelectBoard(board.id)}
                      className={`flex w-full items-center justify-between gap-4 rounded-2xl border px-4 py-3 text-left transition ${
                        !board.available
                          ? 'cursor-not-allowed border-[#07060c]/10 bg-[#f2f3f5]/45 opacity-60'
                          : isSelected
                            ? 'border-[#07060c] bg-[#f2f3f5] ring-1 ring-[#4f44e1]/30'
                            : 'border-[#07060c]/12 bg-[#f2f3f5]/75 hover:border-[#07060c]/30 hover:bg-[#f2f3f5]'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-3.5">
                        {/* Proportional aspect-ratio display frame */}
                        <div className="flex h-12 w-14 shrink-0 items-center justify-center rounded-xl border border-[#07060c]/12 bg-[#e5e7ea] p-1.5">
                          <div
                            style={{ aspectRatio: `${board.width} / ${board.height}` }}
                            className={`flex max-h-full max-w-full items-center justify-center rounded-[4px] border ${
                              isSelected
                                ? 'border-[#07060c] bg-[#07060c] text-[#f2f3f5]'
                                : 'border-[#07060c]/25 bg-[#f2f3f5] text-[#07060c]/60'
                            }`}
                          >
                            <MdiIcon path={mdiChip} size={13} />
                          </div>
                        </div>

                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-sm font-medium text-[#07060c]">
                              {board.name}
                            </span>
                            <span className="stitch-mono rounded-md bg-[#e5e7ea] px-1.5 py-0.5 text-[11px] font-medium text-[#07060c]">
                              {board.width}×{board.height}
                            </span>
                            <span className="stitch-mono rounded-md border border-[#07060c]/12 bg-white/70 px-1.5 py-0.5 text-[10px] font-medium text-[#07060c]/70">
                              {board.aspectRatio}
                            </span>
                            <span className="stitch-mono rounded-md border border-[#07060c]/12 bg-white/70 px-1.5 py-0.5 text-[10px] font-medium text-[#07060c]/70">
                              {board.diagonal}
                            </span>
                          </div>
                          <p className="mt-1 truncate text-xs text-[#07060c]/62">
                            {board.model} · {board.displayType}
                          </p>
                        </div>
                      </div>

                      {board.available ? (
                        <span className="stitch-mono shrink-0 rounded-full border border-[#07060c] bg-white/70 px-2.5 py-0.5 text-[11px] font-medium text-[#07060c]">
                          {board.defaultGrid.cols}×{board.defaultGrid.rows} grid
                        </span>
                      ) : (
                        <span className="stitch-mono shrink-0 rounded-full border border-[#07060c]/15 bg-[#e5e7ea] px-2.5 py-0.5 text-[11px] font-medium text-[#07060c]/60">
                          Coming soon
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 border-t border-[#07060c]/12 pt-4">
              <button
                type="button"
                onClick={onClose}
                className="rounded-full border border-[#07060c]/15 bg-[#f2f3f5] px-4 py-2 text-sm font-medium text-[#07060c]/80 transition hover:border-[#07060c]/30 hover:bg-white hover:text-[#07060c]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="stitch-cta-glow inline-flex items-center gap-1.5 px-5 py-2 text-sm font-medium"
              >
                Next: Settings
                <MdiIcon path={mdiArrowRight} size={17} />
              </button>
            </div>
          </form>
        )}

        {/* Step 2: Grid, Header & Theme Settings */}
        {step === 2 && (
          <form onSubmit={handleAdvanceFromStep2} className="space-y-5 p-6">
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-[1fr_196px]">
              <div className="space-y-4">
                {/* Grid Size */}
                <div>
                  <div className="flex items-center justify-between">
                    <span className="stitch-mono text-[11px] uppercase tracking-[0.12em] text-[#07060c]/75">
                      Grid Dimensions
                    </span>
                    {(cols !== selectedBoard.defaultGrid.cols ||
                      rows !== selectedBoard.defaultGrid.rows) && (
                      <button
                        type="button"
                        onClick={() => {
                          setCols(selectedBoard.defaultGrid.cols);
                          setRows(selectedBoard.defaultGrid.rows);
                        }}
                        className="text-[11px] font-medium text-[#4f44e1] hover:underline"
                      >
                        Reset to {selectedBoard.defaultGrid.cols}×{selectedBoard.defaultGrid.rows}
                      </button>
                    )}
                  </div>

                  <div className="mt-2 grid grid-cols-2 gap-3">
                    {/* Columns */}
                    <div className="rounded-2xl border border-[#07060c]/14 bg-[#f2f3f5] p-2.5">
                      <label
                        htmlFor="wizard-grid-cols"
                        className="block text-[11px] text-[#07060c]/65"
                      >
                        Columns (1–12)
                      </label>
                      <div className="mt-1.5 flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setCols((prev) => clampGridValue(prev - 1))}
                          aria-label="Decrease columns"
                          className="flex h-8 w-8 items-center justify-center rounded-full border border-[#07060c]/14 bg-[#e5e7ea] text-[#07060c] transition hover:bg-white"
                        >
                          <MdiIcon path={mdiMinus} size={14} />
                        </button>
                        <input
                          id="wizard-grid-cols"
                          type="number"
                          min={1}
                          max={12}
                          value={cols}
                          onChange={(event) => {
                            const parsed = Number.parseInt(event.target.value, 10);
                            if (!Number.isNaN(parsed)) {
                              setCols(clampGridValue(parsed));
                            }
                          }}
                          className="stitch-mono w-full rounded-xl border border-[#07060c]/14 bg-white py-1.5 text-center text-xs font-medium text-[#07060c] outline-none focus:border-[#4f44e1]"
                        />
                        <button
                          type="button"
                          onClick={() => setCols((prev) => clampGridValue(prev + 1))}
                          aria-label="Increase columns"
                          className="flex h-8 w-8 items-center justify-center rounded-full border border-[#07060c]/14 bg-[#e5e7ea] text-[#07060c] transition hover:bg-white"
                        >
                          <MdiIcon path={mdiPlus} size={14} />
                        </button>
                      </div>
                    </div>

                    {/* Rows */}
                    <div className="rounded-2xl border border-[#07060c]/14 bg-[#f2f3f5] p-2.5">
                      <label
                        htmlFor="wizard-grid-rows"
                        className="block text-[11px] text-[#07060c]/65"
                      >
                        Rows (1–12)
                      </label>
                      <div className="mt-1.5 flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setRows((prev) => clampGridValue(prev - 1))}
                          aria-label="Decrease rows"
                          className="flex h-8 w-8 items-center justify-center rounded-full border border-[#07060c]/14 bg-[#e5e7ea] text-[#07060c] transition hover:bg-white"
                        >
                          <MdiIcon path={mdiMinus} size={14} />
                        </button>
                        <input
                          id="wizard-grid-rows"
                          type="number"
                          min={1}
                          max={12}
                          value={rows}
                          onChange={(event) => {
                            const parsed = Number.parseInt(event.target.value, 10);
                            if (!Number.isNaN(parsed)) {
                              setRows(clampGridValue(parsed));
                            }
                          }}
                          className="stitch-mono w-full rounded-xl border border-[#07060c]/14 bg-white py-1.5 text-center text-xs font-medium text-[#07060c] outline-none focus:border-[#4f44e1]"
                        />
                        <button
                          type="button"
                          onClick={() => setRows((prev) => clampGridValue(prev + 1))}
                          aria-label="Increase rows"
                          className="flex h-8 w-8 items-center justify-center rounded-full border border-[#07060c]/14 bg-[#e5e7ea] text-[#07060c] transition hover:bg-white"
                        >
                          <MdiIcon path={mdiPlus} size={14} />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Slim Top Header */}
                <div>
                  <span className="stitch-mono block text-[11px] uppercase tracking-[0.12em] text-[#07060c]/75">
                    Top Header Bar
                  </span>
                  <label className="mt-1.5 flex cursor-pointer items-center justify-between rounded-2xl border border-[#07060c]/14 bg-[#f2f3f5] px-3.5 py-2.5 text-xs font-medium text-[#07060c]">
                    <span>Show slim top header bar</span>
                    <input
                      type="checkbox"
                      checked={showHeader}
                      onChange={(event) => setShowHeader(event.target.checked)}
                      className="h-4 w-4 accent-[#07060c]"
                    />
                  </label>
                </div>

                {/* Panel Theme */}
                <div>
                  <span className="stitch-mono block text-[11px] uppercase tracking-[0.12em] text-[#07060c]/75">
                    Panel Theme
                  </span>
                  <div className="mt-1.5 grid grid-cols-2 gap-1.5 rounded-full border border-[#07060c]/14 bg-[#f2f3f5] p-1">
                    <button
                      type="button"
                      onClick={() => setTheme('dark')}
                      className={`flex items-center justify-center gap-1.5 rounded-full px-2.5 py-2 text-xs font-medium transition ${
                        theme === 'dark'
                          ? 'bg-[#07060c] text-[#f2f3f5] shadow-xs'
                          : 'text-[#07060c]/65 hover:text-[#07060c]'
                      }`}
                    >
                      <MdiIcon path={mdiWeatherNight} size={15} />
                      Dark
                    </button>
                    <button
                      type="button"
                      onClick={() => setTheme('light')}
                      className={`flex items-center justify-center gap-1.5 rounded-full px-2.5 py-2 text-xs font-medium transition ${
                        theme === 'light'
                          ? 'bg-[#07060c] text-[#f2f3f5] shadow-xs'
                          : 'text-[#07060c]/65 hover:text-[#07060c]'
                      }`}
                    >
                      <MdiIcon path={mdiWhiteBalanceSunny} size={15} />
                      Light
                    </button>
                  </div>
                </div>
              </div>

              {/* Live Proportional Mini Preview (True Hardware Palette) */}
              <div className="flex flex-col items-center justify-center rounded-2xl border border-[#07060c]/14 bg-[#f2f3f5] p-4">
                <span className="stitch-mono mb-2.5 text-[10px] uppercase tracking-[0.14em] text-[#07060c]/65">
                  Layout Preview
                </span>
                <div
                  style={{ aspectRatio: `${selectedBoard.width} / ${selectedBoard.height}` }}
                  className={`flex w-full max-w-[164px] flex-col overflow-hidden rounded-xl border p-2 transition-colors ${
                    isPreviewDark
                      ? 'border-zinc-700 bg-[#101216] text-zinc-200'
                      : 'border-zinc-300 bg-[#f3f4f6] text-zinc-800'
                  }`}
                >
                  {showHeader && (
                    <div
                      className={`mb-1.5 flex h-3.5 shrink-0 items-center justify-between rounded px-1.5 text-[8px] font-medium ${
                        isPreviewDark ? 'bg-zinc-900 text-zinc-300' : 'bg-white text-zinc-700'
                      }`}
                    >
                      <span className="truncate">{name.trim() || 'Panel'}</span>
                      <span>14:30</span>
                    </div>
                  )}
                  <div
                    className="grid min-h-0 flex-1 gap-1"
                    style={{
                      gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
                      gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`,
                    }}
                  >
                    {Array.from({ length: cols * rows }).map((_, idx) => (
                      <div
                        key={idx}
                        className={`rounded-[3px] border border-dashed ${
                          isPreviewDark
                            ? 'border-zinc-800 bg-zinc-900/50'
                            : 'border-zinc-300 bg-white/70'
                        }`}
                      />
                    ))}
                  </div>
                </div>
                <span className="stitch-mono mt-2.5 text-[11px] text-[#07060c]/65">
                  {cols}×{rows} grid · {isPreviewDark ? 'Dark' : 'Light'}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2.5 border-t border-[#07060c]/12 pt-4">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#07060c]/15 bg-[#f2f3f5] px-4 py-2 text-sm font-medium text-[#07060c]/80 transition hover:border-[#07060c]/30 hover:bg-white hover:text-[#07060c]"
              >
                <MdiIcon path={mdiArrowLeft} size={17} />
                Back
              </button>
              <button
                type="submit"
                className="stitch-cta-glow inline-flex items-center gap-1.5 px-5 py-2 text-sm font-medium"
              >
                Next: Home Assistant
                <MdiIcon path={mdiArrowRight} size={17} />
              </button>
            </div>
          </form>
        )}

        {/* Step 3: Optional / Skippable Home Assistant Connection */}
        {step === 3 && (
          <form onSubmit={handleConnectAndCreate} className="space-y-4 p-6">
            <div className="flex items-start gap-3 rounded-2xl border border-[#07060c]/12 bg-[#f2f3f5] p-3.5">
              <MdiIcon
                path={mdiShieldLockOutline}
                size={18}
                className="mt-0.5 shrink-0 text-[#4f44e1]"
              />
              <div className="text-xs text-[#07060c]/80">
                <p className="font-semibold text-[#07060c]">
                  Connect Home Assistant (Optional)
                </p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-[#07060c]/65">
                  Your <code className="stitch-mono text-[#07060c]">HA_URL</code> and{' '}
                  <code className="stitch-mono text-[#07060c]">HA_TOKEN</code> stay strictly in
                  dedicated browser <code className="stitch-mono text-[#07060c]">localStorage</code>{' '}
                  keys and are never saved inside projects, JSON exports, or ESPHome YAML.
                </p>
              </div>
            </div>

            {isAlreadyConnectedWithSameCredentials && (
              <div className="flex items-center gap-2 rounded-2xl border border-emerald-700/25 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-950">
                <MdiIcon
                  path={mdiCheckCircleOutline}
                  size={16}
                  className="shrink-0 text-emerald-700"
                />
                <span>
                  Connected to Home Assistant ({haCatalog.entities.length} entities ready).
                </span>
              </div>
            )}

            <div className="space-y-3.5">
              <div>
                <label
                  htmlFor="wizard-ha-url"
                  className="stitch-mono block text-[11px] uppercase tracking-[0.1em] text-[#07060c]/75"
                >
                  Home Assistant URL (<code>HA_URL</code>)
                </label>
                <input
                  id="wizard-ha-url"
                  type="url"
                  value={haUrlInput}
                  onChange={(event) => {
                    setHaUrlInput(event.target.value);
                    if (haStepError) setHaStepError(null);
                  }}
                  placeholder="http://homeassistant.local:8123"
                  className="mt-1.5 w-full rounded-2xl border border-[#07060c]/16 bg-[#f2f3f5] px-3.5 py-2.5 text-sm text-[#07060c] placeholder-[#07060c]/40 outline-none transition focus:border-[#4f44e1] focus:bg-white focus:ring-2 focus:ring-[#4f44e1]/20"
                />
              </div>

              <div>
                <label
                  htmlFor="wizard-ha-token"
                  className="stitch-mono block text-[11px] uppercase tracking-[0.1em] text-[#07060c]/75"
                >
                  Long-Lived Access Token (<code>HA_TOKEN</code>)
                </label>
                <div className="relative mt-1.5">
                  <input
                    id="wizard-ha-token"
                    type={showHaToken ? 'text' : 'password'}
                    value={haTokenInput}
                    onChange={(event) => {
                      setHaTokenInput(event.target.value);
                      if (haStepError) setHaStepError(null);
                    }}
                    placeholder="Paste your Home Assistant Bearer token..."
                    className="w-full rounded-2xl border border-[#07060c]/16 bg-[#f2f3f5] py-2.5 pr-10 pl-3.5 text-sm text-[#07060c] placeholder-[#07060c]/40 outline-none transition focus:border-[#4f44e1] focus:bg-white focus:ring-2 focus:ring-[#4f44e1]/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowHaToken((prev) => !prev)}
                    aria-label={showHaToken ? 'Hide access token' : 'Show access token'}
                    className="absolute top-1/2 right-3 -translate-y-1/2 text-[#07060c]/55 hover:text-[#07060c]"
                  >
                    <MdiIcon path={showHaToken ? mdiEyeOffOutline : mdiEyeOutline} size={18} />
                  </button>
                </div>
                <p className="mt-1.5 text-[11px] text-[#07060c]/60">
                  Create one in Home Assistant under Profile → Security → Long-lived access
                  tokens.
                </p>
              </div>
            </div>

            {haStepError && (
              <HaConnectionErrorCard error={haStepError} compact appearance="light" />
            )}

            <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-[#07060c]/12 pt-4">
              <button
                type="button"
                onClick={() => setStep(2)}
                disabled={isConnectingHa}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#07060c]/15 bg-[#f2f3f5] px-4 py-2 text-sm font-medium text-[#07060c]/80 transition hover:border-[#07060c]/30 hover:bg-white hover:text-[#07060c] disabled:opacity-50"
              >
                <MdiIcon path={mdiArrowLeft} size={17} />
                Back
              </button>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleSkipHaAndCreate}
                  disabled={isConnectingHa}
                  className="rounded-full border border-[#07060c]/15 bg-[#f2f3f5] px-4 py-2 text-sm font-medium text-[#07060c] transition hover:border-[#07060c]/30 hover:bg-white disabled:opacity-50"
                >
                  {hasExistingConnection ? 'Disconnect & Use Mock' : 'Skip & Use Mock Catalog'}
                </button>
                <button
                  type="submit"
                  disabled={isConnectingHa}
                  className="stitch-cta-glow inline-flex items-center gap-1.5 px-5 py-2 text-sm font-medium disabled:opacity-60"
                >
                  <MdiIcon
                    path={isConnectingHa ? mdiRefresh : mdiLinkVariant}
                    size={17}
                    className={isConnectingHa ? 'animate-spin' : undefined}
                  />
                  {isConnectingHa
                    ? 'Connecting...'
                    : isAlreadyConnectedWithSameCredentials
                      ? 'Create Project'
                      : 'Connect & Create Project'}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
