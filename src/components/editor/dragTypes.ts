export const DRAG_MIME_TYPE = 'application/x-esphome-canvas-drag';

export type CatalogWidgetType = 'page_nav';

export type CanvasDragItem =
  | {
      kind: 'catalog-entity';
      entityId: string;
    }
  | {
      kind: 'catalog-widget';
      widgetType: CatalogWidgetType;
    }
  | {
      kind: 'canvas-tile';
      tileId: string;
      grabOffsetCol: number;
      grabOffsetRow: number;
    };

export function isCanvasDragItem(value: unknown): value is CanvasDragItem {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const candidate = value as Record<string, unknown>;
  switch (candidate.kind) {
    case 'catalog-entity':
      return typeof candidate.entityId === 'string' && candidate.entityId.length > 0;
    case 'catalog-widget':
      return candidate.widgetType === 'page_nav';
    case 'canvas-tile':
      return (
        typeof candidate.tileId === 'string' &&
        candidate.tileId.length > 0 &&
        typeof candidate.grabOffsetCol === 'number' &&
        Number.isFinite(candidate.grabOffsetCol) &&
        typeof candidate.grabOffsetRow === 'number' &&
        Number.isFinite(candidate.grabOffsetRow)
      );
    default:
      return false;
  }
}
