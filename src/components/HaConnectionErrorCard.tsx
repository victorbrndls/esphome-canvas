import { useState } from 'react';
import {
  mdiAlertCircleOutline,
  mdiCheck,
  mdiCodeTags,
  mdiContentCopy,
  mdiLinkOff,
  mdiPencilOutline,
  mdiRefresh,
} from '@mdi/js';
import { HaConnectionError } from '../services/haClient';
import { MdiIcon } from './MdiIcon';

interface HaConnectionErrorCardProps {
  error: HaConnectionError;
  compact?: boolean;
  appearance?: 'dark' | 'light';
  isRetrying?: boolean;
  onRetry?: () => void;
  onEdit?: () => void;
  onUseSnapshot?: () => void;
  onDisconnect?: () => void;
}

export function HaConnectionErrorCard({
  error,
  compact = false,
  appearance = 'dark',
  isRetrying = false,
  onRetry,
  onEdit,
  onUseSnapshot,
  onDisconnect,
}: HaConnectionErrorCardProps) {
  const [copiedSnippet, setCopiedSnippet] = useState(false);
  const isLight = appearance === 'light';
  const showSnapshotAction =
    Boolean(onUseSnapshot) &&
    (error.kind === 'mixed_content' || error.kind === 'cors_or_network');

  const handleCopySnippet = async () => {
    if (!error.corsOriginSnippet) {
      return;
    }
    try {
      await navigator.clipboard.writeText(error.corsOriginSnippet);
      setCopiedSnippet(true);
      window.setTimeout(() => setCopiedSnippet(false), 1800);
    } catch {
      // Clipboard API unavailable in restricted contexts
    }
  };

  return (
    <div
      role="alert"
      className={`rounded-2xl border ${
        isLight
          ? 'border-rose-600/30 bg-rose-500/[0.08] text-rose-950'
          : 'border-rose-400/30 bg-rose-500/[0.09] text-rose-100'
      } ${compact ? 'p-3' : 'p-4'}`}
    >
      <div className="flex items-start gap-2.5">
        <MdiIcon
          path={mdiAlertCircleOutline}
          size={compact ? 16 : 18}
          className={`mt-0.5 shrink-0 ${isLight ? 'text-rose-600' : 'text-rose-400'}`}
        />
        <div className="min-w-0 flex-1 space-y-2">
          <div>
            <p
              className={`${compact ? 'text-xs' : 'text-sm'} font-medium ${
                isLight ? 'text-rose-950' : 'text-rose-100'
              }`}
            >
              {error.title}
            </p>
            <p
              className={`mt-0.5 text-[11px] leading-relaxed ${
                isLight ? 'text-rose-900/80' : 'text-rose-200/85'
              }`}
            >
              {error.detail}
            </p>
          </div>

          {error.kind === 'auth' && (
            <div
              className={`rounded-xl border px-2.5 py-2 text-[11px] ${
                isLight
                  ? 'border-rose-600/20 bg-white/75 text-[#07060c]/80'
                  : 'border-rose-400/20 bg-[#0b0c10]/80 text-[#f2f3f5]/80'
              }`}
            >
              In Home Assistant, open your user{' '}
              <strong className={isLight ? 'text-[#07060c]' : 'text-[#f2f3f5]'}>Profile</strong> →{' '}
              <strong className={isLight ? 'text-[#07060c]' : 'text-[#f2f3f5]'}>Security</strong> →{' '}
              <strong className={isLight ? 'text-[#07060c]' : 'text-[#f2f3f5]'}>
                Long-lived access tokens
              </strong>
              , create a new token, and paste it above.
            </div>
          )}

          {error.corsOriginSnippet && (
            <div
              className={`space-y-1.5 rounded-xl border p-2.5 ${
                isLight
                  ? 'border-[#07060c]/15 bg-[#0a0a0c]'
                  : 'border-white/10 bg-[#08090c]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="stitch-mono text-[10px] font-medium uppercase tracking-[0.12em] text-[#f2f3f5]/55">
                  configuration.yaml
                </span>
                <button
                  type="button"
                  onClick={handleCopySnippet}
                  className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-[#191c24] px-2.5 py-0.5 text-[10px] font-medium text-[#f2f3f5] transition hover:border-white/25 hover:bg-[#222631]"
                >
                  <MdiIcon path={copiedSnippet ? mdiCheck : mdiContentCopy} size={12} />
                  {copiedSnippet ? 'Copied' : 'Copy'}
                </button>
              </div>
              <pre className="stitch-mono overflow-x-auto text-[10px] leading-relaxed text-[#aef5ed]">
                <code>{error.corsOriginSnippet}</code>
              </pre>
              <p className="text-[10px] text-[#f2f3f5]/55">
                Restart Home Assistant after editing{' '}
                <code className="stitch-mono text-[#f2f3f5]/80">configuration.yaml</code>.
              </p>
            </div>
          )}

          {(onRetry || onEdit || onDisconnect || showSnapshotAction) && (
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              {showSnapshotAction && (
                <button
                  type="button"
                  onClick={onUseSnapshot}
                  className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-[11px] font-medium transition ${
                    isLight
                      ? 'border-[#07060c] bg-[#07060c] text-[#f2f3f5] hover:bg-[#1a1826]'
                      : 'border-white/20 bg-[#f2f3f5] text-[#07060c] hover:bg-white'
                  }`}
                >
                  <MdiIcon path={mdiCodeTags} size={13} />
                  Use Entity Snapshot
                </button>
              )}
              {onRetry && (
                <button
                  type="button"
                  disabled={isRetrying}
                  onClick={onRetry}
                  className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-[11px] font-medium transition disabled:opacity-50 ${
                    isLight
                      ? 'border-rose-600/30 bg-rose-600/12 text-rose-950 hover:bg-rose-600/20'
                      : 'border-rose-400/40 bg-rose-500/20 text-rose-100 hover:bg-rose-500/30'
                  }`}
                >
                  <MdiIcon path={mdiRefresh} size={13} />
                  {isRetrying ? 'Retrying...' : 'Retry'}
                </button>
              )}
              {onEdit && (
                <button
                  type="button"
                  onClick={onEdit}
                  className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-[11px] font-medium transition ${
                    isLight
                      ? 'border-[#07060c]/15 bg-[#f2f3f5] text-[#07060c] hover:bg-white'
                      : 'border-white/15 bg-[#191c24] text-[#f2f3f5] hover:border-white/25 hover:bg-[#222631]'
                  }`}
                >
                  <MdiIcon path={mdiPencilOutline} size={13} />
                  Edit
                </button>
              )}
              {onDisconnect && (
                <button
                  type="button"
                  onClick={onDisconnect}
                  className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-[11px] font-medium transition ${
                    isLight
                      ? 'border-[#07060c]/15 bg-transparent text-[#07060c]/75 hover:bg-[#07060c]/5'
                      : 'border-white/10 bg-[#0b0c10] text-[#f2f3f5]/75 hover:border-white/20 hover:text-[#f2f3f5]'
                  }`}
                >
                  <MdiIcon path={mdiLinkOff} size={13} />
                  Disconnect
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
