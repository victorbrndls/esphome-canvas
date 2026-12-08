import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { HaCatalogEntity, MOCK_HA_ENTITIES } from '../data/mockEntities';
import {
  FetchHaStatesResult,
  HaConnectionError,
  ParseHaSnapshotResult,
  fetchHaStates,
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
  entitiesById: ReadonlyMap<string, HaCatalogEntity>;
  error: HaConnectionError | null;
  lastSyncedAt: string | null;
  connect: (url: string, token: string) => Promise<FetchHaStatesResult>;
  importSnapshot: (rawJson: string) => ParseHaSnapshotResult;
  refresh: () => Promise<FetchHaStatesResult | null>;
  disconnect: () => void;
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
  const [snapshotData, setSnapshotData] = useState<StoredHaSnapshot | null>(initialSnapshot);
  const [error, setError] = useState<HaConnectionError | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(
    () => initialSnapshot?.importedAt ?? null
  );

  const attemptRef = useRef<HaCredentials | null>(initialCredentials);
  const abortControllerRef = useRef<AbortController | null>(null);
  const requestGenRef = useRef(0);

  const runFetch = useCallback(async (url: string, token: string): Promise<FetchHaStatesResult> => {
    requestGenRef.current += 1;
    const currentGen = requestGenRef.current;

    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;

    attemptRef.current = { url, token };
    setStatus('connecting');
    setError(null);

    const result = await fetchHaStates(url, token, { signal: controller.signal });

    if (currentGen !== requestGenRef.current) {
      return result;
    }

    if (abortControllerRef.current === controller) {
      abortControllerRef.current = null;
    }

    if (result.ok) {
      const saved = saveHaCredentials({ url: result.url, token });
      clearHaSnapshot();
      setSnapshotData(null);
      attemptRef.current = saved;
      setHaUrl(saved.url);
      setLiveEntities(result.entities);
      setStatus('connected');
      setError(null);
      setLastSyncedAt(new Date().toISOString());
      return result;
    }

    setStatus('error');
    setError(result.error);
    setHaUrl((prev) => prev ?? (result.error.kind !== 'invalid_url' ? url.trim() : null));
    return result;
  }, []);

  useEffect(() => {
    if (initialCredentials) {
      void runFetch(initialCredentials.url, initialCredentials.token);
    }

    return () => {
      requestGenRef.current += 1;
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
        abortControllerRef.current = null;
      }
    };
  }, [initialCredentials, runFetch]);

  const connect = useCallback(
    async (url: string, token: string): Promise<FetchHaStatesResult> => {
      return runFetch(url, token);
    },
    [runFetch]
  );

  const importSnapshot = useCallback((rawJson: string): ParseHaSnapshotResult => {
    const parsed = parseHaStatesSnapshotJson(rawJson);
    if (!parsed.ok) {
      return parsed;
    }

    requestGenRef.current += 1;
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }

    attemptRef.current = null;
    clearHaCredentials();
    setHaUrl(null);
    setLiveEntities(null);

    const saved = saveHaSnapshot({
      entities: parsed.entities,
      totalRawStates: parsed.totalRawStates,
    });
    setSnapshotData(saved);
    setStatus('connected');
    setError(null);
    setLastSyncedAt(saved.importedAt);

    return parsed;
  }, []);

  const refresh = useCallback(async (): Promise<FetchHaStatesResult | null> => {
    const active = attemptRef.current ?? readHaCredentials();
    if (!active) {
      return null;
    }
    return runFetch(active.url, active.token);
  }, [runFetch]);

  const disconnect = useCallback(() => {
    requestGenRef.current += 1;
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    attemptRef.current = null;
    clearHaCredentials();
    clearHaSnapshot();
    setHaUrl(null);
    setLiveEntities(null);
    setSnapshotData(null);
    setError(null);
    setLastSyncedAt(null);
    setStatus('disconnected');
  }, []);

  const mode: HaCatalogMode =
    liveEntities !== null ? 'live' : snapshotData !== null ? 'snapshot' : 'mock';
  const entities = liveEntities ?? snapshotData?.entities ?? MOCK_HA_ENTITIES;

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
    entitiesById,
    error,
    lastSyncedAt,
    connect,
    importSnapshot,
    refresh,
    disconnect,
  };
}
