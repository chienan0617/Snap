import { useEffect, useRef, type JSX } from 'react';
import type { HistogramData } from '../types/adjustment.types';

const SCOPE_W = 168;
const SCOPE_H = 62;
const CLIPPING_THRESHOLD = 0.01;

interface HistogramBadgeProps {
  data: HistogramData | null;
  visible: boolean;
}

function drawChannelArea(
  ctx: CanvasRenderingContext2D,
  bins: Uint32Array,
  maxCount: number,
  width: number,
  height: number,
  fillStyle: string,
  strokeStyle?: string,
): void {
  const denom = Math.max(1, maxCount);
  ctx.beginPath();
  ctx.moveTo(0, height);

  for (let i = 0; i < 256; i += 1) {
    const x = (i / 255) * width;
    const norm = Math.min(1, bins[i] / denom);
    const y = height - norm * (height - 4);
    ctx.lineTo(x, y);
  }

  ctx.lineTo(width, height);
  ctx.closePath();
  ctx.fillStyle = fillStyle;
  ctx.fill();

  if (strokeStyle) {
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

export function HistogramBadge({
  data,
  visible,
}: HistogramBadgeProps): JSX.Element | null {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!visible || !data || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const targetW = Math.round(SCOPE_W * dpr);
    const targetH = Math.round(SCOPE_H * dpr);

    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, SCOPE_W, SCOPE_H);

    // Subtle tonal zone guide hairlines (25% / 50% / 75%)
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.07)';
    ctx.lineWidth = 1;
    for (const frac of [0.25, 0.5, 0.75]) {
      const x = Math.round(SCOPE_W * frac) + 0.5;
      ctx.beginPath();
      ctx.moveTo(x, 4);
      ctx.lineTo(x, SCOPE_H);
      ctx.stroke();
    }

    // Additive screen-style RGB curves
    ctx.globalCompositeOperation = 'lighter';
    drawChannelArea(ctx, data.r, data.maxCount, SCOPE_W, SCOPE_H, 'rgba(239, 68, 68, 0.42)');
    drawChannelArea(ctx, data.g, data.maxCount, SCOPE_W, SCOPE_H, 'rgba(34, 197, 94, 0.42)');
    drawChannelArea(ctx, data.b, data.maxCount, SCOPE_W, SCOPE_H, 'rgba(59, 130, 246, 0.48)');

    // Crisp Rec.709 Luma silhouette overlay
    ctx.globalCompositeOperation = 'source-over';
    drawChannelArea(
      ctx,
      data.luma,
      data.maxCount,
      SCOPE_W,
      SCOPE_H,
      'rgba(244, 245, 247, 0.14)',
      'rgba(244, 245, 247, 0.62)',
    );

    ctx.restore();
  }, [data, visible]);

  if (!visible) return null;

  const lowClipped = (data?.clippedLowRatio ?? 0) > CLIPPING_THRESHOLD;
  const highClipped = (data?.clippedHighRatio ?? 0) > CLIPPING_THRESHOLD;
  const lowPct = Math.round((data?.clippedLowRatio ?? 0) * 100);
  const highPct = Math.round((data?.clippedHighRatio ?? 0) * 100);

  return (
    <div
      data-testid="adjustment-histogram"
      aria-label="即時 RGB 與亮度直方圖"
      className="pointer-events-none select-none rounded-xl border border-white/16 bg-[#0D0F16]/76 backdrop-blur-[24px] backdrop-saturate-[160%] shadow-[0_12px_30px_-8px_rgba(0,0,0,0.72),inset_0_1px_0_rgba(255,255,255,0.14)] px-2 pt-2 pb-1.5 animate-panel-in"
    >
      <div className="flex items-center justify-between gap-2 mb-1">
        <span
          data-testid="histogram-clip-low"
          data-clipped={lowClipped ? 'true' : 'false'}
          title={lowClipped ? `暗部裁切 ${lowPct}%` : '暗部正常'}
          className="inline-flex items-center gap-1"
        >
          <span
            className={`w-2 h-2 rounded-full transition-colors ${
              lowClipped
                ? 'bg-[#60A5FA] shadow-[0_0_8px_rgba(96,165,250,0.85)]'
                : 'bg-white/15'
            }`}
          />
          {lowClipped && (
            <span className="font-numeric text-[10px] leading-none text-[#93C5FD]">
              {lowPct}%
            </span>
          )}
        </span>

        <span className="font-numeric text-[10px] leading-none tracking-wide text-[#A6ABB8]">
          RGB · LUMA
        </span>

        <span
          data-testid="histogram-clip-high"
          data-clipped={highClipped ? 'true' : 'false'}
          title={highClipped ? `高光過曝 ${highPct}%` : '高光正常'}
          className="inline-flex items-center gap-1"
        >
          {highClipped && (
            <span className="font-numeric text-[10px] leading-none text-[#FCA5A5]">
              {highPct}%
            </span>
          )}
          <span
            className={`w-2 h-2 rounded-full transition-colors ${
              highClipped
                ? 'bg-[#EF4444] shadow-[0_0_8px_rgba(239,68,68,0.85)]'
                : 'bg-white/15'
            }`}
          />
        </span>
      </div>

      <canvas
        ref={canvasRef}
        style={{ width: SCOPE_W, height: SCOPE_H }}
        className="block rounded-md bg-black/30"
      />
    </div>
  );
}
