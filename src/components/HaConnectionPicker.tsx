import { ChangeEvent, useMemo, useRef, useState } from 'react';
import {
  mdiAlertCircleOutline,
  mdiCheck,
  mdiCheckCircleOutline,
  mdiCodeTags,
  mdiContentCopy,
  mdiDatabaseOutline,
  mdiEyeOffOutline,
  mdiEyeOutline,
  mdiHomeOutline,
  mdiLanConnect,
  mdiLinkVariant,
  mdiShieldLockOutline,
  mdiUpload,
} from '@mdi/js';
import { HaCatalogMode } from '../hooks/useHaCatalog';
import {
  HA_STATES_JINJA_TEMPLATE,
  HaConnectionError,
  buildCorsYamlSnippet,
  buildCurlStatesSnippet,
} from '../services/haClient';
import { validateHaBaseUrl } from '../storage/haCredentialsStorage';
import { HaConnectionErrorCard } from './HaConnectionErrorCard';
import { MdiIcon } from './MdiIcon';

export type HaConnectionMethod = 'live' | 'snapshot' | 'hacs';

export interface HaConnectionPickerProps {
  appearance?: 'dark' | 'light';
  method: HaConnectionMethod;
  onMethodChange: (method: HaConnectionMethod) => void;
  haUrl: string;
  haToken: string;
  onHaUrlChange: (url: string) => void;
  onHaTokenChange: (token: string) => void;
  liveError?: HaConnectionError | null;
  isConnecting?: boolean;
  onRetryLive?: () => void;
  onDisconnect?: () => void;
  urlInputId?: string;
  tokenInputId?: string;
  snapshotJson: string;
  onSnapshotJsonChange: (json: string) => void;
  snapshotError?: string | null;
  activeMode: HaCatalogMode;
  activeEntityCount: number;
  activeHaUrl?: string | null;
}

export function HaConnectionPicker({
  appearance = 'dark',
  method,
  onMethodChange,
  haUrl,
  haToken,
  onHaUrlChange,
  onHaTokenChange,
  liveError = null,
  isConnecting = false,
  onRetryLive,
  onDisconnect,
  urlInputId = 'ha-picker-url',
  tokenInputId = 'ha-picker-token',
  snapshotJson,
  onSnapshotJsonChange,
  snapshotError = null,
  activeMode,
  activeEntityCount,
}: HaConnectionPickerProps) {
  const [showToken, setShowToken] = useState(false);
  const [copiedCors, setCopiedCors] = useState(false);
  const [copiedTemplate, setCopiedTemplate] = useState(false);
  const [copiedCurl, setCopiedCurl] = useState(false);
  const [showCurlDrawer, setShowCurlDrawer] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const isLight = appearance === 'light';
  const corsSnippet = useMemo(() => buildCorsYamlSnippet(), []);
  const curlSnippet = useMemo(() => buildCurlStatesSnippet(haUrl), [haUrl]);

  const isHttpsPage =
    typeof window !== 'undefined' && window.location?.protocol === 'https:';
  const hasHttpUrlOnHttpsPage = isHttpsPage && /^http:\/\//i.test(haUrl.trim());

  const templateEditorUrl = useMemo(() => {
    const parsed = validateHaBaseUrl(haUrl);
    return parsed.ok
      ? `${parsed.url}/developer-tools/template`
      : 'https://my.home-assistant.io/redirect/developer_template/';
  }, [haUrl]);

  const copyText = async (text: string, onDone: (flag: boolean) => void) => {
    try {
      await navigator.clipboard.writeText(text);
      onDone(true);
      window.setTimeout(() => onDone(false), 1800);
    } catch {
      // Clipboard API unavailable in restricted contexts
    }
  };

  const handleSnapshotFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) {
      return;
    }
    try {
      const content = await file.text();
      onSnapshotJsonChange(content);
    } catch {
      // Ignore unreadable file errors
    }
  };

  const trackClass = isLight
    ? 'grid grid-cols-3 gap-1 rounded-full border border-[#07060c]/12 bg-[#d9d9d9]/75 p-1'
    : 'grid grid-cols-3 gap-1 rounded-full border border-white/[0.09] bg-[#0b0c10] p-1';

  const getTabClass = (active: boolean) =>
    active
      ? isLight
        ? 'flex items-center justify-center gap-1.5 rounded-full bg-[#07060c] px-3 py-1.5 text-xs font-medium text-[#f2f3f5] shadow-xs transition'
        : 'flex items-center justify-center gap-1.5 rounded-full bg-[#f2f3f5] px-3 py-1.5 text-xs font-medium text-[#07060c] shadow-xs transition'
      : isLight
        ? 'flex items-center justify-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium text-[#07060c]/65 transition hover:text-[#07060c]'
        : 'flex items-center justify-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium text-[#f2f3f5]/65 transition hover:text-[#f2f3f5]';

  const cardClass = isLight
    ? 'rounded-[18px] border border-[#07060c]/12 bg-[#f2f3f5] p-3.5'
    : 'rounded-[18px] border border-white/[0.09] bg-[#191c24] p-3.5';

  const inputClass = isLight
    ? 'mt-1.5 w-full rounded-2xl border border-[#07060c]/16 bg-[#f2f3f5] px-3.5 py-2.5 text-sm text-[#07060c] placeholder-[#07060c]/40 outline-none transition focus:border-[#4f44e1] focus:bg-white focus:ring-2 focus:ring-[#4f44e1]/20'
    : 'stitch-mono mt-1.5 w-full rounded-xl border border-white/[0.1] bg-[#0b0c10] px-3 py-2 text-xs text-[#f2f3f5] placeholder-[#f2f3f5]/32 outline-none transition focus:border-[#7c74ff] focus:ring-2 focus:ring-[#7c74ff]/20';

  const labelClass = isLight
    ? 'stitch-mono block text-[11px] uppercase tracking-[0.1em] text-[#07060c]/75'
    : 'stitch-mono block text-[10px] uppercase tracking-[0.12em] text-[#f2f3f5]/65';

  const codeFrameClass = isLight
    ? 'space-y-1.5 rounded-[14px] border border-[#07060c]/15 bg-[#0a0a0c] p-2.5'
    : 'space-y-1.5 rounded-[14px] border border-white/10 bg-[#08090c] p-2.5';

  return (
    <div className="space-y-4">
      {/* 3-Method Segmented Picker */}
      <div
        role="tablist"
        aria-label="Home Assistant connection method"
        className={trackClass}
      >
        <button
          type="button"
          role="tab"
          aria-selected={method === 'live'}
          onClick={() => onMethodChange('live')}
          className={getTabClass(method === 'live')}
        >
          <MdiIcon path={mdiLinkVariant} size={14} />
          <span className="truncate">HTTPS / Live API</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={method === 'snapshot'}
          onClick={() => onMethodChange('snapshot')}
          className={getTabClass(method === 'snapshot')}
        >
          <MdiIcon path={mdiDatabaseOutline} size={14} />
          <span className="truncate">Entity Snapshot</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={method === 'hacs'}
          onClick={() => onMethodChange('hacs')}
          className={getTabClass(method === 'hacs')}
        >
          <MdiIcon path={mdiHomeOutline} size={14} />
          <span className="truncate">HACS</span>
          <span
            className={`stitch-mono rounded-full px-1.5 py-0.5 text-[9px] uppercase tracking-[0.08em] ${
              method === 'hacs'
                ? isLight
                  ? 'bg-white/15 text-[#f2f3f5]'
                  : 'bg-[#07060c]/12 text-[#07060c]'
                : isLight
                  ? 'bg-[#07060c]/10 text-[#07060c]/70'
                  : 'bg-white/[0.08] text-[#f2f3f5]/70'
            }`}
          >
            Planned
          </span>
        </button>
      </div>

      {/* Tab 1: HTTPS / Live API */}
      {method === 'live' && (
        <div role="tabpanel" aria-label="HTTPS / Live API" className="space-y-3.5">
          <div className={cardClass}>
            <div className="flex items-start gap-2.5">
              <MdiIcon
                path={mdiShieldLockOutline}
                size={17}
                className={`mt-0.5 shrink-0 ${isLight ? 'text-[#4f44e1]' : 'text-[#7c74ff]'}`}
              />
              <div className="min-w-0 flex-1 space-y-2 text-xs">
                <div>
                  <p className={`font-medium ${isLight ? 'text-[#07060c]' : 'text-[#f2f3f5]'}`}>
                    How direct browser connection works
                  </p>
                  <p
                    className={`mt-0.5 text-[11px] leading-relaxed ${
                      isLight ? 'text-[#07060c]/65' : 'text-[#f2f3f5]/68'
                    }`}
                  >
                    Because the editor runs client-side in your browser, an{' '}
                    <code className="stitch-mono">https://</code> page can only reach an{' '}
                    <strong className={isLight ? 'text-[#07060c]' : 'text-[#f2f3f5]'}>
                      https://
                    </strong>{' '}
                    Home Assistant URL (Cloudflare Tunnel, Nabu Casa, Tailscale HTTPS, or a
                    reverse proxy) with this editor origin listed under{' '}
                    <code className="stitch-mono">http.cors_allowed_origins</code>.
                  </p>
                </div>

                <div className={codeFrameClass}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="stitch-mono text-[10px] uppercase tracking-[0.12em] text-[#f2f3f5]/55">
                      configuration.yaml
                    </span>
                    <button
                      type="button"
                      onClick={() => void copyText(corsSnippet, setCopiedCors)}
                      className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-[#191c24] px-2.5 py-0.5 text-[10px] font-medium text-[#f2f3f5] transition hover:border-white/25 hover:bg-[#222631]"
                    >
                      <MdiIcon path={copiedCors ? mdiCheck : mdiContentCopy} size={12} />
                      {copiedCors ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  <pre className="stitch-mono overflow-x-auto text-[10px] leading-relaxed text-[#aef5ed]">
                    <code>{corsSnippet}</code>
                  </pre>
                </div>

                <p
                  className={`text-[11px] leading-relaxed ${
                    isLight ? 'text-[#07060c]/60' : 'text-[#f2f3f5]/58'
                  }`}
                >
                  Your <code className="stitch-mono">HA_URL</code> and{' '}
                  <code className="stitch-mono">HA_TOKEN</code> stay in browser{' '}
                  <code className="stitch-mono">localStorage</code> and are never written to
                  exported JSON or <code className="stitch-mono">panel.yaml</code>.
                </p>
              </div>
            </div>
          </div>

          {hasHttpUrlOnHttpsPage && (
            <div
              className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-3 py-2.5 text-[11px] ${
                isLight
                  ? 'border-amber-700/25 bg-amber-500/10 text-amber-950'
                  : 'border-amber-400/30 bg-amber-400/10 text-amber-100'
              }`}
            >
              <div className="flex min-w-0 flex-1 items-start gap-2">
                <MdiIcon
                  path={mdiAlertCircleOutline}
                  size={15}
                  className={`mt-0.5 shrink-0 ${isLight ? 'text-amber-700' : 'text-amber-300'}`}
                />
                <span>
                  Browsers block <code className="stitch-mono">http://</code> URLs from an{' '}
                  <code className="stitch-mono">https://</code> page. Use an{' '}
                  <code className="stitch-mono">https://</code> Home Assistant URL or switch to{' '}
                  <strong>Entity Snapshot</strong>.
                </span>
              </div>
              <button
                type="button"
                onClick={() => onMethodChange('snapshot')}
                className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-medium transition ${
                  isLight
                    ? 'bg-[#07060c] text-[#f2f3f5] hover:bg-[#1a1826]'
                    : 'bg-[#f2f3f5] text-[#07060c] hover:bg-white'
                }`}
              >
                Switch to Entity Snapshot
              </button>
            </div>
          )}

          <div className="space-y-3">
            <div>
              <label htmlFor={urlInputId} className={labelClass}>
                Home Assistant URL (<code>HA_URL</code>)
              </label>
              <input
                id={urlInputId}
                type="url"
                value={haUrl}
                onChange={(event) => onHaUrlChange(event.target.value)}
                placeholder="https://ha.example.com or http://homeassistant.local:8123"
                className={inputClass}
              />
            </div>

            <div>
              <label htmlFor={tokenInputId} className={labelClass}>
                Long-Lived Access Token (<code>HA_TOKEN</code>)
              </label>
              <div className="relative mt-1.5">
                <input
                  id={tokenInputId}
                  type={showToken ? 'text' : 'password'}
                  value={haToken}
                  onChange={(event) => onHaTokenChange(event.target.value)}
                  placeholder="Paste your Home Assistant Bearer token..."
                  className={`${inputClass.replace('mt-1.5 ', '')} ${isLight ? 'pr-10' : 'pr-9'}`}
                />
                <button
                  type="button"
                  onClick={() => setShowToken((prev) => !prev)}
                  aria-label={showToken ? 'Hide access token' : 'Show access token'}
                  className={`absolute top-1/2 right-3 -translate-y-1/2 transition ${
                    isLight
                      ? 'text-[#07060c]/55 hover:text-[#07060c]'
                      : 'text-[#f2f3f5]/50 hover:text-[#f2f3f5]'
                  }`}
                >
                  <MdiIcon path={showToken ? mdiEyeOffOutline : mdiEyeOutline} size={16} />
                </button>
              </div>
              <p
                className={`mt-1.5 text-[11px] ${
                  isLight ? 'text-[#07060c]/60' : 'text-[#f2f3f5]/52'
                }`}
              >
                Create one in Home Assistant under Profile → Security → Long-lived access tokens.
              </p>
            </div>
          </div>

          {liveError && (
            <HaConnectionErrorCard
              compact
              appearance={appearance}
              error={liveError}
              isRetrying={isConnecting}
              onRetry={onRetryLive}
              onUseSnapshot={() => onMethodChange('snapshot')}
              onDisconnect={onDisconnect}
            />
          )}
        </div>
      )}

      {/* Tab 2: Entity Snapshot (Option 1 — Zero CORS / Zero HTTPS) */}
      {method === 'snapshot' && (
        <div role="tabpanel" aria-label="Entity Snapshot" className="space-y-3.5">
          <div className={cardClass}>
            <div className="flex items-start gap-2.5">
              <MdiIcon
                path={mdiCodeTags}
                size={17}
                className={`mt-0.5 shrink-0 ${isLight ? 'text-[#4f44e1]' : 'text-[#7c74ff]'}`}
              />
              <div className="min-w-0 flex-1 space-y-1 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <p className={`font-medium ${isLight ? 'text-[#07060c]' : 'text-[#f2f3f5]'}`}>
                    Import local entities without HTTPS or CORS
                  </p>
                  <span
                    className={`stitch-mono rounded-full px-2 py-0.5 text-[9px] uppercase tracking-[0.1em] ${
                      isLight
                        ? 'border border-[#07060c]/15 bg-white text-[#07060c]/75'
                        : 'border border-white/[0.12] bg-[#0b0c10] text-[#f2f3f5]/75'
                    }`}
                  >
                    NO RESTART
                  </span>
                </div>
                <p
                  className={`text-[11px] leading-relaxed ${
                    isLight ? 'text-[#07060c]/65' : 'text-[#f2f3f5]/68'
                  }`}
                >
                  Works with <code className="stitch-mono">http://homeassistant.local:8123</code>{' '}
                  even when this editor runs over HTTPS. Your exported firmware still talks
                  directly to Home Assistant over your LAN.
                </p>
              </div>
            </div>
          </div>

          {activeMode === 'snapshot' && (
            <div
              className={`flex items-center gap-2 rounded-2xl border px-3 py-2 text-[11px] ${
                isLight
                  ? 'border-emerald-700/25 bg-emerald-500/10 text-emerald-950'
                  : 'border-emerald-400/25 bg-emerald-400/[0.08] text-emerald-100'
              }`}
            >
              <MdiIcon
                path={mdiCheckCircleOutline}
                size={15}
                className={`shrink-0 ${isLight ? 'text-emerald-700' : 'text-emerald-400'}`}
              />
              <span>
                Entity snapshot active ({activeEntityCount} entities saved in browser storage).
              </span>
            </div>
          )}

          {/* Step 01: Copy HA Template */}
          <div className={`${cardClass} space-y-2.5`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span
                className={`stitch-mono text-[10px] uppercase tracking-[0.12em] ${
                  isLight ? 'text-[#07060c]/70' : 'text-[#f2f3f5]/65'
                }`}
              >
                STEP 01 · GENERATE JSON IN HOME ASSISTANT
              </span>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void copyText(HA_STATES_JINJA_TEMPLATE, setCopiedTemplate)}
                  className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-medium transition ${
                    isLight
                      ? 'bg-[#07060c] text-[#f2f3f5] hover:bg-[#1a1826]'
                      : 'bg-[#f2f3f5] text-[#07060c] hover:bg-white'
                  }`}
                >
                  <MdiIcon path={copiedTemplate ? mdiCheck : mdiContentCopy} size={13} />
                  {copiedTemplate ? 'Template Copied' : 'Copy HA Template'}
                </button>

                <a
                  href={templateEditorUrl}
                  target="_blank"
                  rel="noreferrer"
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                    isLight
                      ? 'border-[#07060c]/16 bg-white text-[#07060c] hover:border-[#07060c]/30'
                      : 'border-white/[0.14] bg-[#0b0c10] text-[#f2f3f5]/85 hover:border-white/25 hover:text-[#f2f3f5]'
                  }`}
                >
                  Open Template Editor
                </a>
              </div>
            </div>

            <ol
              className={`space-y-1 text-[11px] leading-relaxed ${
                isLight ? 'text-[#07060c]/70' : 'text-[#f2f3f5]/72'
              }`}
            >
              <li>
                1. Open Home Assistant → <strong>Developer Tools → Template</strong> and paste the
                copied template on the left.
              </li>
              <li>
                2. Copy the rendered JSON array from the right pane and paste it in Step 02 below.
              </li>
            </ol>

            <div>
              <button
                type="button"
                onClick={() => setShowCurlDrawer((prev) => !prev)}
                className={`text-[11px] font-medium transition hover:underline ${
                  isLight ? 'text-[#4f44e1]' : 'text-[#aeb7ff]'
                }`}
              >
                {showCurlDrawer
                  ? 'Hide terminal / curl option'
                  : 'Using terminal or curl /api/states instead?'}
              </button>

              {showCurlDrawer && (
                <div className={`${codeFrameClass} mt-2`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="stitch-mono text-[10px] uppercase tracking-[0.12em] text-[#f2f3f5]/55">
                      Terminal (GET /api/states)
                    </span>
                    <button
                      type="button"
                      onClick={() => void copyText(curlSnippet, setCopiedCurl)}
                      className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-[#191c24] px-2.5 py-0.5 text-[10px] font-medium text-[#f2f3f5] transition hover:border-white/25 hover:bg-[#222631]"
                    >
                      <MdiIcon path={copiedCurl ? mdiCheck : mdiContentCopy} size={12} />
                      {copiedCurl ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  <pre className="stitch-mono overflow-x-auto text-[10px] leading-relaxed text-[#aef5ed]">
                    <code>{curlSnippet}</code>
                  </pre>
                </div>
              )}
            </div>
          </div>

          {/* Step 02: Paste JSON or Upload .json */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="ha-snapshot-json" className={labelClass}>
                STEP 02 · PASTE ENTITY JSON OR UPLOAD FILE
              </label>
              <div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json,text/plain"
                  onChange={handleSnapshotFileChange}
                  className="hidden"
                  aria-label="Upload Home Assistant states JSON file"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                    isLight
                      ? 'border-[#07060c]/15 bg-[#f2f3f5] text-[#07060c] hover:border-[#07060c]/30 hover:bg-white'
                      : 'border-white/[0.14] bg-[#191c24] text-[#f2f3f5]/88 hover:border-white/25 hover:bg-[#222631]'
                  }`}
                >
                  <MdiIcon path={mdiUpload} size={13} />
                  Upload .json
                </button>
              </div>
            </div>

            <textarea
              id="ha-snapshot-json"
              rows={5}
              value={snapshotJson}
              onChange={(event) => onSnapshotJsonChange(event.target.value)}
              placeholder='[{"entity_id":"light.living_room","state":"on","attributes":{"friendly_name":"Living Room"}}]'
              className={
                isLight
                  ? 'stitch-mono w-full rounded-2xl border border-[#07060c]/16 bg-[#f2f3f5] px-3.5 py-2.5 text-xs text-[#07060c] placeholder-[#07060c]/40 outline-none transition focus:border-[#4f44e1] focus:bg-white focus:ring-2 focus:ring-[#4f44e1]/20'
                  : 'stitch-mono w-full rounded-2xl border border-white/[0.1] bg-[#0b0c10] px-3.5 py-2.5 text-xs text-[#f2f3f5] placeholder-[#f2f3f5]/32 outline-none transition focus:border-[#7c74ff] focus:ring-2 focus:ring-[#7c74ff]/20'
              }
            />

            {snapshotError && (
              <div
                role="alert"
                className={`flex items-start gap-2 rounded-2xl border px-3 py-2.5 text-[11px] ${
                  isLight
                    ? 'border-rose-600/30 bg-rose-500/[0.08] text-rose-950'
                    : 'border-rose-400/30 bg-rose-500/[0.09] text-rose-100'
                }`}
              >
                <MdiIcon
                  path={mdiAlertCircleOutline}
                  size={15}
                  className={`mt-0.5 shrink-0 ${isLight ? 'text-rose-600' : 'text-rose-400'}`}
                />
                <span>{snapshotError}</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 3: HACS / Inside Home Assistant (PLANNED / TODO) */}
      {/* TODO(hacs): Implement same-origin HACS / Home Assistant custom panel integration so entities load automatically via HA frontend/auth context. */}
      {method === 'hacs' && (
        <div role="tabpanel" aria-label="HACS" className="space-y-3.5">
          <div className={`${cardClass} space-y-3`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span
                className={`stitch-mono text-[10px] uppercase tracking-[0.12em] ${
                  isLight ? 'text-[#07060c]/65' : 'text-[#f2f3f5]/60'
                }`}
              >
                PLANNED INTEGRATION · HACS CUSTOM PANEL
              </span>
              <span
                className={`stitch-mono rounded-full px-2.5 py-0.5 text-[10px] uppercase tracking-[0.1em] ${
                  isLight
                    ? 'border border-[#07060c]/20 bg-white text-[#07060c]'
                    : 'border border-white/15 bg-[#0b0c10] text-[#f2f3f5]/80'
                }`}
              >
                TODO · COMING SOON
              </span>
            </div>

            <div className="flex items-start gap-3">
              <div
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${
                  isLight
                    ? 'border-[#07060c]/12 bg-white text-[#4f44e1]'
                    : 'border-white/[0.1] bg-[#0b0c10] text-[#7c74ff]'
                }`}
              >
                <MdiIcon path={mdiLanConnect} size={18} />
              </div>
              <div className="space-y-1.5">
                <h3
                  className={`text-sm font-medium ${
                    isLight ? 'text-[#07060c]' : 'text-[#f2f3f5]'
                  }`}
                >
                  Run ESPHome Canvas directly inside Home Assistant
                </h3>
                <p
                  className={`text-xs leading-relaxed ${
                    isLight ? 'text-[#07060c]/65' : 'text-[#f2f3f5]/68'
                  }`}
                >
                  A future HACS installation will serve this editor from your own Home Assistant
                  instance on the same origin and protocol—loading your entities automatically with
                  no <code className="stitch-mono">cors_allowed_origins</code> config, HTTPS
                  tunnel, or manual snapshot.
                </p>
              </div>
            </div>

            <div
              className={`flex flex-wrap items-center gap-2 border-t pt-3 ${
                isLight ? 'border-[#07060c]/10' : 'border-white/[0.08]'
              }`}
            >
              <button
                type="button"
                onClick={() => onMethodChange('snapshot')}
                className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                  isLight
                    ? 'bg-[#07060c] text-[#f2f3f5] hover:bg-[#1a1826]'
                    : 'bg-[#f2f3f5] text-[#07060c] hover:bg-white'
                }`}
              >
                Use Entity Snapshot now
              </button>
              <button
                type="button"
                onClick={() => onMethodChange('live')}
                className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition ${
                  isLight
                    ? 'border-[#07060c]/16 bg-white text-[#07060c] hover:border-[#07060c]/30'
                    : 'border-white/[0.14] bg-[#0b0c10] text-[#f2f3f5]/85 hover:border-white/25 hover:text-[#f2f3f5]'
                }`}
              >
                Use HTTPS / Live API
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
