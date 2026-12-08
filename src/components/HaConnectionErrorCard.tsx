import { useState } from 'react';
import {
  mdiAlertCircleOutline,
  mdiCheck,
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
  onDisconnect?: () => void;
}

export function HaConnectionErrorCard({
  error,
  compact = false,
  appearance = 'dark',
  isRetrying = false,
  onRetry,
  onEdit,
  onDisconnect,
}: HaConnectionErrorCardProps) {
  const [copiedSnippet, setCopiedSnippet] = useState(false);
  const isLight = appearance === 'light';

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
          : 'border-rose-500/35 bg-rose-500/10 text-rose-100'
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
              className={`${compact ? 'text-xs' : 'text-sm'} font-semibold ${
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
                  : 'border-rose-500/25 bg-zinc-950/60 text-zinc-300'
              }`}
            >
              In Home Assistant, open your user{' '}
              <strong className={isLight ? 'text-[#07060c]' : 'text-zinc-100'}>Profile</strong> →{' '}
              <strong className={isLight ? 'text-[#07060c]' : 'text-zinc-100'}>Security</strong> →{' '}
              <strong className={isLight ? 'text-[#07060c]' : 'text-zinc-100'}>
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
                  : 'border-rose-500/25 bg-zinc-950/80'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                  configuration.yaml
                </span>
                <button
                  type="button"
                  onClick={handleCopySnippet}
                  className="inline-flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-[10px] font-medium text-zinc-200 transition hover:border-zinc-600 hover:bg-zinc-800"
                >
                  <MdiIcon path={copiedSnippet ? mdiCheck : mdiContentCopy} size={12} />
                  {copiedSnippet ? 'Copied' : 'Copy'}
                </button>
              </div>
              <pre className="overflow-x-auto font-mono text-[10px] leading-relaxed text-[#aef5ed]">
                <code>{error.corsOriginSnippet}</code>
              </pre>
              <p className="text-[10px] text-zinc-400">
                Restart Home Assistant after editing{' '}
                <code className="text-zinc-300">configuration.yaml</code>.
              </p>
            </div>
          )}

          {(onRetry || onEdit || onDisconnect) && (
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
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
                      : 'border-zinc-700 bg-zinc-900 text-zinc-200 hover:bg-zinc-800'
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
                      : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:bg-zinc-900'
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
