import { HaCatalogEntity } from '../data/mockEntities';
import { TileInstance, TileOptions, TileType, generateId } from '../types/project';
import { GridSize, canPlaceTile, findFirstAvailableSlot } from './gridLayout';

export interface ResolvedTileBlueprint {
  type: TileType;
  label: string;
  icon: string;
  entityId?: string;
  preferredSpan: { colSpan: 1 | 2; rowSpan: 1 | 2 };
  badgeLabel: string;
  options?: TileOptions;
}

export function isDimmableLight(entity: HaCatalogEntity): boolean {
  if (entity.domain !== 'light') {
    return false;
  }
  if (typeof entity.attributes.brightnessPercent === 'number') {
    return true;
  }
  const modes = entity.attributes.supportedColorModes ?? [];
  return modes.some((mode) => mode !== 'onoff' && mode !== 'unknown');
}

export function resolveEntityTileBlueprint(entity: HaCatalogEntity): ResolvedTileBlueprint {
  switch (entity.domain) {
    case 'light': {
      if (isDimmableLight(entity)) {
        return {
          type: 'dimmer',
          label: entity.friendlyName,
          icon: entity.icon || 'mdi:brightness-6',
          entityId: entity.entityId,
          preferredSpan: { colSpan: 2, rowSpan: 1 },
          badgeLabel: 'Dimmer',
        };
      }
      return {
        type: 'toggle',
        label: entity.friendlyName,
        icon: entity.icon || 'mdi:lightbulb',
        entityId: entity.entityId,
        preferredSpan: { colSpan: 1, rowSpan: 1 },
        badgeLabel: 'Toggle',
      };
    }
    case 'switch':
    case 'input_boolean':
      return {
        type: 'toggle',
        label: entity.friendlyName,
        icon: entity.icon || 'mdi:toggle-switch-outline',
        entityId: entity.entityId,
        preferredSpan: { colSpan: 1, rowSpan: 1 },
        badgeLabel: 'Toggle',
      };
    case 'cover': {
      const supportsPosition = Boolean(entity.attributes.supportsPosition);
      return {
        type: 'cover',
        label: entity.friendlyName,
        icon: entity.icon || 'mdi:blinds',
        entityId: entity.entityId,
        preferredSpan: { colSpan: 2, rowSpan: 1 },
        badgeLabel: supportsPosition ? 'Blind (Pos)' : 'Blind',
        options: { supportsPosition },
      };
    }
    case 'sensor': {
      const sensorOptions: TileOptions = {};
      if (entity.attributes.unitOfMeasurement) {
        sensorOptions.unit = entity.attributes.unitOfMeasurement;
      }
      if (entity.attributes.deviceClass) {
        sensorOptions.deviceClass = entity.attributes.deviceClass;
      }
      return {
        type: 'sensor',
        label: entity.friendlyName,
        icon: entity.icon || 'mdi:thermometer',
        entityId: entity.entityId,
        preferredSpan: { colSpan: 1, rowSpan: 1 },
        badgeLabel: 'Sensor',
        options: Object.keys(sensorOptions).length > 0 ? sensorOptions : undefined,
      };
    }
    case 'binary_sensor':
      return {
        type: 'sensor',
        label: entity.friendlyName,
        icon: entity.icon || 'mdi:bell-outline',
        entityId: entity.entityId,
        preferredSpan: { colSpan: 1, rowSpan: 1 },
        badgeLabel: 'Binary',
        options: entity.attributes.deviceClass
          ? { deviceClass: entity.attributes.deviceClass }
          : undefined,
      };
    case 'button':
      return {
        type: 'action',
        label: entity.friendlyName,
        icon: entity.icon || 'mdi:gesture-tap-button',
        entityId: entity.entityId,
        preferredSpan: { colSpan: 1, rowSpan: 1 },
        badgeLabel: 'Button',
      };
    case 'automation':
      return {
        type: 'toggle',
        label: entity.friendlyName,
        icon: entity.icon || 'mdi:robot-outline',
        entityId: entity.entityId,
        preferredSpan: { colSpan: 1, rowSpan: 1 },
        badgeLabel: 'Automation',
      };
    case 'scene':
    case 'script':
      return {
        type: 'action',
        label: entity.friendlyName,
        icon:
          entity.icon ||
          (entity.domain === 'scene' ? 'mdi:palette-outline' : 'mdi:script-text-outline'),
        entityId: entity.entityId,
        preferredSpan: { colSpan: 1, rowSpan: 1 },
        badgeLabel: 'Action',
      };
  }
}

function buildTileInstance(
  blueprint: ResolvedTileBlueprint,
  col: number,
  row: number,
  colSpan: 1 | 2,
  rowSpan: 1 | 2
): TileInstance {
  const tile: TileInstance = {
    id: generateId('tile'),
    type: blueprint.type,
    label: blueprint.label,
    icon: blueprint.icon,
    col,
    row,
    colSpan,
    rowSpan,
  };

  if (blueprint.entityId) {
    tile.entityId = blueprint.entityId;
  }
  if (blueprint.options) {
    tile.options = { ...blueprint.options };
  }

  return tile;
}

/**
 * Resolves the span a catalog item will occupy if dropped onto `targetCell`
 * (automatically falling back from 2x1 to 1x1 when dropped into a 1-cell-wide opening).
 */
export function resolveCatalogDropSpan(
  blueprint: ResolvedTileBlueprint,
  targetCell: { col: number; row: number },
  existingTiles: TileInstance[],
  grid: GridSize
): { colSpan: 1 | 2; rowSpan: 1 | 2 } | null {
  const preferred = {
    col: targetCell.col,
    row: targetCell.row,
    colSpan: blueprint.preferredSpan.colSpan,
    rowSpan: blueprint.preferredSpan.rowSpan,
  };
  if (canPlaceTile(existingTiles, preferred, grid)) {
    return blueprint.preferredSpan;
  }

  if (blueprint.preferredSpan.colSpan !== 1 || blueprint.preferredSpan.rowSpan !== 1) {
    const compact = {
      col: targetCell.col,
      row: targetCell.row,
      colSpan: 1 as const,
      rowSpan: 1 as const,
    };
    if (canPlaceTile(existingTiles, compact, grid)) {
      return { colSpan: 1, rowSpan: 1 };
    }
  }

  return null;
}

export function materializeTileAtCell(
  blueprint: ResolvedTileBlueprint,
  targetCell: { col: number; row: number },
  existingTiles: TileInstance[],
  grid: GridSize
): TileInstance | null {
  const span = resolveCatalogDropSpan(blueprint, targetCell, existingTiles, grid);
  if (!span) {
    return null;
  }
  return buildTileInstance(blueprint, targetCell.col, targetCell.row, span.colSpan, span.rowSpan);
}

export function materializeTileAutoSlot(
  blueprint: ResolvedTileBlueprint,
  existingTiles: TileInstance[],
  grid: GridSize
): TileInstance | null {
  const preferredSlot = findFirstAvailableSlot(existingTiles, blueprint.preferredSpan, grid);
  if (preferredSlot) {
    return buildTileInstance(
      blueprint,
      preferredSlot.col,
      preferredSlot.row,
      blueprint.preferredSpan.colSpan,
      blueprint.preferredSpan.rowSpan
    );
  }

  if (blueprint.preferredSpan.colSpan !== 1 || blueprint.preferredSpan.rowSpan !== 1) {
    const compactSpan = { colSpan: 1 as const, rowSpan: 1 as const };
    const compactSlot = findFirstAvailableSlot(existingTiles, compactSpan, grid);
    if (compactSlot) {
      return buildTileInstance(
        blueprint,
        compactSlot.col,
        compactSlot.row,
        compactSpan.colSpan,
        compactSpan.rowSpan
      );
    }
  }

  return null;
}
