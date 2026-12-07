import { DragEvent, useMemo, useState } from 'react';
import {
  mdiClose,
  mdiLinkVariant,
  mdiMagnify,
  mdiPlus,
} from '@mdi/js';
import { resolveMdiPath } from '../../data/mdiIcons';
import {
  DOMAIN_DISPLAY_LABELS,
  HA_ENTITY_DOMAINS,
  HaCatalogEntity,
  HaEntityDomain,
  MOCK_HA_ENTITIES,
  PANEL_CONTROLS,
  PanelControlDefinition,
} from '../../data/mockEntities';
import { resolveEntityTileBlueprint } from '../../utils/tileCatalog';
import { MdiIcon } from '../MdiIcon';
import { CanvasDragItem, DRAG_MIME_TYPE } from './dragTypes';

interface CatalogSidebarProps {
  onStartDrag: (item: CanvasDragItem) => void;
  onEndDrag: () => void;
  onQuickAddControl: (control: PanelControlDefinition) => void;
  onQuickAddEntity: (entity: HaCatalogEntity) => void;
}

type DomainFilter = 'all' | HaEntityDomain;

function formatEntityStatePreview(entity: HaCatalogEntity): string {
  if (entity.domain === 'light' && typeof entity.attributes.brightnessPercent === 'number') {
    return `${entity.state} · ${entity.attributes.brightnessPercent}%`;
  }
  if (entity.domain === 'cover') {
    return entity.attributes.supportsPosition && typeof entity.attributes.currentPosition === 'number'
      ? `${entity.state} · ${entity.attributes.currentPosition}%`
      : entity.state;
  }
  if (entity.domain === 'sensor' && entity.attributes.unitOfMeasurement) {
    return `${entity.state} ${entity.attributes.unitOfMeasurement}`;
  }
  return entity.state;
}

export function CatalogSidebar({
  onStartDrag,
  onEndDrag,
  onQuickAddControl,
  onQuickAddEntity,
}: CatalogSidebarProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDomain, setSelectedDomain] = useState<DomainFilter>('all');

  const domainCounts = useMemo(() => {
    const counts = new Map<HaEntityDomain, number>();
    for (const domain of HA_ENTITY_DOMAINS) {
      counts.set(domain, 0);
    }
    for (const entity of MOCK_HA_ENTITIES) {
      counts.set(entity.domain, (counts.get(entity.domain) ?? 0) + 1);
    }
    return counts;
  }, []);

  const filteredEntities = useMemo(() => {
    const needle = searchQuery.trim().toLowerCase();
    return MOCK_HA_ENTITIES.filter((entity) => {
      if (selectedDomain !== 'all' && entity.domain !== selectedDomain) {
        return false;
      }
      if (!needle) {
        return true;
      }
      return (
        entity.friendlyName.toLowerCase().includes(needle) ||
        entity.entityId.toLowerCase().includes(needle)
      );
    });
  }, [searchQuery, selectedDomain]);

  const handleDragStart = (event: DragEvent, item: CanvasDragItem) => {
    event.dataTransfer.setData(DRAG_MIME_TYPE, JSON.stringify(item));
    event.dataTransfer.effectAllowed = 'copy';
    onStartDrag(item);
  };

  return (
    <aside className="flex w-80 shrink-0 flex-col border-r border-zinc-800/90 bg-zinc-950/90">
      {/* Panel Controls Section */}
      <div className="border-b border-zinc-800/80 p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Panel Controls
          </h2>
          <span className="rounded-md bg-zinc-900 px-1.5 py-0.5 text-[10px] font-medium text-zinc-400">
            Built-in
          </span>
        </div>

        <div className="mt-2.5 space-y-2">
          {PANEL_CONTROLS.map((control) => {
            const dragItem: CanvasDragItem = {
              kind: 'catalog-control',
              controlType: control.type,
            };
            return (
              <div
                key={control.type}
                draggable
                onDragStart={(event) => handleDragStart(event, dragItem)}
                onDragEnd={onEndDrag}
                className="group flex cursor-grab items-center justify-between gap-2.5 rounded-xl border border-zinc-800 bg-zinc-900/70 px-3 py-2.5 transition hover:border-amber-500/40 hover:bg-zinc-900 active:cursor-grabbing"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-400">
                    <MdiIcon path={resolveMdiPath(control.icon)} size={17} />
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold text-zinc-100">
                      Theme Toggle
                    </div>
                    <div className="truncate text-[11px] text-zinc-400">
                      {control.description}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onQuickAddControl(control)}
                  title="Add Theme Toggle to canvas"
                  aria-label="Add Theme Toggle to canvas"
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-zinc-700/80 bg-zinc-800/80 text-zinc-300 transition hover:border-amber-500/50 hover:bg-amber-500 hover:text-zinc-950"
                >
                  <MdiIcon path={mdiPlus} size={15} />
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Entities Section */}
      <div className="flex min-h-0 flex-1 flex-col p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Entities
          </h2>
          <span className="rounded-full border border-zinc-700/80 bg-zinc-900 px-2 py-0.5 text-[10px] font-medium text-zinc-300">
            Mock HA Catalog
          </span>
        </div>

        {/* TODO banner for live HA REST connection */}
        <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl border border-dashed border-zinc-800 bg-zinc-900/40 px-2.5 py-2 text-[11px] text-zinc-400">
          <div className="flex min-w-0 items-center gap-1.5">
            <MdiIcon path={mdiLinkVariant} size={14} className="shrink-0 text-zinc-500" />
            <span className="truncate">Live HA sync</span>
          </div>
          <span className="shrink-0 rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] font-medium text-zinc-400">
            TODO
          </span>
        </div>

        {/* Search */}
        <div className="relative mt-3">
          <MdiIcon
            path={mdiMagnify}
            size={16}
            className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-zinc-500"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="Search name or entity_id..."
            aria-label="Search entities"
            className="w-full rounded-xl border border-zinc-800 bg-zinc-900/90 py-2 pr-8 pl-9 text-xs text-zinc-100 placeholder-zinc-500 outline-none transition focus:border-amber-500/70 focus:ring-2 focus:ring-amber-500/15"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear entity search"
              className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200"
            >
              <MdiIcon path={mdiClose} size={14} />
            </button>
          )}
        </div>

        {/* Domain Filter Pills */}
        <div className="mt-2.5 flex flex-wrap gap-1.5" role="group" aria-label="Filter by domain">
          <button
            type="button"
            onClick={() => setSelectedDomain('all')}
            className={`rounded-lg px-2 py-1 text-[11px] font-medium transition ${
              selectedDomain === 'all'
                ? 'bg-amber-500 text-zinc-950'
                : 'bg-zinc-900 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200'
            }`}
          >
            All ({MOCK_HA_ENTITIES.length})
          </button>
          {HA_ENTITY_DOMAINS.map((domain) => {
            const isSelected = selectedDomain === domain;
            const count = domainCounts.get(domain) ?? 0;
            return (
              <button
                key={domain}
                type="button"
                onClick={() => setSelectedDomain(domain)}
                className={`rounded-lg px-2 py-1 text-[11px] font-medium transition ${
                  isSelected
                    ? 'bg-amber-500 text-zinc-950'
                    : 'bg-zinc-900 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200'
                }`}
              >
                {DOMAIN_DISPLAY_LABELS[domain]} ({count})
              </button>
            );
          })}
        </div>

        {/* Entity List */}
        <div className="mt-3 min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
          {filteredEntities.length === 0 ? (
            <div className="rounded-xl border border-dashed border-zinc-800 bg-zinc-900/30 px-4 py-8 text-center">
              <p className="text-xs font-medium text-zinc-300">No matching entities</p>
              <p className="mt-1 text-[11px] text-zinc-500">
                Try another keyword or clear the domain filter.
              </p>
            </div>
          ) : (
            filteredEntities.map((entity) => {
              const blueprint = resolveEntityTileBlueprint(entity);
              const dragItem: CanvasDragItem = {
                kind: 'catalog-entity',
                entityId: entity.entityId,
              };

              return (
                <div
                  key={entity.entityId}
                  draggable
                  onDragStart={(event) => handleDragStart(event, dragItem)}
                  onDragEnd={onEndDrag}
                  className="group flex cursor-grab items-center justify-between gap-2 rounded-xl border border-zinc-800/90 bg-zinc-900/60 px-3 py-2.5 transition hover:border-zinc-700 hover:bg-zinc-900 active:cursor-grabbing"
                >
                  <div className="flex min-w-0 items-start gap-2.5">
                    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-300 group-hover:text-amber-400">
                      <MdiIcon path={resolveMdiPath(entity.icon)} size={17} />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-xs font-medium text-zinc-100">
                          {entity.friendlyName}
                        </span>
                        <span className="shrink-0 rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] font-medium text-zinc-300">
                          {blueprint.badgeLabel}
                        </span>
                      </div>
                      <div className="mt-0.5 truncate font-mono text-[10px] text-zinc-500">
                        {entity.entityId}
                      </div>
                      <div className="mt-1 text-[10px] text-zinc-400">
                        State: <span className="text-zinc-300">{formatEntityStatePreview(entity)}</span>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onQuickAddEntity(entity)}
                    title={`Add ${entity.friendlyName} to canvas`}
                    aria-label={`Add ${entity.friendlyName} to canvas`}
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-400 transition hover:border-amber-500/50 hover:bg-amber-500 hover:text-zinc-950"
                  >
                    <MdiIcon path={mdiPlus} size={15} />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </aside>
  );
}
