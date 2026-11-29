import { explainFetchFailure } from '../../../services/debugLogger';
import { STICKER_CUTOUT_CONFIG } from '../config/model-config';
import type { CloudflareQuotaInfo, CutoutError } from '../types/cutout.types';

export class CloudflareAdapterError extends Error {
  public readonly cutoutError: CutoutError;

  constructor(cutoutError: CutoutError) {
    super(cutoutError.message);
    this.name = 'CloudflareAdapterError';
    this.cutoutError = cutoutError;
  }
}

function isAbortError(err: unknown): boolean {
  return (
    (err instanceof DOMException && err.name === 'AbortError') ||
    (err instanceof Error && err.name === 'AbortError')
  );
}

function parseQuotaFromHeaders(headers: Headers): CloudflareQuotaInfo | null {
  const limitRaw = headers.get('X-RateLimit-Limit');
  const remainingRaw = headers.get('X-RateLimit-Remaining');
  const resetAt = headers.get('X-RateLimit-Reset') ?? undefined;
  if (!limitRaw || !remainingRaw) return null;

  const limit = Number.parseInt(limitRaw, 10);
  const remaining = Number.parseInt(remainingRaw, 10);
  if (!Number.isFinite(limit) || !Number.isFinite(remaining)) return null;

  return {
    limit,
    remaining: Math.max(0, remaining),
    used: Math.max(0, limit - remaining),
    resetAt,
  };
}

export async function fetchCloudflareQuota(
  apiBaseUrl: string,
  signal?: AbortSignal,
  fetchImpl: typeof fetch = fetch,
): Promise<CloudflareQuotaInfo | null> {
  const base = apiBaseUrl.trim().replace(/\/+$/, '');
  if (!base) return null;

  try {
    const res = await fetchImpl(`${base}/photoStudio/quota`, {
      method: 'GET',
      signal,
    });
    if (!res.ok) return null;

    const json = (await res.json()) as {
      data?: { remaining?: unknown; used?: unknown; limit?: unknown; resetAt?: unknown };
      remaining?: unknown;
      used?: unknown;
      limit?: unknown;
      resetAt?: unknown;
    };

    const payload = json.data ?? json;
    if (typeof payload.remaining === 'number' && typeof payload.limit === 'number') {
      return {
        remaining: Math.max(0, payload.remaining),
        limit: payload.limit,
        used:
          typeof payload.used === 'number'
            ? payload.used
            : Math.max(0, payload.limit - payload.remaining),
        resetAt: typeof payload.resetAt === 'string' ? payload.resetAt : undefined,
      };
    }
    return parseQuotaFromHeaders(res.headers);
  } catch {
    return null;
  }
}

export interface CloudflareRemoveBgOutcome {
  pngBlob: Blob;
  quota: CloudflareQuotaInfo | null;
  requestId?: string;
  durationMs: number;
}

/**
 * Calls existing CAS Worker `/photoStudio/removeBg` with compressed upload payload and
 * slow-network 120s timeout protection. Never alters server-side quota contracts.
 */
export async function removeBackgroundViaCloudflare(
  apiBaseUrl: string,
  imageBlob: Blob,
  signal?: AbortSignal,
  fetchImpl: typeof fetch = fetch,
  timeoutMs: number = STICKER_CUTOUT_CONFIG.cloudflareTimeoutMs,
): Promise<CloudflareRemoveBgOutcome> {
  const base = apiBaseUrl.trim().replace(/\/+$/, '');
  if (!base) {
    throw new CloudflareAdapterError({
      code: 'CLOUDFLARE_API_ERROR',
      message: '尚未設定 Cloudflare 去背後端位址，建議改用免費本地 SAM 2.1 模式。',
      recoverable: true,
      suggestEngine: 'local-sam2',
      stage: 'cloudflare-adapter -> config',
      reason: '缺少 VITE_CAS_API_BASE_URL 環境變數',
    });
  }

  const url = `${base}/photoStudio/removeBg`;
  const startedAt = Date.now();
  const controller = new AbortController();
  let timedOut = false;

  const timer = globalThis.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const onExternalAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) {
      globalThis.clearTimeout(timer);
      throw new DOMException('Aborted', 'AbortError');
    }
    signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  try {
    const form = new FormData();
    const ext =
      imageBlob.type === 'image/png'
        ? 'png'
        : imageBlob.type === 'image/webp'
          ? 'webp'
          : 'jpg';
    form.append('image', imageBlob, `photo.${ext}`);

    const res = await fetchImpl(url, {
      method: 'POST',
      body: form,
      signal: controller.signal,
    });

    const durationMs = Date.now() - startedAt;
    const quota = parseQuotaFromHeaders(res.headers);
    const headerRequestId = res.headers.get('X-Request-Id') ?? undefined;

    if (!res.ok) {
      const rawText = await res.text().catch(() => '');
      let serverCode: string | undefined;
      let serverMessage: string | undefined;
      let serverStage: string | undefined;
      let bodyRequestId: string | undefined;
      let upstreamDetail: string | undefined;

      try {
        const parsed = JSON.parse(rawText) as {
          error?: {
            code?: string;
            message?: string;
            stage?: string;
            requestId?: string;
            details?: Record<string, unknown>;
          };
        };
        serverCode = parsed.error?.code;
        serverMessage = parsed.error?.message;
        serverStage = parsed.error?.stage;
        bodyRequestId = parsed.error?.requestId;
        if (parsed.error?.details && typeof parsed.error.details.upstreamDetail === 'string') {
          upstreamDetail = parsed.error.details.upstreamDetail;
        }
      } catch {
        // Non-JSON error response
      }

      const requestId = bodyRequestId ?? headerRequestId;
      if (res.status === 429 || serverCode === 'RATE_LIMITED') {
        throw new CloudflareAdapterError({
          code: 'CLOUDFLARE_QUOTA_EXCEEDED',
          message: '今日 Cloudflare 免費去背次數已用完，可立即切換「本地互動 SAM 2.1」（免費無上限）。',
          recoverable: true,
          suggestEngine: 'local-sam2',
          stage: serverStage ? `Worker / ${serverStage}` : 'POST /photoStudio/removeBg',
          reason: serverMessage ?? 'HTTP 429 RATE_LIMITED',
          url,
          status: res.status,
          requestId,
          durationMs,
        });
      }

      const message =
        res.status === 503 || serverCode === 'QUOTA_EXCEEDED'
          ? 'Cloudflare 本月去背總額度已達上限，建議立即改用免費「本地互動 SAM 2.1」。'
          : res.status === 413 || serverCode === 'PAYLOAD_TOO_LARGE'
            ? '上傳圖片超過 10 MB 限制，建議縮小圖片或改用本地模式。'
            : res.status === 400 || serverCode === 'INVALID_IMAGE'
              ? '圖片格式不支援，請改選 JPG、PNG 或 WebP。'
              : 'Cloudflare 自動去背暫時無法使用，建議改用免費「本地互動 SAM 2.1」（本次未扣次數）。';

      throw new CloudflareAdapterError({
        code: 'CLOUDFLARE_API_ERROR',
        message,
        recoverable: true,
        suggestEngine: 'local-sam2',
        stage: serverStage ? `Worker / ${serverStage}` : 'POST /photoStudio/removeBg',
        reason: [
          `HTTP ${res.status}`,
          serverCode ? `[${serverCode}]` : '',
          serverMessage ?? rawText.slice(0, 180),
          upstreamDetail ? `(${upstreamDetail})` : '',
        ]
          .filter(Boolean)
          .join(' '),
        url,
        status: res.status,
        requestId,
        durationMs,
      });
    }

    const contentType = (res.headers.get('Content-Type') ?? '').toLowerCase();
    if (!contentType.startsWith('image/')) {
      throw new CloudflareAdapterError({
        code: 'CLOUDFLARE_API_ERROR',
        message: '伺服器回傳格式異常（非圖片內容），建議改用免費「本地互動 SAM 2.1」。',
        recoverable: true,
        suggestEngine: 'local-sam2',
        stage: 'POST /photoStudio/removeBg',
        reason: `Unexpected Content-Type: ${contentType || '(empty)'}`,
        url,
        status: res.status,
        requestId: headerRequestId,
        durationMs,
      });
    }

    const pngBlob = await res.blob();
    return {
      pngBlob,
      quota,
      requestId: headerRequestId,
      durationMs,
    };
  } catch (err) {
    if (err instanceof CloudflareAdapterError) throw err;
    const durationMs = Date.now() - startedAt;

    if (controller.signal.aborted && !timedOut) {
      throw isAbortError(err) ? err : new DOMException('Aborted', 'AbortError');
    }

    const reason = explainFetchFailure(url, err, {
      timedOut,
      timeoutMs,
      elapsedMs: durationMs,
    });
    throw new CloudflareAdapterError({
      code: 'CLOUDFLARE_API_ERROR',
      message: timedOut
        ? '上傳或去背等待逾時，可重試或改用「本地互動 SAM 2.1」（免上傳、無次數限制）。'
        : 'Cloudflare 去背網路連線失敗，可重試或改用免費「本地互動 SAM 2.1」。',
      recoverable: true,
      suggestEngine: 'local-sam2',
      stage: timedOut ? 'POST /photoStudio/removeBg (Timeout)' : 'POST /photoStudio/removeBg (Network)',
      reason,
      url,
      durationMs,
    });
  } finally {
    globalThis.clearTimeout(timer);
    signal?.removeEventListener('abort', onExternalAbort);
  }
}
