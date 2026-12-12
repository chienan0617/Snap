import type {
  AdjustmentParams,
  Result,
  StyleFilterPassParams,
} from '../types/adjustment.types';
import { isDefaultParams, linearChannelToSrgb, srgbChannelToLinear } from './mathUtils';

function clampByte(v: number): number {
  return v <= 0 ? 0 : v >= 255 ? 255 : Math.round(v);
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function deterministicHash(x: number, y: number, seedOffset = 0): number {
  let h = (Math.imul(x + 1, 374761393) + Math.imul(y + 1, 668265263) + seedOffset) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = h ^ (h >>> 16);
  return ((h & 0xff) / 127.5) - 1;
}

/**
 * Precomputes a 256-entry tonal LUT covering Exposure, Highlights, Shadows,
 * Whites, Blacks, Contrast, and Fade so per-pixel loops remain fast on mobile CPUs.
 */
function buildToneLut(params: AdjustmentParams): Float32Array {
  const lut = new Float32Array(256);
  const expMul = params.exposure !== 0 ? Math.pow(2, params.exposure * 0.02) : 1;
  const hiAmt = params.highlights * 0.01;
  const shAmt = params.shadows * 0.01;
  const wAmt = params.whites * 0.01;
  const bAmt = params.blacks * 0.01;
  const cAmt = params.contrast * 0.01;
  const fAmt = params.fade * 0.01;

  for (let i = 0; i < 256; i += 1) {
    let v = i / 255;

    if (expMul !== 1) {
      const lin = srgbChannelToLinear(v) * expMul;
      v = linearChannelToSrgb(Math.min(2.5, Math.max(0, lin)));
    }

    if (hiAmt !== 0 || shAmt !== 0) {
      const hiMask = smoothstep(0.32, 0.95, v);
      const shMask = 1 - smoothstep(0.05, 0.65, v);
      const hiShift = hiMask * hiAmt * (hiAmt < 0 ? 0.36 : 0.28);
      const shShift = shMask * shAmt * (shAmt > 0 ? 0.38 : 0.28);
      v = Math.max(0, Math.min(1, v + hiShift * (1 - v * 0.35) + shShift * (0.15 + (1 - v) * 0.85)));
    }

    if (wAmt !== 0 || bAmt !== 0) {
      const wWeight = smoothstep(0.55, 1.0, v);
      const bWeight = 1 - smoothstep(0.0, 0.45, v);
      v = Math.max(0, Math.min(1, v + wWeight * wAmt * 0.3 + bWeight * bAmt * 0.28));
    }

    if (cAmt !== 0) {
      const slope = cAmt >= 0 ? 1 + cAmt * 0.72 : 1 + cAmt * 0.55;
      const linC = (v - 0.5) * slope + 0.5;
      if (cAmt > 0) {
        const sCurve = v * v * (3 - 2 * v);
        const mixSCurve = v + (sCurve - v) * Math.min(1, cAmt * 0.85);
        v = linC * 0.65 + mixSCurve * 0.35;
      } else {
        v = linC;
      }
      v = Math.max(0, Math.min(1, v));
    }

    if (fAmt > 0) {
      const lift = fAmt * 0.22;
      const compress = 1 - fAmt * 0.16;
      v = Math.max(0, Math.min(1, v * compress + lift));
    }

    lut[i] = v;
  }

  return lut;
}

/**
 * Automatic Canvas 2D fallback renderer used when WebGL2 is unavailable or context is lost.
 * Guarantees visible, monotonic output for all 15 parameters plus optional style filters.
 */
export class Canvas2DAdjustmentFallback {
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private width = 0;
  private height = 0;
  private sourcePixels: Uint8ClampedArray | null = null;
  private workImageData: ImageData | null = null;
  private histCanvas: HTMLCanvasElement | null = null;
  private histCtx: CanvasRenderingContext2D | null = null;

  init(
    canvas: HTMLCanvasElement,
    source: CanvasImageSource,
    width: number,
    height: number,
  ): Result<void> {
    this.dispose();

    if (width <= 0 || height <= 0) {
      return {
        ok: false,
        error: {
          code: 'SOURCE_IMAGE_INVALID',
          message: '來源影像尺寸無效（寬或高為 0）',
          recoverable: false,
        },
      };
    }

    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      return {
        ok: false,
        error: {
          code: 'SOURCE_IMAGE_INVALID',
          message: '無法取得 Canvas 2D 渲染環境',
          recoverable: false,
        },
      };
    }

    try {
      ctx.clearRect(0, 0, width, height);
      ctx.drawImage(source, 0, 0, width, height);
      const original = ctx.getImageData(0, 0, width, height);
      this.sourcePixels = new Uint8ClampedArray(original.data);
      this.workImageData = ctx.createImageData(width, height);
    } catch {
      return {
        ok: false,
        error: {
          code: 'SOURCE_IMAGE_INVALID',
          message: '無法讀取來源影像像素（可能受跨來源限制）',
          recoverable: false,
        },
      };
    }

    this.canvas = canvas;
    this.ctx = ctx;
    this.width = width;
    this.height = height;

    return { ok: true, value: undefined };
  }

  updateSource(source: CanvasImageSource, width: number, height: number): Result<void> {
    if (!this.canvas || !this.ctx) {
      return {
        ok: false,
        error: {
          code: 'SOURCE_IMAGE_INVALID',
          message: 'Canvas 2D 降級渲染器尚未初始化',
          recoverable: false,
        },
      };
    }
    if (width <= 0 || height <= 0) {
      return {
        ok: false,
        error: {
          code: 'SOURCE_IMAGE_INVALID',
          message: '來源影像尺寸無效（寬或高為 0）',
          recoverable: false,
        },
      };
    }

    if (width !== this.width || height !== this.height) {
      this.width = width;
      this.height = height;
      this.canvas.width = width;
      this.canvas.height = height;
      this.workImageData = this.ctx.createImageData(width, height);
    }

    try {
      this.ctx.clearRect(0, 0, width, height);
      this.ctx.drawImage(source, 0, 0, width, height);
      const original = this.ctx.getImageData(0, 0, width, height);
      this.sourcePixels = new Uint8ClampedArray(original.data);
      return { ok: true, value: undefined };
    } catch {
      return {
        ok: false,
        error: {
          code: 'SOURCE_IMAGE_INVALID',
          message: '更新來源影像像素失敗',
          recoverable: true,
        },
      };
    }
  }

  render(
    params: AdjustmentParams,
    styleFilter: StyleFilterPassParams | null = null,
  ): Result<void> {
    if (!this.ctx || !this.canvas || !this.sourcePixels || !this.workImageData) {
      return {
        ok: false,
        error: {
          code: 'SOURCE_IMAGE_INVALID',
          message: 'Canvas 2D 降級渲染器尚未初始化',
          recoverable: false,
        },
      };
    }

    const src = this.sourcePixels;
    const out = this.workImageData.data;
    const w = this.width;
    const h = this.height;

    if (isDefaultParams(params) && !styleFilter) {
      out.set(src);
      this.ctx.putImageData(this.workImageData, 0, 0);
      return { ok: true, value: undefined };
    }

    const toneLut = buildToneLut(params);
    const temp = params.temperature * 0.01;
    const tint = params.tint * 0.01;
    const hasWb = temp !== 0 || tint !== 0;
    const wbR = Math.max(0.2, 1 + temp * 0.24 + tint * 0.11);
    const wbG = Math.max(0.2, 1 + temp * 0.02 - tint * 0.16);
    const wbB = Math.max(0.2, 1 - temp * 0.24 + tint * 0.11);

    const vibAmt = params.vibrance * 0.01;
    const satMul = Math.max(0, 1 + params.saturation * 0.01);
    const grainAmt = (params.grain * 0.01) * 0.11;

    const styleEnabled = styleFilter !== null;
    const sBright = styleFilter?.brightness ?? 0;
    const sContrast = styleFilter?.contrast ?? 1;
    const sSat = styleFilter?.saturation ?? 1;
    const sTempShift = (styleFilter?.temperature ?? 0) * (26 / 255);
    const sFade = styleFilter?.fade ?? 0;
    const sFadeCompress = 1 - sFade * 0.55;
    const sTintR = styleFilter?.tint ? styleFilter.tint[0] / 255 : 0;
    const sTintG = styleFilter?.tint ? styleFilter.tint[1] / 255 : 0;
    const sTintB = styleFilter?.tint ? styleFilter.tint[2] / 255 : 0;
    const sTintA = styleFilter?.tint ? styleFilter.tint[3] : 0;
    const sGrain = styleFilter && styleFilter.grain > 0.5 ? styleFilter.grain / 255 : 0;

    for (let y = 0, idx = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1, idx += 4) {
        let r = toneLut[src[idx]];
        let g = toneLut[src[idx + 1]];
        let b = toneLut[src[idx + 2]];

        if (hasWb) {
          const origL = 0.2126 * r + 0.7152 * g + 0.0722 * b;
          const nr = r * wbR;
          const ng = g * wbG;
          const nb = b * wbB;
          const newL = Math.max(0.0001, 0.2126 * nr + 0.7152 * ng + 0.0722 * nb);
          const preserve = 1 + (origL / newL - 1) * 0.55;
          r = Math.min(1, Math.max(0, nr * preserve));
          g = Math.min(1, Math.max(0, ng * preserve));
          b = Math.min(1, Math.max(0, nb * preserve));
        }

        if (vibAmt !== 0) {
          const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
          const maxC = r > g ? (r > b ? r : b) : g > b ? g : b;
          const minC = r < g ? (r < b ? r : b) : g < b ? g : b;
          const sat = maxC - minC;
          const skin =
            smoothstep(0, 0.22, r - g) * smoothstep(0, 0.18, g - b);
          const protect = vibAmt > 0 ? 1 - skin * 0.45 : 1;
          const weight = (1 - Math.min(0.92, sat * 1.15)) * protect;
          const factor = Math.max(0, 1 + vibAmt * 0.95 * weight);
          r = Math.min(1, Math.max(0, luma + (r - luma) * factor));
          g = Math.min(1, Math.max(0, luma + (g - luma) * factor));
          b = Math.min(1, Math.max(0, luma + (b - luma) * factor));
        }

        if (satMul !== 1) {
          const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
          r = Math.min(1, Math.max(0, luma + (r - luma) * satMul));
          g = Math.min(1, Math.max(0, luma + (g - luma) * satMul));
          b = Math.min(1, Math.max(0, luma + (b - luma) * satMul));
        }

        if (grainAmt > 0) {
          const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
          const midWeight = 0.55 + 0.45 * (4 * luma * (1 - luma));
          const n = deterministicHash(x, y, 0) * grainAmt * midWeight;
          r = Math.min(1, Math.max(0, r + n));
          g = Math.min(1, Math.max(0, g + n));
          b = Math.min(1, Math.max(0, b + n));
        }

        out[idx] = clampByte(r * 255);
        out[idx + 1] = clampByte(g * 255);
        out[idx + 2] = clampByte(b * 255);
        out[idx + 3] = src[idx + 3];
      }
    }

    // Lightweight 3x3 detail pass ONLY when clarity or sharpen is non-zero
    if (params.clarity !== 0 || params.sharpen > 0) {
      const snapshot = new Uint8ClampedArray(out);
      const clarityAmt = (params.clarity * 0.01) * 0.65;
      const sharpenAmt = (params.sharpen * 0.01) * 1.15;
      const rowStride = w * 4;

      for (let y = 1; y < h - 1; y += 1) {
        const yOff = y * rowStride;
        for (let x = 1; x < w - 1; x += 1) {
          const idx = yOff + x * 4;
          const cR = snapshot[idx];
          const cG = snapshot[idx + 1];
          const cB = snapshot[idx + 2];

          const blurR =
            (snapshot[idx - rowStride] +
              snapshot[idx + rowStride] +
              snapshot[idx - 4] +
              snapshot[idx + 4] +
              cR * 4) *
            0.125;
          const blurG =
            (snapshot[idx - rowStride + 1] +
              snapshot[idx + rowStride + 1] +
              snapshot[idx - 3] +
              snapshot[idx + 5] +
              cG * 4) *
            0.125;
          const blurB =
            (snapshot[idx - rowStride + 2] +
              snapshot[idx + rowStride + 2] +
              snapshot[idx - 2] +
              snapshot[idx + 6] +
              cB * 4) *
            0.125;

          const lumaN = (0.2126 * cR + 0.7152 * cG + 0.0722 * cB) / 255;
          const midMask = 4 * lumaN * (1 - lumaN);
          const sharpLumaDelta =
            (0.2126 * (cR - blurR) + 0.7152 * (cG - blurG) + 0.0722 * (cB - blurB)) *
            sharpenAmt;

          out[idx] = clampByte(cR + (cR - blurR) * clarityAmt * midMask + sharpLumaDelta);
          out[idx + 1] = clampByte(cG + (cG - blurG) * clarityAmt * midMask + sharpLumaDelta);
          out[idx + 2] = clampByte(cB + (cB - blurB) * clarityAmt * midMask + sharpLumaDelta);
        }
      }
    }

    // Optional Style Filter pixel pass
    if (styleEnabled) {
      for (let y = 0, idx = 0; y < h; y += 1) {
        for (let x = 0; x < w; x += 1, idx += 4) {
          let r = out[idx] / 255 + sBright + sTempShift;
          let g = out[idx + 1] / 255 + sBright;
          let b = out[idx + 2] / 255 + sBright - sTempShift;

          r = (r - 0.5) * sContrast + 0.5;
          g = (g - 0.5) * sContrast + 0.5;
          b = (b - 0.5) * sContrast + 0.5;

          if (sSat !== 1) {
            const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
            r = luma + (r - luma) * sSat;
            g = luma + (g - luma) * sSat;
            b = luma + (b - luma) * sSat;
          }

          if (sFade > 0) {
            r = r * sFadeCompress + sFade;
            g = g * sFadeCompress + sFade;
            b = b * sFadeCompress + sFade;
          }

          if (sTintA > 0) {
            r = r * (1 - sTintA) + sTintR * sTintA;
            g = g * (1 - sTintA) + sTintG * sTintA;
            b = b * (1 - sTintA) + sTintB * sTintA;
          }

          if (sGrain > 0) {
            const n = deterministicHash(x, y, 7919) * sGrain;
            r += n;
            g += n;
            b += n;
          }

          out[idx] = clampByte(r * 255);
          out[idx + 1] = clampByte(g * 255);
          out[idx + 2] = clampByte(b * 255);
        }
      }
    }

    this.ctx.putImageData(this.workImageData, 0, 0);

    // Smooth radial vignette overlay (adjustment + style filter combined)
    const combinedVignette = Math.min(
      0.85,
      (params.vignette * 0.01) * 0.72 + (styleFilter?.vignette ?? 0),
    );
    if (combinedVignette > 0.01) {
      const cx = w / 2;
      const cy = h / 2;
      const innerR = Math.min(w, h) * 0.34;
      const outerR = Math.hypot(cx, cy);
      const grad = this.ctx.createRadialGradient(cx, cy, innerR, cx, cy, outerR);
      grad.addColorStop(0, 'rgba(0, 0, 0, 0)');
      grad.addColorStop(0.65, `rgba(0, 0, 0, ${(combinedVignette * 0.35).toFixed(3)})`);
      grad.addColorStop(1, `rgba(0, 0, 0, ${combinedVignette.toFixed(3)})`);
      this.ctx.fillStyle = grad;
      this.ctx.fillRect(0, 0, w, h);
    }

    return { ok: true, value: undefined };
  }

  readDownsampledPixels(targetSize = 256): Uint8ClampedArray | null {
    if (!this.canvas || this.width <= 0 || this.height <= 0) return null;
    const clamped = Math.max(32, Math.min(256, Math.round(targetSize)));
    const scale = Math.min(1, clamped / Math.max(this.width, this.height));
    const hw = Math.max(1, Math.round(this.width * scale));
    const hh = Math.max(1, Math.round(this.height * scale));

    if (!this.histCanvas) {
      this.histCanvas = document.createElement('canvas');
      this.histCtx = this.histCanvas.getContext('2d', { willReadFrequently: true });
    }
    if (!this.histCtx) return null;

    if (this.histCanvas.width !== hw || this.histCanvas.height !== hh) {
      this.histCanvas.width = hw;
      this.histCanvas.height = hh;
    }

    this.histCtx.clearRect(0, 0, hw, hh);
    this.histCtx.drawImage(this.canvas, 0, 0, hw, hh);
    return this.histCtx.getImageData(0, 0, hw, hh).data;
  }

  dispose(): void {
    this.canvas = null;
    this.ctx = null;
    this.sourcePixels = null;
    this.workImageData = null;
    this.histCanvas = null;
    this.histCtx = null;
    this.width = 0;
    this.height = 0;
  }
}
