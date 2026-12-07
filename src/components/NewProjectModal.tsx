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
  initialTheme: ThemeMode;
}

interface NewProjectModalProps {
  isOpen: boolean;
  haCatalog: HaCatalogState;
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
  const [initialTheme, setInitialTheme] = useState<ThemeMode>('dark');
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

    const initialBoard = getBoardPreset(DEFAULT_BOARD_ID);
    const stored = readHaCredentials();

    setStep(1);
    setName('Room Panel');
    setBoardId(initialBoard.id);
    setCols(initialBoard.defaultGrid.cols);
    setRows(initialBoard.defaultGrid.rows);
    setShowHeader(true);
    setInitialTheme('dark');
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
  }, [isOpen]);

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
    initialTheme,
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

  const isPreviewDark = initialTheme === 'dark';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-project-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-800 px-6 py-4">
          <div>
            <h2
              id="new-project-modal-title"
              className="text-base font-semibold text-zinc-100"
            >
              New Project
            </h2>
            <p className="mt-0.5 text-xs text-zinc-400">
              Saved locally in browser storage. No backend required.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100"
          >
            <MdiIcon path={mdiClose} size={18} />
          </button>
        </div>

        {/* 3-Step Indicator */}
        <nav
          aria-label="Project setup steps"
          className="grid grid-cols-3 gap-2 border-b border-zinc-800/80 bg-zinc-950/60 px-6 py-3"
        >
          {WIZARD_STEPS.map((item) => {
            const isCurrent = item.step === step;
            const isDone = item.step < step;
            return (
              <button
                key={item.step}
                type="button"
                onClick={() => handleStepIndicatorClick(item.step)}
                className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-left transition ${
                  isCurrent
                    ? 'border-amber-500/60 bg-amber-500/10 text-zinc-100'
                    : isDone
                      ? 'border-emerald-500/30 bg-emerald-500/5 text-zinc-200 hover:border-emerald-500/50'
                      : 'border-zinc-800/80 bg-zinc-900/50 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                }`}
              >
                <span
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                    isCurrent
                      ? 'bg-amber-500 text-zinc-950'
                      : isDone
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-zinc-800 text-zinc-400'
                  }`}
                >
                  {isDone ? <MdiIcon path={mdiCheck} size={13} /> : item.step}
                </span>
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold leading-tight">
                    {item.label}
                  </div>
                  {item.optional && (
                    <div className="text-[10px] text-zinc-400">Optional</div>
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
                  className="block text-xs font-medium text-zinc-300"
                >
                  Project Name
                </label>
                <span className="font-mono text-[11px] text-zinc-500">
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
                className="mt-1.5 w-full rounded-xl border border-zinc-700/80 bg-zinc-950 px-3.5 py-2.5 text-sm text-zinc-100 placeholder-zinc-500 outline-none transition focus:border-amber-500/80 focus:ring-2 focus:ring-amber-500/20"
              />
              {nameError && <p className="mt-1.5 text-xs text-rose-400">{nameError}</p>}
            </div>

            <div>
              <span className="block text-xs font-medium text-zinc-300">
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
                      className={`flex w-full items-center justify-between gap-4 rounded-xl border px-4 py-3 text-left transition ${
                        !board.available
                          ? 'cursor-not-allowed border-zinc-800/70 bg-zinc-950/40 opacity-55'
                          : isSelected
                            ? 'border-amber-500/70 bg-amber-500/10 ring-1 ring-amber-500/30'
                            : 'border-zinc-800 bg-zinc-950 hover:border-zinc-700'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-3.5">
                        {/* Proportional aspect-ratio display frame */}
                        <div className="flex h-12 w-14 shrink-0 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 p-1.5">
                          <div
                            style={{ aspectRatio: `${board.width} / ${board.height}` }}
                            className={`flex max-h-full max-w-full items-center justify-center rounded-[4px] border ${
                              isSelected
                                ? 'border-amber-400/70 bg-amber-500/15 text-amber-300'
                                : 'border-zinc-700 bg-zinc-950 text-zinc-500'
                            }`}
                          >
                            <MdiIcon path={mdiChip} size={13} />
                          </div>
                        </div>

                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-sm font-medium text-zinc-100">
                              {board.name}
                            </span>
                            <span className="rounded-md bg-zinc-800 px-1.5 py-0.5 text-[11px] font-medium text-zinc-200">
                              {board.width}×{board.height}
                            </span>
                            <span className="rounded-md border border-zinc-800 bg-zinc-900 px-1.5 py-0.5 text-[10px] font-medium text-zinc-400">
                              {board.aspectRatio}
                            </span>
                            <span className="rounded-md border border-zinc-800 bg-zinc-900 px-1.5 py-0.5 text-[10px] font-medium text-zinc-400">
                              {board.diagonal}
                            </span>
                          </div>
                          <p className="mt-1 truncate text-xs text-zinc-400">
                            {board.model} · {board.displayType}
                          </p>
                        </div>
                      </div>

                      {board.available ? (
                        <span className="shrink-0 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
                          {board.defaultGrid.cols}×{board.defaultGrid.rows} grid
                        </span>
                      ) : (
                        <span className="shrink-0 rounded-full border border-zinc-700 bg-zinc-800 px-2.5 py-0.5 text-[11px] font-medium text-zinc-400">
                          Coming soon
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 border-t border-zinc-800 pt-4">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-zinc-700/80 bg-zinc-900 px-4 py-2 text-sm font-medium text-zinc-300 transition hover:bg-zinc-800 hover:text-zinc-100"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-sm font-semibold text-zinc-950 transition hover:bg-amber-400"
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
                    <span className="text-xs font-medium text-zinc-300">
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
                        className="text-[11px] font-medium text-amber-400 hover:text-amber-300"
                      >
                        Reset to {selectedBoard.defaultGrid.cols}×{selectedBoard.defaultGrid.rows}
                      </button>
                    )}
                  </div>

                  <div className="mt-2 grid grid-cols-2 gap-3">
                    {/* Columns */}
                    <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-2.5">
                      <label
                        htmlFor="wizard-grid-cols"
                        className="block text-[11px] text-zinc-400"
                      >
                        Columns (1–12)
                      </label>
                      <div className="mt-1.5 flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setCols((prev) => clampGridValue(prev - 1))}
                          aria-label="Decrease columns"
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-300 transition hover:bg-zinc-800"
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
                          className="w-full rounded-lg border border-zinc-800 bg-zinc-900 py-1.5 text-center text-xs font-semibold text-zinc-100 outline-none focus:border-amber-500/70"
                        />
                        <button
                          type="button"
                          onClick={() => setCols((prev) => clampGridValue(prev + 1))}
                          aria-label="Increase columns"
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-300 transition hover:bg-zinc-800"
                        >
                          <MdiIcon path={mdiPlus} size={14} />
                        </button>
                      </div>
                    </div>

                    {/* Rows */}
                    <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-2.5">
                      <label
                        htmlFor="wizard-grid-rows"
                        className="block text-[11px] text-zinc-400"
                      >
                        Rows (1–12)
                      </label>
                      <div className="mt-1.5 flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setRows((prev) => clampGridValue(prev - 1))}
                          aria-label="Decrease rows"
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-300 transition hover:bg-zinc-800"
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
                          className="w-full rounded-lg border border-zinc-800 bg-zinc-900 py-1.5 text-center text-xs font-semibold text-zinc-100 outline-none focus:border-amber-500/70"
                        />
                        <button
                          type="button"
                          onClick={() => setRows((prev) => clampGridValue(prev + 1))}
                          aria-label="Increase rows"
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-300 transition hover:bg-zinc-800"
                        >
                          <MdiIcon path={mdiPlus} size={14} />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Slim Top Header */}
                <div>
                  <span className="block text-xs font-medium text-zinc-300">
                    Top Header Bar
                  </span>
                  <label className="mt-1.5 flex cursor-pointer items-center justify-between rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-xs text-zinc-200">
                    <span>Show slim top header bar</span>
                    <input
                      type="checkbox"
                      checked={showHeader}
                      onChange={(event) => setShowHeader(event.target.checked)}
                      className="h-4 w-4 accent-amber-500"
                    />
                  </label>
                </div>

                {/* Initial Panel Theme */}
                <div>
                  <span className="block text-xs font-medium text-zinc-300">
                    Initial Panel Theme
                  </span>
                  <div className="mt-1.5 grid grid-cols-2 gap-1.5 rounded-xl border border-zinc-800 bg-zinc-950 p-1">
                    <button
                      type="button"
                      onClick={() => setInitialTheme('dark')}
                      className={`flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-medium transition ${
                        initialTheme === 'dark'
                          ? 'bg-zinc-800 text-zinc-100 shadow-xs'
                          : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      <MdiIcon path={mdiWeatherNight} size={15} />
                      Dark
                    </button>
                    <button
                      type="button"
                      onClick={() => setInitialTheme('light')}
                      className={`flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-medium transition ${
                        initialTheme === 'light'
                          ? 'bg-zinc-800 text-zinc-100 shadow-xs'
                          : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      <MdiIcon path={mdiWhiteBalanceSunny} size={15} />
                      Light
                    </button>
                  </div>
                </div>
              </div>

              {/* Live Proportional Mini Preview */}
              <div className="flex flex-col items-center justify-center rounded-xl border border-zinc-800 bg-zinc-950/70 p-4">
                <span className="mb-2.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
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
                <span className="mt-2.5 text-[11px] text-zinc-400">
                  {cols}×{rows} grid · {isPreviewDark ? 'Dark' : 'Light'}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2.5 border-t border-zinc-800 pt-4">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700/80 bg-zinc-900 px-4 py-2 text-sm font-medium text-zinc-300 transition hover:bg-zinc-800 hover:text-zinc-100"
              >
                <MdiIcon path={mdiArrowLeft} size={17} />
                Back
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-sm font-semibold text-zinc-950 transition hover:bg-amber-400"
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
            <div className="flex items-start gap-3 rounded-xl border border-zinc-800 bg-zinc-950/70 p-3.5">
              <MdiIcon
                path={mdiShieldLockOutline}
                size={18}
                className="mt-0.5 shrink-0 text-amber-400"
              />
              <div className="text-xs text-zinc-300">
                <p className="font-semibold text-zinc-100">
                  Connect Home Assistant (Optional)
                </p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-zinc-400">
                  Your <code className="text-zinc-300">HA_URL</code> and{' '}
                  <code className="text-zinc-300">HA_TOKEN</code> stay strictly in dedicated
                  browser <code className="text-zinc-300">localStorage</code> keys and are never
                  saved inside projects, JSON exports, or ESPHome YAML.
                </p>
              </div>
            </div>

            {isAlreadyConnectedWithSameCredentials && (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-200">
                <MdiIcon
                  path={mdiCheckCircleOutline}
                  size={16}
                  className="shrink-0 text-emerald-400"
                />
                <span>
                  Connected to Home Assistant ({haCatalog.entities.length} entities ready).
                </span>
              </div>
            )}

            <div className="space-y-3.5">
              <div>
                <label htmlFor="wizard-ha-url" className="block text-xs font-medium text-zinc-300">
                  Home Assistant URL (<code className="text-zinc-400">HA_URL</code>)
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
                  className="mt-1.5 w-full rounded-xl border border-zinc-700/80 bg-zinc-950 px-3.5 py-2.5 text-sm text-zinc-100 placeholder-zinc-500 outline-none transition focus:border-amber-500/80 focus:ring-2 focus:ring-amber-500/20"
                />
              </div>

              <div>
                <label htmlFor="wizard-ha-token" className="block text-xs font-medium text-zinc-300">
                  Long-Lived Access Token (<code className="text-zinc-400">HA_TOKEN</code>)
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
                    className="w-full rounded-xl border border-zinc-700/80 bg-zinc-950 py-2.5 pr-10 pl-3.5 text-sm text-zinc-100 placeholder-zinc-500 outline-none transition focus:border-amber-500/80 focus:ring-2 focus:ring-amber-500/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowHaToken((prev) => !prev)}
                    aria-label={showHaToken ? 'Hide access token' : 'Show access token'}
                    className="absolute top-1/2 right-3 -translate-y-1/2 text-zinc-400 hover:text-zinc-200"
                  >
                    <MdiIcon path={showHaToken ? mdiEyeOffOutline : mdiEyeOutline} size={18} />
                  </button>
                </div>
                <p className="mt-1.5 text-[11px] text-zinc-500">
                  Create one in Home Assistant under Profile → Security → Long-lived access
                  tokens.
                </p>
              </div>
            </div>

            {haStepError && <HaConnectionErrorCard error={haStepError} compact />}

            <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-zinc-800 pt-4">
              <button
                type="button"
                onClick={() => setStep(2)}
                disabled={isConnectingHa}
                className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700/80 bg-zinc-900 px-3.5 py-2 text-sm font-medium text-zinc-300 transition hover:bg-zinc-800 hover:text-zinc-100 disabled:opacity-50"
              >
                <MdiIcon path={mdiArrowLeft} size={17} />
                Back
              </button>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleSkipHaAndCreate}
                  disabled={isConnectingHa}
                  className="rounded-xl border border-zinc-700/80 bg-zinc-900 px-3.5 py-2 text-sm font-medium text-zinc-200 transition hover:bg-zinc-800 disabled:opacity-50"
                >
                  {hasExistingConnection ? 'Disconnect & Use Mock' : 'Skip & Use Mock Catalog'}
                </button>
                <button
                  type="submit"
                  disabled={isConnectingHa}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-sm font-semibold text-zinc-950 transition hover:bg-amber-400 disabled:opacity-60"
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
