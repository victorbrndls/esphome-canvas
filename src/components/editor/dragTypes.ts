export const DRAG_MIME_TYPE = 'application/x-esphome-canvas-drag';

export type CanvasDragItem =
  | {
      kind: 'catalog-control';
      controlType: 'theme_toggle';
    }
  | {
      kind: 'catalog-entity';
      entityId: string;
    }
  | {
      kind: 'canvas-tile';
      tileId: string;
      grabOffsetCol: number;
      grabOffsetRow: number;
    };
