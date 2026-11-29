import type { ModelSource } from '../types/cutout.types';

export const HUGGING_FACE_REMOTE_HOST = 'https://huggingface.co/';

export interface ModelSourceResolution {
  source: ModelSource;
  remoteHost: string;
  fallbackReason?: string;
}

function formatHttpProbeUrl(r2BaseUrl: string, hfModelId: string): string {
  const normalizedBase = r2BaseUrl.replace(/\/+$/, '');
  const normalizedModel = hfModelId.replace(/^\/+|\/+$/g, '');
  return `${normalizedBase}/${normalizedModel}/resolve/main/config.json`;
}

/**
 * Probes the optional Cloudflare R2 mirror first (`config.json` HEAD or 1-byte Range GET)
 * and transparently falls back to Hugging Face CDN on null config, timeout, CORS, or 4xx/5xx.
 */
export async function resolveModelSource(
  r2BaseUrl: string | null,
  hfModelId: string,
  timeoutMs: number,
  fetchImpl: typeof fetch = fetch,
): Promise<ModelSourceResolution> {
  const trimmedBase = r2BaseUrl?.trim().replace(/\/+$/, '') ?? '';
  if (!trimmedBase) {
    return {
      source: 'huggingface',
      remoteHost: HUGGING_FACE_REMOTE_HOST,
    };
  }

  const probeUrl = formatHttpProbeUrl(trimmedBase, hfModelId);
  const controller = new AbortController();
  let timedOut = false;
  const timer = globalThis.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, Math.max(100, timeoutMs));

  try {
    let res = await fetchImpl(probeUrl, {
      method: 'HEAD',
      signal: controller.signal,
    });

    if (res.status === 405) {
      res = await fetchImpl(probeUrl, {
        method: 'GET',
        headers: { Range: 'bytes=0-0' },
        signal: controller.signal,
      });
    }

    if (res.ok || res.status === 206) {
      return {
        source: 'r2',
        remoteHost: `${trimmedBase}/`,
      };
    }

    return {
      source: 'huggingface',
      remoteHost: HUGGING_FACE_REMOTE_HOST,
      fallbackReason: `R2 endpoint returned HTTP ${res.status}`,
    };
  } catch (err) {
    const fallbackReason = timedOut
      ? `R2 probe timed out after ${timeoutMs}ms`
      : err instanceof Error
        ? err.message
        : String(err);
    return {
      source: 'huggingface',
      remoteHost: HUGGING_FACE_REMOTE_HOST,
      fallbackReason,
    };
  } finally {
    globalThis.clearTimeout(timer);
  }
}
