import { ChangeEvent, useRef, useState } from 'react';
import {
  mdiAlertCircleOutline,
  mdiArrowRight,
  mdiCheckCircleOutline,
  mdiChip,
  mdiClose,
  mdiContentCopy,
  mdiCreation,
  mdiDownload,
  mdiFolderOpenOutline,
  mdiPlus,
  mdiTrashCanOutline,
  mdiUpload,
  mdiViewGridOutline,
  mdiWeatherNight,
  mdiWhiteBalanceSunny,
} from '@mdi/js';
import { getBoardPreset } from '../data/boards';
import { createSampleRoomProject } from '../data/sampleProjects';
import {
  deleteProject,
  downloadProjectAsJson,
  duplicateProject,
  importProjectFromJsonText,
  listProjects,
  saveProject,
} from '../storage/projectStorage';
import { CanvasProject, createNewProject } from '../types/project';
import { MdiIcon } from './MdiIcon';
import { NewProjectFormValues, NewProjectModal } from './NewProjectModal';

type FeedbackTone = 'success' | 'error' | 'info';

interface FeedbackBanner {
  tone: FeedbackTone;
  title: string;
  detail?: string;
}

function formatUpdatedAt(isoDate: string): string {
  const timestamp = Date.parse(isoDate);
  if (Number.isNaN(timestamp)) {
    return 'Recently';
  }

  const diffSeconds = Math.floor((Date.now() - timestamp) / 1000);
  if (diffSeconds < 60) return 'Just now';
  if (diffSeconds < 3600) return `${Math.floor(diffSeconds / 60)}m ago`;
  if (diffSeconds < 86400) return `${Math.floor(diffSeconds / 3600)}h ago`;

  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(timestamp));
}

function ProjectThumbnail({ project }: { project: CanvasProject }) {
  const page = project.pages[0];
  const tiles = page?.tiles ?? [];
  const isLight = project.initialTheme === 'light';

  return (
    <div
      className={`relative aspect-square w-20 shrink-0 overflow-hidden rounded-xl border p-1.5 ${
        isLight
          ? 'border-zinc-300 bg-zinc-100'
          : 'border-zinc-700/80 bg-zinc-950'
      }`}
      aria-hidden="true"
    >
      {project.showHeader && (
        <div
          className={`mb-1 h-1.5 w-full rounded-full ${
            isLight ? 'bg-zinc-300' : 'bg-zinc-800'
          }`}
        />
      )}
      <div
        className="grid h-full w-full gap-1"
        style={{
          gridTemplateColumns: `repeat(${project.grid.cols}, minmax(0, 1fr))`,
          gridTemplateRows: `repeat(${project.grid.rows}, minmax(0, 1fr))`,
          height: project.showHeader ? 'calc(100% - 10px)' : '100%',
        }}
      >
        {tiles.length === 0 ? (
          Array.from({ length: project.grid.cols * project.grid.rows }).map((_, idx) => (
            <div
              key={idx}
              className={`rounded-[3px] ${
                isLight ? 'bg-zinc-200/80' : 'bg-zinc-900'
              }`}
            />
          ))
        ) : (
          tiles.map((tile) => (
            <div
              key={tile.id}
              style={{
                gridColumn: `${tile.col + 1} / span ${tile.colSpan}`,
                gridRow: `${tile.row + 1} / span ${tile.rowSpan}`,
              }}
              className={`rounded-[3px] ${
                tile.type === 'dimmer' || tile.type === 'toggle'
                  ? 'bg-amber-500/80'
                  : isLight
                    ? 'bg-zinc-400/80'
                    : 'bg-zinc-700'
              }`}
            />
          ))
        )}
      </div>
    </div>
  );
}

export function StartScreen() {
  const [projects, setProjects] = useState<CanvasProject[]>(() => listProjects());
  const [isNewModalOpen, setIsNewModalOpen] = useState(false);
  const [openedProject, setOpenedProject] = useState<CanvasProject | null>(null);
  const [feedback, setFeedback] = useState<FeedbackBanner | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const refreshProjects = () => {
    setProjects(listProjects());
  };

  const handleCreateProject = (values: NewProjectFormValues) => {
    const created = createNewProject({
      name: values.name,
      boardId: values.boardId,
      cols: values.cols,
      rows: values.rows,
      showHeader: values.showHeader,
      initialTheme: values.initialTheme,
    });
    const saved = saveProject(created);
    refreshProjects();
    setIsNewModalOpen(false);
    setOpenedProject(saved);
    setFeedback({
      tone: 'success',
      title: `Created "${saved.name}"`,
      detail: 'Saved to browser storage. Ready to open in the Canvas Editor (coming next).',
    });
  };

  const handleLoadSample = () => {
    const sample = saveProject(createSampleRoomProject());
    refreshProjects();
    setOpenedProject(sample);
    setFeedback({
      tone: 'success',
      title: `Loaded sample project "${sample.name}"`,
      detail: 'Added to your browser storage with 5 starter tiles.',
    });
  };

  const handleOpenProject = (project: CanvasProject) => {
    setOpenedProject(project);
    const board = getBoardPreset(project.boardId);
    const tileCount = project.pages.reduce((sum, page) => sum + page.tiles.length, 0);
    setFeedback({
      tone: 'info',
      title: `Opened "${project.name}"`,
      detail: `${board.name} (${board.width}×${board.height}) · ${project.grid.cols}×${project.grid.rows} grid · ${tileCount} ${tileCount === 1 ? 'tile' : 'tiles'}. Canvas Editor workspace is mocked for now and will launch here next.`,
    });
  };

  const handleDuplicate = (project: CanvasProject) => {
    const copy = duplicateProject(project.id);
    if (copy) {
      refreshProjects();
      setFeedback({
        tone: 'success',
        title: `Duplicated "${project.name}"`,
        detail: `Saved as "${copy.name}".`,
      });
    }
  };

  const handleDelete = (project: CanvasProject) => {
    deleteProject(project.id);
    refreshProjects();
    if (openedProject?.id === project.id) {
      setOpenedProject(null);
    }
    setFeedback({
      tone: 'info',
      title: `Deleted "${project.name}"`,
      detail: 'Removed from browser storage.',
    });
  };

  const handleExport = (project: CanvasProject) => {
    downloadProjectAsJson(project);
    setFeedback({
      tone: 'success',
      title: `Exported "${project.name}"`,
      detail: 'Downloaded project JSON (without any Home Assistant credentials).',
    });
  };

  const handleImportClick = () => {
    fileInputRef.current?.click();
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) {
      return;
    }

    try {
      const text = await file.text();
      const result = importProjectFromJsonText(text);
      if (!result.ok) {
        setFeedback({
          tone: 'error',
          title: `Could not import "${file.name}"`,
          detail: result.error,
        });
        return;
      }

      refreshProjects();
      setOpenedProject(result.project);
      setFeedback({
        tone: 'success',
        title: `Imported "${result.project.name}"`,
        detail: 'Validated schema and saved to browser storage.',
      });
    } catch {
      setFeedback({
        tone: 'error',
        title: `Could not read "${file.name}"`,
        detail: 'The selected file could not be read as text.',
      });
    }
  };

  return (
    <div className="min-h-screen bg-[#0b0c0f] text-zinc-100">
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        onChange={handleFileChange}
        className="hidden"
        aria-label="Import project JSON file"
      />

      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
        {/* Header */}
        <header className="flex flex-col gap-5 border-b border-zinc-800/80 pb-7 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-amber-500/40 bg-amber-500/15 text-amber-400">
                <MdiIcon path={mdiViewGridOutline} size={20} />
              </div>
              <div>
                <h1 className="text-xl font-semibold tracking-tight text-zinc-50">
                  ESPHome Canvas
                </h1>
                <p className="text-xs text-zinc-400">
                  Home Assistant Touch Panel Builder
                </p>
              </div>
            </div>
            <p className="mt-3 text-sm text-zinc-400">
              100% browser-only editor. Projects live locally in your browser storage—no
              backend or <code className="rounded bg-zinc-800/80 px-1.5 py-0.5 text-xs text-zinc-300">.env</code> file required.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleImportClick}
              className="inline-flex items-center gap-2 rounded-xl border border-zinc-700/80 bg-zinc-900 px-4 py-2.5 text-sm font-medium text-zinc-200 transition hover:border-zinc-600 hover:bg-zinc-800"
            >
              <MdiIcon path={mdiUpload} size={18} />
              Import JSON
            </button>
            <button
              type="button"
              onClick={() => setIsNewModalOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-semibold text-zinc-950 shadow-sm transition hover:bg-amber-400"
            >
              <MdiIcon path={mdiPlus} size={18} />
              New Project
            </button>
          </div>
        </header>

        {/* Feedback / Mock Open Notice */}
        {feedback && (
          <div
            role={feedback.tone === 'error' ? 'alert' : 'status'}
            className={`mt-6 flex items-start justify-between gap-3 rounded-2xl border px-4 py-3.5 ${
              feedback.tone === 'error'
                ? 'border-rose-500/40 bg-rose-500/10 text-rose-200'
                : feedback.tone === 'success'
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-100'
                  : 'border-amber-500/40 bg-amber-500/10 text-amber-100'
            }`}
          >
            <div className="flex items-start gap-3">
              <MdiIcon
                path={
                  feedback.tone === 'error'
                    ? mdiAlertCircleOutline
                    : feedback.tone === 'success'
                      ? mdiCheckCircleOutline
                      : mdiFolderOpenOutline
                }
                size={20}
                className="mt-0.5 shrink-0"
              />
              <div>
                <p className="text-sm font-medium">{feedback.title}</p>
                {feedback.detail && (
                  <p className="mt-0.5 text-xs opacity-85">{feedback.detail}</p>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              aria-label="Dismiss notification"
              className="rounded-lg p-1 opacity-70 transition hover:bg-black/20 hover:opacity-100"
            >
              <MdiIcon path={mdiClose} size={16} />
            </button>
          </div>
        )}

        {/* Saved Projects */}
        <main className="mt-8">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-400">
                Saved Projects
              </h2>
              <span className="rounded-full bg-zinc-800/90 px-2 py-0.5 text-xs font-medium text-zinc-300">
                {projects.length}
              </span>
            </div>

            {projects.length > 0 && (
              <button
                type="button"
                onClick={handleLoadSample}
                className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-zinc-400 transition hover:bg-zinc-900 hover:text-zinc-200"
              >
                <MdiIcon path={mdiCreation} size={15} />
                Load sample project
              </button>
            )}
          </div>

          {projects.length === 0 ? (
            <section className="mt-4 rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/40 px-6 py-14 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-zinc-800 bg-zinc-900 text-zinc-400">
                <MdiIcon path={mdiFolderOpenOutline} size={24} />
              </div>
              <h3 className="mt-4 text-base font-semibold text-zinc-100">
                No projects saved in this browser yet
              </h3>
              <p className="mx-auto mt-1.5 max-w-md text-sm text-zinc-400">
                Start a fresh touch panel layout, import an existing project JSON file, or
                load a sample room starter project.
              </p>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => setIsNewModalOpen(true)}
                  className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-semibold text-zinc-950 transition hover:bg-amber-400"
                >
                  <MdiIcon path={mdiPlus} size={18} />
                  New Project
                </button>
                <button
                  type="button"
                  onClick={handleImportClick}
                  className="inline-flex items-center gap-2 rounded-xl border border-zinc-700/80 bg-zinc-900 px-4 py-2.5 text-sm font-medium text-zinc-200 transition hover:bg-zinc-800"
                >
                  <MdiIcon path={mdiUpload} size={18} />
                  Import JSON
                </button>
                <button
                  type="button"
                  onClick={handleLoadSample}
                  className="inline-flex items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-950 px-4 py-2.5 text-sm font-medium text-zinc-300 transition hover:border-zinc-700 hover:bg-zinc-900"
                >
                  <MdiIcon path={mdiCreation} size={17} />
                  Load Sample Project
                </button>
              </div>
            </section>
          ) : (
            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
              {projects.map((project) => {
                const board = getBoardPreset(project.boardId);
                const tileCount = project.pages.reduce(
                  (sum, page) => sum + page.tiles.length,
                  0
                );
                const isActive = openedProject?.id === project.id;

                return (
                  <article
                    key={project.id}
                    className={`group flex flex-col justify-between rounded-2xl border p-4 transition ${
                      isActive
                        ? 'border-amber-500/60 bg-zinc-900/95 ring-1 ring-amber-500/20'
                        : 'border-zinc-800/90 bg-zinc-900/65 hover:border-zinc-700 hover:bg-zinc-900'
                    }`}
                  >
                    <div className="flex items-start gap-4">
                      <ProjectThumbnail project={project} />

                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="truncate text-base font-semibold text-zinc-100">
                            {project.name}
                          </h3>
                          {isActive && (
                            <span className="shrink-0 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-300">
                              Selected
                            </span>
                          )}
                        </div>

                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-zinc-400">
                          <span className="inline-flex items-center gap-1 rounded-md bg-zinc-800/90 px-2 py-0.5 text-zinc-300">
                            <MdiIcon path={mdiChip} size={13} />
                            {board.width}×{board.height}
                          </span>
                          <span className="rounded-md bg-zinc-800/90 px-2 py-0.5 text-zinc-300">
                            {project.grid.cols}×{project.grid.rows}
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-md bg-zinc-800/90 px-2 py-0.5 text-zinc-300">
                            <MdiIcon
                              path={
                                project.initialTheme === 'dark'
                                  ? mdiWeatherNight
                                  : mdiWhiteBalanceSunny
                              }
                              size={13}
                            />
                            {project.initialTheme === 'dark' ? 'Dark' : 'Light'}
                          </span>
                        </div>

                        <p className="mt-2.5 text-xs text-zinc-500">
                          {tileCount} {tileCount === 1 ? 'tile' : 'tiles'} · Updated{' '}
                          {formatUpdatedAt(project.updatedAt)}
                        </p>
                      </div>
                    </div>

                    <div className="mt-4 flex items-center justify-between border-t border-zinc-800/80 pt-3">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleExport(project)}
                          title="Export JSON"
                          aria-label={`Export ${project.name} as JSON`}
                          className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100"
                        >
                          <MdiIcon path={mdiDownload} size={17} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDuplicate(project)}
                          title="Duplicate project"
                          aria-label={`Duplicate ${project.name}`}
                          className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100"
                        >
                          <MdiIcon path={mdiContentCopy} size={16} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(project)}
                          title="Delete project"
                          aria-label={`Delete ${project.name}`}
                          className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-rose-500/15 hover:text-rose-400"
                        >
                          <MdiIcon path={mdiTrashCanOutline} size={17} />
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleOpenProject(project)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-800 px-3.5 py-1.5 text-xs font-semibold text-zinc-100 transition hover:bg-amber-500 hover:text-zinc-950"
                      >
                        Open
                        <MdiIcon path={mdiArrowRight} size={15} />
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </main>
      </div>

      <NewProjectModal
        isOpen={isNewModalOpen}
        onClose={() => setIsNewModalOpen(false)}
        onCreate={handleCreateProject}
      />
    </div>
  );
}
