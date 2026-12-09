import {
  CanvasProject,
  ValidationResult,
  WifiManualIpConfig,
  generateId,
  validateProjectData,
} from '../types/project';
import { generateApiEncryptionKey } from '../utils/encryptionKey';
import { DEFAULT_SUBNET_MASK } from '../utils/networkConfig';

export const STORAGE_KEY = 'esphome-canvas:projects:v1';

function readStoredProjects(): CanvasProject[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return [];
    }
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }

    const validProjects: CanvasProject[] = [];
    let didBackfillEncryption = false;
    for (const item of parsed) {
      const result = validateProjectData(item);
      if (result.ok) {
        if (typeof item === 'object' && item !== null && !Array.isArray(item)) {
          const rawItem = item as Record<string, unknown>;
          if (
            typeof rawItem.apiEncryptionKey !== 'string' ||
            rawItem.apiEncryptionKey !== result.project.apiEncryptionKey ||
            rawItem.apiEncryptionMode !== result.project.apiEncryptionMode
          ) {
            didBackfillEncryption = true;
          }
        }
        validProjects.push(result.project);
      }
    }
    if (didBackfillEncryption && validProjects.length === parsed.length) {
      try {
        writeStoredProjects(validProjects);
      } catch {
        // Ignore storage write errors when backfilling in restricted contexts
      }
    }
    return validProjects;
  } catch {
    return [];
  }
}

function writeStoredProjects(projects: CanvasProject[]): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(projects));
}

export function listProjects(): CanvasProject[] {
  return readStoredProjects().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function saveProject(project: CanvasProject): CanvasProject {
  const validation = validateProjectData(project);
  if (!validation.ok) {
    throw new Error(validation.error);
  }

  const sanitized: CanvasProject = {
    ...validation.project,
    updatedAt: new Date().toISOString(),
  };

  const existing = readStoredProjects();
  const index = existing.findIndex((item) => item.id === sanitized.id);
  if (index >= 0) {
    existing[index] = sanitized;
  } else {
    existing.unshift(sanitized);
  }

  writeStoredProjects(existing);
  return sanitized;
}

export function deleteProject(id: string): void {
  const remaining = readStoredProjects().filter((item) => item.id !== id);
  writeStoredProjects(remaining);
}

export function duplicateProject(id: string): CanvasProject | null {
  const existing = readStoredProjects();
  const target = existing.find((item) => item.id === id);
  if (!target) {
    return null;
  }

  const now = new Date().toISOString();
  const {
    otaAllowPlaintextUpload: _omitMigrationFlag,
    wifiIpMode: _omitWifiIpMode,
    wifiManualIp,
    ...targetWithoutCollisionFields
  } = target;

  let duplicatedManualIp: WifiManualIpConfig | undefined;
  if (
    wifiManualIp &&
    (wifiManualIp.gateway !== '' ||
      wifiManualIp.subnet !== DEFAULT_SUBNET_MASK ||
      Boolean(wifiManualIp.dns1))
  ) {
    duplicatedManualIp = {
      ...wifiManualIp,
      staticIp: '',
    };
  }

  const copy: CanvasProject = {
    ...targetWithoutCollisionFields,
    id: generateId('proj'),
    name: `${target.name} (Copy)`,
    apiEncryptionKey: generateApiEncryptionKey(),
    ...(target.header
      ? {
          header: {
            ...target.header,
            items: target.header.items.map((item) => ({ ...item })),
          },
        }
      : {}),
    ...(duplicatedManualIp ? { wifiManualIp: duplicatedManualIp } : {}),
    pages: target.pages.map((page) => ({
      ...page,
      tiles: page.tiles.map((tile) => ({ ...tile })),
    })),
    createdAt: now,
    updatedAt: now,
  };

  writeStoredProjects([copy, ...existing]);
  return copy;
}

export function importProjectFromJsonText(
  jsonText: string
): ValidationResult<CanvasProject> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return { ok: false, error: 'File is not valid JSON.' };
  }

  const validation = validateProjectData(parsed);
  if (!validation.ok) {
    return validation;
  }

  const existing = readStoredProjects();
  const hasIdCollision = existing.some((item) => item.id === validation.project.id);
  const imported: CanvasProject = {
    ...validation.project,
    id: hasIdCollision ? generateId('proj') : validation.project.id,
    updatedAt: new Date().toISOString(),
  };

  writeStoredProjects([imported, ...existing]);
  return { ok: true, project: imported };
}

export function serializeProjectToJson(project: CanvasProject): string {
  const validation = validateProjectData(project);
  if (!validation.ok) {
    throw new Error(validation.error);
  }
  return JSON.stringify(validation.project, null, 2);
}

export function slugifyProjectName(name: string): string {
  const slug = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'esphome-canvas-project';
}

export function downloadProjectAsJson(project: CanvasProject): void {
  const json = serializeProjectToJson(project);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${slugifyProjectName(project.name)}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
