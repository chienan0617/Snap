export type CutoutEngine = 'local-sam2' | 'cloudflare-auto';
export type LocalRuntimeBackend = 'webgpu' | 'wasm';
export type ModelSource = 'r2' | 'huggingface';
export type PointLabel = 1 | 0; // 1 = positive (keep), 0 = negative (exclude)
export type MaskGranularity = 0 | 1 | 2; // 0 = fine/part, 1 = medium/region, 2 = whole object

export interface PointPrompt {
  id: string;
  /** Normalized coordinate in [0, 1] relative to image width */
  x: number;
  /** Normalized coordinate in [0, 1] relative to image height */
  y: number;
  label: PointLabel;
}

export interface MaskCandidate {
  index: MaskGranularity;
  /** Binary or soft alpha mask flattened to width * height (values 0..255) */
  data: Uint8ClampedArray;
  width: number;
  height: number;
  iouScore: number;
}

export interface StickerPostProcessOptions {
  /** Sticker outline thickness in px (0..24) */
  outlineWidthPx: number;
  /** Hex color for sticker outline, default '#FFFFFF' */
  outlineColor: string;
  /** Edge feather blur radius in px (0..6) */
  featherRadiusPx: number;
  /** Trim transparent outer margin to tight bounding box (default true) */
  tightCrop: boolean;
  /** Extra padding in px around tight crop (default 12) */
  paddingPx: number;
}

export interface StickerResult {
  blob: Blob;
  dataUrl: string;
  width: number;
  height: number;
  engineUsed: CutoutEngine;
  runtimeBackend?: LocalRuntimeBackend;
  durationMs: number;
  /** Raw cutout mask blob before outline styling (useful for library re-editing) */
  rawPngBlob?: Blob;
  postProcessOptions?: StickerPostProcessOptions;
}

export interface CloudflareQuotaInfo {
  remaining: number;
  used: number;
  limit: number;
  resetAt?: string;
}

export type CutoutErrorCode =
  | 'MODEL_LOAD_FAILED'
  | 'R2_FETCH_FAILED'
  | 'WEBGPU_INIT_FAILED'
  | 'ENCODE_FAILED'
  | 'DECODE_FAILED'
  | 'EMPTY_MASK'
  | 'CLOUDFLARE_QUOTA_EXCEEDED'
  | 'CLOUDFLARE_API_ERROR'
  | 'WORKER_CRASHED';

export interface CutoutError {
  code: CutoutErrorCode;
  message: string;
  recoverable: boolean;
  suggestEngine?: CutoutEngine;
  stage?: string;
  reason?: string;
  url?: string;
  status?: number;
  requestId?: string;
  durationMs?: number;
}

export interface ModelLoadProgress {
  file: string;
  loadedBytes: number;
  totalBytes: number;
  percent: number; // 0..100
  source: ModelSource;
}

export type CutoutStatus =
  | 'idle'
  | 'loading-model'
  | 'encoding-image'
  | 'ready'
  | 'decoding-mask'
  | 'compositing'
  | 'cloud-processing'
  | 'cloud-ready'
  | 'error';

export interface StickerCutoutModalProps {
  isOpen: boolean;
  sourceImage: HTMLImageElement | File | Blob | string | null;
  onClose: () => void;
  onStickerCreated: (result: StickerResult) => void | Promise<void>;
  /** Optional save-to-library-only handler (preserves CA Studio personal library action) */
  onSaveOnly?: (result: StickerResult) => void | Promise<void>;
  /** Optional PiP layer ID when performing in-place background removal on a placed photo */
  replacePipId?: string | null;
  defaultEngine?: CutoutEngine;
  onQuotaUpdated?: (quota: CloudflareQuotaInfo) => void;
  onOpenDebugLogs?: () => void;
}
