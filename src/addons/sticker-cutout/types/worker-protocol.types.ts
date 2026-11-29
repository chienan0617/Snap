import type {
  CutoutError,
  LocalRuntimeBackend,
  MaskCandidate,
  ModelLoadProgress,
  ModelSource,
  PointPrompt,
} from './cutout.types';

export type WorkerRequestMessage =
  | {
      type: 'INIT_MODEL';
      requestId: string;
      preferredBackend: LocalRuntimeBackend;
      r2BaseUrl: string | null;
      hfModelId: string;
      r2ProbeTimeoutMs: number;
    }
  | {
      type: 'ENCODE_IMAGE';
      requestId: string;
      /** RGBA ImageData buffer of downscaled image (<= maxEncodeDimension long edge) */
      rgbaBuffer: ArrayBuffer;
      width: number;
      height: number;
    }
  | {
      type: 'DECODE_MASK';
      requestId: string;
      points: Pick<PointPrompt, 'x' | 'y' | 'label'>[];
    }
  | {
      type: 'RESET_IMAGE';
      requestId: string;
    };

export type WorkerResponseMessage =
  | {
      type: 'MODEL_PROGRESS';
      requestId: string;
      progress: ModelLoadProgress;
    }
  | {
      type: 'MODEL_SOURCE_FALLBACK';
      requestId: string;
      from: ModelSource;
      to: ModelSource;
      reason: string;
    }
  | {
      type: 'MODEL_READY';
      requestId: string;
      backend: LocalRuntimeBackend;
      source: ModelSource;
    }
  | {
      type: 'IMAGE_ENCODED';
      requestId: string;
      width: number;
      height: number;
      encodeMs: number;
    }
  | {
      type: 'MASK_RESULT';
      requestId: string;
      candidates: MaskCandidate[];
      recommendedIndex: 0 | 1 | 2;
      decodeMs: number;
    }
  | {
      type: 'RESET_DONE';
      requestId: string;
    }
  | {
      type: 'ERROR';
      requestId: string;
      error: CutoutError;
    };
