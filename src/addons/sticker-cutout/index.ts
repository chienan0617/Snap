import { lazy } from 'react';
export { ENABLE_LOCAL_CUTOUT_MODEL } from './config/model-config';

export const LazyStickerCutoutModal = lazy(() =>
  import('./components/StickerCutoutModal').then((m) => ({
    default: m.StickerCutoutModal,
  })),
);

export type {
  CloudflareQuotaInfo,
  CutoutEngine,
  CutoutError,
  CutoutErrorCode,
  CutoutStatus,
  LocalRuntimeBackend,
  MaskCandidate,
  MaskGranularity,
  ModelLoadProgress,
  ModelSource,
  PointLabel,
  PointPrompt,
  StickerCutoutModalProps,
  StickerPostProcessOptions,
  StickerResult,
} from './types/cutout.types';
