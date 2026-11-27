import { useEffect, useState, useSyncExternalStore } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  Copy,
  Info,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import { COPY } from '../../constants/copy.zh-TW';
import {
  debugLogger,
  type DebugLogEntry,
  type DebugLogLevel,
} from '../../services/debugLogger';
import { useEditorStore } from '../../store/useEditorStore';

type FilterLevel = 'all' | DebugLogLevel;

function useDebugEntries(): readonly DebugLogEntry[] {
  return useSyncExternalStore(
    debugLogger.subscribe,
    debugLogger.getEntries,
    debugLogger.getEntries,
  );
}

export function useDebugErrorCount(): number {
  const entries = useDebugEntries();
  return entries.reduce((acc, item) => (item.level === 'error' ? acc + 1 : acc), 0);
}

export function DebugLogDrawer() {
  const open = useEditorStore((s) => s.debugDrawerOpen);
  const setDebugDrawerOpen = useEditorStore((s) => s.setDebugDrawerOpen);
  const showToast = useEditorStore((s) => s.showToast);

  const entries = useDebugEntries();
  const [filter, setFilter] = useState<FilterLevel>('all');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setDebugDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, setDebugDrawerOpen]);

  if (!open) return null;

  const env = debugLogger.getEnvironmentSnapshot();
  const apiBaseUrl = String(env.apiBaseUrl);
  const isMixedLocalhostRisk =
    typeof window !== 'undefined' &&
    window.location.protocol === 'https:' &&
    /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])/i.test(apiBaseUrl);

  const errorCount = entries.filter((e) => e.level === 'error').length;
  const warnCount = entries.filter((e) => e.level === 'warn').length;

  const filtered = [...entries]
    .reverse()
    .filter((item) => (filter === 'all' ? true : item.level === filter));

  const handleCopyReport = async () => {
    const text = debugLogger.formatReportText();
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      showToast(COPY.cutout.diagnosticsCopied, 'success');
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback textarea copy for restricted mobile browsers
      const area = document.createElement('textarea');
      area.value = text;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      document.execCommand('copy');
      document.body.removeChild(area);
      setCopied(true);
      showToast(COPY.cutout.diagnosticsCopied, 'success');
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="debug-drawer-title"
      className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center sm:p-5 bg-[#050609]/80 backdrop-blur-md animate-backdrop-in"
      onClick={() => setDebugDrawerOpen(false)}
    >
      <div
        className="w-full sm:max-w-[640px] max-h-[88dvh] flex flex-col rounded-t-[28px] sm:rounded-[28px] glass-panel px-4 pt-3.5 pb-4 sm:p-5 safe-bottom animate-modal-in gap-3"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile grab bar */}
        <div
          aria-hidden="true"
          className="w-9 h-1 rounded-full bg-white/18 mx-auto sm:hidden shrink-0"
        />

        {/* Header */}
        <div className="flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Terminal className="w-4 h-4 text-[#F4F5F7] shrink-0" strokeWidth={1.85} aria-hidden="true" />
            <h2 id="debug-drawer-title" className="text-[15px] font-semibold text-[#F4F5F7] truncate">
              {COPY.debug.title}
            </h2>
            {errorCount > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-red-500/20 border border-red-400/35 font-numeric text-[11px] font-semibold text-red-200 shrink-0">
                {errorCount} 錯誤
              </span>
            )}
          </div>

          <button
            type="button"
            aria-label={COPY.exportModal.close}
            onClick={() => setDebugDrawerOpen(false)}
            className="w-9 h-9 rounded-full glass-capsule flex items-center justify-center text-[#C5C9D4] hover:text-white cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" strokeWidth={1.85} aria-hidden="true" />
          </button>
        </div>

        {/* Live Environment Diagnostic Summary */}
        <div
          className={`px-3 py-2.5 rounded-2xl border text-[11px] space-y-1 shrink-0 ${
            isMixedLocalhostRisk
              ? 'bg-red-500/12 border-red-400/35 text-red-100'
              : 'bg-white/[0.04] border-white/10 text-[#C5C9D4]'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <span className="font-mono break-all">
              API: <strong className="text-[#F4F5F7] font-medium">{apiBaseUrl}</strong>
            </span>
            <span className="font-numeric shrink-0">
              {env.online ? '網路正常' : '離線'} · {String(env.viewport)}
            </span>
          </div>
          {isMixedLocalhostRisk && (
            <p className="text-[11px] text-red-200 leading-relaxed">
              警告：目前為 HTTPS 網頁，但去背 API 位址仍指向本機 localhost，請確認 .env.production 並重新建置部署。
            </p>
          )}
        </div>

        {/* Filter tabs & Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-white/[0.05] border border-white/10">
            {(
              [
                { id: 'all', label: `${COPY.debug.filterAll} (${entries.length})` },
                { id: 'error', label: `${COPY.debug.filterError} (${errorCount})` },
                { id: 'warn', label: `${COPY.debug.filterWarn} (${warnCount})` },
                { id: 'info', label: COPY.debug.filterInfo },
              ] as const
            ).map((tab) => {
              const active = filter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setFilter(tab.id)}
                  className={`min-h-[30px] px-2.5 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-white/20 text-white'
                      : 'text-[#B4B8C2] hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleCopyReport()}
              className="min-h-[34px] px-3 rounded-full glass-capsule text-[11px] font-medium text-[#F4F5F7] flex items-center gap-1.5 cursor-pointer"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-emerald-300" strokeWidth={2.2} aria-hidden="true" />
              ) : (
                <Copy className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
              )}
              <span>{copied ? COPY.debug.copiedReport : COPY.debug.copyReport}</span>
            </button>
            <button
              type="button"
              onClick={() => debugLogger.clear()}
              className="min-h-[34px] px-3 rounded-full glass-capsule text-[11px] font-medium text-[#C5C9D4] hover:text-white flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
              <span>{COPY.debug.clearLogs}</span>
            </button>
          </div>
        </div>

        {/* Scrollable Entries List */}
        <div className="flex-1 min-h-[200px] overflow-y-auto studio-scroll space-y-2 pr-0.5">
          {filtered.length === 0 ? (
            <div className="py-12 text-center text-xs text-[#A6ABB8]">
              {COPY.debug.empty}
            </div>
          ) : (
            filtered.map((entry) => {
              const isError = entry.level === 'error';
              const isWarn = entry.level === 'warn';
              const badgeClass = isError
                ? 'bg-red-500/20 text-red-200 border-red-400/35'
                : isWarn
                  ? 'bg-amber-500/20 text-amber-200 border-amber-400/35'
                  : 'bg-white/10 text-[#C5C9D4] border-white/15';

              return (
                <article
                  key={entry.id}
                  className={`rounded-2xl border p-3 space-y-1.5 ${
                    isError
                      ? 'bg-red-500/[0.06] border-red-400/25'
                      : isWarn
                        ? 'bg-amber-500/[0.05] border-amber-400/20'
                        : 'bg-white/[0.03] border-white/[0.08]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[10px] font-semibold uppercase tracking-wider shrink-0 ${badgeClass}`}
                      >
                        {isError ? (
                          <AlertCircle className="w-3 h-3" strokeWidth={2} aria-hidden="true" />
                        ) : isWarn ? (
                          <AlertTriangle className="w-3 h-3" strokeWidth={2} aria-hidden="true" />
                        ) : (
                          <Info className="w-3 h-3" strokeWidth={2} aria-hidden="true" />
                        )}
                        {entry.level}
                      </span>
                      <span className="font-mono text-[11px] text-[#E6E8EE] truncate">
                        {entry.scope} → {entry.stage}
                      </span>
                    </div>
                    <span className="font-mono text-[10px] text-[#A6ABB8] shrink-0">
                      {entry.timeLabel}
                    </span>
                  </div>

                  <p className="text-xs font-medium text-[#F4F5F7] leading-snug">
                    {entry.message}
                  </p>

                  {entry.reason && (
                    <div
                      className={`px-2.5 py-1.5 rounded-xl text-[11px] leading-relaxed break-words ${
                        isError
                          ? 'bg-red-500/12 text-red-100 border border-red-400/20'
                          : 'bg-amber-500/10 text-amber-100 border border-amber-400/20'
                      }`}
                    >
                      <strong className="font-semibold">原因：</strong>
                      {entry.reason}
                    </div>
                  )}

                  {entry.details && (
                    <details className="pt-0.5">
                      <summary className="text-[11px] text-[#A6ABB8] hover:text-white cursor-pointer select-none">
                        技術詳情 (JSON)
                      </summary>
                      <pre className="mt-1.5 p-2 rounded-xl bg-black/45 border border-white/10 text-[10px] leading-relaxed font-mono text-[#D2D6E0] overflow-x-auto whitespace-pre-wrap break-all">
                        {JSON.stringify(entry.details, null, 2)}
                      </pre>
                    </details>
                  )}
                </article>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
