import { FormEvent, useEffect, useState } from 'react';
import {
  mdiClose,
  mdiDatabaseOutline,
  mdiLinkOff,
  mdiLinkVariant,
  mdiRefresh,
} from '@mdi/js';
import { HaCatalogState } from '../hooks/useHaCatalog';
import { HaConnectionError } from '../services/haClient';
import { readHaCredentials } from '../storage/haCredentialsStorage';
import { HaConnectionMethod, HaConnectionPicker } from './HaConnectionPicker';
import { MdiIcon } from './MdiIcon';

export interface HaConnectionModalProps {
  isOpen: boolean;
  haCatalog: HaCatalogState;
  appearance?: 'dark' | 'light';
  initialMethod?: HaConnectionMethod;
  onClose: () => void;
}

export function HaConnectionModal({
  isOpen,
  haCatalog,
  appearance = 'dark',
  initialMethod,
  onClose,
}: HaConnectionModalProps) {
  const [method, setMethod] = useState<HaConnectionMethod>('live');
  const [urlDraft, setUrlDraft] = useState('');
  const [tokenDraft, setTokenDraft] = useState('');
  const [liveError, setLiveError] = useState<HaConnectionError | null>(null);
  const [snapshotJson, setSnapshotJson] = useState('');
  const [snapshotError, setSnapshotError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const saved = readHaCredentials();
    setMethod(initialMethod ?? (haCatalog.mode === 'snapshot' ? 'snapshot' : 'live'));
    setUrlDraft(haCatalog.haUrl ?? saved?.url ?? '');
    setTokenDraft(saved?.token ?? '');
    setLiveError(haCatalog.error);
    setSnapshotJson('');
    setSnapshotError(null);
  }, [isOpen, initialMethod, haCatalog.mode, haCatalog.haUrl, haCatalog.error]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) {
    return null;
  }

  const isLight = appearance === 'light';
  const isConnecting = haCatalog.status === 'connecting';
  const hasActiveConnection =
    haCatalog.mode !== 'mock' || haCatalog.status === 'error' || isConnecting;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();

    if (method === 'live') {
      setLiveError(null);
      const result = await haCatalog.connect(urlDraft, tokenDraft);
      if (result.ok) {
        onClose();
      } else {
        setLiveError(result.error);
      }
      return;
    }

    if (method === 'snapshot') {
      const result = haCatalog.importSnapshot(snapshotJson);
      if (result.ok) {
        setSnapshotError(null);
        onClose();
      } else {
        setSnapshotError(result.error);
      }
    }
  };

  const handleDisconnect = () => {
    setLiveError(null);
    setSnapshotError(null);
    setTokenDraft('');
    haCatalog.disconnect();
  };

  const modeBadgeLabel =
    haCatalog.mode === 'live'
      ? `Live HA (${haCatalog.entities.length})`
      : haCatalog.mode === 'snapshot'
        ? `Snapshot (${haCatalog.entities.length})`
        : 'Mock Catalog';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#07060c]/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ha-connection-modal-title"
      onClick={onClose}
    >
      <div
        className={`flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-[24px] border shadow-[0_24px_64px_rgba(7,6,12,0.35)] ${
          isLight
            ? 'stitch-shell border-[#07060c]/15 bg-[#e5e7ea] text-[#07060c]'
            : 'stitch-dark-shell border-white/[0.11] bg-[#12141a] text-[#f2f3f5]'
        }`}
        onClick={(event) => event.stopPropagation()}
      >
        {/* Header */}
        <div
          className={`flex items-start justify-between gap-3 border-b px-5 py-4 sm:px-6 ${
            isLight ? 'border-[#07060c]/12' : 'border-white/[0.08]'
          }`}
        >
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id="ha-connection-modal-title"
                className="text-lg font-normal tracking-[-0.015em]"
              >
                Connect Home Assistant
              </h2>
              <span
                className={`stitch-mono rounded-full px-2.5 py-0.5 text-[10px] uppercase tracking-[0.1em] ${
                  haCatalog.mode === 'live'
                    ? isLight
                      ? 'border border-emerald-700/25 bg-emerald-500/10 text-emerald-900'
                      : 'border border-emerald-400/35 bg-emerald-400/10 text-emerald-300'
                    : haCatalog.mode === 'snapshot'
                      ? isLight
                        ? 'border border-[#4f44e1]/30 bg-[#4f44e1]/10 text-[#3c33b8]'
                        : 'border border-[#7c74ff]/40 bg-[#7c74ff]/15 text-[#dbd8ff]'
                      : isLight
                        ? 'border border-[#07060c]/14 bg-[#f2f3f5] text-[#07060c]/70'
                        : 'border border-white/[0.1] bg-[#191c24] text-[#f2f3f5]/70'
                }`}
              >
                {modeBadgeLabel}
              </span>
            </div>
            <p
              className={`mt-0.5 text-xs ${
                isLight ? 'text-[#07060c]/62' : 'text-[#f2f3f5]/60'
              }`}
            >
              Choose how to load your real Home Assistant entities into the editor.
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close connection modal"
            className={`shrink-0 rounded-full border p-1.5 transition ${
              isLight
                ? 'border-[#07060c]/12 bg-[#f2f3f5] text-[#07060c]/70 hover:border-[#07060c]/25 hover:bg-white hover:text-[#07060c]'
                : 'border-white/[0.1] bg-[#191c24] text-[#f2f3f5]/70 hover:border-white/25 hover:bg-[#222631] hover:text-[#f2f3f5]'
            }`}
          >
            <MdiIcon path={mdiClose} size={17} />
          </button>
        </div>

        {/* Scrollable Body */}
        <form
          id="ha-connection-modal-form"
          onSubmit={handleSubmit}
          className="min-h-0 flex-1 overflow-y-auto p-5 sm:p-6"
        >
          <HaConnectionPicker
            appearance={appearance}
            method={method}
            onMethodChange={(next) => {
              setMethod(next);
              if (next === 'snapshot') {
                setSnapshotError(null);
              }
            }}
            haUrl={urlDraft}
            haToken={tokenDraft}
            onHaUrlChange={(next) => {
              setUrlDraft(next);
              if (liveError) setLiveError(null);
            }}
            onHaTokenChange={(next) => {
              setTokenDraft(next);
              if (liveError) setLiveError(null);
            }}
            liveError={liveError}
            isConnecting={isConnecting}
            onRetryLive={() => {
              void handleSubmit({ preventDefault: () => {} } as FormEvent);
            }}
            onDisconnect={handleDisconnect}
            urlInputId="sidebar-ha-url"
            tokenInputId="sidebar-ha-token"
            snapshotJson={snapshotJson}
            onSnapshotJsonChange={(next) => {
              setSnapshotJson(next);
              if (snapshotError) setSnapshotError(null);
            }}
            snapshotError={snapshotError}
            activeMode={haCatalog.mode}
            activeEntityCount={haCatalog.entities.length}
            activeHaUrl={haCatalog.haUrl}
          />
        </form>

        {/* Footer */}
        <div
          className={`flex flex-wrap items-center justify-between gap-2.5 border-t px-5 py-3.5 sm:px-6 ${
            isLight
              ? 'border-[#07060c]/12 bg-[#d9d9d9]/45'
              : 'border-white/[0.08] bg-[#0e1015]'
          }`}
        >
          <div>
            {hasActiveConnection && (
              <button
                type="button"
                onClick={handleDisconnect}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium transition ${
                  isLight
                    ? 'border-[#07060c]/15 bg-[#f2f3f5] text-[#07060c]/75 hover:border-rose-600/35 hover:bg-rose-500/10 hover:text-rose-900'
                    : 'border-white/[0.12] bg-[#191c24] text-[#f2f3f5]/75 hover:border-rose-400/40 hover:bg-rose-500/15 hover:text-rose-200'
                }`}
              >
                <MdiIcon path={mdiLinkOff} size={14} />
                Disconnect
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className={`rounded-full border px-4 py-1.5 text-xs font-medium transition ${
                isLight
                  ? 'border-[#07060c]/15 bg-[#f2f3f5] text-[#07060c]/80 hover:border-[#07060c]/30 hover:bg-white hover:text-[#07060c]'
                  : 'border-white/[0.12] bg-transparent text-[#f2f3f5]/78 hover:border-white/25 hover:text-[#f2f3f5]'
              }`}
            >
              Cancel
            </button>

            {method === 'live' && (
              <button
                type="submit"
                form="ha-connection-modal-form"
                disabled={isConnecting}
                className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-medium transition disabled:opacity-50 ${
                  isLight
                    ? 'bg-[#07060c] text-[#f2f3f5] hover:bg-[#1a1826]'
                    : 'bg-[#f2f3f5] text-[#07060c] hover:bg-white'
                }`}
              >
                <MdiIcon
                  path={isConnecting ? mdiRefresh : mdiLinkVariant}
                  size={14}
                  className={isConnecting ? 'animate-spin' : undefined}
                />
                {isConnecting ? 'Connecting...' : 'Connect'}
              </button>
            )}

            {method === 'snapshot' && (
              <button
                type="submit"
                form="ha-connection-modal-form"
                className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-medium transition ${
                  isLight
                    ? 'bg-[#07060c] text-[#f2f3f5] hover:bg-[#1a1826]'
                    : 'bg-[#f2f3f5] text-[#07060c] hover:bg-white'
                }`}
              >
                <MdiIcon path={mdiDatabaseOutline} size={14} />
                Import Entities
              </button>
            )}

            {method === 'hacs' && (
              <button
                type="button"
                disabled
                className={`rounded-full px-4 py-1.5 text-xs font-medium opacity-50 ${
                  isLight
                    ? 'bg-[#07060c]/20 text-[#07060c]'
                    : 'bg-white/15 text-[#f2f3f5]'
                }`}
              >
                Planned for HACS
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
