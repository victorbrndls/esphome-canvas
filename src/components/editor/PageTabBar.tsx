import { useState } from 'react';
import {
  mdiChevronLeft,
  mdiChevronRight,
  mdiClose,
  mdiContentCopy,
  mdiPencilOutline,
  mdiPlus,
} from '@mdi/js';
import { MAX_PANEL_PAGES, PanelPage } from '../../types/project';
import { MdiIcon } from '../MdiIcon';

interface PageTabBarProps {
  pages: PanelPage[];
  activePageId: string;
  onSelectPage: (pageId: string) => void;
  onAddPage: () => void;
  onRenamePage: (pageId: string, nextName: string) => void;
  onReorderPage: (pageId: string, direction: -1 | 1) => void;
  onDuplicatePage: (pageId: string) => void;
  onDeletePage: (pageId: string) => void;
}

export function PageTabBar({
  pages,
  activePageId,
  onSelectPage,
  onAddPage,
  onRenamePage,
  onReorderPage,
  onDuplicatePage,
  onDeletePage,
}: PageTabBarProps) {
  const [editingPageId, setEditingPageId] = useState<string | null>(null);
  const [nameDraft, setNameDraft] = useState('');

  const activeIndex = Math.max(
    0,
    pages.findIndex((page) => page.id === activePageId)
  );
  const activePage = pages[activeIndex] ?? pages[0];
  const canAddMore = pages.length < MAX_PANEL_PAGES;
  const canDelete = pages.length > 1;

  const beginRename = (page: PanelPage) => {
    setEditingPageId(page.id);
    setNameDraft(page.name);
  };

  const commitRename = () => {
    if (!editingPageId) {
      return;
    }
    const trimmed = nameDraft.trim();
    if (trimmed) {
      onRenamePage(editingPageId, trimmed);
    }
    setEditingPageId(null);
    setNameDraft('');
  };

  const cancelRename = () => {
    setEditingPageId(null);
    setNameDraft('');
  };

  return (
    <div
      role="region"
      aria-label="Panel pages"
      onClick={(event) => event.stopPropagation()}
      className="mb-2.5 flex w-full max-w-[520px] flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/[0.1] bg-[#14171f]/95 px-2.5 py-1.5"
    >
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1" role="tablist" aria-label="Page tabs">
        {pages.map((page) => {
          const isActive = page.id === activePage?.id;
          const isEditing = editingPageId === page.id;

          if (isEditing) {
            return (
              <input
                key={page.id}
                type="text"
                autoFocus
                aria-label={`Rename page ${page.name}`}
                value={nameDraft}
                onChange={(event) => setNameDraft(event.target.value)}
                onBlur={commitRename}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    commitRename();
                  } else if (event.key === 'Escape') {
                    event.preventDefault();
                    cancelRename();
                  }
                }}
                className="w-28 rounded-full border border-[#7c74ff] bg-[#0b0c10] px-2.5 py-1 text-xs font-medium text-[#f2f3f5] outline-none"
              />
            );
          }

          return (
            <button
              key={page.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onSelectPage(page.id)}
              onDoubleClick={() => beginRename(page)}
              title="Click to switch · Double-click to rename"
              className={`inline-flex max-w-[140px] items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition ${
                isActive
                  ? 'bg-[#f2f3f5] text-[#07060c]'
                  : 'border border-white/[0.08] bg-[#191c24] text-[#f2f3f5]/72 hover:border-white/20 hover:text-[#f2f3f5]'
              }`}
            >
              <span className="truncate">{page.name}</span>
              <span
                className={`stitch-mono rounded-full px-1.5 py-0 text-[10px] ${
                  isActive ? 'bg-[#07060c]/12 text-[#07060c]/80' : 'bg-white/[0.06] text-[#f2f3f5]/55'
                }`}
              >
                {page.tiles.length}
              </span>
            </button>
          );
        })}

        <button
          type="button"
          disabled={!canAddMore}
          onClick={onAddPage}
          title={canAddMore ? 'Add page' : `Maximum ${MAX_PANEL_PAGES} pages`}
          aria-label="Add page"
          className="inline-flex items-center gap-1 rounded-full border border-dashed border-white/[0.16] bg-[#0b0c10]/60 px-2.5 py-1 text-[11px] font-medium text-[#f2f3f5]/75 transition hover:border-white/30 hover:text-[#f2f3f5] disabled:cursor-not-allowed disabled:opacity-40"
        >
          <MdiIcon path={mdiPlus} size={13} />
          Page
        </button>
      </div>

      {activePage && (
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            disabled={activeIndex === 0}
            onClick={() => onReorderPage(activePage.id, -1)}
            title="Move page left"
            aria-label="Move page left"
            className="flex h-6 w-6 items-center justify-center rounded-full border border-white/[0.1] bg-[#191c24] text-[#f2f3f5]/72 transition hover:border-white/25 hover:text-[#f2f3f5] disabled:cursor-not-allowed disabled:opacity-35"
          >
            <MdiIcon path={mdiChevronLeft} size={14} />
          </button>
          <button
            type="button"
            disabled={activeIndex >= pages.length - 1}
            onClick={() => onReorderPage(activePage.id, 1)}
            title="Move page right"
            aria-label="Move page right"
            className="flex h-6 w-6 items-center justify-center rounded-full border border-white/[0.1] bg-[#191c24] text-[#f2f3f5]/72 transition hover:border-white/25 hover:text-[#f2f3f5] disabled:cursor-not-allowed disabled:opacity-35"
          >
            <MdiIcon path={mdiChevronRight} size={14} />
          </button>
          <button
            type="button"
            onClick={() => beginRename(activePage)}
            title="Rename page"
            aria-label="Rename page"
            className="flex h-6 w-6 items-center justify-center rounded-full border border-white/[0.1] bg-[#191c24] text-[#f2f3f5]/72 transition hover:border-white/25 hover:text-[#f2f3f5]"
          >
            <MdiIcon path={mdiPencilOutline} size={12} />
          </button>
          <button
            type="button"
            disabled={!canAddMore}
            onClick={() => onDuplicatePage(activePage.id)}
            title={canAddMore ? 'Duplicate page' : `Maximum ${MAX_PANEL_PAGES} pages`}
            aria-label="Duplicate page"
            className="flex h-6 w-6 items-center justify-center rounded-full border border-white/[0.1] bg-[#191c24] text-[#f2f3f5]/72 transition hover:border-white/25 hover:text-[#f2f3f5] disabled:cursor-not-allowed disabled:opacity-35"
          >
            <MdiIcon path={mdiContentCopy} size={12} />
          </button>
          <button
            type="button"
            disabled={!canDelete}
            onClick={() => onDeletePage(activePage.id)}
            title={canDelete ? 'Delete page' : 'At least one page required'}
            aria-label="Delete page"
            className="flex h-6 w-6 items-center justify-center rounded-full border border-white/[0.1] bg-[#191c24] text-[#f2f3f5]/72 transition hover:border-rose-400/40 hover:bg-rose-500/15 hover:text-rose-200 disabled:cursor-not-allowed disabled:opacity-35"
          >
            <MdiIcon path={mdiClose} size={13} />
          </button>
        </div>
      )}
    </div>
  );
}
