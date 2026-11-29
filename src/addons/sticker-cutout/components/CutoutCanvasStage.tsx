import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent,
} from 'react';
import { Loader2, MousePointerClick, X } from 'lucide-react';
import { ENABLE_LOCAL_CUTOUT_MODEL } from '../config/model-config';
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
  hasStarted: boolean;
  status: CutoutStatus;
  image: HTMLImageElement | null;
  activeMask: MaskCandidate | null;
  cloudPreviewImage: HTMLImageElement | null;
  points: PointPrompt[];
  activePointLabel: PointLabel;
  postProcessOptions: StickerPostProcessOptions;
  comparingOriginal?: boolean;
  onAddPoint: (x: number, y: number, label: PointLabel) => void;
  onCancelProcessing?: () => void;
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
  padX: number,
  padTop: number,
  padBottom: number,
): DrawRect {
  const safeW = Math.max(1, imgW);
  const safeH = Math.max(1, imgH);
  const availW = Math.max(48, stageW - padX * 2);
  const availH = Math.max(48, stageH - padTop - padBottom);
  const scale = Math.min(availW / safeW, availH / safeH);
  const width = Math.round(safeW * scale);
  const height = Math.round(safeH * scale);
  const left = Math.round((stageW - width) / 2);
  const top = Math.round(padTop + (availH - height) / 2);
  return { left, top, width, height };
}

export function CutoutCanvasStage({
  engine,
  hasStarted,
  status,
  image,
  activeMask,
  cloudPreviewImage,
  points,
  activePointLabel,
  postProcessOptions,
  comparingOriginal = false,
  onAddPoint,
  onCancelProcessing,
  interactive,
}: CutoutCanvasStageProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawRectRef = useRef<DrawRect | null>(null);

  const [stageSize, setStageSize] = useState<{ width: number; height: number }>({
    width: 640,
    height: 420,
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
    if (!hasStarted || engine !== 'cloudflare-auto' || !cloudPreviewImage) {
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
  }, [engine, hasStarted, cloudPreviewImage, postProcessOptions]);

  const showCloudCutout =
    hasStarted &&
    engine === 'cloudflare-auto' &&
    !comparingOriginal &&
    Boolean(cloudPreviewImage);

  // Render stage canvas whenever image, mask, preview, points, comparison, or stage dimensions update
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

    const activeVisual = comparingOriginal
      ? image
      : showCloudCutout
        ? cloudStyledPreview ?? cloudPreviewImage ?? image
        : image;

    if (!activeVisual) {
      drawRectRef.current = null;
      return;
    }

    const imgW = activeVisual.naturalWidth || activeVisual.width || 1;
    const imgH = activeVisual.naturalHeight || activeVisual.height || 1;
    const isDesktopStage = stageSize.width >= 520;
    const padX = isDesktopStage ? 28 : 12;
    const padTop = isDesktopStage ? 54 : 12;
    const padBottom =
      isDesktopStage && hasStarted && engine === 'local-sam2'
        ? 78
        : isDesktopStage
          ? 44
          : 14;

    const rect = fitRectContain(stageSize.width, stageSize.height, imgW, imgH, padX, padTop, padBottom);
    drawRectRef.current = rect;

    // Clean original photo preview (idle mode picker OR hold-to-compare)
    if (!hasStarted || comparingOriginal) {
      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
      ctx.shadowBlur = 28;
      ctx.shadowOffsetY = 10;
      ctx.drawImage(activeVisual, rect.left, rect.top, rect.width, rect.height);
      ctx.restore();
      return;
    }

    if (engine === 'cloudflare-auto') {
      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.62)';
      ctx.shadowBlur = 24;
      ctx.shadowOffsetY = 8;
      ctx.drawImage(activeVisual, rect.left, rect.top, rect.width, rect.height);
      ctx.restore();
      return;
    }

    // Local SAM 2.1 Mode: render base photo, darken unmasked background, render live outline halo & pins
    ctx.drawImage(activeVisual, rect.left, rect.top, rect.width, rect.height);

    if (activeMask && activeMask.width > 0 && activeMask.height > 0) {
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

        const scrimCanvas = document.createElement('canvas');
        scrimCanvas.width = rect.width;
        scrimCanvas.height = rect.height;
        const sCtx = scrimCanvas.getContext('2d');
        if (sCtx) {
          sCtx.fillStyle = 'rgba(7, 9, 13, 0.72)';
          sCtx.fillRect(0, 0, rect.width, rect.height);
          sCtx.globalCompositeOperation = 'destination-out';
          sCtx.drawImage(maskOff, 0, 0, rect.width, rect.height);
          ctx.drawImage(scrimCanvas, rect.left, rect.top, rect.width, rect.height);
        }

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
            ctx.globalAlpha = postProcessOptions.outlineWidthPx > 0 ? 0.94 : 0.72;
            ctx.drawImage(haloComposite, rect.left, rect.top, rect.width, rect.height);
            ctx.restore();
          }
        }
      }
    }

    // Draw semantic interactive prompt pins (+ Keep / - Exclude)
    for (const pt of points) {
      const px = rect.left + pt.x * rect.width;
      const py = rect.top + pt.y * rect.height;
      const fill = pt.label === 1 ? '#22C55E' : '#EF4444';

      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(px, py, 10, 0, Math.PI * 2);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#FFFFFF';
      ctx.stroke();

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
    comparingOriginal,
    engine,
    hasStarted,
    image,
    points,
    postProcessOptions.outlineColor,
    postProcessOptions.outlineWidthPx,
    showCloudCutout,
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
      return null;
    }

    return {
      x: (localX - rect.left) / rect.width,
      y: (localY - rect.top) / rect.height,
    };
  }, []);

  const handleStageClick = (e: MouseEvent<HTMLCanvasElement>) => {
    if (!interactive || !hasStarted || engine !== 'local-sam2') return;
    const pt = toNormalizedPoint(e.clientX, e.clientY);
    if (!pt) return;
    onAddPoint(pt.x, pt.y, activePointLabel);
  };

  const handleContextMenu = (e: MouseEvent<HTMLCanvasElement>) => {
    if (!hasStarted || engine !== 'local-sam2') return;
    e.preventDefault();
    if (!interactive) return;
    const pt = toNormalizedPoint(e.clientX, e.clientY);
    if (!pt) return;
    onAddPoint(pt.x, pt.y, 0);
  };

  const isBusy =
    hasStarted &&
    (status === 'encoding-image' ||
      status === 'cloud-processing' ||
      status === 'decoding-mask');

  return (
    <div
      ref={containerRef}
      className={`relative w-full h-full min-h-[220px] overflow-hidden select-none transition-colors duration-300 ${
        showCloudCutout ? 'cutout-checkerboard' : 'bg-[#090A0E]'
      }`}
    >
      <canvas
        ref={canvasRef}
        aria-label="貼圖去背互動預覽畫布"
        onClick={handleStageClick}
        onContextMenu={handleContextMenu}
        style={{ touchAction: 'none' }}
        className={`block w-full h-full ${
          interactive && hasStarted && engine === 'local-sam2'
            ? 'cursor-crosshair'
            : 'cursor-default'
        }`}
      />

      {/* Hold-to-Compare indicator badge */}
      {comparingOriginal && (
        <div className="pointer-events-none absolute top-3.5 left-1/2 -translate-x-1/2 z-10 px-3 py-1 rounded-full bg-[#111319]/90 border border-white/20 text-[11px] font-medium text-[#F4F5F7] shadow-lg">
          原圖對照中
        </div>
      )}

      {/* Calm idle guidance pill (Desktop only; Mobile shows mode picker directly below) */}
      {!hasStarted && status === 'idle' && (
        <div className="pointer-events-none hidden md:flex absolute inset-x-0 bottom-4 justify-center px-4">
          <div className="px-3.5 py-2 rounded-full bg-[#13151B]/88 backdrop-blur-md border border-white/14 flex items-center gap-2 text-xs text-[#C5C9D4] shadow-lg">
            <span className="w-1.5 h-1.5 rounded-full bg-[#F4F5F7]" aria-hidden="true" />
            <span>
              {ENABLE_LOCAL_CUTOUT_MODEL
                ? '原圖預覽中 — 請於右側選擇「雲端快速」或「本機調整」'
                : '原圖預覽中 — 確認照片後點擊右側「開始自動去背」'}
            </span>
          </div>
        </div>
      )}

      {/* Ready prompt pill before first point in SAM 2.1 interactive mode */}
      {hasStarted && engine === 'local-sam2' && status === 'ready' && points.length === 0 && (
        <div className="pointer-events-none absolute inset-x-0 top-3.5 md:top-auto md:bottom-[72px] flex justify-center px-3">
          <div className="px-3.5 py-2 rounded-full bg-[#13151B]/90 backdrop-blur-md border border-white/16 flex items-center gap-2 text-xs text-[#F4F5F7] shadow-lg">
            <MousePointerClick className="w-3.5 h-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
            <span>點擊想保留的主體部位（右鍵或切換 － 可排除背景）</span>
          </div>
        </div>
      )}

      {/* Quiet scan sweep + processing capsule with abort button */}
      {isBusy && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#090A0E]/42 backdrop-blur-[2px]">
          {status === 'cloud-processing' && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-transparent via-white/[0.08] to-transparent animate-cutout-scan"
            />
          )}
          <div className="px-4 py-2.5 rounded-full bg-[#111319]/94 border border-white/18 flex items-center gap-3 text-xs font-medium text-[#F4F5F7] shadow-[0_18px_48px_-12px_rgba(0,0,0,0.85)]">
            <Loader2 className="w-4 h-4 animate-spin shrink-0" strokeWidth={1.9} aria-hidden="true" />
            <span>
              {status === 'encoding-image'
                ? '正在準備圖片…'
                : status === 'decoding-mask'
                  ? '更新範圍中…'
                  : ENABLE_LOCAL_CUTOUT_MODEL
                    ? '雲端快速去背中…'
                    : '正在自動去背中…'}
            </span>
            {onCancelProcessing && status !== 'decoding-mask' && (
              <button
                type="button"
                onClick={onCancelProcessing}
                className="ml-0.5 pl-2.5 pr-2 py-1 rounded-full bg-white/10 hover:bg-white/18 border border-white/16 text-[11px] text-[#E6E8EE] flex items-center gap-1 cursor-pointer transition-colors"
              >
                <X className="w-3 h-3" strokeWidth={2} aria-hidden="true" />
                <span>取消</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
