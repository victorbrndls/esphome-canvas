import { HA_ENTITY_DOMAINS, HaCatalogEntity } from '../data/mockEntities';

export const HA_SNAPSHOT_STORAGE_KEY = 'esphome-canvas:ha-snapshot:v1';

export interface StoredHaSnapshot {
  version: 1;
  importedAt: string;
  totalRawStates: number;
  entities: HaCatalogEntity[];
}

const VALID_DOMAIN_SET = new Set<string>(HA_ENTITY_DOMAINS);

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isValidStoredEntity(value: unknown): value is HaCatalogEntity {
  if (!isPlainRecord(value)) {
    return false;
  }

  return (
    typeof value.entityId === 'string' &&
    value.entityId.length > 0 &&
    typeof value.domain === 'string' &&
    VALID_DOMAIN_SET.has(value.domain) &&
    typeof value.friendlyName === 'string' &&
    typeof value.icon === 'string' &&
    typeof value.state === 'string' &&
    (value.areaId === undefined || typeof value.areaId === 'string') &&
    (value.areaName === undefined || typeof value.areaName === 'string') &&
    isPlainRecord(value.attributes)
  );
}

export function readHaSnapshot(): StoredHaSnapshot | null {
  try {
    const raw = localStorage.getItem(HA_SNAPSHOT_STORAGE_KEY);
    if (!raw) {
      return null;
    }

    const parsed: unknown = JSON.parse(raw);
    if (!isPlainRecord(parsed) || parsed.version !== 1) {
      return null;
    }

    if (
      typeof parsed.importedAt !== 'string' ||
      !parsed.importedAt.trim() ||
      typeof parsed.totalRawStates !== 'number' ||
      !Number.isFinite(parsed.totalRawStates) ||
      !Array.isArray(parsed.entities) ||
      parsed.entities.length === 0
    ) {
      return null;
    }

    const validEntities = parsed.entities.filter(isValidStoredEntity);
    if (validEntities.length !== parsed.entities.length) {
      return null;
    }

    return {
      version: 1,
      importedAt: parsed.importedAt,
      totalRawStates: parsed.totalRawStates,
      entities: validEntities,
    };
  } catch {
    return null;
  }
}

export function saveHaSnapshot(input: {
  entities: HaCatalogEntity[];
  totalRawStates: number;
  importedAt?: string;
}): StoredHaSnapshot {
  const snapshot: StoredHaSnapshot = {
    version: 1,
    importedAt: input.importedAt ?? new Date().toISOString(),
    totalRawStates: input.totalRawStates,
    entities: input.entities,
  };

  try {
    localStorage.setItem(HA_SNAPSHOT_STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore storage write errors in restricted browser contexts
  }

  return snapshot;
}

export function clearHaSnapshot(): void {
  try {
    localStorage.removeItem(HA_SNAPSHOT_STORAGE_KEY);
  } catch {
    // Ignore storage removal errors in restricted browser contexts
  }
}
