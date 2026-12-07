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
  isRetrying?: boolean;
  onRetry?: () => void;
  onEdit?: () => void;
  onDisconnect?: () => void;
}

export function HaConnectionErrorCard({
  error,
  compact = false,
  isRetrying = false,
  onRetry,
  onEdit,
  onDisconnect,
}: HaConnectionErrorCardProps) {
  const [copiedSnippet, setCopiedSnippet] = useState(false);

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
      className={`rounded-xl border border-rose-500/35 bg-rose-500/10 text-rose-100 ${
        compact ? 'p-3' : 'p-4'
      }`}
    >
      <div className="flex items-start gap-2.5">
        <MdiIcon
          path={mdiAlertCircleOutline}
          size={compact ? 16 : 18}
          className="mt-0.5 shrink-0 text-rose-400"
        />
        <div className="min-w-0 flex-1 space-y-2">
          <div>
            <p className={`${compact ? 'text-xs' : 'text-sm'} font-semibold text-rose-100`}>
              {error.title}
            </p>
            <p className="mt-0.5 text-[11px] leading-relaxed text-rose-200/85">
              {error.detail}
            </p>
          </div>

          {error.kind === 'auth' && (
            <div className="rounded-lg border border-rose-500/25 bg-zinc-950/60 px-2.5 py-2 text-[11px] text-zinc-300">
              In Home Assistant, open your user <strong className="text-zinc-100">Profile</strong>{' '}
              → <strong className="text-zinc-100">Security</strong> →{' '}
              <strong className="text-zinc-100">Long-lived access tokens</strong>, create a new
              token, and paste it above.
            </div>
          )}

          {error.corsOriginSnippet && (
            <div className="space-y-1.5 rounded-lg border border-rose-500/25 bg-zinc-950/80 p-2.5">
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
              <pre className="overflow-x-auto font-mono text-[10px] leading-relaxed text-amber-200">
                <code>{error.corsOriginSnippet}</code>
              </pre>
              <p className="text-[10px] text-zinc-400">
                Restart Home Assistant after editing <code className="text-zinc-300">configuration.yaml</code>.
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
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-400/40 bg-rose-500/20 px-2.5 py-1 text-[11px] font-medium text-rose-100 transition hover:bg-rose-500/30 disabled:opacity-50"
                >
                  <MdiIcon path={mdiRefresh} size={13} />
                  {isRetrying ? 'Retrying...' : 'Retry'}
                </button>
              )}
              {onEdit && (
                <button
                  type="button"
                  onClick={onEdit}
                  className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] font-medium text-zinc-200 transition hover:bg-zinc-800"
                >
                  <MdiIcon path={mdiPencilOutline} size={13} />
                  Edit
                </button>
              )}
              {onDisconnect && (
                <button
                  type="button"
                  onClick={onDisconnect}
                  className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1 text-[11px] font-medium text-zinc-300 transition hover:bg-zinc-900"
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
