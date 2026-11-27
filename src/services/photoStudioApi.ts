import type { CutoutQuota } from '../types/cutout';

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

export class PhotoStudioApiError extends Error {
  public readonly code: PhotoStudioErrorCode;
  public readonly status?: number;
  public readonly retryAfter?: number;
  public readonly userMessage: string;

  constructor(code: PhotoStudioErrorCode, opts?: { status?: number; retryAfter?: number }) {
    const userMessage = mapCutoutErrorToZhMessage(code);
    super(userMessage);
    this.name = 'PhotoStudioApiError';
    this.code = code;
    this.status = opts?.status;
    this.retryAfter = opts?.retryAfter;
    this.userMessage = userMessage;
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
  if (!baseUrl) return null;

  try {
    const res = await fetch(`${baseUrl}/photoStudio/quota`, {
      method: 'GET',
      signal,
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { data?: CutoutQuota };
    return json.data ?? parseQuotaFromHeaders(res.headers);
  } catch {
    return null;
  }
}

export async function requestBackgroundRemoval(
  imageBlob: Blob,
  externalSignal?: AbortSignal,
  timeoutMs = 30_000,
): Promise<{ pngBlob: Blob; quota: CutoutQuota | null }> {
  const baseUrl = getPhotoStudioBaseUrl();
  if (!baseUrl) {
    throw new PhotoStudioApiError('MISSING_CONFIG');
  }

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
      throw new PhotoStudioApiError('ABORTED');
    }
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  try {
    const form = new FormData();
    const ext = imageBlob.type === 'image/png' ? 'png' : 'jpg';
    form.append('image', imageBlob, `photo.${ext}`);

    const res = await fetch(`${baseUrl}/photoStudio/removeBg`, {
      method: 'POST',
      body: form,
      signal: controller.signal,
    });

    const headerQuota = parseQuotaFromHeaders(res.headers);

    if (!res.ok) {
      let serverCode: string | undefined;
      try {
        const errJson = (await res.json()) as { error?: { code?: string } };
        serverCode = errJson.error?.code;
      } catch {
        // Non-JSON error body
      }
      const retryAfterRaw = res.headers.get('Retry-After');
      const retryAfter = retryAfterRaw ? Number.parseInt(retryAfterRaw, 10) : undefined;
      const mapped = mapServerErrorCode(res.status, serverCode);
      throw new PhotoStudioApiError(mapped, {
        status: res.status,
        retryAfter: Number.isFinite(retryAfter) ? retryAfter : undefined,
      });
    }

    const pngBlob = await res.blob();
    return { pngBlob, quota: headerQuota };
  } catch (err) {
    if (err instanceof PhotoStudioApiError) throw err;
    if (controller.signal.aborted) {
      throw new PhotoStudioApiError(timedOut ? 'TIMEOUT' : 'ABORTED');
    }
    throw new PhotoStudioApiError('NETWORK');
  } finally {
    window.clearTimeout(timeoutId);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}
