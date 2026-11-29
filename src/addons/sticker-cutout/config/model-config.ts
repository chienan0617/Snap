import type { CutoutEngine, StickerPostProcessOptions } from '../types/cutout.types';

/**
 * Master frontend feature flag for the local SAM 2.1 interactive cutout model.
 * Keep `false` to lock the frontend UI/UX and runtime strictly to the Cloudflare AI service.
 */
export const ENABLE_LOCAL_CUTOUT_MODEL = false as boolean;

export const DEFAULT_HF_SAM2_MODEL_ID = 'onnx-community/sam2.1-hiera-tiny-ONNX';
export const ENGINE_PREFERENCE_STORAGE_KEY = 'ca_studio:sticker_engine';

function parseOptionalHttpUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    return parsed.toString().replace(/\/+$/, '');
  } catch {
    return null;
  }
}

function readEnv(key: string): string | undefined {
  if (typeof import.meta !== 'undefined' && import.meta.env) {
    const record = import.meta.env as Record<string, string | undefined>;
    return record[key];
  }
  return undefined;
}

const resolvedHfModelId = (() => {
  const raw = readEnv('VITE_SAM_HF_MODEL_ID');
  return typeof raw === 'string' && raw.trim().length > 0 ? raw.trim() : DEFAULT_HF_SAM2_MODEL_ID;
})();

const defaultPostProcess: StickerPostProcessOptions = {
  outlineWidthPx: 8,
  outlineColor: '#FFFFFF',
  featherRadiusPx: 1,
  tightCrop: true,
  paddingPx: 12,
};

export const STICKER_CUTOUT_CONFIG = {
  defaultHfModelId: resolvedHfModelId,
  r2BaseUrl: parseOptionalHttpUrl(readEnv('VITE_SAM_MODEL_BASE_URL')),
  r2ProbeTimeoutMs: 4000,
  maxEncodeDimensionDesktop: 1536,
  maxEncodeDimensionLowRam: 1024,
  cloudflareTimeoutMs: 120_000,
  cloudflareUploadMaxEdge: 1280,
  defaultEngine: 'cloudflare-auto' as CutoutEngine,
  defaultPostProcess,
} as const;

export function getApiBaseUrl(): string {
  const casUrl = parseOptionalHttpUrl(readEnv('VITE_CAS_API_BASE_URL'));
  if (casUrl) return casUrl;
  const apiUrl = parseOptionalHttpUrl(readEnv('VITE_API_BASE_URL'));
  return apiUrl ?? '';
}

export function loadSavedEnginePreference(fallback: CutoutEngine = STICKER_CUTOUT_CONFIG.defaultEngine): CutoutEngine {
  if (!ENABLE_LOCAL_CUTOUT_MODEL) {
    return 'cloudflare-auto';
  }
  try {
    if (typeof localStorage === 'undefined') return fallback;
    const raw = localStorage.getItem(ENGINE_PREFERENCE_STORAGE_KEY);
    if (raw === 'local-sam2' || raw === 'cloudflare-auto') {
      return raw;
    }
    return fallback;
  } catch {
    return fallback;
  }
}

export function saveEnginePreference(engine: CutoutEngine): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(ENGINE_PREFERENCE_STORAGE_KEY, engine);
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}
