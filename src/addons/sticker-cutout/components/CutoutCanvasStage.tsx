import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent,
} from 'react';
import { Loader2, MousePointerClick } from 'lucide-react';
import { compositeSticker, extractAlphaMaskCandidate } from '../services/mask-compositor';
import type {
  CutoutEngine,
  CutoutStatus,
  MaskCandidate,
  PointLabel,
  PointPrompt,
  StickerPostProcessOptions,
} from '../types/cutout.types';

export interface CutoutCanvasStageProps {
  engine: CutoutEngine;
  status: CutoutStatus;
  image: HTMLImageElement | null;
  activeMask: MaskCandidate | null;
  cloudPreviewImage: HTMLImageElement | null;
  points: PointPrompt[];
  activePointLabel: PointLabel;
  postProcessOptions: StickerPostProcessOptions;
  onAddPoint: (x: number, y: number, label: PointLabel) => void;
  interactive: boolean;
}

interface DrawRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

function fitRectContain(
  stageW: number,
  stageH: number,
  imgW: number,
  imgH: number,
): DrawRect {
  const safeW = Math.max(1, imgW);
  const safeH = Math.max(1, imgH);
  const pad = 12;
  const availW = Math.max(40, stageW - pad * 2);
  const availH = Math.max(40, stageH - pad * 2);
  const scale = Math.min(availW / safeW, availH / safeH);
  const width = Math.round(safeW * scale);
  const height = Math.round(safeH * scale);
  const left = Math.round((stageW - width) / 2);
  const top = Math.round((stageH - height) / 2);
  return { left, top, width, height };
}

export function CutoutCanvasStage({
  engine,
  status,
  image,
  activeMask,
  cloudPreviewImage,
  points,
  activePointLabel,
  postProcessOptions,
  onAddPoint,
  interactive,
}: CutoutCanvasStageProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawRectRef = useRef<DrawRect | null>(null);

  const [stageSize, setStageSize] = useState<{ width: number; height: number }>({
    width: 640,
    height: 360,
  });
  const [cloudStyledPreview, setCloudStyledPreview] = useState<HTMLImageElement | null>(null);

  // Observe responsive stage dimensions without layout shift
  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (!rect) return;
      const w = Math.max(160, Math.round(rect.width));
      const h = Math.max(180, Math.round(rect.height));
      setStageSize((prev) => (prev.width === w && prev.height === h ? prev : { width: w, height: h }));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Generate live styled die-cut preview in Cloudflare Auto mode when outline/feather sliders move
  useEffect(() => {
    if (engine !== 'cloudflare-auto' || !cloudPreviewImage) {
      queueMicrotask(() => setCloudStyledPreview(null));
      return;
    }

    let cancelled = false;
    const timer = globalThis.setTimeout(() => {
      const mask = extractAlphaMaskCandidate(cloudPreviewImage);
      void compositeSticker(cloudPreviewImage, mask, {
        ...postProcessOptions,
        tightCrop: false,
      })
        .then((res) => {
          if (cancelled) return;
          const previewImg = new Image();
          previewImg.onload = () => {
            if (!cancelled) setCloudStyledPreview(previewImg);
          };
          previewImg.src = res.dataUrl;
        })
        .catch(() => {
          if (!cancelled) setCloudStyledPreview(null);
        });
    }, 35);

    return () => {
      cancelled = true;
      globalThis.clearTimeout(timer);
    };
  }, [engine, cloudPreviewImage, postProcessOptions]);

  // Render stage canvas whenever image, mask, preview, points, or stage dimensions update
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1;
    canvas.width = Math.round(stageSize.width * dpr);
    canvas.height = Math.round(stageSize.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, stageSize.width, stageSize.height);

    const activeVisual =
      engine === 'cloudflare-auto'
        ? cloudStyledPreview ?? cloudPreviewImage ?? image
        : image;

    if (!activeVisual) {
      drawRectRef.current = null;
      return;
    }

    const imgW = activeVisual.naturalWidth || activeVisual.width || 1;
    const imgH = activeVisual.naturalHeight || activeVisual.height || 1;
    const rect = fitRectContain(stageSize.width, stageSize.height, imgW, imgH);
    drawRectRef.current = rect;

    if (engine === 'cloudflare-auto') {
      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.58)';
      ctx.shadowBlur = 22;
      ctx.shadowOffsetY = 8;
      ctx.drawImage(activeVisual, rect.left, rect.top, rect.width, rect.height);
      ctx.restore();
      return;
    }

    // Local SAM 2.1 Mode: render base photo, darken unmasked area when mask exists, and draw mask contour
    ctx.drawImage(activeVisual, rect.left, rect.top, rect.width, rect.height);

    if (activeMask && activeMask.width > 0 && activeMask.height > 0) {
      // Build offscreen mask canvas matching rect dimensions
      const maskOff = document.createElement('canvas');
      maskOff.width = activeMask.width;
      maskOff.height = activeMask.height;
      const mCtx = maskOff.getContext('2d');
      if (mCtx) {
        const mImg = mCtx.createImageData(activeMask.width, activeMask.height);
        const total = activeMask.width * activeMask.height;
        for (let i = 0; i < total; i++) {
          const a = activeMask.data[i] ?? 0;
          const off = i * 4;
          mImg.data[off] = 255;
          mImg.data[off + 1] = 255;
          mImg.data[off + 2] = 255;
          mImg.data[off + 3] = a;
        }
        mCtx.putImageData(mImg, 0, 0);

        // Darken background outside selected subject cleanly while keeping full context visible
        const scrimCanvas = document.createElement('canvas');
        scrimCanvas.width = rect.width;
        scrimCanvas.height = rect.height;
        const sCtx = scrimCanvas.getContext('2d');
        if (sCtx) {
          sCtx.fillStyle = 'rgba(7, 9, 13, 0.68)';
          sCtx.fillRect(0, 0, rect.width, rect.height);
          sCtx.globalCompositeOperation = 'destination-out';
          sCtx.drawImage(maskOff, 0, 0, rect.width, rect.height);
          ctx.drawImage(scrimCanvas, rect.left, rect.top, rect.width, rect.height);
        }

        // Subtle die-cut perimeter preview using selected outlineColor when enabled
        const outlineHalo = document.createElement('canvas');
        outlineHalo.width = rect.width;
        outlineHalo.height = rect.height;
        const hCtx = outlineHalo.getContext('2d');
        if (hCtx) {
          hCtx.drawImage(maskOff, 0, 0, rect.width, rect.height);
          hCtx.globalCompositeOperation = 'source-in';
          hCtx.fillStyle =
            postProcessOptions.outlineWidthPx > 0
              ? postProcessOptions.outlineColor || '#FFFFFF'
              : '#F4F5F7';
          hCtx.fillRect(0, 0, rect.width, rect.height);

          const previewStroke =
            postProcessOptions.outlineWidthPx > 0
              ? Math.min(10, Math.max(2, Math.round(postProcessOptions.outlineWidthPx * 0.45)))
              : 1.5;

          const haloComposite = document.createElement('canvas');
          haloComposite.width = rect.width;
          haloComposite.height = rect.height;
          const hcCtx = haloComposite.getContext('2d');
          if (hcCtx) {
            for (let s = 0; s < 12; s++) {
              const ang = (s * Math.PI * 2) / 12;
              hcCtx.drawImage(
                outlineHalo,
                Math.cos(ang) * previewStroke,
                Math.sin(ang) * previewStroke,
              );
            }
            hcCtx.globalCompositeOperation = 'destination-out';
            hcCtx.drawImage(maskOff, 0, 0, rect.width, rect.height);
            ctx.save();
            ctx.globalAlpha = postProcessOptions.outlineWidthPx > 0 ? 0.92 : 0.72;
            ctx.drawImage(haloComposite, rect.left, rect.top, rect.width, rect.height);
            ctx.restore();
          }
        }
      }
    }

    // Draw interactive prompt markers on top (+ Keep / - Exclude)
    for (const pt of points) {
      const px = rect.left + pt.x * rect.width;
      const py = rect.top + pt.y * rect.height;
      const fill = pt.label === 1 ? '#22C55E' : '#EF4444';

      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.7)';
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.arc(px, py, 10, 0, Math.PI * 2);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#FFFFFF';
      ctx.stroke();

      // Draw crisp + or - glyph inside marker
      ctx.shadowColor = 'transparent';
      ctx.beginPath();
      ctx.moveTo(px - 4, py);
      ctx.lineTo(px + 4, py);
      if (pt.label === 1) {
        ctx.moveTo(px, py - 4);
        ctx.lineTo(px, py + 4);
      }
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#FFFFFF';
      ctx.stroke();
      ctx.restore();
    }
  }, [
    activeMask,
    cloudPreviewImage,
    cloudStyledPreview,
    engine,
    image,
    points,
    postProcessOptions.outlineColor,
    postProcessOptions.outlineWidthPx,
    stageSize,
  ]);

  const toNormalizedPoint = useCallback((clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    const rect = drawRectRef.current;
    if (!canvas || !rect) return null;

    const bounds = canvas.getBoundingClientRect();
    const localX = clientX - bounds.left;
    const localY = clientY - bounds.top;

    if (
      localX < rect.left ||
      localX > rect.left + rect.width ||
      localY < rect.top ||
      localY > rect.top + rect.height
    ) {
      // Ignore clicks/taps in outer darkroom letterbox margin
      return null;
    }

    return {
      x: (localX - rect.left) / rect.width,
      y: (localY - rect.top) / rect.height,
    };
  }, []);

  const handleStageClick = (e: MouseEvent<HTMLCanvasElement>) => {
    if (!interactive || engine !== 'local-sam2') return;
    const pt = toNormalizedPoint(e.clientX, e.clientY);
    if (!pt) return;
    onAddPoint(pt.x, pt.y, activePointLabel);
  };

  const handleContextMenu = (e: MouseEvent<HTMLCanvasElement>) => {
    if (engine !== 'local-sam2') return;
    e.preventDefault();
    if (!interactive) return;
    const pt = toNormalizedPoint(e.clientX, e.clientY);
    if (!pt) return;
    onAddPoint(pt.x, pt.y, 0);
  };

  const isBusy =
    status === 'encoding-image' ||
    status === 'cloud-processing' ||
    status === 'decoding-mask';

  return (
    <div
      ref={containerRef}
      className={`relative w-full h-full min-h-[260px] sm:min-h-[340px] rounded-2xl border border-white/12 overflow-hidden select-none ${
        engine === 'cloudflare-auto' ? 'cutout-checkerboard' : 'bg-[#0B0C10]'
      }`}
    >
      <canvas
        ref={canvasRef}
        aria-label="貼圖去背互動預覽畫布"
        onClick={handleStageClick}
        onContextMenu={handleContextMenu}
        style={{ touchAction: 'none' }}
        className={`block w-full h-full ${
          interactive && engine === 'local-sam2' ? 'cursor-crosshair' : 'cursor-default'
        }`}
      />

      {/* Ready prompt pill before first point */}
      {engine === 'local-sam2' && status === 'ready' && points.length === 0 && (
        <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center px-3">
          <div className="px-3.5 py-2 rounded-full bg-[#13151B]/88 backdrop-blur-md border border-white/16 flex items-center gap-2 text-xs text-[#F4F5F7] shadow-lg">
            <MousePointerClick className="w-3.5 h-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
            <span>點擊想保留的物體部位（右鍵或切換 － 可排除多餘區域）</span>
          </div>
        </div>
      )}

      {/* Quiet status pill while encoding / cloud segmenting / decoding */}
      {isBusy && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#0B0C10]/35 backdrop-blur-[2px]">
          <div className="px-4 py-2 rounded-full bg-[#13151B]/92 border border-white/18 flex items-center gap-2 text-xs font-medium text-[#F4F5F7] shadow-xl">
            <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.9} aria-hidden="true" />
            <span>
              {status === 'encoding-image'
                ? '正在提取影像特徵…'
                : status === 'decoding-mask'
                  ? '計算遮罩中…'
                  : 'Cloudflare AI 正在去背中…'}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
