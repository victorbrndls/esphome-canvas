import { HaCatalogEntity } from '../data/mockEntities';
import { PanelPage, TileInstance, TileOptions, TileType, generateId } from '../types/project';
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

const RGB_COLOR_MODES = new Set(['hs', 'rgb', 'rgbw', 'rgbww', 'xy']);
const ALERT_BINARY_CLASSES = new Set([
  'door',
  'window',
  'garage_door',
  'opening',
  'motion',
  'occupancy',
  'presence',
  'smoke',
  'gas',
  'moisture',
  'tamper',
  'safety',
  'problem',
  'lock',
]);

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

export function lightSupportsColorTemp(
  entity?: HaCatalogEntity,
  tile?: Pick<TileInstance, 'options'>
): boolean {
  if (typeof tile?.options?.supportsColorTemp === 'boolean') {
    return tile.options.supportsColorTemp;
  }
  const modes = entity?.attributes.supportedColorModes ?? [];
  return modes.includes('color_temp');
}

export function lightSupportsRgb(
  entity?: HaCatalogEntity,
  tile?: Pick<TileInstance, 'options'>
): boolean {
  if (typeof tile?.options?.supportsRgb === 'boolean') {
    return tile.options.supportsRgb;
  }
  const modes = entity?.attributes.supportedColorModes ?? [];
  return modes.some((mode) => RGB_COLOR_MODES.has(mode));
}

export function isGarageOrGateCover(
  entity?: HaCatalogEntity,
  tile?: Pick<TileInstance, 'entityId' | 'label' | 'options'>
): boolean {
  const dc = (tile?.options?.deviceClass ?? entity?.attributes.deviceClass ?? '').toLowerCase();
  if (dc === 'garage' || dc === 'door' || dc === 'gate') {
    return true;
  }
  const hint = `${tile?.entityId ?? entity?.entityId ?? ''} ${tile?.label ?? entity?.friendlyName ?? ''}`.toLowerCase();
  return /\b(garage|gate|portao|portão)\b/.test(hint);
}

export function isAlertBinarySensorClass(deviceClass?: string): boolean {
  return Boolean(deviceClass && ALERT_BINARY_CLASSES.has(deviceClass.trim().toLowerCase()));
}

export function createPageNavBlueprint(
  pages: PanelPage[],
  activePageId?: string
): ResolvedTileBlueprint {
  const currentIdx = pages.findIndex((p) => p.id === activePageId);
  const nextPage =
    pages.length > 1
      ? pages[(currentIdx >= 0 ? currentIdx + 1 : 1) % pages.length]
      : pages[0];

  return {
    type: 'page_nav',
    label: nextPage ? `Go to ${nextPage.name}` : 'Switch Page',
    icon: 'mdi:view-grid-outline',
    preferredSpan: { colSpan: 1, rowSpan: 1 },
    badgeLabel: 'Page',
    options: nextPage ? { targetPageId: nextPage.id } : { pageNavDirection: 'next' },
  };
}

export function resolveEntityTileBlueprint(entity: HaCatalogEntity): ResolvedTileBlueprint {
  switch (entity.domain) {
    case 'light': {
      if (isDimmableLight(entity)) {
        const lightOptions: TileOptions = {};
        if (lightSupportsColorTemp(entity)) {
          lightOptions.supportsColorTemp = true;
          if (typeof entity.attributes.minKelvin === 'number') {
            lightOptions.minKelvin = entity.attributes.minKelvin;
          }
          if (typeof entity.attributes.maxKelvin === 'number') {
            lightOptions.maxKelvin = entity.attributes.maxKelvin;
          }
        }
        if (lightSupportsRgb(entity)) {
          lightOptions.supportsRgb = true;
        }
        return {
          type: 'dimmer',
          label: entity.friendlyName,
          icon: entity.icon || 'mdi:brightness-6',
          entityId: entity.entityId,
          preferredSpan: { colSpan: 2, rowSpan: 1 },
          badgeLabel: lightOptions.supportsRgb
            ? 'RGB Light'
            : lightOptions.supportsColorTemp
              ? 'Tunable'
              : 'Dimmer',
          ...(Object.keys(lightOptions).length > 0 ? { options: lightOptions } : {}),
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
      const isSafetyCover = isGarageOrGateCover(entity);
      const coverOptions: TileOptions = { supportsPosition };
      if (entity.attributes.deviceClass) {
        coverOptions.deviceClass = entity.attributes.deviceClass;
      }
      if (isSafetyCover) {
        coverOptions.safetyMode = 'hold';
      }
      return {
        type: 'cover',
        label: entity.friendlyName,
        icon: entity.icon || 'mdi:blinds',
        entityId: entity.entityId,
        preferredSpan: { colSpan: 2, rowSpan: 1 },
        badgeLabel: isSafetyCover ? 'Garage' : supportsPosition ? 'Blind (Pos)' : 'Blind',
        options: coverOptions,
      };
    }
    case 'climate': {
      const climateOptions: TileOptions = {
        unit: entity.attributes.unitOfMeasurement || '°C',
        minTemp: entity.attributes.minTemp ?? 16,
        maxTemp: entity.attributes.maxTemp ?? 30,
        tempStep: entity.attributes.tempStep ?? 0.5,
      };
      if (entity.attributes.hvacModes && entity.attributes.hvacModes.length > 0) {
        climateOptions.hvacModes = entity.attributes.hvacModes;
      }
      return {
        type: 'climate',
        label: entity.friendlyName,
        icon: entity.icon || 'mdi:thermostat',
        entityId: entity.entityId,
        preferredSpan: { colSpan: 2, rowSpan: 2 },
        badgeLabel: 'Climate',
        options: climateOptions,
      };
    }
    case 'fan': {
      const fanOptions: TileOptions = {};
      if (typeof entity.attributes.supportsSpeed === 'boolean') {
        fanOptions.supportsSpeed = entity.attributes.supportsSpeed;
      }
      if (typeof entity.attributes.supportsOscillate === 'boolean') {
        fanOptions.supportsOscillate = entity.attributes.supportsOscillate;
      }
      if (entity.attributes.presetModes && entity.attributes.presetModes.length > 0) {
        fanOptions.presetModes = entity.attributes.presetModes;
      }
      return {
        type: 'fan',
        label: entity.friendlyName,
        icon: entity.icon || 'mdi:fan',
        entityId: entity.entityId,
        preferredSpan: { colSpan: 2, rowSpan: 1 },
        badgeLabel: 'Fan',
        ...(Object.keys(fanOptions).length > 0 ? { options: fanOptions } : {}),
      };
    }
    case 'lock':
      return {
        type: 'lock',
        label: entity.friendlyName,
        icon: entity.icon || 'mdi:lock',
        entityId: entity.entityId,
        preferredSpan: { colSpan: 1, rowSpan: 1 },
        badgeLabel: 'Lock',
        options: { safetyMode: 'hold' },
      };
    case 'media_player':
      return {
        type: 'media',
        label: entity.friendlyName,
        icon: entity.icon || 'mdi:speaker',
        entityId: entity.entityId,
        preferredSpan: { colSpan: 2, rowSpan: 1 },
        badgeLabel: 'Media',
      };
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
    case 'binary_sensor': {
      const binaryOptions: TileOptions = {};
      if (entity.attributes.deviceClass) {
        binaryOptions.deviceClass = entity.attributes.deviceClass;
        if (isAlertBinarySensorClass(entity.attributes.deviceClass)) {
          binaryOptions.highlightActiveAlert = true;
        }
      }
      return {
        type: 'sensor',
        label: entity.friendlyName,
        icon: entity.icon || 'mdi:bell-outline',
        entityId: entity.entityId,
        preferredSpan: { colSpan: 1, rowSpan: 1 },
        badgeLabel: 'Binary',
        options: Object.keys(binaryOptions).length > 0 ? binaryOptions : undefined,
      };
    }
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
  const candidates: Array<{ colSpan: 1 | 2; rowSpan: 1 | 2 }> = [blueprint.preferredSpan];
  if (blueprint.preferredSpan.colSpan === 2 && blueprint.preferredSpan.rowSpan === 2) {
    candidates.push({ colSpan: 2, rowSpan: 1 });
  }
  if (blueprint.preferredSpan.colSpan !== 1 || blueprint.preferredSpan.rowSpan !== 1) {
    candidates.push({ colSpan: 1, rowSpan: 1 });
  }

  for (const span of candidates) {
    if (
      canPlaceTile(
        existingTiles,
        {
          col: targetCell.col,
          row: targetCell.row,
          colSpan: span.colSpan,
          rowSpan: span.rowSpan,
        },
        grid
      )
    ) {
      return span;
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
  const candidates: Array<{ colSpan: 1 | 2; rowSpan: 1 | 2 }> = [blueprint.preferredSpan];
  if (blueprint.preferredSpan.colSpan === 2 && blueprint.preferredSpan.rowSpan === 2) {
    candidates.push({ colSpan: 2, rowSpan: 1 });
  }
  if (blueprint.preferredSpan.colSpan !== 1 || blueprint.preferredSpan.rowSpan !== 1) {
    candidates.push({ colSpan: 1, rowSpan: 1 });
  }

  for (const span of candidates) {
    const slot = findFirstAvailableSlot(existingTiles, span, grid);
    if (slot) {
      return buildTileInstance(blueprint, slot.col, slot.row, span.colSpan, span.rowSpan);
    }
  }

  return null;
}
