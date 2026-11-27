import type { CutoutQuota } from '../types/cutout';
import { debugLogger, explainFetchFailure } from './debugLogger';

export type PhotoStudioErrorCode =
  | 'MISSING_CONFIG'
  | 'INVALID_IMAGE'
  | 'PAYLOAD_TOO_LARGE'
  | 'RATE_LIMITED'
  | 'QUOTA_EXCEEDED'
  | 'UPSTREAM_ERROR'
  | 'TIMEOUT'
  | 'NETWORK'
  | 'ABORTED';

export function mapCutoutErrorToZhMessage(code: PhotoStudioErrorCode): string {
  switch (code) {
    case 'RATE_LIMITED':
      return '今日免費去背次數已用完，明天 00:00 自動重置。';
    case 'QUOTA_EXCEEDED':
      return '平台本月免費去背總額度已達上限，請稍後再試。';
    case 'PAYLOAD_TOO_LARGE':
      return '圖片檔案過大，請選擇小於 10 MB 的照片。';
    case 'INVALID_IMAGE':
      return '不支援的圖片格式或檔案損毀，請改選 JPG、PNG 或 WebP。';
    case 'MISSING_CONFIG':
      return '尚未設定去背後端位址（VITE_CAS_API_BASE_URL）。';
    case 'ABORTED':
      return '已取消去背。';
    case 'TIMEOUT':
    case 'NETWORK':
    case 'UPSTREAM_ERROR':
    default:
      return '去背連線逾時或暫時無法使用，請檢查網路後重試（本次未扣次數）。';
  }
}

export interface PhotoStudioApiErrorOptions {
  status?: number;
  retryAfter?: number;
  stage?: string;
  url?: string;
  serverCode?: string;
  serverMessage?: string;
  serverStage?: string;
  serverDetails?: Record<string, unknown>;
  requestId?: string;
  causeDetail?: string;
  durationMs?: number;
}

export class PhotoStudioApiError extends Error {
  public readonly code: PhotoStudioErrorCode;
  public readonly status?: number;
  public readonly retryAfter?: number;
  public readonly userMessage: string;
  public readonly stage: string;
  public readonly url?: string;
  public readonly serverCode?: string;
  public readonly serverMessage?: string;
  public readonly serverStage?: string;
  public readonly serverDetails?: Record<string, unknown>;
  public readonly requestId?: string;
  public readonly causeDetail?: string;
  public readonly durationMs?: number;

  constructor(code: PhotoStudioErrorCode, opts?: PhotoStudioApiErrorOptions) {
    const userMessage = mapCutoutErrorToZhMessage(code);
    super(userMessage);
    this.name = 'PhotoStudioApiError';
    this.code = code;
    this.status = opts?.status;
    this.retryAfter = opts?.retryAfter;
    this.userMessage = userMessage;
    this.stage = opts?.stage ?? 'photoStudioApi';
    this.url = opts?.url;
    this.serverCode = opts?.serverCode;
    this.serverMessage = opts?.serverMessage;
    this.serverStage = opts?.serverStage;
    this.serverDetails = opts?.serverDetails;
    this.requestId = opts?.requestId;
    this.causeDetail = opts?.causeDetail;
    this.durationMs = opts?.durationMs;
  }
}

export function getPhotoStudioBaseUrl(): string | null {
  const raw = import.meta.env.VITE_CAS_API_BASE_URL;
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim().replace(/\/+$/, '');
  return trimmed.length > 0 ? trimmed : null;
}

function parseQuotaFromHeaders(headers: Headers): CutoutQuota | null {
  const limitRaw = headers.get('X-RateLimit-Limit');
  const remainingRaw = headers.get('X-RateLimit-Remaining');
  const resetAt = headers.get('X-RateLimit-Reset') ?? '';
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

export function mapServerErrorCode(status: number, serverCode?: string): PhotoStudioErrorCode {
  if (
    serverCode === 'INVALID_IMAGE' ||
    serverCode === 'PAYLOAD_TOO_LARGE' ||
    serverCode === 'RATE_LIMITED' ||
    serverCode === 'QUOTA_EXCEEDED' ||
    serverCode === 'UPSTREAM_ERROR'
  ) {
    return serverCode;
  }
  if (status === 400) return 'INVALID_IMAGE';
  if (status === 413) return 'PAYLOAD_TOO_LARGE';
  if (status === 429) return 'RATE_LIMITED';
  if (status === 503) return 'QUOTA_EXCEEDED';
  return 'UPSTREAM_ERROR';
}

export async function fetchCutoutQuota(signal?: AbortSignal): Promise<CutoutQuota | null> {
  const baseUrl = getPhotoStudioBaseUrl();
  if (!baseUrl) {
    debugLogger.warn(
      'photoStudio.quota',
      'config',
      '略過配額同步：未設定 API 位址',
      '環境變數 VITE_CAS_API_BASE_URL 為空，無法連線至去背後端',
    );
    return null;
  }

  const url = `${baseUrl}/photoStudio/quota`;
  const startedAt = Date.now();

  try {
    const res = await fetch(url, {
      method: 'GET',
      signal,
    });
    const durationMs = Date.now() - startedAt;
    const requestId = res.headers.get('X-Request-Id') ?? undefined;

    if (!res.ok) {
      const bodyText = await res.text().catch(() => '');
      debugLogger.error(
        'photoStudio.quota',
        'GET /photoStudio/quota',
        `配額查詢回傳非成功狀態 (HTTP ${res.status})`,
        `伺服器回應 HTTP ${res.status}${bodyText ? `：${bodyText.slice(0, 180)}` : ''}`,
        { url, status: res.status, requestId, durationMs },
      );
      return null;
    }

    const json = (await res.json()) as { data?: CutoutQuota };
    const quota = json.data ?? parseQuotaFromHeaders(res.headers);
    debugLogger.info(
      'photoStudio.quota',
      'GET /photoStudio/quota',
      quota ? `配額同步完成（今日剩餘 ${quota.remaining}/${quota.limit}）` : '配額回應不含額度欄位',
      { url, status: res.status, requestId, durationMs, quota },
    );
    return quota;
  } catch (err) {
    if (signal?.aborted) return null;
    const durationMs = Date.now() - startedAt;
    const reason = explainFetchFailure(url, err, { elapsedMs: durationMs });
    debugLogger.error('photoStudio.quota', 'GET /photoStudio/quota', '配額查詢網路失敗', reason, {
      url,
      durationMs,
    });
    return null;
  }
}

export async function requestBackgroundRemoval(
  imageBlob: Blob,
  externalSignal?: AbortSignal,
  timeoutMs = 120_000,
): Promise<{ pngBlob: Blob; quota: CutoutQuota | null; requestId?: string; durationMs: number }> {
  const baseUrl = getPhotoStudioBaseUrl();
  if (!baseUrl) {
    const causeDetail = '建置環境缺少 VITE_CAS_API_BASE_URL，請確認 .env.production 或 CI 變數設定。';
    debugLogger.error('photoStudio.removeBg', 'config', '無法呼叫去背 API', causeDetail);
    throw new PhotoStudioApiError('MISSING_CONFIG', {
      stage: 'photoStudio.removeBg -> config',
      causeDetail,
    });
  }

  const url = `${baseUrl}/photoStudio/removeBg`;
  const startedAt = Date.now();
  const controller = new AbortController();
  let timedOut = false;

  const timeoutId = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      window.clearTimeout(timeoutId);
      throw new PhotoStudioApiError('ABORTED', {
        stage: 'photoStudio.removeBg -> aborted',
        url,
      });
    }
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  debugLogger.info('photoStudio.removeBg', 'POST /photoStudio/removeBg', '開始上傳圖片進行 AI 去背', {
    url,
    inputBytes: imageBlob.size,
    inputMime: imageBlob.type || 'application/octet-stream',
    timeoutMs,
  });

  try {
    const form = new FormData();
    const ext =
      imageBlob.type === 'image/png'
        ? 'png'
        : imageBlob.type === 'image/webp'
          ? 'webp'
          : 'jpg';
    form.append('image', imageBlob, `photo.${ext}`);

    const res = await fetch(url, {
      method: 'POST',
      body: form,
      signal: controller.signal,
    });

    const durationMs = Date.now() - startedAt;
    const headerQuota = parseQuotaFromHeaders(res.headers);
    const headerRequestId = res.headers.get('X-Request-Id') ?? undefined;

    if (!res.ok) {
      let serverCode: string | undefined;
      let serverMessage: string | undefined;
      let serverStage: string | undefined;
      let serverDetails: Record<string, unknown> | undefined;
      let bodyRequestId: string | undefined;
      let rawBodySnippet: string | undefined;

      const rawText = await res.text().catch(() => '');
      try {
        const errJson = JSON.parse(rawText) as {
          error?: {
            code?: string;
            message?: string;
            requestId?: string;
            stage?: string;
            details?: Record<string, unknown>;
          };
        };
        serverCode = errJson.error?.code;
        serverMessage = errJson.error?.message;
        serverStage = errJson.error?.stage;
        serverDetails = errJson.error?.details;
        bodyRequestId = errJson.error?.requestId;
      } catch {
        rawBodySnippet = rawText.trim().slice(0, 220) || undefined;
      }

      const requestId = bodyRequestId ?? headerRequestId;
      const retryAfterRaw = res.headers.get('Retry-After');
      const retryAfter = retryAfterRaw ? Number.parseInt(retryAfterRaw, 10) : undefined;
      const mapped = mapServerErrorCode(res.status, serverCode);

      const upstreamDetail =
        serverDetails && typeof serverDetails.upstreamDetail === 'string'
          ? ` | 上游細節: ${serverDetails.upstreamDetail}`
          : '';
      const causeDetail = [
        `HTTP ${res.status}`,
        serverCode ? `[${serverCode}]` : '',
        serverStage ? `@${serverStage}` : '',
        serverMessage ?? rawBodySnippet ?? '伺服器未回傳錯誤說明',
      ]
        .filter(Boolean)
        .join(' ') + upstreamDetail;

      debugLogger.error(
        'photoStudio.removeBg',
        serverStage ? `Worker:${serverStage}` : `HTTP ${res.status}`,
        `AI 去背後端回傳錯誤 (${mapped})`,
        causeDetail,
        {
          url,
          status: res.status,
          durationMs,
          requestId,
          serverCode,
          serverStage,
          serverMessage,
          serverDetails,
          inputBytes: imageBlob.size,
          inputMime: imageBlob.type,
        },
      );

      throw new PhotoStudioApiError(mapped, {
        status: res.status,
        retryAfter: Number.isFinite(retryAfter) ? retryAfter : undefined,
        stage: serverStage ? `Worker / ${serverStage}` : 'POST /photoStudio/removeBg',
        url,
        serverCode,
        serverMessage,
        serverStage,
        serverDetails,
        requestId,
        causeDetail,
        durationMs,
      });
    }

    const pngBlob = await res.blob();
    debugLogger.info('photoStudio.removeBg', 'completed', 'AI 去背完成並收到透明 PNG', {
      url,
      status: res.status,
      durationMs,
      requestId: headerRequestId,
      inputBytes: imageBlob.size,
      outputBytes: pngBlob.size,
      outputMime: pngBlob.type,
      remaining: headerQuota?.remaining,
    });

    return { pngBlob, quota: headerQuota, requestId: headerRequestId, durationMs };
  } catch (err) {
    if (err instanceof PhotoStudioApiError) throw err;
    const durationMs = Date.now() - startedAt;

    if (controller.signal.aborted) {
      if (timedOut) {
        const causeDetail = explainFetchFailure(url, err, {
          timedOut: true,
          timeoutMs,
          elapsedMs: durationMs,
        });
        debugLogger.error('photoStudio.removeBg', 'fetch.timeout', 'AI 去背連線逾時', causeDetail, {
          url,
          durationMs,
          timeoutMs,
          inputBytes: imageBlob.size,
        });
        throw new PhotoStudioApiError('TIMEOUT', {
          stage: 'POST /photoStudio/removeBg (Timeout)',
          url,
          causeDetail,
          durationMs,
        });
      }
      debugLogger.info('photoStudio.removeBg', 'aborted', '使用者取消本次 AI 去背', {
        url,
        durationMs,
      });
      throw new PhotoStudioApiError('ABORTED', {
        stage: 'POST /photoStudio/removeBg (Aborted)',
        url,
        durationMs,
      });
    }

    const causeDetail = explainFetchFailure(url, err, { elapsedMs: durationMs });
    debugLogger.error('photoStudio.removeBg', 'fetch.network', 'AI 去背網路連線失敗', causeDetail, {
      url,
      durationMs,
      inputBytes: imageBlob.size,
      inputMime: imageBlob.type,
    });
    throw new PhotoStudioApiError('NETWORK', {
      stage: 'POST /photoStudio/removeBg (Network)',
      url,
      causeDetail,
      durationMs,
    });
  } finally {
    window.clearTimeout(timeoutId);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}
