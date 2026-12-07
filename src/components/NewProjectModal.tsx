import { FormEvent, useEffect, useRef, useState } from 'react';
import {
  mdiChip,
  mdiClose,
  mdiPlus,
  mdiWeatherNight,
  mdiWhiteBalanceSunny,
} from '@mdi/js';
import { BOARD_PRESETS, DEFAULT_BOARD_ID, getBoardPreset } from '../data/boards';
import { ThemeMode } from '../types/project';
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
  onClose: () => void;
  onCreate: (values: NewProjectFormValues) => void;
}

export function NewProjectModal({ isOpen, onClose, onCreate }: NewProjectModalProps) {
  const [name, setName] = useState('Room Panel');
  const [boardId, setBoardId] = useState(DEFAULT_BOARD_ID);
  const [initialTheme, setInitialTheme] = useState<ThemeMode>('dark');
  const [showHeader, setShowHeader] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);

  const selectedBoard = getBoardPreset(boardId);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    setName('Room Panel');
    setBoardId(DEFAULT_BOARD_ID);
    setInitialTheme('dark');
    setShowHeader(true);
    setError(null);

    const focusTimer = window.setTimeout(() => {
      nameInputRef.current?.focus();
      nameInputRef.current?.select();
    }, 20);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) {
    return null;
  }

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Please enter a project name.');
      nameInputRef.current?.focus();
      return;
    }

    onCreate({
      name: trimmed,
      boardId: selectedBoard.id,
      cols: selectedBoard.defaultGrid.cols,
      rows: selectedBoard.defaultGrid.rows,
      showHeader,
      initialTheme,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-project-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-zinc-800 bg-zinc-900 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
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

        <form onSubmit={handleSubmit} className="space-y-5 p-6">
          <div>
            <label
              htmlFor="project-name-input"
              className="block text-xs font-medium text-zinc-300"
            >
              Project Name
            </label>
            <input
              ref={nameInputRef}
              id="project-name-input"
              type="text"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                if (error) setError(null);
              }}
              placeholder="e.g. Room Panel"
              className="mt-1.5 w-full rounded-xl border border-zinc-700/80 bg-zinc-950 px-3.5 py-2.5 text-sm text-zinc-100 placeholder-zinc-500 outline-none transition focus:border-amber-500/80 focus:ring-2 focus:ring-amber-500/20"
            />
            {error && <p className="mt-1.5 text-xs text-rose-400">{error}</p>}
          </div>

          <div>
            <span className="block text-xs font-medium text-zinc-300">
              Target Display Board
            </span>
            <div className="mt-2 space-y-2">
              {BOARD_PRESETS.map((board) => {
                const isSelected = board.id === boardId;
                return (
                  <button
                    key={board.id}
                    type="button"
                    disabled={!board.available}
                    onClick={() => board.available && setBoardId(board.id)}
                    className={`flex w-full items-center justify-between rounded-xl border px-3.5 py-3 text-left transition ${
                      !board.available
                        ? 'cursor-not-allowed border-zinc-800/70 bg-zinc-950/40 opacity-50'
                        : isSelected
                          ? 'border-amber-500/70 bg-amber-500/10 ring-1 ring-amber-500/30'
                          : 'border-zinc-800 bg-zinc-950 hover:border-zinc-700'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border ${
                          isSelected
                            ? 'border-amber-500/50 bg-amber-500/15 text-amber-300'
                            : 'border-zinc-800 bg-zinc-900 text-zinc-400'
                        }`}
                      >
                        <MdiIcon path={mdiChip} size={20} />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium text-zinc-100">
                            {board.name}
                          </span>
                          <span className="rounded-md bg-zinc-800 px-1.5 py-0.5 text-[11px] font-medium text-zinc-300">
                            {board.width}×{board.height}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-zinc-400">
                          {board.model} · {board.diagonal} {board.displayType}
                        </p>
                      </div>
                    </div>

                    {board.available ? (
                      <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
                        {board.defaultGrid.cols}×{board.defaultGrid.rows} grid
                      </span>
                    ) : (
                      <span className="rounded-full border border-zinc-700 bg-zinc-800 px-2 py-0.5 text-[11px] font-medium text-zinc-400">
                        Coming soon
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <span className="block text-xs font-medium text-zinc-300">
                Initial Panel Theme
              </span>
              <div className="mt-1.5 grid grid-cols-2 gap-1.5 rounded-xl border border-zinc-800 bg-zinc-950 p-1">
                <button
                  type="button"
                  onClick={() => setInitialTheme('dark')}
                  className={`flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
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
                  className={`flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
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

            <div>
              <span className="block text-xs font-medium text-zinc-300">
                Panel Options
              </span>
              <label className="mt-1.5 flex cursor-pointer items-center justify-between rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-300">
                <span>Slim top header</span>
                <input
                  type="checkbox"
                  checked={showHeader}
                  onChange={(event) => setShowHeader(event.target.checked)}
                  className="h-4 w-4 accent-amber-500"
                />
              </label>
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
              <MdiIcon path={mdiPlus} size={18} />
              Create Project
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
