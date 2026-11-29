import {
  AutoProcessor,
  env,
  RawImage,
  Sam2Model,
  type PreTrainedModel,
  type Processor,
  type Tensor,
} from '@huggingface/transformers';
import {
  HUGGING_FACE_REMOTE_HOST,
  resolveModelSource,
} from '../services/model-source-resolver';
import type {
  CutoutError,
  LocalRuntimeBackend,
  MaskCandidate,
  MaskGranularity,
  ModelSource,
} from '../types/cutout.types';
import type { WorkerRequestMessage, WorkerResponseMessage } from '../types/worker-protocol.types';

interface SamProcessorInstance {
  (image: RawImage): Promise<{
    pixel_values: Tensor;
    original_sizes: [number, number][];
    reshaped_input_sizes: [number, number][];
  }>;
  reshape_input_points: (
    points: number[][][],
    originalSizes: [number, number][],
    reshapedInputSizes: [number, number][],
  ) => Tensor;
  post_process_masks: (
    masks: Tensor,
    originalSizes: [number, number][],
    reshapedInputSizes: [number, number][],
    options?: { mask_threshold?: number; binarize?: boolean },
  ) => Promise<Tensor[]>;
  image_processor?: {
    add_input_labels?: (labels: number[][], inputPoints: Tensor) => Tensor;
  };
}

interface Sam2ModelInstance {
  get_image_embeddings: (inputs: { pixel_values: Tensor }) => Promise<Record<string, Tensor>>;
  (inputs: Record<string, unknown>): Promise<{
    iou_scores: Tensor;
    pred_masks: Tensor;
  }>;
}

let loadedModel: (PreTrainedModel & Sam2ModelInstance) | null = null;
let loadedProcessor: (Processor & SamProcessorInstance) | null = null;
let loadedModelId: string | null = null;
let activeBackend: LocalRuntimeBackend = 'wasm';
let activeSource: ModelSource = 'huggingface';

let cachedEmbeddings: Record<string, Tensor> | null = null;
let cachedOriginalSizes: [number, number][] | null = null;
let cachedReshapedSizes: [number, number][] | null = null;
let cachedWidth = 0;
let cachedHeight = 0;

function postWorkerMessage(msg: WorkerResponseMessage, transfer?: Transferable[]): void {
  if (transfer && transfer.length > 0) {
    self.postMessage(msg, { transfer });
  } else {
    self.postMessage(msg);
  }
}

function disposeTensorRecord(record: Record<string, Tensor> | null): void {
  if (!record) return;
  for (const tensor of Object.values(record)) {
    const maybeDisposable = tensor as unknown as { dispose?: () => void };
    if (typeof maybeDisposable.dispose === 'function') {
      try {
        maybeDisposable.dispose();
      } catch {
        // Ignore ONNX Runtime tensor disposal errors
      }
    }
  }
}

function clearCachedImageState(): void {
  disposeTensorRecord(cachedEmbeddings);
  cachedEmbeddings = null;
  cachedOriginalSizes = null;
  cachedReshapedSizes = null;
  cachedWidth = 0;
  cachedHeight = 0;
}

function buildError(
  code: CutoutError['code'],
  message: string,
  reason: string,
  stage: string,
): CutoutError {
  return {
    code,
    message,
    recoverable: true,
    suggestEngine: 'cloudflare-auto',
    stage,
    reason,
  };
}

async function loadSam2WithRetry(
  requestId: string,
  modelId: string,
  preferredBackend: LocalRuntimeBackend,
  initialSource: ModelSource,
  initialRemoteHost: string,
): Promise<{
  model: PreTrainedModel & Sam2ModelInstance;
  processor: Processor & SamProcessorInstance;
  backend: LocalRuntimeBackend;
  source: ModelSource;
}> {
  const fileTotals = new Map<string, number>();
  const fileLoaded = new Map<string, number>();

  const makeProgressCallback = (source: ModelSource) => {
    return (info: { status?: string; file?: string; loaded?: number; total?: number; progress?: number }) => {
      const file = info.file ?? 'model';
      if (typeof info.total === 'number' && info.total > 0) {
        fileTotals.set(file, info.total);
      }
      if (typeof info.loaded === 'number' && info.loaded >= 0) {
        fileLoaded.set(file, info.loaded);
      }

      let totalBytes = 0;
      let loadedBytes = 0;
      for (const v of fileTotals.values()) totalBytes += v;
      for (const v of fileLoaded.values()) loadedBytes += v;

      const percent =
        totalBytes > 0
          ? Math.min(100, Math.max(0, Math.round((loadedBytes / totalBytes) * 100)))
          : typeof info.progress === 'number'
            ? Math.min(100, Math.max(0, Math.round(info.progress)))
            : 0;

      postWorkerMessage({
        type: 'MODEL_PROGRESS',
        requestId,
        progress: {
          file,
          loadedBytes,
          totalBytes,
          percent,
          source,
        },
      });
    };
  };

  let currentSource = initialSource;
  let currentHost = initialRemoteHost;
  let currentBackend = preferredBackend;

  const tryLoad = async () => {
    env.allowLocalModels = false;
    env.allowRemoteModels = true;
    env.useBrowserCache = typeof caches !== 'undefined';
    env.remoteHost = currentHost;

    const dtype = currentBackend === 'webgpu' ? 'fp16' : 'q8';
    const progress_callback = makeProgressCallback(currentSource);

    const [processor, model] = await Promise.all([
      AutoProcessor.from_pretrained(modelId, { progress_callback }),
      Sam2Model.from_pretrained(modelId, {
        device: currentBackend,
        dtype,
        progress_callback,
      }),
    ]);

    return {
      model: model as unknown as PreTrainedModel & Sam2ModelInstance,
      processor: processor as unknown as Processor & SamProcessorInstance,
    };
  };

  try {
    const res = await tryLoad();
    return { ...res, backend: currentBackend, source: currentSource };
  } catch (firstErr) {
    const firstMsg = firstErr instanceof Error ? firstErr.message : String(firstErr);

    // Fallback 1: R2 shard fetch interrupted -> retry against Hugging Face CDN
    if (currentSource === 'r2') {
      currentSource = 'huggingface';
      currentHost = HUGGING_FACE_REMOTE_HOST;
      postWorkerMessage({
        type: 'MODEL_SOURCE_FALLBACK',
        requestId,
        from: 'r2',
        to: 'huggingface',
        reason: firstMsg,
      });
      try {
        const hfRes = await tryLoad();
        return { ...hfRes, backend: currentBackend, source: currentSource };
      } catch (hfOrGpuErr) {
        if (currentBackend !== 'webgpu') {
          throw hfOrGpuErr;
        }
      }
    }

    // Fallback 2: WebGPU driver / shader failure -> downgrade to WASM q8
    if (currentBackend === 'webgpu') {
      currentBackend = 'wasm';
      fileLoaded.clear();
      fileTotals.clear();
      const wasmRes = await tryLoad();
      return { ...wasmRes, backend: currentBackend, source: currentSource };
    }

    throw firstErr;
  }
}

async function handleInitModel(
  msg: Extract<WorkerRequestMessage, { type: 'INIT_MODEL' }>,
): Promise<void> {
  if (loadedModel && loadedProcessor && loadedModelId === msg.hfModelId) {
    postWorkerMessage({
      type: 'MODEL_READY',
      requestId: msg.requestId,
      backend: activeBackend,
      source: activeSource,
    });
    return;
  }

  const resolved = await resolveModelSource(
    msg.r2BaseUrl,
    msg.hfModelId,
    msg.r2ProbeTimeoutMs,
  );
  if (msg.r2BaseUrl && resolved.fallbackReason) {
    postWorkerMessage({
      type: 'MODEL_SOURCE_FALLBACK',
      requestId: msg.requestId,
      from: 'r2',
      to: 'huggingface',
      reason: resolved.fallbackReason,
    });
  }

  try {
    const result = await loadSam2WithRetry(
      msg.requestId,
      msg.hfModelId,
      msg.preferredBackend,
      resolved.source,
      resolved.remoteHost,
    );
    loadedModel = result.model;
    loadedProcessor = result.processor;
    loadedModelId = msg.hfModelId;
    activeBackend = result.backend;
    activeSource = result.source;

    postWorkerMessage({
      type: 'MODEL_READY',
      requestId: msg.requestId,
      backend: activeBackend,
      source: activeSource,
    });
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    postWorkerMessage({
      type: 'ERROR',
      requestId: msg.requestId,
      error: buildError(
        'MODEL_LOAD_FAILED',
        '本地 SAM 2.1 模型載入失敗，建議重試或切換 Cloudflare 自動去背。',
        reason,
        'sam2.worker -> INIT_MODEL',
      ),
    });
  }
}

async function handleEncodeImage(
  msg: Extract<WorkerRequestMessage, { type: 'ENCODE_IMAGE' }>,
): Promise<void> {
  if (!loadedModel || !loadedProcessor) {
    postWorkerMessage({
      type: 'ERROR',
      requestId: msg.requestId,
      error: buildError(
        'ENCODE_FAILED',
        '模型尚未完成初始化，請重新載入後再試。',
        'ENCODE_IMAGE called before MODEL_READY',
        'sam2.worker -> ENCODE_IMAGE',
      ),
    });
    return;
  }

  const startedAt = performance.now();
  clearCachedImageState();

  try {
    const rgba = new Uint8ClampedArray(msg.rgbaBuffer);
    const rawImage = new RawImage(rgba, msg.width, msg.height, 4);
    const inputs = await loadedProcessor(rawImage);
    const embeddings = await loadedModel.get_image_embeddings({
      pixel_values: inputs.pixel_values,
    });

    // Release pixel_values tensor if disposable once embeddings are cached
    const pv = inputs.pixel_values as unknown as { dispose?: () => void };
    if (typeof pv.dispose === 'function') {
      pv.dispose();
    }

    cachedEmbeddings = embeddings;
    cachedOriginalSizes = inputs.original_sizes;
    cachedReshapedSizes = inputs.reshaped_input_sizes;
    cachedWidth = msg.width;
    cachedHeight = msg.height;

    postWorkerMessage({
      type: 'IMAGE_ENCODED',
      requestId: msg.requestId,
      width: msg.width,
      height: msg.height,
      encodeMs: Math.round(performance.now() - startedAt),
    });
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    postWorkerMessage({
      type: 'ERROR',
      requestId: msg.requestId,
      error: buildError(
        'ENCODE_FAILED',
        '圖片特徵編碼失敗（可能是記憶體不足），建議改用 Cloudflare 自動去背。',
        reason,
        'sam2.worker -> ENCODE_IMAGE',
      ),
    });
  }
}

function extractCandidates(
  maskTensor: Tensor,
  iouTensor: Tensor,
  width: number,
  height: number,
): { candidates: MaskCandidate[]; recommendedIndex: MaskGranularity } {
  const dims = maskTensor.dims;
  const numMasks = dims.length >= 2 ? dims[1] : 1;
  const planeSize = width * height;
  const rawMaskData = maskTensor.data as ArrayLike<number>;
  const rawIouData = iouTensor.data as ArrayLike<number>;

  interface TempMask {
    alpha: Uint8ClampedArray;
    area: number;
    iouScore: number;
  }

  const items: TempMask[] = [];
  for (let m = 0; m < Math.min(3, numMasks); m++) {
    const alpha = new Uint8ClampedArray(planeSize);
    const offset = m * planeSize;
    let area = 0;
    for (let i = 0; i < planeSize; i++) {
      const val = Number(rawMaskData[offset + i] ?? 0);
      const on = val > 0;
      if (on) {
        alpha[i] = 255;
        area += 1;
      }
    }
    items.push({
      alpha,
      area,
      iouScore: Number(rawIouData[m] ?? 0),
    });
  }

  // Sort ascending by foreground pixel area: 0 = fine/part, 1 = medium/region, 2 = whole object
  items.sort((a, b) => a.area - b.area);

  let bestIdx: MaskGranularity = 1;
  let bestScore = -Infinity;
  const candidates: MaskCandidate[] = items.map((item, idx) => {
    const g = Math.min(2, Math.max(0, idx)) as MaskGranularity;
    if (item.iouScore > bestScore) {
      bestScore = item.iouScore;
      bestIdx = g;
    }
    return {
      index: g,
      data: item.alpha,
      width,
      height,
      iouScore: item.iouScore,
    };
  });

  return { candidates, recommendedIndex: bestIdx };
}

async function handleDecodeMask(
  msg: Extract<WorkerRequestMessage, { type: 'DECODE_MASK' }>,
): Promise<void> {
  if (!loadedModel || !loadedProcessor || !cachedEmbeddings || !cachedOriginalSizes || !cachedReshapedSizes) {
    postWorkerMessage({
      type: 'ERROR',
      requestId: msg.requestId,
      error: buildError(
        'DECODE_FAILED',
        '尚未完成影像特徵編碼，無法執行遮罩裁切。',
        'DECODE_MASK called without cached embeddings',
        'sam2.worker -> DECODE_MASK',
      ),
    });
    return;
  }

  if (msg.points.length === 0) {
    postWorkerMessage({
      type: 'MASK_RESULT',
      requestId: msg.requestId,
      candidates: [],
      recommendedIndex: 1,
      decodeMs: 0,
    });
    return;
  }

  const startedAt = performance.now();

  try {
    const pixelPoints: number[][][] = [
      msg.points.map((pt) => [
        Math.max(0, Math.min(cachedWidth, pt.x * cachedWidth)),
        Math.max(0, Math.min(cachedHeight, pt.y * cachedHeight)),
      ]),
    ];
    const pointLabels: number[][] = [msg.points.map((pt) => pt.label)];

    const inputPoints = loadedProcessor.reshape_input_points(
      pixelPoints,
      cachedOriginalSizes,
      cachedReshapedSizes,
    );

    const addLabels = loadedProcessor.image_processor?.add_input_labels;
    if (typeof addLabels !== 'function') {
      throw new Error('Sam2Processor image_processor.add_input_labels is unavailable');
    }
    const inputLabels = addLabels(pointLabels, inputPoints);

    const outputs = await loadedModel({
      ...cachedEmbeddings,
      input_points: inputPoints,
      input_labels: inputLabels,
    });

    const postProcessed = await loadedProcessor.post_process_masks(
      outputs.pred_masks,
      cachedOriginalSizes,
      cachedReshapedSizes,
      { mask_threshold: 0, binarize: true },
    );

    const maskTensor = postProcessed[0];
    if (!maskTensor) {
      throw new Error('post_process_masks returned empty array');
    }

    const { candidates, recommendedIndex } = extractCandidates(
      maskTensor,
      outputs.iou_scores,
      cachedWidth,
      cachedHeight,
    );

    disposeTensorRecord({
      inputPoints,
      inputLabels,
      predMasks: outputs.pred_masks,
      iouScores: outputs.iou_scores,
      postMask: maskTensor,
    });

    const transfers = candidates.map((c) => c.data.buffer);
    postWorkerMessage(
      {
        type: 'MASK_RESULT',
        requestId: msg.requestId,
        candidates,
        recommendedIndex,
        decodeMs: Math.round(performance.now() - startedAt),
      },
      transfers,
    );
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    postWorkerMessage({
      type: 'ERROR',
      requestId: msg.requestId,
      error: buildError(
        'DECODE_FAILED',
        '遮罩運算失敗，請重試點擊或改用 Cloudflare 自動去背。',
        reason,
        'sam2.worker -> DECODE_MASK',
      ),
    });
  }
}

self.onmessage = async (event: MessageEvent<WorkerRequestMessage>): Promise<void> => {
  const msg = event.data;
  if (!msg) return;

  switch (msg.type) {
    case 'INIT_MODEL':
      await handleInitModel(msg);
      break;
    case 'ENCODE_IMAGE':
      await handleEncodeImage(msg);
      break;
    case 'DECODE_MASK':
      await handleDecodeMask(msg);
      break;
    case 'RESET_IMAGE':
      clearCachedImageState();
      postWorkerMessage({ type: 'RESET_DONE', requestId: msg.requestId });
      break;
  }
};
