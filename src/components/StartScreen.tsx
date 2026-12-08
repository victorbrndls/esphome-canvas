import { ChangeEvent, useRef, useState } from 'react';
import {
  mdiAlertCircleOutline,
  mdiArrowRight,
  mdiCheckCircleOutline,
  mdiChip,
  mdiClose,
  mdiContentCopy,
  mdiDownload,
  mdiFolderOpenOutline,
  mdiLanConnect,
  mdiLinkVariant,
  mdiPlus,
  mdiTrashCanOutline,
  mdiTuneVariant,
  mdiUpload,
  mdiViewGridOutline,
  mdiWeatherNight,
  mdiWhiteBalanceSunny,
} from '@mdi/js';
import { BOARD_PRESETS, getBoardPreset } from '../data/boards';
import { createShowcaseRoomProject } from '../data/sampleProjects';
import { HaCatalogState } from '../hooks/useHaCatalog';
import {
  deleteProject,
  downloadProjectAsJson,
  duplicateProject,
  importProjectFromJsonText,
  listProjects,
  saveProject,
} from '../storage/projectStorage';
import { THEME_PALETTES } from '../tokens/designTokens';
import { CanvasProject, ThemeMode, createNewProject } from '../types/project';
import { HaConnectionModal } from './HaConnectionModal';
import { InteractiveHeroPanel } from './InteractiveHeroPanel';
import { MdiIcon } from './MdiIcon';
import { NewProjectFormValues, NewProjectModal } from './NewProjectModal';

type FeedbackTone = 'success' | 'error' | 'info';

interface FeedbackBanner {
  tone: FeedbackTone;
  title: string;
  detail?: string;
}

const WORKFLOW_STEPS = [
  {
    code: 'STEP 01 · PICK YOUR BOARD & GRID',
    title: 'Choose your display and room layout',
    detail:
      'Pick a target screen preset, adjust the grid columns and rows, toggle the slim room header bar, and select a Dark or Light compile-time LVGL theme.',
    active: true,
  },
  {
    code: 'STEP 02 · ARRANGE HOME ASSISTANT TILES',
    title: 'Drag real entities onto the canvas',
    detail:
      'Connect your Home Assistant URL and long-lived access token directly from your browser—or design offline with the built-in mock catalog and manual entity IDs.',
    active: false,
  },
  {
    code: 'STEP 03 · EXPORT YAML & FLASH',
    title: 'Download panel.yaml and run ESPHome',
    detail:
      'Export a standalone configuration with bundled Inter and MDI fonts. Flash once over USB with ESPHome, then send layout updates over Wi-Fi OTA.',
    active: false,
  },
] as const;

const TILE_CAPABILITIES = [
  {
    eyebrow: 'TOGGLE · 1×1 / 2×1 / 2×2',
    title: 'Lights & switches',
    domains: 'light · switch · input_boolean',
    detail:
      'Single-tap toggle with clear active and inactive surfaces, instant press feedback, and two-way state sync from Home Assistant.',
  },
  {
    eyebrow: 'DIMMER · TAP OR 400MS HOLD',
    title: 'Dimmable lights',
    domains: 'light (brightness)',
    detail:
      'Compact 1×1 tiles toggle on tap and open a dimmer modal with 25/50/75/100% presets on hold; 2×1 and 2×2 tiles add an inline slider.',
  },
  {
    eyebrow: 'COVER · 2×1 / 2×2',
    title: 'Blinds & curtains',
    domains: 'cover',
    detail:
      'Dedicated Open, Stop, and Close touch targets paired with a live 0–100% position slider whenever the entity supports positioning.',
  },
  {
    eyebrow: 'SENSOR · 1×1 / 2×1',
    title: 'Readings & contacts',
    domains: 'sensor · binary_sensor',
    detail:
      'High-contrast values and units sized for across-the-room legibility, with a dashed unavailable treatment if an entity drops offline.',
  },
  {
    eyebrow: 'ACTION · 1×1 / 2×1',
    title: 'Scenes & scripts',
    domains: 'scene · script · button · automation',
    detail:
      'Momentary trigger tiles with timed confirmation feedback that fire scene.turn_on, script.turn_on, or button.press cleanly.',
  },
  {
    eyebrow: 'SHARED TOKENS · 1:1 PARITY',
    title: 'Built for the real panel',
    domains: 'Inter + Material Design Icons',
    detail:
      'Exact integer pixel tracks, typography sizes, and idle backlight sleep with tap-to-wake—matched between preview and LVGL export.',
  },
] as const;

const SAMPLE_YAML_PREVIEW = `lvgl:
  pages:
    - id: page_main
      widgets:
        - button:
            x: 12
            y: 12
            width: 108
            height: 99
            on_click:
              - homeassistant.action:
                  action: light.toggle
                  data:
                    entity_id: light.living_room_ceiling

# Flash once over USB, then update over Wi-Fi OTA:
$ esphome compile panel.yaml
$ esphome run panel.yaml`;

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
  const board = getBoardPreset(project.boardId);
  const palette = THEME_PALETTES[project.theme];

  return (
    <div
      className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl border border-[#07060c]/12 bg-[#e5e7ea] p-2"
      aria-hidden="true"
    >
      <div
        style={{
          aspectRatio: `${board.width} / ${board.height}`,
          backgroundColor: palette.screenBg,
          borderColor: palette.screenBorder,
        }}
        className="relative flex h-full max-w-full flex-col overflow-hidden rounded-lg border p-1"
      >
        {project.showHeader && (
          <div
            style={{
              backgroundColor: palette.headerBg,
              borderBottom: `1px solid ${palette.headerBorder}`,
            }}
            className="mb-1 h-1.5 w-full shrink-0 rounded-[2px]"
          />
        )}
        <div
          className="grid min-h-0 flex-1 gap-0.5"
          style={{
            gridTemplateColumns: `repeat(${project.grid.cols}, minmax(0, 1fr))`,
            gridTemplateRows: `repeat(${project.grid.rows}, minmax(0, 1fr))`,
          }}
        >
          {tiles.length === 0
            ? Array.from({ length: project.grid.cols * project.grid.rows }).map((_, idx) => (
                <div
                  key={idx}
                  style={{ backgroundColor: palette.emptySlotBg }}
                  className="rounded-[2px]"
                />
              ))
            : tiles.map((tile) => (
                <div
                  key={tile.id}
                  style={{
                    gridColumn: `${tile.col + 1} / span ${tile.colSpan}`,
                    gridRow: `${tile.row + 1} / span ${tile.rowSpan}`,
                    backgroundColor:
                      tile.type === 'dimmer' || tile.type === 'toggle'
                        ? palette.amber.solid
                        : tile.type === 'cover'
                          ? palette.sky.solid
                          : palette.tileBg,
                    border: `1px solid ${palette.tileBorder}`,
                  }}
                  className="rounded-[2px]"
                />
              ))}
        </div>
      </div>
    </div>
  );
}

interface StartScreenProps {
  haCatalog: HaCatalogState;
  onOpenProject: (project: CanvasProject) => void;
}

export function StartScreen({ haCatalog, onOpenProject }: StartScreenProps) {
  const [projects, setProjects] = useState<CanvasProject[]>(() => listProjects());
  const [isNewModalOpen, setIsNewModalOpen] = useState(false);
  const [isHaModalOpen, setIsHaModalOpen] = useState(false);
  const [modalBoardId, setModalBoardId] = useState<string | undefined>(undefined);
  const [feedback, setFeedback] = useState<FeedbackBanner | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const refreshProjects = () => {
    setProjects(listProjects());
  };

  const openNewProjectModal = (boardId?: string) => {
    setModalBoardId(boardId);
    setIsNewModalOpen(true);
  };

  const handleCreateProject = (values: NewProjectFormValues) => {
    const created = createNewProject({
      name: values.name,
      boardId: values.boardId,
      cols: values.cols,
      rows: values.rows,
      showHeader: values.showHeader,
      theme: values.theme,
    });
    const saved = saveProject(created);
    refreshProjects();
    setIsNewModalOpen(false);
    onOpenProject(saved);
  };

  const handleOpenShowcase = (theme: ThemeMode = 'dark') => {
    const sample = saveProject(createShowcaseRoomProject(theme));
    refreshProjects();
    onOpenProject(sample);
  };

  const handleOpenProject = (project: CanvasProject) => {
    onOpenProject(project);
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
      onOpenProject(result.project);
    } catch {
      setFeedback({
        tone: 'error',
        title: `Could not read "${file.name}"`,
        detail: 'The selected file could not be read as text.',
      });
    }
  };

  return (
    <div className="stitch-shell min-h-screen bg-[#d9d9d9] text-[#07060c]">
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        onChange={handleFileChange}
        className="hidden"
        aria-label="Import project JSON file"
      />

      {/* Sticky Floating Frosted Pill Header */}
      <div className="sticky top-4 z-30 mx-auto max-w-[1200px] px-4 pt-4 sm:px-6 lg:px-8">
        <header className="stitch-glass-pill flex flex-wrap items-center justify-between gap-3 rounded-full px-3 py-2 sm:px-4 sm:py-2.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#07060c] text-[#f2f3f5]">
              <MdiIcon path={mdiViewGridOutline} size={17} />
            </div>
            <span className="text-sm font-medium tracking-[-0.02em] text-[#07060c] sm:text-base">
              ESPHome Canvas
            </span>
            <span className="stitch-outline-tag hidden px-2.5 py-0.5 text-[10px] text-[#07060c] sm:inline-flex">
              ESPHOME · LVGL
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setIsHaModalOpen(true)}
              className="stitch-mono inline-flex items-center gap-1.5 rounded-full border border-[#07060c]/15 bg-[#f2f3f5] px-3 py-1.5 text-[11px] text-[#07060c]/85 transition hover:border-[#07060c]/30 hover:bg-white"
            >
              {haCatalog.mode === 'live' ? (
                <>
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" aria-hidden="true" />
                  HA LIVE ({haCatalog.entities.length})
                </>
              ) : haCatalog.mode === 'snapshot' ? (
                <>
                  <span className="h-1.5 w-1.5 rounded-full bg-[#4f44e1]" aria-hidden="true" />
                  HA SNAPSHOT ({haCatalog.entities.length})
                </>
              ) : (
                <>
                  <MdiIcon path={mdiLinkVariant} size={13} />
                  Connect HA
                </>
              )}
            </button>

            {projects.length > 0 && (
              <a
                href="#saved-projects"
                className="stitch-mono hidden items-center rounded-full border border-[#07060c]/12 bg-[#f2f3f5] px-3 py-1.5 text-[11px] text-[#07060c]/80 transition hover:border-[#07060c]/30 hover:bg-white sm:inline-flex"
              >
                PANELS ({projects.length})
              </a>
            )}

            <button
              type="button"
              onClick={handleImportClick}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#07060c]/15 bg-[#f2f3f5] px-3.5 py-1.5 text-xs font-medium text-[#07060c] transition hover:border-[#07060c]/30 hover:bg-white sm:text-sm"
            >
              <MdiIcon path={mdiUpload} size={16} />
              Import JSON
            </button>

            <button
              type="button"
              onClick={() => openNewProjectModal()}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#07060c] px-4 py-1.5 text-xs font-medium text-[#f2f3f5] transition hover:bg-[#1a1826] sm:text-sm"
            >
              <MdiIcon path={mdiPlus} size={16} />
              New Project
            </button>
          </div>
        </header>
      </div>

      <main className="mx-auto max-w-[1200px] px-4 pt-6 sm:px-6 sm:pt-10 lg:px-8">
        {/* Feedback Banner */}
        {feedback && (
          <div
            role={feedback.tone === 'error' ? 'alert' : 'status'}
            className={`mb-6 flex items-start justify-between gap-3 rounded-[20px] border px-4 py-3.5 ${
              feedback.tone === 'error'
                ? 'border-rose-600/30 bg-rose-500/10 text-rose-950'
                : feedback.tone === 'success'
                  ? 'border-emerald-700/25 bg-emerald-500/10 text-emerald-950'
                  : 'border-[#07060c]/15 bg-[#f2f3f5] text-[#07060c]'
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
                  <p className="mt-0.5 text-xs opacity-80">{feedback.detail}</p>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              aria-label="Dismiss notification"
              className="rounded-full p-1 opacity-65 transition hover:bg-[#07060c]/10 hover:opacity-100"
            >
              <MdiIcon path={mdiClose} size={16} />
            </button>
          </div>
        )}

        {/* Hero Section */}
        <section className="grid grid-cols-1 items-center gap-8 lg:grid-cols-[1.02fr_0.98fr] lg:gap-10">
          <div className="space-y-6">
            <p className="stitch-mono text-xs uppercase tracking-[0.14em] text-[#07060c]/75">
              MADE FOR HOME ASSISTANT · NO ADD-ON REQUIRED
            </p>

            <h1 className="text-[2.35rem] font-normal leading-[1.06] tracking-[-0.025em] text-[#07060c] sm:text-[3.25rem] lg:text-[3.6rem]">
              A control panel for every room. Built in your browser.
            </h1>

            <p className="max-w-xl text-base leading-[1.5] text-[#07060c]/65 sm:text-[17.5px]">
              Turn an affordable ESP32 touch screen into a dedicated Home Assistant room
              panel. Arrange your lights, dimmers, blinds, sensors, and scenes on a
              pixel-exact grid, then export standalone ESPHome YAML—with no manager server
              or add-on in between.
            </p>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => openNewProjectModal()}
                className="stitch-cta-glow inline-flex items-center gap-2 px-6 py-3 text-sm font-medium sm:text-[15px]"
              >
                <MdiIcon path={mdiPlus} size={18} />
                New panel project
              </button>

              <button
                type="button"
                onClick={() => handleOpenShowcase('dark')}
                className="inline-flex items-center gap-2 rounded-full border border-[#07060c]/15 bg-[#f2f3f5] px-5 py-3 text-sm font-medium text-[#07060c] transition hover:border-[#07060c]/30 hover:bg-white sm:text-[15px]"
              >
                <MdiIcon path={mdiTuneVariant} size={17} />
                Open sample room
              </button>

              <button
                type="button"
                onClick={handleImportClick}
                className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-2.5 text-sm font-medium text-[#07060c]/75 transition hover:bg-[#e5e7ea] hover:text-[#07060c]"
              >
                Import .json
              </button>
            </div>

            <p className="stitch-mono text-[11px] uppercase tracking-[0.12em] text-[#07060c]/55">
              100% CLIENT-SIDE · 1:1 LVGL PIXEL PARITY · FREE &amp; LOCAL
            </p>
          </div>

          <InteractiveHeroPanel
            entitiesById={haCatalog.entitiesById}
            onOpenInEditor={(theme) => handleOpenShowcase(theme)}
          />
        </section>

        {/* Adaptive Saved Projects Shelf */}
        <section id="saved-projects" className="mt-10 sm:mt-12">
          {projects.length === 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[20px] border border-[#07060c]/12 bg-[#e5e7ea] px-5 py-3.5">
              <div className="flex items-center gap-3">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#f2f3f5] text-[#07060c]/70">
                  <MdiIcon path={mdiFolderOpenOutline} size={17} />
                </div>
                <p className="text-xs leading-relaxed text-[#07060c]/72 sm:text-sm">
                  No panels saved in this browser yet. Projects autosave locally in browser
                  storage and export cleanly as portable <code className="stitch-mono">.json</code>{' '}
                  backups.
                </p>
              </div>

              <button
                type="button"
                onClick={() => openNewProjectModal()}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#07060c]/15 bg-[#f2f3f5] px-4 py-1.5 text-xs font-medium text-[#07060c] transition hover:border-[#07060c]/30 hover:bg-white"
              >
                Start blank panel
                <MdiIcon path={mdiArrowRight} size={14} />
              </button>
            </div>
          ) : (
            <div className="rounded-[24px] border border-[#07060c]/12 bg-[#e5e7ea] p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <h2 className="stitch-mono text-xs uppercase tracking-[0.14em] text-[#07060c]/75">
                    YOUR SAVED PANELS
                  </h2>
                  <span className="stitch-mono rounded-full bg-[#f2f3f5] px-2.5 py-0.5 text-xs font-medium text-[#07060c]">
                    {projects.length}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => handleOpenShowcase('dark')}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#07060c]/12 bg-[#f2f3f5] px-3.5 py-1.5 text-xs font-medium text-[#07060c]/80 transition hover:border-[#07060c]/25 hover:bg-white hover:text-[#07060c]"
                >
                  <MdiIcon path={mdiPlus} size={14} />
                  Load sample room
                </button>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
                {projects.map((project) => {
                  const board = getBoardPreset(project.boardId);
                  const tileCount = project.pages.reduce(
                    (sum, page) => sum + page.tiles.length,
                    0
                  );

                  return (
                    <article
                      key={project.id}
                      className="flex flex-col justify-between rounded-[20px] border border-[#07060c]/10 bg-[#f2f3f5] p-4 transition hover:border-[#07060c]/25"
                    >
                      <div className="flex items-start gap-4">
                        <ProjectThumbnail project={project} />

                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="truncate text-base font-medium tracking-[-0.01em] text-[#07060c]">
                              {project.name}
                            </h3>
                          </div>
                          <p className="stitch-mono mt-0.5 truncate text-[11px] text-[#07060c]/50">
                            {project.deviceName}.local
                          </p>

                          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-[#07060c]/75">
                            <span className="stitch-mono inline-flex items-center gap-1 rounded-full bg-[#e5e7ea] px-2.5 py-0.5 text-[11px]">
                              <MdiIcon path={mdiChip} size={12} />
                              {board.width}×{board.height}
                            </span>
                            <span className="stitch-mono rounded-full bg-[#e5e7ea] px-2.5 py-0.5 text-[11px]">
                              {project.grid.cols}×{project.grid.rows}
                            </span>
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#e5e7ea] px-2.5 py-0.5 text-[11px]">
                              <MdiIcon
                                path={
                                  project.theme === 'dark'
                                    ? mdiWeatherNight
                                    : mdiWhiteBalanceSunny
                                }
                                size={12}
                              />
                              {project.theme === 'dark' ? 'Dark' : 'Light'}
                            </span>
                          </div>

                          <p className="mt-2.5 text-xs text-[#07060c]/55">
                            {tileCount} {tileCount === 1 ? 'tile' : 'tiles'} · Updated{' '}
                            {formatUpdatedAt(project.updatedAt)}
                          </p>
                        </div>
                      </div>

                      <div className="mt-4 flex items-center justify-between border-t border-[#07060c]/10 pt-3">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleExport(project)}
                            title="Export JSON"
                            aria-label={`Export ${project.name} as JSON`}
                            className="rounded-full p-2 text-[#07060c]/60 transition hover:bg-[#e5e7ea] hover:text-[#07060c]"
                          >
                            <MdiIcon path={mdiDownload} size={16} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDuplicate(project)}
                            title="Duplicate project"
                            aria-label={`Duplicate ${project.name}`}
                            className="rounded-full p-2 text-[#07060c]/60 transition hover:bg-[#e5e7ea] hover:text-[#07060c]"
                          >
                            <MdiIcon path={mdiContentCopy} size={15} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(project)}
                            title="Delete project"
                            aria-label={`Delete ${project.name}`}
                            className="rounded-full p-2 text-[#07060c]/60 transition hover:bg-rose-500/15 hover:text-rose-700"
                          >
                            <MdiIcon path={mdiTrashCanOutline} size={16} />
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleOpenProject(project)}
                          className="inline-flex items-center gap-1.5 rounded-full bg-[#07060c] px-4 py-1.5 text-xs font-medium text-[#f2f3f5] transition hover:bg-[#1e1b2d]"
                        >
                          Open
                          <MdiIcon path={mdiArrowRight} size={14} />
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {/* How It Works: 3-Step Stitch Rail Timeline + Authentic YAML Output */}
        <section className="mt-16 sm:mt-20">
          <div className="max-w-2xl">
            <p className="stitch-mono text-xs uppercase tracking-[0.14em] text-[#07060c]/75">
              WORKFLOW · FROM BROWSER TO HARDWARE
            </p>
            <h2 className="mt-2.5 text-3xl font-normal leading-[1.1] tracking-[-0.02em] text-[#07060c] sm:text-[2.5rem]">
              Set up a panel in three steps.
            </h2>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-5 lg:grid-cols-2">
            {/* Vertical Rail Timeline Card */}
            <div className="rounded-[24px] border border-[#07060c]/12 bg-[#f2f3f5] p-6 sm:p-8">
              <div className="relative space-y-7 pl-7">
                <div
                  aria-hidden="true"
                  className="absolute top-2 bottom-2 left-[5px] w-[1.5px] bg-[#07060c]/16"
                />

                {WORKFLOW_STEPS.map((item) => (
                  <div key={item.code} className="relative">
                    <span
                      aria-hidden="true"
                      className={`absolute top-1 -left-7 h-[11px] w-[11px] rounded-full border-[1.5px] ${
                        item.active
                          ? 'border-[#07060c] bg-[#07060c]'
                          : 'border-[#07060c]/40 bg-[#f2f3f5]'
                      }`}
                    />
                    <p className="stitch-mono text-[11px] uppercase tracking-[0.16em] text-[#07060c]/60">
                      {item.code}
                    </p>
                    <h3 className="mt-1 text-lg font-medium tracking-[-0.015em] text-[#07060c]">
                      {item.title}
                    </h3>
                    <p className="mt-1 text-sm leading-relaxed text-[#07060c]/62">
                      {item.detail}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            {/* Dark Terminal / ESPHome YAML Output Card */}
            <div className="flex flex-col justify-between rounded-[24px] border border-[#07060c]/12 bg-[#e5e7ea] p-4 sm:p-5">
              <div className="overflow-hidden rounded-[16px] border border-white/10 bg-[#0a0a0c] text-zinc-200">
                <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5">
                  <span className="stitch-mono text-[11px] text-zinc-400">
                    panel.yaml · ESPHome LVGL export
                  </span>
                  <span className="stitch-mono rounded-full border border-white/15 px-2 py-0.5 text-[10px] uppercase tracking-[0.1em] text-[#aef5ed]">
                    480×480
                  </span>
                </div>
                <pre className="stitch-mono overflow-x-auto p-4 text-[11.5px] leading-[1.6] text-zinc-200">
                  <code>{SAMPLE_YAML_PREVIEW}</code>
                </pre>
              </div>

              <p className="mt-3.5 px-1 text-xs leading-relaxed text-[#07060c]/65">
                Standard ESPHome configuration. No proprietary runtime, cloud relay, or
                dedicated screen-manager container required.
              </p>
            </div>
          </div>
        </section>

        {/* Controls That Feel Familiar */}
        <section className="mt-16 sm:mt-20">
          <div className="max-w-2xl">
            <p className="stitch-mono text-xs uppercase tracking-[0.14em] text-[#07060c]/75">
              LVGL COMPONENTS · TOUCH BEHAVIOR
            </p>
            <h2 className="mt-2.5 text-3xl font-normal leading-[1.1] tracking-[-0.02em] text-[#07060c] sm:text-[2.5rem]">
              Controls that feel familiar from across the room.
            </h2>
            <p className="mt-3 text-base leading-[1.5] text-[#07060c]/65">
              Each Home Assistant domain gets touch targets suited to how people in the
              house actually use it—with clear active, pressed, and offline states in both
              Dark and Light themes.
            </p>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {TILE_CAPABILITIES.map((tile) => (
              <article
                key={tile.title}
                className="flex flex-col justify-between rounded-[24px] border border-[#07060c]/12 bg-[#e5e7ea] p-5"
              >
                <div>
                  <p className="stitch-mono text-[11px] uppercase tracking-[0.14em] text-[#07060c]/60">
                    {tile.eyebrow}
                  </p>
                  <h3 className="mt-2 text-xl font-normal tracking-[-0.015em] text-[#07060c]">
                    {tile.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#07060c]/65">
                    {tile.detail}
                  </p>
                </div>

                <div className="mt-4 pt-2">
                  <span className="stitch-mono inline-block rounded-full bg-[#f2f3f5] px-3 py-1 text-[11px] text-[#07060c]/75">
                    {tile.domains}
                  </span>
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* Supported Screens & All-Local Architecture Split */}
        <section className="mt-16 grid grid-cols-1 gap-5 sm:mt-20 lg:grid-cols-2">
          {/* Board Preset Registry */}
          <div className="rounded-[24px] border border-[#07060c]/12 bg-[#e5e7ea] p-6 sm:p-7">
            <p className="stitch-mono text-xs uppercase tracking-[0.14em] text-[#07060c]/75">
              BOARD REGISTRY
            </p>
            <h3 className="mt-2 text-2xl font-normal leading-[1.15] tracking-[-0.02em] text-[#07060c]">
              Screens built on exact hardware presets.
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-[#07060c]/65">
              Display drivers, touch controllers, and pixel geometry derive from the active
              board preset. Select a ready board to start configuring it right away.
            </p>

            <div className="mt-5 space-y-2.5">
              {BOARD_PRESETS.map((board) => (
                <button
                  key={board.id}
                  type="button"
                  disabled={!board.available}
                  onClick={() => openNewProjectModal(board.id)}
                  className={`flex w-full items-center justify-between gap-3 rounded-[18px] border p-3.5 text-left transition ${
                    board.available
                      ? 'border-[#07060c]/12 bg-[#f2f3f5] hover:border-[#07060c]/35 hover:bg-white'
                      : 'cursor-not-allowed border-[#07060c]/10 bg-[#f2f3f5]/55 opacity-65'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-11 w-12 shrink-0 items-center justify-center rounded-xl border border-[#07060c]/12 bg-[#e5e7ea] p-1.5">
                      <div
                        style={{ aspectRatio: `${board.width} / ${board.height}` }}
                        className={`flex max-h-full max-w-full items-center justify-center rounded-[3px] border ${
                          board.available
                            ? 'border-[#07060c] bg-[#07060c] text-[#f2f3f5]'
                            : 'border-[#07060c]/25 bg-[#f2f3f5] text-[#07060c]/50'
                        }`}
                      >
                        <MdiIcon path={mdiChip} size={12} />
                      </div>
                    </div>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-medium text-[#07060c]">
                          {board.name}
                        </span>
                        <span className="stitch-mono text-[11px] text-[#07060c]/65">
                          {board.width}×{board.height} · {board.diagonal}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-xs text-[#07060c]/60">
                        {board.model} · {board.displayType}
                      </p>
                    </div>
                  </div>

                  {board.available ? (
                    <span className="stitch-outline-tag shrink-0 px-2.5 py-0.5 text-[10px] text-[#07060c]">
                      READY · {board.defaultGrid.cols}×{board.defaultGrid.rows}
                    </span>
                  ) : (
                    <span className="stitch-mono shrink-0 rounded-full border border-[#07060c]/15 px-2.5 py-0.5 text-[10px] uppercase tracking-[0.1em] text-[#07060c]/60">
                      PLANNED
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>

          {/* All-Local Architecture Card */}
          <div className="flex flex-col justify-between rounded-[24px] border border-[#07060c]/12 bg-[#f2f3f5] p-6 sm:p-7">
            <div>
              <p className="stitch-mono text-xs uppercase tracking-[0.14em] text-[#07060c]/75">
                LOCAL-FIRST ARCHITECTURE
              </p>
              <h3 className="mt-2 text-2xl font-normal leading-[1.15] tracking-[-0.02em] text-[#07060c]">
                Your home. Your browser. All local.
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#07060c]/65">
                The editor runs completely inside your browser tab. Once flashed, the ESP32
                screen connects straight to Home Assistant over your home network—even with
                your laptop turned off.
              </p>

              {/* Simple 3-Node Local Flow */}
              <div className="mt-5 rounded-[18px] border border-[#07060c]/10 bg-[#e5e7ea] p-4">
                <div className="flex flex-col items-stretch justify-between gap-2 text-center sm:flex-row sm:items-center">
                  <div className="flex-1 rounded-xl bg-[#f2f3f5] px-3 py-2.5">
                    <div className="stitch-mono text-[11px] font-medium text-[#07060c]">
                      Browser Editor
                    </div>
                    <div className="mt-0.5 text-[10px] text-[#07060c]/55">
                      REST discovery
                    </div>
                  </div>

                  <span
                    className="stitch-mono self-center text-xs text-[#07060c]/45 sm:hidden"
                    aria-hidden="true"
                  >
                    ↕
                  </span>
                  <span
                    className="stitch-mono hidden text-xs text-[#07060c]/45 sm:inline"
                    aria-hidden="true"
                  >
                    ↔
                  </span>

                  <div className="flex-1 rounded-xl bg-[#f2f3f5] px-3 py-2.5">
                    <div className="stitch-mono text-[11px] font-medium text-[#07060c]">
                      Home Assistant
                    </div>
                    <div className="mt-0.5 text-[10px] text-[#07060c]/55">
                      Native ESPHome API
                    </div>
                  </div>

                  <span
                    className="stitch-mono self-center text-xs text-[#07060c]/45 sm:hidden"
                    aria-hidden="true"
                  >
                    ↕
                  </span>
                  <span
                    className="stitch-mono hidden text-xs text-[#07060c]/45 sm:inline"
                    aria-hidden="true"
                  >
                    ↔
                  </span>

                  <div className="flex-1 rounded-xl bg-[#f2f3f5] px-3 py-2.5">
                    <div className="stitch-mono text-[11px] font-medium text-[#07060c]">
                      ESP32 Screen
                    </div>
                    <div className="mt-0.5 text-[10px] text-[#07060c]/55">
                      Direct LAN control
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-5 flex items-start gap-2.5 border-t border-[#07060c]/10 pt-4 text-xs leading-relaxed text-[#07060c]/65">
              <MdiIcon
                path={mdiLanConnect}
                size={16}
                className="mt-0.5 shrink-0 text-[#4f44e1]"
              />
              <p>
                <strong className="font-medium text-[#07060c]">
                  No server, no account, no subscription.
                </strong>{' '}
                Your <code className="stitch-mono">HA_URL</code> and{' '}
                <code className="stitch-mono">HA_TOKEN</code> stay in dedicated browser{' '}
                <code className="stitch-mono">localStorage</code> keys and are never written
                to exported JSON files or <code className="stitch-mono">panel.yaml</code>.
              </p>
            </div>
          </div>
        </section>
      </main>

      {/* Architectural Footer with Subtle Pastel Wash */}
      <footer className="stitch-footer-aurora mt-16 pb-10">
        <div className="mx-auto max-w-[1200px] px-4 pt-6 sm:px-6 lg:px-8">
          <div className="flex flex-col items-start justify-between gap-4 border-t border-[#07060c]/12 pt-6 sm:flex-row sm:items-center">
            <div>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className="text-sm font-medium tracking-[-0.02em] text-[#07060c]">
                  ESPHome Canvas
                </span>
                <span className="stitch-mono text-[11px] text-[#07060c]/55">
                  · Built for ESPHome + LVGL &amp; Home Assistant
                </span>
              </div>
              <p className="stitch-mono mt-1 text-[11px] text-[#07060c]/55">
                Browser-only panel designer. Keep Wi-Fi and API keys in your local secrets.yaml.
              </p>
            </div>

            <div className="stitch-mono flex flex-wrap items-center gap-4 text-xs text-[#07060c]/75">
              <button
                type="button"
                onClick={() => openNewProjectModal()}
                className="transition hover:text-[#07060c] hover:underline"
              >
                New project
              </button>
              <button
                type="button"
                onClick={() => handleOpenShowcase('dark')}
                className="transition hover:text-[#07060c] hover:underline"
              >
                Open sample room
              </button>
              <button
                type="button"
                onClick={handleImportClick}
                className="transition hover:text-[#07060c] hover:underline"
              >
                Import JSON
              </button>
            </div>
          </div>
        </div>
      </footer>

      <NewProjectModal
        isOpen={isNewModalOpen}
        haCatalog={haCatalog}
        initialBoardId={modalBoardId}
        onClose={() => setIsNewModalOpen(false)}
        onCreate={handleCreateProject}
      />

      <HaConnectionModal
        isOpen={isHaModalOpen}
        haCatalog={haCatalog}
        appearance="light"
        onClose={() => setIsHaModalOpen(false)}
      />
    </div>
  );
}
