import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  HaArea,
  HaCatalogEntity,
  MOCK_HA_AREAS,
  MOCK_HA_ENTITIES,
} from '../data/mockEntities';
import {
  FetchHaStatesResult,
  HaConnectionError,
  HaWebSocketSession,
  ParseHaSnapshotResult,
  connectHaWebSocketSession,
  parseHaStatesSnapshotJson,
} from '../services/haClient';
import {
  HaCredentials,
  clearHaCredentials,
  readHaCredentials,
  saveHaCredentials,
} from '../storage/haCredentialsStorage';
import {
  StoredHaSnapshot,
  clearHaSnapshot,
  readHaSnapshot,
  saveHaSnapshot,
} from '../storage/haSnapshotStorage';

export type HaConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'error';
export type HaCatalogMode = 'mock' | 'live' | 'snapshot';

export interface HaCatalogState {
  status: HaConnectionStatus;
  mode: HaCatalogMode;
  haUrl: string | null;
  entities: HaCatalogEntity[];
  areas: HaArea[];
  entitiesById: ReadonlyMap<string, HaCatalogEntity>;
  error: HaConnectionError | null;
  isReconnecting: boolean;
  lastSyncedAt: string | null;
  connect: (url: string, token: string) => Promise<FetchHaStatesResult>;
  importSnapshot: (rawJson: string) => ParseHaSnapshotResult;
  refresh: () => Promise<FetchHaStatesResult | null>;
  disconnect: () => void;
}

function deriveAreasFromEntities(entities: HaCatalogEntity[]): HaArea[] {
  const seen = new Map<string, HaArea>();
  for (const entity of entities) {
    if (entity.areaId && entity.areaName && !seen.has(entity.areaId)) {
      seen.set(entity.areaId, {
        areaId: entity.areaId,
        name: entity.areaName,
      });
    }
  }
  return Array.from(seen.values()).sort(
    (a, b) =>
      a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) ||
      a.areaId.localeCompare(b.areaId)
  );
}

function mergeAreas(registryAreas: HaArea[], entities: HaCatalogEntity[]): HaArea[] {
  const byId = new Map<string, HaArea>(registryAreas.map((area) => [area.areaId, area]));
  for (const entity of entities) {
    if (entity.areaId && entity.areaName && !byId.has(entity.areaId)) {
      byId.set(entity.areaId, {
        areaId: entity.areaId,
        name: entity.areaName,
      });
    }
  }
  return Array.from(byId.values()).sort(
    (a, b) =>
      a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) ||
      a.areaId.localeCompare(b.areaId)
  );
}

export function useHaCatalog(): HaCatalogState {
  const initialCredentials = useMemo(() => readHaCredentials(), []);
  const initialSnapshot = useMemo(
    () => (initialCredentials ? null : readHaSnapshot()),
    [initialCredentials]
  );

  const [status, setStatus] = useState<HaConnectionStatus>(() =>
    initialCredentials ? 'connecting' : initialSnapshot ? 'connected' : 'disconnected'
  );
  const [haUrl, setHaUrl] = useState<string | null>(() => initialCredentials?.url ?? null);
  const [liveEntities, setLiveEntities] = useState<HaCatalogEntity[] | null>(null);
  const [liveAreas, setLiveAreas] = useState<HaArea[] | null>(null);
  const [snapshotData, setSnapshotData] = useState<StoredHaSnapshot | null>(initialSnapshot);
  const [error, setError] = useState<HaConnectionError | null>(null);
  const [isReconnecting, setIsReconnecting] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(
    () => initialSnapshot?.importedAt ?? null
  );

  const attemptRef = useRef<HaCredentials | null>(initialCredentials);
  const sessionRef = useRef<HaWebSocketSession | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const requestGenRef = useRef(0);

  const teardownActiveTransport = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    if (sessionRef.current) {
      sessionRef.current.close();
      sessionRef.current = null;
    }
    setIsReconnecting(false);
  }, []);

  const runConnect = useCallback(
    async (url: string, token: string): Promise<FetchHaStatesResult> => {
      requestGenRef.current += 1;
      const currentGen = requestGenRef.current;

      teardownActiveTransport();

      const controller = new AbortController();
      abortControllerRef.current = controller;

      attemptRef.current = { url, token };
      setStatus('connecting');
      setError(null);

      const result = await connectHaWebSocketSession(url, token, {
        signal: controller.signal,
        onEntitiesUpdated: (entities, areas) => {
          if (currentGen !== requestGenRef.current) {
            return;
          }
          setLiveEntities(entities);
          setLiveAreas(areas);
          setStatus('connected');
          setError(null);
          setLastSyncedAt(new Date().toISOString());
        },
        onReconnectingChange: (reconnecting) => {
          if (currentGen !== requestGenRef.current) {
            return;
          }
          setIsReconnecting(reconnecting);
        },
        onFatalError: (fatalError) => {
          if (currentGen !== requestGenRef.current) {
            return;
          }
          sessionRef.current = null;
          setIsReconnecting(false);
          setStatus('error');
          setError(fatalError);
        },
      });

      if (currentGen !== requestGenRef.current) {
        if (result.ok) {
          result.session.close();
        }
        return result.ok
          ? {
              ok: true,
              url: result.url,
              entities: result.entities,
              areas: result.areas,
              totalRawStates: result.totalRawStates,
            }
          : result;
      }

      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }

      if (result.ok) {
        sessionRef.current = result.session;
        const saved = saveHaCredentials({ url: result.url, token });
        clearHaSnapshot();
        setSnapshotData(null);
        attemptRef.current = saved;
        setHaUrl(saved.url);
        setLiveEntities(result.entities);
        setLiveAreas(result.areas);
        setStatus('connected');
        setError(null);
        setIsReconnecting(false);
        setLastSyncedAt(new Date().toISOString());
        return {
          ok: true,
          url: result.url,
          entities: result.entities,
          areas: result.areas,
          totalRawStates: result.totalRawStates,
        };
      }

      setIsReconnecting(false);
      setStatus('error');
      setError(result.error);
      setHaUrl((prev) => prev ?? (result.error.kind !== 'invalid_url' ? url.trim() : null));
      return result;
    },
    [teardownActiveTransport]
  );

  useEffect(() => {
    if (initialCredentials) {
      void runConnect(initialCredentials.url, initialCredentials.token);
    }

    return () => {
      requestGenRef.current += 1;
      teardownActiveTransport();
    };
  }, [initialCredentials, runConnect, teardownActiveTransport]);

  const connect = useCallback(
    async (url: string, token: string): Promise<FetchHaStatesResult> => {
      return runConnect(url, token);
    },
    [runConnect]
  );

  const importSnapshot = useCallback(
    (rawJson: string): ParseHaSnapshotResult => {
      const parsed = parseHaStatesSnapshotJson(rawJson);
      if (!parsed.ok) {
        return parsed;
      }

      requestGenRef.current += 1;
      teardownActiveTransport();

      attemptRef.current = null;
      clearHaCredentials();
      setHaUrl(null);
      setLiveEntities(null);
      setLiveAreas(null);

      const saved = saveHaSnapshot({
        entities: parsed.entities,
        totalRawStates: parsed.totalRawStates,
      });
      setSnapshotData(saved);
      setStatus('connected');
      setError(null);
      setLastSyncedAt(saved.importedAt);

      return parsed;
    },
    [teardownActiveTransport]
  );

  const refresh = useCallback(async (): Promise<FetchHaStatesResult | null> => {
    if (sessionRef.current) {
      const currentGen = requestGenRef.current;
      setStatus('connecting');
      setError(null);
      const result = await sessionRef.current.refresh();
      if (currentGen !== requestGenRef.current) {
        return result;
      }
      if (result.ok) {
        setLiveEntities(result.entities);
        setLiveAreas(result.areas);
        setStatus('connected');
        setError(null);
        setIsReconnecting(false);
        setLastSyncedAt(new Date().toISOString());
      } else {
        setStatus('error');
        setError(result.error);
        setIsReconnecting(false);
      }
      return result;
    }

    const active = attemptRef.current ?? readHaCredentials();
    if (!active) {
      return null;
    }
    return runConnect(active.url, active.token);
  }, [runConnect]);

  const disconnect = useCallback(() => {
    requestGenRef.current += 1;
    teardownActiveTransport();
    attemptRef.current = null;
    clearHaCredentials();
    clearHaSnapshot();
    setHaUrl(null);
    setLiveEntities(null);
    setLiveAreas(null);
    setSnapshotData(null);
    setError(null);
    setLastSyncedAt(null);
    setStatus('disconnected');
  }, [teardownActiveTransport]);

  const mode: HaCatalogMode =
    liveEntities !== null ? 'live' : snapshotData !== null ? 'snapshot' : 'mock';
  const entities = liveEntities ?? snapshotData?.entities ?? MOCK_HA_ENTITIES;

  const areas = useMemo(() => {
    if (mode === 'live') {
      return mergeAreas(liveAreas ?? [], entities);
    }
    if (mode === 'snapshot') {
      return deriveAreasFromEntities(entities);
    }
    return MOCK_HA_AREAS;
  }, [entities, liveAreas, mode]);

  const entitiesById = useMemo(() => {
    const map = new Map<string, HaCatalogEntity>();
    for (const entity of entities) {
      map.set(entity.entityId, entity);
    }
    return map;
  }, [entities]);

  return {
    status,
    mode,
    haUrl,
    entities,
    areas,
    entitiesById,
    error,
    isReconnecting,
    lastSyncedAt,
    connect,
    importSnapshot,
    refresh,
    disconnect,
  };
}
