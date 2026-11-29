import { useCallback, useEffect, useRef, useState } from 'react';
import { debugLogger } from '../../../services/debugLogger';
import {
  getApiBaseUrl,
  loadSavedEnginePreference,
  saveEnginePreference,
  STICKER_CUTOUT_CONFIG,
} from '../config/model-config';
import {
  CloudflareAdapterError,
  fetchCloudflareQuota,
  removeBackgroundViaCloudflare,
} from '../services/cloudflare-adapter';
import { detectDeviceCapability } from '../services/device-capability';
import {
  compositeSticker,
  downscaleImageForEncoding,
  encodeSourceForCloudflare,
  extractAlphaMaskCandidate,
  MaskCompositorError,
} from '../services/mask-compositor';
import type {
  CloudflareQuotaInfo,
  CutoutEngine,
  CutoutError,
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
} from '../types/cutout.types';
import type { WorkerRequestMessage, WorkerResponseMessage } from '../types/worker-protocol.types';

export interface StickerCutoutState {
  engine: CutoutEngine;
  hasStarted: boolean;
  status: CutoutStatus;
  runtimeBackend: LocalRuntimeBackend | null;
  modelSource: ModelSource | null;
  fallbackNotice: string | null;
  loadProgress: ModelLoadProgress | null;
  sourceImageElement: HTMLImageElement | null;
  points: PointPrompt[];
  activePointLabel: PointLabel;
  candidates: MaskCandidate[];
  selectedGranularity: MaskGranularity;
  activeMask: MaskCandidate | null;
  cloudPngBlob: Blob | null;
  cloudPreviewUrl: string | null;
  cloudPreviewImage: HTMLImageElement | null;
  postProcessOptions: StickerPostProcessOptions;
  quota: CloudflareQuotaInfo | null;
  error: CutoutError | null;
  isExporting: boolean;
}

export interface StickerCutoutActions {
  startCloudflareCutout: (options?: { force?: boolean }) => Promise<void>;
  startLocalSam2: () => Promise<void>;
  resetToModePicker: () => void;
  setEngine: (engine: CutoutEngine) => void;
  setActivePointLabel: (label: PointLabel) => void;
  addPoint: (x: number, y: number, label: PointLabel) => void;
  undoPoint: () => void;
  clearPoints: () => void;
  setSelectedGranularity: (granularity: MaskGranularity) => void;
  updatePostProcessOptions: (patch: Partial<StickerPostProcessOptions>) => void;
  runCloudflareCutout: () => Promise<void>;
  retryCurrentEngine: () => void;
  exportSticker: () => Promise<StickerResult>;
}

let reqSeq = 0;
function createRequestId(prefix: string): string {
  reqSeq += 1;
  return `${prefix}_${Date.now().toString(36)}_${reqSeq}`;
}

function resolveSourceImageElement(
  source: StickerCutoutModalProps['sourceImage'],
): Promise<{ img: HTMLImageElement; objectUrlToRevoke: string | null }> {
  return new Promise((resolve, reject) => {
    if (!source) {
      reject(new Error('No source image provided'));
      return;
    }

    if (typeof HTMLImageElement !== 'undefined' && source instanceof HTMLImageElement) {
      if (source.complete && source.naturalWidth > 0) {
        resolve({ img: source, objectUrlToRevoke: null });
        return;
      }
      source.onload = () => resolve({ img: source, objectUrlToRevoke: null });
      source.onerror = () => reject(new Error('Failed to load HTMLImageElement'));
      return;
    }

    const img = new Image();
    let objectUrlToRevoke: string | null = null;
    if (typeof Blob !== 'undefined' && source instanceof Blob) {
      objectUrlToRevoke = URL.createObjectURL(source);
      img.src = objectUrlToRevoke;
    } else if (typeof source === 'string') {
      img.crossOrigin = 'anonymous';
      img.src = source;
    } else {
      reject(new Error('Unsupported sourceImage input'));
      return;
    }

    img.onload = () => resolve({ img, objectUrlToRevoke });
    img.onerror = () => {
      if (objectUrlToRevoke) URL.revokeObjectURL(objectUrlToRevoke);
      reject(new Error('無法解碼選擇的圖片檔案。'));
    };
  });
}

function loadBlobToImage(blob: Blob): Promise<{ img: HTMLImageElement; url: string }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => resolve({ img, url });
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('無法讀取去背後的透明 PNG 影像。'));
    };
    img.src = url;
  });
}

export interface UseStickerCutoutHookOptions {
  defaultEngine?: CutoutEngine;
  onQuotaUpdated?: (quota: CloudflareQuotaInfo) => void;
  workerFactory?: () => Worker;
}

export function useStickerCutout(
  sourceImage: StickerCutoutModalProps['sourceImage'],
  hookOptions?: UseStickerCutoutHookOptions,
): { state: StickerCutoutState; actions: StickerCutoutActions } {
  const [engine, setEngineState] = useState<CutoutEngine>(() =>
    loadSavedEnginePreference(hookOptions?.defaultEngine ?? STICKER_CUTOUT_CONFIG.defaultEngine),
  );
  const [hasStarted, setHasStarted] = useState(false);
  const [status, setStatus] = useState<CutoutStatus>('idle');
  const [runtimeBackend, setRuntimeBackend] = useState<LocalRuntimeBackend | null>(null);
  const [modelSource, setModelSource] = useState<ModelSource | null>(null);
  const [fallbackNotice, setFallbackNotice] = useState<string | null>(null);
  const [loadProgress, setLoadProgress] = useState<ModelLoadProgress | null>(null);
  const [sourceImageElement, setSourceImageElement] = useState<HTMLImageElement | null>(null);

  const [points, setPoints] = useState<PointPrompt[]>([]);
  const [activePointLabel, setActivePointLabel] = useState<PointLabel>(1);
  const [candidates, setCandidates] = useState<MaskCandidate[]>([]);
  const [selectedGranularity, setSelectedGranularity] = useState<MaskGranularity>(1);

  const [cloudPngBlob, setCloudPngBlob] = useState<Blob | null>(null);
  const [cloudPreviewUrl, setCloudPreviewUrl] = useState<string | null>(null);
  const [cloudPreviewImage, setCloudPreviewImage] = useState<HTMLImageElement | null>(null);
  const [postProcessOptions, setPostProcessOptions] = useState<StickerPostProcessOptions>({
    ...STICKER_CUTOUT_CONFIG.defaultPostProcess,
  });
  const [quota, setQuota] = useState<CloudflareQuotaInfo | null>(null);
  const [error, setError] = useState<CutoutError | null>(null);
  const [isExporting, setIsExporting] = useState(false);

  const workerRef = useRef<Worker | null>(null);
  const modelReadyRef = useRef(false);
  const imageEncodedRef = useRef(false);
  const initPromiseRef = useRef<Promise<void> | null>(null);
  const sourceObjectUrlRef = useRef<string | null>(null);
  const sourceImageElementRef = useRef<HTMLImageElement | null>(null);
  const cloudObjectUrlRef = useRef<string | null>(null);
  const cloudPreviewImageRef = useRef<HTMLImageElement | null>(null);
  const cloudPngBlobRef = useRef<Blob | null>(null);
  const cloudAbortRef = useRef<AbortController | null>(null);
  const latestDecodeRequestIdRef = useRef<string | null>(null);
  const runTokenRef = useRef(0);
  const unmountedRef = useRef(false);
  const activeEngineRef = useRef<CutoutEngine>(engine);
  const hasStartedRef = useRef<boolean>(false);

  const onQuotaUpdatedRef = useRef(hookOptions?.onQuotaUpdated);
  const workerFactoryRef = useRef(hookOptions?.workerFactory);
  useEffect(() => {
    onQuotaUpdatedRef.current = hookOptions?.onQuotaUpdated;
    workerFactoryRef.current = hookOptions?.workerFactory;
  });

  const terminateWorker = useCallback(() => {
    if (workerRef.current) {
      workerRef.current.terminate();
      workerRef.current = null;
    }
    modelReadyRef.current = false;
    imageEncodedRef.current = false;
    initPromiseRef.current = null;
  }, []);

  const revokeCloudPreview = useCallback(() => {
    if (cloudObjectUrlRef.current) {
      URL.revokeObjectURL(cloudObjectUrlRef.current);
      cloudObjectUrlRef.current = null;
    }
    cloudPreviewImageRef.current = null;
    cloudPngBlobRef.current = null;
    setCloudPreviewUrl(null);
    setCloudPreviewImage(null);
    setCloudPngBlob(null);
  }, []);

  const ensureWorkerReadyAndEncode = useCallback(
    async (img: HTMLImageElement, isStale: () => boolean) => {
      if (typeof Worker === 'undefined' && !workerFactoryRef.current) {
        const unsupportedErr: CutoutError = {
          code: 'WORKER_CRASHED',
          message: '目前環境不支援 Web Worker 本機推論，請改用 Cloudflare 一鍵去背。',
          recoverable: true,
          suggestEngine: 'cloudflare-auto',
          stage: 'useStickerCutout -> Worker',
        };
        setError(unsupportedErr);
        setStatus('error');
        return;
      }

      if (!workerRef.current) {
        const worker = workerFactoryRef.current
          ? workerFactoryRef.current()
          : new Worker(new URL('../workers/sam2.worker.ts', import.meta.url), {
              type: 'module',
            });

        worker.onerror = (ev) => {
          const workerErr: CutoutError = {
            code: 'WORKER_CRASHED',
            message: '本機 SAM 2.1 推論執行緒意外中止，建議改用 Cloudflare 一鍵去背。',
            recoverable: true,
            suggestEngine: 'cloudflare-auto',
            stage: 'sam2.worker -> onerror',
            reason: ev.message || 'Unhandled Worker error',
          };
          debugLogger.error('cutout.sam2', 'worker.onerror', workerErr.message, workerErr.reason);
          terminateWorker();
          if (!unmountedRef.current && hasStartedRef.current && activeEngineRef.current === 'local-sam2') {
            setError(workerErr);
            setStatus('error');
          }
        };

        workerRef.current = worker;
      }

      const worker = workerRef.current;

      const sendEncode = async () => {
        if (isStale() || !workerRef.current) return;
        setStatus('encoding-image');
        const cap = await detectDeviceCapability();
        if (isStale() || !workerRef.current) return;

        const { imageData, width, height } = downscaleImageForEncoding(img, cap.maxEncodeDimension);
        const encodeReqId = createRequestId('enc');
        const rgbaCopy = new Uint8ClampedArray(imageData.data);
        const msg: WorkerRequestMessage = {
          type: 'ENCODE_IMAGE',
          requestId: encodeReqId,
          rgbaBuffer: rgbaCopy.buffer,
          width,
          height,
        };
        workerRef.current.postMessage(msg, { transfer: [rgbaCopy.buffer] });
      };

      worker.onmessage = (event: MessageEvent<WorkerResponseMessage>) => {
        if (unmountedRef.current) return;
        const msg = event.data;
        if (!msg) return;

        const samActive = hasStartedRef.current && activeEngineRef.current === 'local-sam2';

        switch (msg.type) {
          case 'MODEL_PROGRESS':
            setLoadProgress(msg.progress);
            break;
          case 'MODEL_SOURCE_FALLBACK':
            setFallbackNotice('R2 鏡像逾時或不可用，已自動改由 Hugging Face CDN 下載權重。');
            debugLogger.warn('cutout.sam2', 'modelSourceFallback', '自動切換模型下載來源', msg.reason);
            break;
          case 'MODEL_READY':
            modelReadyRef.current = true;
            setRuntimeBackend(msg.backend);
            setModelSource(msg.source);
            setLoadProgress(null);
            debugLogger.info('cutout.sam2', 'MODEL_READY', `SAM 2.1 就緒 (${msg.backend} / ${msg.source})`);
            if (samActive && !isStale()) {
              void sendEncode();
            }
            break;
          case 'IMAGE_ENCODED':
            imageEncodedRef.current = true;
            debugLogger.info(
              'cutout.sam2',
              'IMAGE_ENCODED',
              `圖片特徵編碼完成 (${msg.width}×${msg.height}, ${msg.encodeMs}ms)`,
            );
            if (samActive && !isStale()) {
              setStatus('ready');
              setError(null);
            }
            break;
          case 'MASK_RESULT':
            if (!samActive) return;
            // Guard against stale async decode responses during rapid clicking
            if (
              latestDecodeRequestIdRef.current !== null &&
              msg.requestId !== latestDecodeRequestIdRef.current
            ) {
              return;
            }
            setCandidates(msg.candidates);
            setSelectedGranularity(msg.recommendedIndex);
            setStatus('ready');
            setError(null);
            break;
          case 'ERROR':
            debugLogger.error('cutout.sam2', msg.error.stage ?? msg.error.code, msg.error.message, msg.error.reason);
            if (samActive && !isStale()) {
              setError(msg.error);
              setStatus('error');
            }
            break;
          case 'RESET_DONE':
            break;
        }
      };

      if (modelReadyRef.current) {
        if (imageEncodedRef.current) {
          setStatus('ready');
          setError(null);
          return;
        }
        await sendEncode();
        return;
      }

      if (!initPromiseRef.current) {
        initPromiseRef.current = (async () => {
          setStatus('loading-model');
          const cap = await detectDeviceCapability();
          if (isStale() || !workerRef.current) {
            initPromiseRef.current = null;
            return;
          }

          const initReqId = createRequestId('init');
          const initMsg: WorkerRequestMessage = {
            type: 'INIT_MODEL',
            requestId: initReqId,
            preferredBackend: cap.recommendedBackend,
            r2BaseUrl: STICKER_CUTOUT_CONFIG.r2BaseUrl,
            hfModelId: STICKER_CUTOUT_CONFIG.defaultHfModelId,
            r2ProbeTimeoutMs: STICKER_CUTOUT_CONFIG.r2ProbeTimeoutMs,
          };
          workerRef.current.postMessage(initMsg);
        })();
      } else {
        setStatus('loading-model');
      }
      await initPromiseRef.current;
    },
    [terminateWorker],
  );

  const runCloudflareOnElement = useCallback(
    async (img: HTMLImageElement, isStale: () => boolean) => {
      cloudAbortRef.current?.abort();
      const controller = new AbortController();
      cloudAbortRef.current = controller;

      setStatus('cloud-processing');
      setError(null);
      revokeCloudPreview();

      try {
        const compressedBlob = await encodeSourceForCloudflare(
          img,
          STICKER_CUTOUT_CONFIG.cloudflareUploadMaxEdge,
        );
        if (isStale()) return;

        const apiBaseUrl = getApiBaseUrl();
        const outcome = await removeBackgroundViaCloudflare(
          apiBaseUrl,
          compressedBlob,
          controller.signal,
        );
        if (isStale()) return;

        if (outcome.quota) {
          setQuota(outcome.quota);
          onQuotaUpdatedRef.current?.(outcome.quota);
        }

        const loaded = await loadBlobToImage(outcome.pngBlob);
        if (isStale()) {
          URL.revokeObjectURL(loaded.url);
          return;
        }

        cloudObjectUrlRef.current = loaded.url;
        cloudPreviewImageRef.current = loaded.img;
        cloudPngBlobRef.current = outcome.pngBlob;
        setCloudPngBlob(outcome.pngBlob);
        setCloudPreviewUrl(loaded.url);
        setCloudPreviewImage(loaded.img);
        setStatus('cloud-ready');
      } catch (err) {
        if (isStale()) return;
        if (err instanceof DOMException && err.name === 'AbortError') return;
        if (err instanceof Error && err.name === 'AbortError') return;

        if (err instanceof CloudflareAdapterError) {
          debugLogger.error(
            'cutout.cloudflare',
            err.cutoutError.stage ?? err.cutoutError.code,
            err.cutoutError.message,
            err.cutoutError.reason,
            {
              url: err.cutoutError.url,
              status: err.cutoutError.status,
              requestId: err.cutoutError.requestId,
              durationMs: err.cutoutError.durationMs,
            },
          );
          setError(err.cutoutError);
        } else {
          const reason = err instanceof Error ? err.message : String(err);
          const fallbackErr: CutoutError = {
            code: 'CLOUDFLARE_API_ERROR',
            message: 'Cloudflare 一鍵去背失敗，建議改用免費「本機 SAM 2.1 手動點選」。',
            recoverable: true,
            suggestEngine: 'local-sam2',
            stage: 'runCloudflareCutout',
            reason,
          };
          debugLogger.error('cutout.cloudflare', 'runCloudflareCutout', fallbackErr.message, reason);
          setError(fallbackErr);
        }
        setStatus('error');
      } finally {
        if (cloudAbortRef.current === controller) {
          cloudAbortRef.current = null;
        }
      }
    },
    [revokeCloudPreview],
  );

  // Read-only quota check when modal opens so users see remaining daily quota before deciding
  useEffect(() => {
    if (!sourceImage) return;
    const controller = new AbortController();
    const apiBaseUrl = getApiBaseUrl();
    if (!apiBaseUrl) return () => controller.abort();

    void fetchCloudflareQuota(apiBaseUrl, controller.signal).then((q) => {
      if (q && !controller.signal.aborted) {
        setQuota(q);
        onQuotaUpdatedRef.current?.(q);
      }
    });
    return () => controller.abort();
  }, [sourceImage]);

  // Decode sourceImage locally ONLY — NEVER auto-run Cloudflare AI or auto-download SAM 2.1 on open
  useEffect(() => {
    let cancelled = false;
    runTokenRef.current += 1;
    cloudAbortRef.current?.abort();
    imageEncodedRef.current = false;
    hasStartedRef.current = false;
    latestDecodeRequestIdRef.current = null;

    if (!sourceImage) {
      if (sourceObjectUrlRef.current) {
        URL.revokeObjectURL(sourceObjectUrlRef.current);
        sourceObjectUrlRef.current = null;
      }
      sourceImageElementRef.current = null;
      queueMicrotask(() => {
        if (cancelled) return;
        revokeCloudPreview();
        setSourceImageElement(null);
        setPoints([]);
        setCandidates([]);
        setError(null);
        setHasStarted(false);
        setStatus('idle');
      });
      return () => {
        cancelled = true;
      };
    }

    const decodeOnly = async () => {
      await Promise.resolve();
      if (cancelled) return;

      revokeCloudPreview();
      setError(null);
      setPoints([]);
      setCandidates([]);
      setHasStarted(false);
      setStatus('idle');
      setPostProcessOptions({ ...STICKER_CUTOUT_CONFIG.defaultPostProcess });

      try {
        const { img, objectUrlToRevoke } = await resolveSourceImageElement(sourceImage);
        if (cancelled) {
          if (objectUrlToRevoke) URL.revokeObjectURL(objectUrlToRevoke);
          return;
        }
        if (sourceObjectUrlRef.current && sourceObjectUrlRef.current !== objectUrlToRevoke) {
          URL.revokeObjectURL(sourceObjectUrlRef.current);
        }
        sourceObjectUrlRef.current = objectUrlToRevoke;
        sourceImageElementRef.current = img;
        setSourceImageElement(img);
      } catch (err) {
        if (cancelled) return;
        const reason = err instanceof Error ? err.message : String(err);
        setError({
          code: 'ENCODE_FAILED',
          message: '無法讀取選擇的圖片，請確認格式為 JPG、PNG 或 WebP。',
          recoverable: true,
          stage: 'resolveSourceImage',
          reason,
        });
        setStatus('error');
      }
    };

    void decodeOnly();

    return () => {
      cancelled = true;
      cloudAbortRef.current?.abort();
    };
  }, [sourceImage, revokeCloudPreview]);

  // Full cleanup on hook unmount
  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      runTokenRef.current += 1;
      cloudAbortRef.current?.abort();
      terminateWorker();
      if (sourceObjectUrlRef.current) {
        URL.revokeObjectURL(sourceObjectUrlRef.current);
        sourceObjectUrlRef.current = null;
      }
      if (cloudObjectUrlRef.current) {
        URL.revokeObjectURL(cloudObjectUrlRef.current);
        cloudObjectUrlRef.current = null;
      }
    };
  }, [terminateWorker]);

  const startCloudflareCutout = useCallback(
    async (options?: { force?: boolean }) => {
      const img = sourceImageElementRef.current;
      if (!img) return;

      runTokenRef.current += 1;
      const myToken = runTokenRef.current;
      const isStale = () => unmountedRef.current || runTokenRef.current !== myToken;

      saveEnginePreference('cloudflare-auto');
      activeEngineRef.current = 'cloudflare-auto';
      hasStartedRef.current = true;
      setEngineState('cloudflare-auto');
      setHasStarted(true);
      setError(null);

      // Reuse already-fetched Cloudflare result for this same photo without consuming extra quota
      if (!options?.force && cloudPreviewImageRef.current && cloudPngBlobRef.current) {
        setStatus('cloud-ready');
        return;
      }

      await runCloudflareOnElement(img, isStale);
    },
    [runCloudflareOnElement],
  );

  const startLocalSam2 = useCallback(async () => {
    const img = sourceImageElementRef.current;
    if (!img) return;

    cloudAbortRef.current?.abort();
    runTokenRef.current += 1;
    const myToken = runTokenRef.current;
    const isStale = () => unmountedRef.current || runTokenRef.current !== myToken;

    saveEnginePreference('local-sam2');
    activeEngineRef.current = 'local-sam2';
    hasStartedRef.current = true;
    setEngineState('local-sam2');
    setHasStarted(true);
    setError(null);

    await ensureWorkerReadyAndEncode(img, isStale);
  }, [ensureWorkerReadyAndEncode]);

  const resetToModePicker = useCallback(() => {
    runTokenRef.current += 1;
    cloudAbortRef.current?.abort();
    hasStartedRef.current = false;
    setHasStarted(false);
    setError(null);
    setStatus('idle');
  }, []);

  const dispatchDecode = useCallback((nextPoints: PointPrompt[]) => {
    if (nextPoints.length === 0) {
      latestDecodeRequestIdRef.current = createRequestId('clr');
      setCandidates([]);
      setStatus('ready');
      return;
    }
    if (!workerRef.current || !imageEncodedRef.current) return;

    const reqId = createRequestId('dec');
    latestDecodeRequestIdRef.current = reqId;
    setStatus('decoding-mask');
    const msg: WorkerRequestMessage = {
      type: 'DECODE_MASK',
      requestId: reqId,
      points: nextPoints.map(({ x, y, label }) => ({ x, y, label })),
    };
    workerRef.current.postMessage(msg);
  }, []);

  const setEngine = useCallback(
    (nextEngine: CutoutEngine) => {
      if (nextEngine === 'cloudflare-auto') {
        void startCloudflareCutout();
      } else {
        void startLocalSam2();
      }
    },
    [startCloudflareCutout, startLocalSam2],
  );

  const addPoint = useCallback(
    (x: number, y: number, label: PointLabel) => {
      if (activeEngineRef.current !== 'local-sam2' || !hasStartedRef.current || !imageEncodedRef.current) {
        return;
      }
      const clamped: PointPrompt = {
        id: createRequestId('pt'),
        x: Math.max(0, Math.min(1, x)),
        y: Math.max(0, Math.min(1, y)),
        label,
      };
      setPoints((prev) => {
        const next = [...prev, clamped];
        dispatchDecode(next);
        return next;
      });
    },
    [dispatchDecode],
  );

  const undoPoint = useCallback(() => {
    if (activeEngineRef.current !== 'local-sam2') return;
    setPoints((prev) => {
      if (prev.length === 0) return prev;
      const next = prev.slice(0, -1);
      dispatchDecode(next);
      return next;
    });
  }, [dispatchDecode]);

  const clearPoints = useCallback(() => {
    latestDecodeRequestIdRef.current = createRequestId('clr');
    setPoints([]);
    setCandidates([]);
    if (activeEngineRef.current === 'local-sam2' && imageEncodedRef.current) {
      setStatus('ready');
    }
  }, []);

  const updatePostProcessOptions = useCallback((patch: Partial<StickerPostProcessOptions>) => {
    setPostProcessOptions((prev) => ({ ...prev, ...patch }));
  }, []);

  const runCloudflareCutout = useCallback(async () => {
    await startCloudflareCutout({ force: true });
  }, [startCloudflareCutout]);

  const retryCurrentEngine = useCallback(() => {
    if (activeEngineRef.current === 'cloudflare-auto') {
      void startCloudflareCutout({ force: true });
    } else {
      imageEncodedRef.current = false;
      void startLocalSam2();
    }
  }, [startCloudflareCutout, startLocalSam2]);

  const activeMask =
    candidates.find((c) => c.index === selectedGranularity) ?? candidates[0] ?? null;

  const exportSticker = useCallback(async (): Promise<StickerResult> => {
    const startedAt = performance.now();
    setIsExporting(true);
    setStatus('compositing');

    try {
      if (engine === 'cloudflare-auto') {
        if (!cloudPreviewImage || !cloudPngBlob) {
          throw new MaskCompositorError({
            code: 'EMPTY_MASK',
            message: 'Cloudflare 尚未產生去背結果，請先執行去背再匯出。',
            recoverable: true,
            stage: 'exportSticker -> cloudflare',
          });
        }
        const alphaMask = extractAlphaMaskCandidate(cloudPreviewImage);
        const composited = await compositeSticker(cloudPreviewImage, alphaMask, postProcessOptions);
        setStatus('cloud-ready');
        return {
          ...composited,
          rawPngBlob: cloudPngBlob,
          postProcessOptions,
          engineUsed: 'cloudflare-auto',
          durationMs: Math.round(performance.now() - startedAt),
        };
      }

      if (!sourceImageElement || !activeMask) {
        throw new MaskCompositorError({
          code: 'EMPTY_MASK',
          message: '請先點擊圖片中要保留的主體部位，再製作去背貼圖。',
          recoverable: true,
          stage: 'exportSticker -> local-sam2',
        });
      }

      const rawCutout = await compositeSticker(sourceImageElement, activeMask, {
        ...postProcessOptions,
        outlineWidthPx: 0,
      });
      const styled =
        postProcessOptions.outlineWidthPx > 0
          ? await compositeSticker(sourceImageElement, activeMask, postProcessOptions)
          : rawCutout;

      setStatus('ready');
      return {
        ...styled,
        rawPngBlob: rawCutout.blob,
        postProcessOptions,
        engineUsed: 'local-sam2',
        runtimeBackend: runtimeBackend ?? undefined,
        durationMs: Math.round(performance.now() - startedAt),
      };
    } catch (err) {
      setStatus(engine === 'cloudflare-auto' ? 'cloud-ready' : 'ready');
      if (err instanceof MaskCompositorError) {
        setError(err.cutoutError);
        throw err;
      }
      const wrapped: CutoutError = {
        code: 'ENCODE_FAILED',
        message: '合成去背貼圖時發生錯誤，請重試。',
        recoverable: true,
        stage: 'exportSticker',
        reason: err instanceof Error ? err.message : String(err),
      };
      setError(wrapped);
      throw err;
    } finally {
      setIsExporting(false);
    }
  }, [
    activeMask,
    cloudPngBlob,
    cloudPreviewImage,
    engine,
    postProcessOptions,
    runtimeBackend,
    sourceImageElement,
  ]);

  return {
    state: {
      engine,
      hasStarted,
      status,
      runtimeBackend,
      modelSource,
      fallbackNotice,
      loadProgress,
      sourceImageElement,
      points,
      activePointLabel,
      candidates,
      selectedGranularity,
      activeMask,
      cloudPngBlob,
      cloudPreviewUrl,
      cloudPreviewImage,
      postProcessOptions,
      quota,
      error,
      isExporting,
    },
    actions: {
      startCloudflareCutout,
      startLocalSam2,
      resetToModePicker,
      setEngine,
      setActivePointLabel,
      addPoint,
      undoPoint,
      clearPoints,
      setSelectedGranularity,
      updatePostProcessOptions,
      runCloudflareCutout,
      retryCurrentEngine,
      exportSticker,
    },
  };
}
