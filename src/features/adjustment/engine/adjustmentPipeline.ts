import type {
  AdjustmentImageSource,
  AdjustmentParams,
  HistogramData,
  RendererBackend,
  Result,
  StyleFilterPassParams,
} from '../types/adjustment.types';
import { Canvas2DAdjustmentFallback } from './canvas2dFallback';
import { computeHistogram } from './histogramCalculator';
import { isDefaultParams } from './mathUtils';
import { WebGLAdjustmentRenderer } from './webglRenderer';

const DEFAULT_MAX_PREVIEW_EDGE = 1600;
const HISTOGRAM_THROTTLE_MS = 66; // <= 15fps
const HISTOGRAM_SAMPLE_SIZE = 256;

export interface MountPipelineOptions {
  maxPreviewEdge?: number;
  forceCanvas2D?: boolean;
  onBackendChange?: (backend: RendererBackend) => void;
}

export interface PreviewRenderOptions {
  styleFilter?: StyleFilterPassParams | null;
  onHistogram?: (data: HistogramData) => void;
  forceHistogram?: boolean;
}

export interface OffscreenRenderOptions {
  maxEdge?: number;
  styleFilter?: StyleFilterPassParams | null;
}

export function getImageSourceDimensions(source: AdjustmentImageSource): {
  width: number;
  height: number;
} {
  if (typeof HTMLImageElement !== 'undefined' && source instanceof HTMLImageElement) {
    return {
      width: source.naturalWidth || source.width,
      height: source.naturalHeight || source.height,
    };
  }
  return {
    width: source.width,
    height: source.height,
  };
}

function buildScaledSourceCanvas(
  source: AdjustmentImageSource,
  targetW: number,
  targetH: number,
): HTMLCanvasElement | null {
  const scaled = document.createElement('canvas');
  scaled.width = targetW;
  scaled.height = targetH;
  const ctx = scaled.getContext('2d');
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, targetW, targetH);
  return scaled;
}

/**
 * Standalone one-shot offscreen renderer for Main Canvas sync and Export Pipeline.
 * Prefers WebGL2 for fast GPU rendering and seamlessly falls back to Canvas 2D;
 * always disposes GPU resources in `finally` to prevent context accumulation.
 */
export function renderAdjustedCanvasOffscreen(
  source: AdjustmentImageSource,
  params: AdjustmentParams,
  options?: OffscreenRenderOptions,
): Result<HTMLCanvasElement> {
  const { width: rawW, height: rawH } = getImageSourceDimensions(source);
  if (rawW <= 0 || rawH <= 0) {
    return {
      ok: false,
      error: {
        code: 'SOURCE_IMAGE_INVALID',
        message: '來源影像尺寸無效，無法執行離屏調色渲染',
        recoverable: false,
      },
    };
  }

  let targetW = rawW;
  let targetH = rawH;
  const maxEdge = options?.maxEdge;
  if (maxEdge && Math.max(rawW, rawH) > maxEdge) {
    const scale = maxEdge / Math.max(rawW, rawH);
    targetW = Math.max(1, Math.round(rawW * scale));
    targetH = Math.max(1, Math.round(rawH * scale));
  }

  const styleFilter = options?.styleFilter ?? null;

  // Zero-cost copy fast path when all 15 params are neutral and no style filter requested
  if (isDefaultParams(params) && !styleFilter) {
    const copy = buildScaledSourceCanvas(source, targetW, targetH);
    if (!copy) {
      return {
        ok: false,
        error: {
          code: 'SOURCE_IMAGE_INVALID',
          message: '建立離屏複本畫布失敗',
          recoverable: false,
        },
      };
    }
    return { ok: true, value: copy };
  }

  const uploadSource =
    targetW !== rawW || targetH !== rawH
      ? (buildScaledSourceCanvas(source, targetW, targetH) ?? source)
      : source;

  // Prefer WebGL2 offscreen pass -> blit to plain 2D canvas so WebGL context is freed immediately
  if (WebGLAdjustmentRenderer.isSupported()) {
    const glCanvas = document.createElement('canvas');
    const renderer = new WebGLAdjustmentRenderer();
    try {
      const initRes = renderer.init(glCanvas, uploadSource, targetW, targetH);
      if (initRes.ok) {
        const renderRes = renderer.render(params, styleFilter);
        if (renderRes.ok) {
          const outCanvas = document.createElement('canvas');
          outCanvas.width = targetW;
          outCanvas.height = targetH;
          const outCtx = outCanvas.getContext('2d');
          if (outCtx) {
            outCtx.drawImage(glCanvas, 0, 0, targetW, targetH);
            return { ok: true, value: outCanvas };
          }
        }
      }
    } finally {
      renderer.dispose();
    }
  }

  // Automatic Canvas 2D fallback
  const fallbackCanvas = document.createElement('canvas');
  const fallback = new Canvas2DAdjustmentFallback();
  try {
    const initRes = fallback.init(fallbackCanvas, uploadSource, targetW, targetH);
    if (!initRes.ok) return initRes;
    const renderRes = fallback.render(params, styleFilter);
    if (!renderRes.ok) return renderRes;
    return { ok: true, value: fallbackCanvas };
  } finally {
    fallback.dispose();
  }
}

/**
 * Unified coordinator for interactive full-screen preview (rAF coalescing, <=1600px
 * preview budget, <=15fps throttled histogram) and full-res offscreen export.
 */
export class AdjustmentPipeline {
  private webglRenderer: WebGLAdjustmentRenderer | null = null;
  private canvas2dRenderer: Canvas2DAdjustmentFallback | null = null;
  private backend: RendererBackend = 'webgl2';

  private rafId: number | null = null;
  private pendingParams: AdjustmentParams | null = null;
  private pendingOptions: PreviewRenderOptions | null = null;
  private lastHistogramAt = 0;
  private histogramTimerId: number | null = null;
  private disposed = false;

  getBackend(): RendererBackend {
    return this.backend;
  }

  mount(
    previewCanvas: HTMLCanvasElement,
    source: AdjustmentImageSource,
    options?: MountPipelineOptions,
  ): Result<RendererBackend> {
    this.dispose();
    this.disposed = false;

    const { width: rawW, height: rawH } = getImageSourceDimensions(source);
    if (rawW <= 0 || rawH <= 0) {
      return {
        ok: false,
        error: {
          code: 'SOURCE_IMAGE_INVALID',
          message: '來源照片尺寸無效或尚未完成載入',
          recoverable: false,
        },
      };
    }

    const maxEdge = options?.maxPreviewEdge ?? DEFAULT_MAX_PREVIEW_EDGE;
    let previewW = rawW;
    let previewH = rawH;
    if (Math.max(rawW, rawH) > maxEdge) {
      const scale = maxEdge / Math.max(rawW, rawH);
      previewW = Math.max(1, Math.round(rawW * scale));
      previewH = Math.max(1, Math.round(rawH * scale));
    }

    const scaledSource =
      previewW !== rawW || previewH !== rawH
        ? (buildScaledSourceCanvas(source, previewW, previewH) ?? source)
        : source;

    const tryWebGL = !options?.forceCanvas2D && WebGLAdjustmentRenderer.isSupported();
    if (tryWebGL) {
      const glRenderer = new WebGLAdjustmentRenderer();
      glRenderer.setContextLostHandler(() => {
        if (this.disposed) return;
        this.backend = 'canvas2d';
        options?.onBackendChange?.('canvas2d');
      });

      const initRes = glRenderer.init(previewCanvas, scaledSource, previewW, previewH);
      if (initRes.ok) {
        this.webglRenderer = glRenderer;
        this.backend = 'webgl2';
        return { ok: true, value: 'webgl2' };
      }
      glRenderer.dispose();
    }

    // Automatic Canvas 2D fallback (works cleanly because isSupported() probed a throwaway canvas)
    const fallback = new Canvas2DAdjustmentFallback();
    const fbRes = fallback.init(previewCanvas, scaledSource, previewW, previewH);
    if (!fbRes.ok) {
      fallback.dispose();
      return fbRes;
    }

    this.canvas2dRenderer = fallback;
    this.backend = 'canvas2d';
    options?.onBackendChange?.('canvas2d');
    return { ok: true, value: 'canvas2d' };
  }

  schedulePreviewRender(
    params: AdjustmentParams,
    options?: PreviewRenderOptions,
  ): void {
    if (this.disposed) return;
    this.pendingParams = params;
    this.pendingOptions = options ?? null;

    if (this.rafId !== null) return;
    this.rafId = window.requestAnimationFrame(() => {
      this.rafId = null;
      if (this.disposed || !this.pendingParams) return;
      const nextParams = this.pendingParams;
      const nextOpts = this.pendingOptions;
      this.pendingParams = null;
      this.pendingOptions = null;
      this.executeRenderFrame(nextParams, nextOpts);
    });
  }

  renderNow(
    params: AdjustmentParams,
    options?: PreviewRenderOptions,
  ): Result<void> {
    if (this.disposed) {
      return {
        ok: false,
        error: {
          code: 'WEBGL_UNAVAILABLE',
          message: '渲染管線已釋放',
          recoverable: false,
        },
      };
    }
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    return this.executeRenderFrame(params, options ?? null);
  }

  private executeRenderFrame(
    params: AdjustmentParams,
    options: PreviewRenderOptions | null,
  ): Result<void> {
    const styleFilter = options?.styleFilter ?? null;
    let res: Result<void>;

    if (this.webglRenderer) {
      res = this.webglRenderer.render(params, styleFilter);
    } else if (this.canvas2dRenderer) {
      res = this.canvas2dRenderer.render(params, styleFilter);
    } else {
      return {
        ok: false,
        error: {
          code: 'WEBGL_UNAVAILABLE',
          message: '尚未掛載有效的調色渲染引擎',
          recoverable: true,
        },
      };
    }

    if (res.ok && options?.onHistogram) {
      const now = performance.now();
      const elapsed = now - this.lastHistogramAt;
      if (options.forceHistogram || elapsed >= HISTOGRAM_THROTTLE_MS) {
        this.clearHistogramTimer();
        this.emitHistogram(options.onHistogram);
      } else if (this.histogramTimerId === null) {
        const delay = Math.max(16, HISTOGRAM_THROTTLE_MS - elapsed);
        const cb = options.onHistogram;
        this.histogramTimerId = window.setTimeout(() => {
          this.histogramTimerId = null;
          if (!this.disposed) {
            this.emitHistogram(cb);
          }
        }, delay);
      }
    }

    return res;
  }

  private emitHistogram(onHistogram: (data: HistogramData) => void): void {
    const pixels = this.webglRenderer
      ? this.webglRenderer.readDownsampledPixels(HISTOGRAM_SAMPLE_SIZE)
      : this.canvas2dRenderer
        ? this.canvas2dRenderer.readDownsampledPixels(HISTOGRAM_SAMPLE_SIZE)
        : null;

    if (!pixels) return;
    this.lastHistogramAt = performance.now();
    onHistogram(computeHistogram(pixels));
  }

  private clearHistogramTimer(): void {
    if (this.histogramTimerId !== null) {
      window.clearTimeout(this.histogramTimerId);
      this.histogramTimerId = null;
    }
  }

  renderFullResolutionOffscreen(
    source: AdjustmentImageSource,
    params: AdjustmentParams,
    options?: OffscreenRenderOptions,
  ): Result<HTMLCanvasElement> {
    return renderAdjustedCanvasOffscreen(source, params, options);
  }

  dispose(): void {
    this.disposed = true;
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.clearHistogramTimer();
    this.pendingParams = null;
    this.pendingOptions = null;

    if (this.webglRenderer) {
      this.webglRenderer.dispose();
      this.webglRenderer = null;
    }
    if (this.canvas2dRenderer) {
      this.canvas2dRenderer.dispose();
      this.canvas2dRenderer = null;
    }
  }
}

/**
 * Persistent single-context frame grader for real-time video playback & multi-thousand-frame
 * WebCodecs export. Reuses one WebGL2 context across frames (with automatic Canvas 2D fallback)
 * so GPU resources never accumulate or leak.
 */
export class PersistentAdjustmentGrader {
  private outputCanvas: HTMLCanvasElement | null = null;
  private webglRenderer: WebGLAdjustmentRenderer | null = null;
  private canvas2dRenderer: Canvas2DAdjustmentFallback | null = null;
  private initialized = false;
  private webglAllowed = true;
  private disposed = false;

  gradeFrame(
    source: TexImageSource & CanvasImageSource,
    width: number,
    height: number,
    params: AdjustmentParams,
    styleFilter: StyleFilterPassParams | null = null,
  ): Result<HTMLCanvasElement> {
    if (this.disposed) {
      return {
        ok: false,
        error: {
          code: 'WEBGL_UNAVAILABLE',
          message: '影片調色管線已釋放',
          recoverable: false,
        },
      };
    }
    if (width <= 0 || height <= 0 || typeof document === 'undefined') {
      return {
        ok: false,
        error: {
          code: 'SOURCE_IMAGE_INVALID',
          message: '影片幀尺寸無效',
          recoverable: false,
        },
      };
    }

    if (!this.outputCanvas) {
      this.outputCanvas = document.createElement('canvas');
    }

    // 1. Try persistent WebGL2 path first
    if (this.webglAllowed) {
      if (!this.initialized && WebGLAdjustmentRenderer.isSupported()) {
        const glRenderer = new WebGLAdjustmentRenderer();
        glRenderer.setContextLostHandler(() => {
          this.webglAllowed = false;
        });
        const initRes = glRenderer.init(this.outputCanvas, source, width, height);
        if (initRes.ok) {
          this.webglRenderer = glRenderer;
          this.initialized = true;
          const renderRes = glRenderer.render(params, styleFilter);
          if (renderRes.ok) {
            return { ok: true, value: this.outputCanvas };
          }
        }
        glRenderer.dispose();
        this.webglRenderer = null;
        this.webglAllowed = false;
        this.outputCanvas = document.createElement('canvas');
      } else if (this.webglRenderer) {
        const updateRes = this.webglRenderer.updateSource(source, width, height);
        if (updateRes.ok) {
          const renderRes = this.webglRenderer.render(params, styleFilter);
          if (renderRes.ok) {
            return { ok: true, value: this.outputCanvas };
          }
        }
        // Context lost or GPU failure -> degrade smoothly to Canvas 2D
        this.webglRenderer.dispose();
        this.webglRenderer = null;
        this.webglAllowed = false;
        this.initialized = false;
        this.outputCanvas = document.createElement('canvas');
      }
    }

    // 2. Persistent Canvas 2D fallback
    if (!this.canvas2dRenderer) {
      const fb = new Canvas2DAdjustmentFallback();
      const initRes = fb.init(this.outputCanvas, source, width, height);
      if (!initRes.ok) {
        fb.dispose();
        return initRes;
      }
      this.canvas2dRenderer = fb;
      this.initialized = true;
    } else {
      const updateRes = this.canvas2dRenderer.updateSource(source, width, height);
      if (!updateRes.ok) return updateRes;
    }

    const renderRes = this.canvas2dRenderer.render(params, styleFilter);
    if (!renderRes.ok) return renderRes;
    return { ok: true, value: this.outputCanvas };
  }

  dispose(): void {
    this.disposed = true;
    this.initialized = false;
    if (this.webglRenderer) {
      this.webglRenderer.dispose();
      this.webglRenderer = null;
    }
    if (this.canvas2dRenderer) {
      this.canvas2dRenderer.dispose();
      this.canvas2dRenderer = null;
    }
    this.outputCanvas = null;
  }
}
