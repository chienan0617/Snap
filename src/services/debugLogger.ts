export type DebugLogLevel = 'info' | 'warn' | 'error';

export interface DebugLogEntry {
  id: string;
  timestamp: string;
  timeLabel: string;
  level: DebugLogLevel;
  scope: string;
  stage: string;
  message: string;
  reason?: string;
  details?: Record<string, unknown>;
}

const MAX_MEMORY_ENTRIES = 200;
const MAX_STORAGE_ENTRIES = 80;
const STORAGE_KEY = 'ca_studio_debug_logs_v1';

type Listener = () => void;

function formatTimeLabel(date: Date): string {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  const ss = String(date.getSeconds()).padStart(2, '0');
  const ms = String(date.getMilliseconds()).padStart(3, '0');
  return `${hh}:${mm}:${ss}.${ms}`;
}

export function extractErrorInfo(err: unknown): { name: string; message: string; stack?: string } {
  if (err instanceof Error) {
    return {
      name: err.name || 'Error',
      message: err.message || String(err),
      stack: err.stack?.split('\n').slice(0, 6).join('\n'),
    };
  }
  if (typeof err === 'string') {
    return { name: 'Error', message: err };
  }
  if (err && typeof err === 'object') {
    const rec = err as Record<string, unknown>;
    const name = typeof rec.name === 'string' ? rec.name : 'Error';
    const message =
      typeof rec.message === 'string'
        ? rec.message
        : (() => {
            try {
              return JSON.stringify(rec);
            } catch {
              return String(err);
            }
          })();
    return { name, message };
  }
  return { name: 'UnknownError', message: String(err) };
}

/**
 * Produces a concrete, human-readable root-cause explanation for failed fetch() calls
 * (mixed content / localhost baked into HTTPS build / offline / timeout / CORS / network drop).
 */
export function explainFetchFailure(
  targetUrl: string,
  err: unknown,
  opts?: { timedOut?: boolean; timeoutMs?: number; elapsedMs?: number },
): string {
  if (opts?.timedOut) {
    const secs = Math.round((opts.timeoutMs ?? 30_000) / 1000);
    return `請求逾時（等待超過 ${secs} 秒未收到伺服器回應，耗時 ${opts.elapsedMs ?? opts.timeoutMs ?? 0}ms，目標：${targetUrl}）`;
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return `裝置目前處於離線狀態（navigator.onLine = false），無法連線至 ${targetUrl}`;
  }

  const pageProtocol = typeof window !== 'undefined' ? window.location.protocol : '';
  const isHttpsPage = pageProtocol === 'https:';
  const isLocalHttpTarget = /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(\/|$)/i.test(
    targetUrl,
  );

  if (isHttpsPage && isLocalHttpTarget) {
    return `HTTPS 頁面無法連線本機端點 ${targetUrl}（瀏覽器 Mixed Content 封鎖，且行動裝置無法連到本機 localhost；通常是建置時 VITE_CAS_API_BASE_URL 誤設為 localhost）`;
  }

  if (isHttpsPage && targetUrl.startsWith('http://')) {
    return `HTTPS 頁面嘗試連線非加密 HTTP 端點 ${targetUrl}，已被瀏覽器 Mixed Content 政策阻擋`;
  }

  const info = extractErrorInfo(err);
  return `${info.name}: ${info.message}（目標：${targetUrl}；可能原因為 CORS 未放行、網路中斷、TLS 憑證或伺服器無回應）`;
}

function sanitizeDetails(details?: Record<string, unknown>): Record<string, unknown> | undefined {
  if (!details) return undefined;
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(details)) {
    if (v === undefined) continue;
    if (typeof v === 'string' && v.length > 500) {
      clean[k] = `${v.slice(0, 500)}… (len=${v.length})`;
    } else {
      clean[k] = v;
    }
  }
  return Object.keys(clean).length > 0 ? clean : undefined;
}

class StudioDebugLogger {
  private entries: DebugLogEntry[] = [];
  private listeners = new Set<Listener>();
  private seq = 0;
  private globalInstalled = false;

  constructor() {
    this.hydrateFromSession();
  }

  private hydrateFromSession(): void {
    try {
      if (typeof sessionStorage === 'undefined') return;
      const raw = sessionStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as DebugLogEntry[];
      if (Array.isArray(parsed)) {
        this.entries = parsed.slice(-MAX_MEMORY_ENTRIES);
      }
    } catch {
      // Ignore storage access errors in private browsing or Node tests
    }
  }

  private persistToSession(): void {
    try {
      if (typeof sessionStorage === 'undefined') return;
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(this.entries.slice(-MAX_STORAGE_ENTRIES)));
    } catch {
      // Ignore quota or privacy mode failures
    }
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }

  public subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  public getEntries = (): readonly DebugLogEntry[] => {
    return this.entries;
  };

  public getErrorCount = (): number => {
    return this.entries.reduce((acc, item) => (item.level === 'error' ? acc + 1 : acc), 0);
  };

  public log(params: {
    level: DebugLogLevel;
    scope: string;
    stage: string;
    message: string;
    reason?: string;
    details?: Record<string, unknown>;
  }): DebugLogEntry {
    const now = new Date();
    this.seq += 1;
    const entry: DebugLogEntry = {
      id: `log_${now.getTime().toString(36)}_${this.seq}`,
      timestamp: now.toISOString(),
      timeLabel: formatTimeLabel(now),
      level: params.level,
      scope: params.scope,
      stage: params.stage,
      message: params.message,
      ...(params.reason ? { reason: params.reason } : {}),
      ...(params.details ? { details: sanitizeDetails(params.details) } : {}),
    };

    const next = [...this.entries, entry];
    this.entries =
      next.length > MAX_MEMORY_ENTRIES ? next.slice(next.length - MAX_MEMORY_ENTRIES) : next;
    this.persistToSession();
    this.emit();

    // Mirror to native console for desktop DevTools inspection
    const prefix = `[CA Studio][${entry.scope} -> ${entry.stage}]`;
    const meta = {
      ...(entry.reason ? { reason: entry.reason } : {}),
      ...(entry.details ? { details: entry.details } : {}),
    };
    if (entry.level === 'error') {
      console.error(prefix, entry.message, meta);
    } else if (entry.level === 'warn') {
      console.warn(prefix, entry.message, meta);
    } else {
      console.info(prefix, entry.message, meta);
    }

    return entry;
  }

  public info(
    scope: string,
    stage: string,
    message: string,
    details?: Record<string, unknown>,
  ): DebugLogEntry {
    return this.log({ level: 'info', scope, stage, message, details });
  }

  public warn(
    scope: string,
    stage: string,
    message: string,
    reason?: string,
    details?: Record<string, unknown>,
  ): DebugLogEntry {
    return this.log({ level: 'warn', scope, stage, message, reason, details });
  }

  public error(
    scope: string,
    stage: string,
    message: string,
    reason?: string,
    details?: Record<string, unknown>,
  ): DebugLogEntry {
    return this.log({ level: 'error', scope, stage, message, reason, details });
  }

  public clear(): void {
    this.entries = [];
    try {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.removeItem(STORAGE_KEY);
      }
    } catch {
      // ignore
    }
    this.emit();
  }

  public getEnvironmentSnapshot(): Record<string, unknown> {
    const apiBaseUrl =
      typeof import.meta !== 'undefined' && import.meta.env
        ? (import.meta.env.VITE_CAS_API_BASE_URL ?? '(未設定)')
        : '(unknown)';
    return {
      appUrl: typeof window !== 'undefined' ? window.location.href : '(non-browser)',
      origin: typeof window !== 'undefined' ? window.location.origin : '(non-browser)',
      apiBaseUrl,
      online: typeof navigator !== 'undefined' ? navigator.onLine : true,
      viewport:
        typeof window !== 'undefined' ? `${window.innerWidth}x${window.innerHeight}` : '(unknown)',
      userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '(unknown)',
      capturedAt: new Date().toISOString(),
    };
  }

  public formatReportText(): string {
    const env = this.getEnvironmentSnapshot();
    const lines: string[] = [
      '=== CA Studio Debug Report ===',
      `App URL: ${String(env.appUrl)}`,
      `API Base URL: ${String(env.apiBaseUrl)}`,
      `Online: ${String(env.online)} | Viewport: ${String(env.viewport)}`,
      `UA: ${String(env.userAgent)}`,
      `Captured At: ${String(env.capturedAt)}`,
      `Entries: ${this.entries.length} (Errors: ${this.getErrorCount()})`,
      '',
    ];

    const recent = [...this.entries].reverse();
    for (const entry of recent) {
      lines.push(
        `[${entry.timeLabel}] [${entry.level.toUpperCase()}] ${entry.scope} -> ${entry.stage}: ${entry.message}`,
      );
      if (entry.reason) {
        lines.push(`  原因: ${entry.reason}`);
      }
      if (entry.details) {
        lines.push(`  詳情: ${JSON.stringify(entry.details)}`);
      }
    }
    return lines.join('\n');
  }

  public installGlobalErrorHandlers(): void {
    if (this.globalInstalled || typeof window === 'undefined') return;
    this.globalInstalled = true;

    window.addEventListener('error', (event) => {
      const info = extractErrorInfo(event.error ?? event.message);
      this.error(
        'window.error',
        event.filename ? `${event.filename}:${event.lineno}:${event.colno}` : 'runtime',
        '偵測到未捕捉的執行期錯誤',
        `${info.name}: ${info.message}`,
        {
          filename: event.filename || undefined,
          lineno: event.lineno || undefined,
          colno: event.colno || undefined,
          stack: info.stack,
        },
      );
    });

    window.addEventListener('unhandledrejection', (event) => {
      const info = extractErrorInfo(event.reason);
      this.error(
        'window.promise',
        'unhandledrejection',
        '偵測到未處理的 Promise 異常',
        `${info.name}: ${info.message}`,
        { stack: info.stack },
      );
    });

    // Attach convenient DevTools helper
    (window as unknown as Record<string, unknown>).__CA_DEBUG__ = {
      getLogs: () => this.getEntries(),
      exportText: () => this.formatReportText(),
      clear: () => this.clear(),
    };
  }
}

export const debugLogger = new StudioDebugLogger();
