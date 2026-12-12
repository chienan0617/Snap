import { memo, useEffect, useRef, type JSX, type PointerEvent as ReactPointerEvent } from 'react';
import { MAX_WAVEFORM_CANVAS_WIDTH_PX } from '../constants/audioConfig';
import { clampAudioSpeed, clampClipFades, getAudioClipDurationMs } from '../engine/audioTimelineMath';
import { computeNormalizeGain } from '../engine/peaksCalculator';
import type { AudioClip, WaveformPeaks } from '../types/audio.types';

interface WaveformClipViewProps {
  clip: AudioClip;
  trackColorHex: string;
  peaks: WaveformPeaks | null;
  zoomPxPerSec: number;
  viewportStartMs: number;
  viewportEndMs: number;
  isSelected: boolean;
  isSilenced: boolean;
  isMissingAsset: boolean;
  isDragging?: boolean;
  onSelect: () => void;
  onStartMove: (e: ReactPointerEvent<HTMLElement>) => void;
  onStartTrimLeft: (e: ReactPointerEvent<HTMLElement>) => void;
  onStartTrimRight: (e: ReactPointerEvent<HTMLElement>) => void;
}

const OVERSCAN_PX = 96;

/**
 * Window-virtualized high-DPI waveform clip view:
 *  - Computes exact intersection with [viewportStartMs, viewportEndMs]
 *  - Clamps Canvas element width strictly <= 4096px and positions via CSS translateX
 *  - Draws symmetric peaks (with live Normalize gain scaling) and Fade In/Out curve ramps
 */
export const WaveformClipView = memo(function WaveformClipView({
  clip,
  trackColorHex,
  peaks,
  zoomPxPerSec,
  viewportStartMs,
  viewportEndMs,
  isSelected,
  isSilenced,
  isMissingAsset,
  isDragging = false,
  onSelect,
  onStartMove,
  onStartTrimLeft,
  onStartTrimRight,
}: WaveformClipViewProps): JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const effectiveDurationMs = getAudioClipDurationMs(clip);
  const clipLeftPx = (clip.timelineStartMs / 1000) * zoomPxPerSec;
  const clipWidthPx = Math.max(18, (effectiveDurationMs / 1000) * zoomPxPerSec);

  const vpLeftPx = (viewportStartMs / 1000) * zoomPxPerSec;
  const vpRightPx = (viewportEndMs / 1000) * zoomPxPerSec;

  const rawSliceStart = Math.max(0, Math.floor(vpLeftPx - clipLeftPx - OVERSCAN_PX));
  const rawSliceEnd = Math.min(Math.ceil(clipWidthPx), Math.ceil(vpRightPx - clipLeftPx + OVERSCAN_PX));
  const rawSliceWidth = Math.max(0, rawSliceEnd - rawSliceStart);
  const sliceWidthPx = Math.min(MAX_WAVEFORM_CANVAS_WIDTH_PX, rawSliceWidth);
  const isVisible = sliceWidthPx > 0;

  const fades = clampClipFades(clip.fadeInMs, clip.fadeOutMs, effectiveDurationMs);
  const fadeInWidthPx = (fades.fadeInMs / 1000) * zoomPxPerSec;
  const fadeOutWidthPx = (fades.fadeOutMs / 1000) * zoomPxPerSec;

  useEffect(() => {
    if (!isVisible) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const cssWidth = Math.max(1, sliceWidthPx);
    const cssHeight = Math.max(24, canvas.clientHeight || 56);
    const dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);

    const targetW = Math.round(cssWidth * dpr);
    const targetH = Math.round(cssHeight * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, cssWidth, cssHeight);

    const midY = cssHeight / 2;
    const maxHalfH = Math.max(4, cssHeight * 0.44);

    // Subtle center baseline
    ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.fillRect(0, midY - 0.5, cssWidth, 1);

    if (peaks && peaks.maxPeaks.length > 0 && zoomPxPerSec > 0) {
      const speed = clampAudioSpeed(clip.speed);
      const gainScale = clip.normalized ? computeNormalizeGain(clip.peakAmplitude) : 1.0;
      const trimStartSec = clip.trimStartMs / 1000;
      const pps = peaks.peaksPerSecond;
      const maxPeakIdx = peaks.maxPeaks.length - 1;

      ctx.fillStyle = isSilenced ? 'rgba(166, 171, 184, 0.42)' : trackColorHex;
      const stepPx = cssWidth > 1200 ? 2 : 1;

      for (let x = 0; x < cssWidth; x += stepPx) {
        const localTimelinePx0 = rawSliceStart + x;
        const localTimelinePx1 = localTimelinePx0 + stepPx;

        const srcSec0 = trimStartSec + (localTimelinePx0 / zoomPxPerSec) * speed;
        const srcSec1 = trimStartSec + (localTimelinePx1 / zoomPxPerSec) * speed;

        const idx0 = Math.max(0, Math.min(maxPeakIdx, Math.floor(srcSec0 * pps)));
        const idx1 = Math.max(idx0, Math.min(maxPeakIdx, Math.ceil(srcSec1 * pps)));

        let minVal = 0;
        let maxVal = 0;
        for (let i = idx0; i <= idx1; i += 1) {
          const mn = peaks.minPeaks[i] ?? 0;
          const mx = peaks.maxPeaks[i] ?? 0;
          if (mn < minVal) minVal = mn;
          if (mx > maxVal) maxVal = mx;
        }

        // Apply fade envelope visually to waveform amplitude too
        let fadeEnv = 1;
        if (fadeInWidthPx > 0 && localTimelinePx0 < fadeInWidthPx) {
          fadeEnv *= Math.max(0.05, localTimelinePx0 / fadeInWidthPx);
        }
        const distFromRight = clipWidthPx - localTimelinePx0;
        if (fadeOutWidthPx > 0 && distFromRight < fadeOutWidthPx) {
          fadeEnv *= Math.max(0.05, distFromRight / fadeOutWidthPx);
        }

        const scaledMax = Math.min(1, Math.abs(maxVal) * gainScale * fadeEnv);
        const scaledMin = Math.min(1, Math.abs(minVal) * gainScale * fadeEnv);
        const topPx = Math.max(1, scaledMax * maxHalfH);
        const botPx = Math.max(1, scaledMin * maxHalfH);

        ctx.fillRect(x, midY - topPx, Math.max(1, stepPx - 0.35), topPx + botPx);
      }
    }

    // Draw crisp Fade In diagonal mask + ramp stroke inside visible slice
    if (fadeInWidthPx > 2 && rawSliceStart < fadeInWidthPx) {
      const localEnd = Math.min(cssWidth, fadeInWidthPx - rawSliceStart);
      const startX = -rawSliceStart;
      ctx.beginPath();
      ctx.moveTo(startX, 0);
      ctx.lineTo(startX + fadeInWidthPx, 0);
      ctx.lineTo(startX, cssHeight);
      ctx.closePath();
      ctx.fillStyle = 'rgba(11, 12, 16, 0.42)';
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(startX, cssHeight);
      ctx.lineTo(startX + fadeInWidthPx, 2);
      ctx.strokeStyle = 'rgba(244, 245, 247, 0.72)';
      ctx.lineWidth = 1.25;
      ctx.stroke();
      void localEnd;
    }

    // Draw crisp Fade Out diagonal mask + ramp stroke inside visible slice
    const fadeOutStartGlobal = clipWidthPx - fadeOutWidthPx;
    if (fadeOutWidthPx > 2 && rawSliceStart + cssWidth > fadeOutStartGlobal) {
      const startX = fadeOutStartGlobal - rawSliceStart;
      const endX = clipWidthPx - rawSliceStart;
      ctx.beginPath();
      ctx.moveTo(startX, 0);
      ctx.lineTo(endX, 0);
      ctx.lineTo(endX, cssHeight);
      ctx.closePath();
      ctx.fillStyle = 'rgba(11, 12, 16, 0.42)';
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(startX, 2);
      ctx.lineTo(endX, cssHeight);
      ctx.strokeStyle = 'rgba(244, 245, 247, 0.72)';
      ctx.lineWidth = 1.25;
      ctx.stroke();
    }

    ctx.restore();
  }, [
    clip.normalized,
    clip.peakAmplitude,
    clip.speed,
    clip.trimStartMs,
    clipWidthPx,
    fadeInWidthPx,
    fadeOutWidthPx,
    isSilenced,
    isVisible,
    peaks,
    rawSliceStart,
    sliceWidthPx,
    trackColorHex,
    zoomPxPerSec,
  ]);

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`音訊片段 ${clip.fileName}`}
      aria-pressed={isSelected}
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect();
        }
      }}
      onPointerDown={onStartMove}
      style={{
        left: `${clipLeftPx}px`,
        width: `${clipWidthPx}px`,
        backgroundColor: isSelected ? `${trackColorHex}24` : `${trackColorHex}14`,
        borderColor: isSelected ? trackColorHex : `${trackColorHex}52`,
      }}
      className={`absolute top-1.5 bottom-1.5 rounded-lg border overflow-hidden select-none flex flex-col transition-opacity cursor-grab active:cursor-grabbing focus-visible:outline-2 focus-visible:outline-[#F4F5F7] ${
        isDragging ? 'opacity-85 z-20 ring-1 ring-white/40' : 'z-[5]'
      } ${isSilenced ? 'opacity-50' : ''}`}
    >
      {/* Compact Header Strip: File Name + Speed / Normalize Badges */}
      <div className="h-5 px-2 bg-[#0B0C10]/55 border-b border-white/8 flex items-center justify-between gap-1.5 shrink-0 pointer-events-none">
        <span className="text-[11px] font-medium text-[#F4F5F7] truncate">
          {isMissingAsset ? `遺失素材：${clip.fileName}` : clip.fileName}
        </span>
        <div className="flex items-center gap-1 shrink-0">
          {Math.abs(clip.speed - 1) >= 0.01 && (
            <span className="px-1 rounded bg-white/14 font-numeric text-[10px] text-[#F4F5F7]">
              {clip.speed}x
            </span>
          )}
          {clip.normalized && (
            <span className="px-1 rounded bg-[#7B9683]/30 font-numeric text-[10px] text-[#E3EFE6]">
              -1dB
            </span>
          )}
        </div>
      </div>

      {/* Virtualized Canvas Viewport Slice */}
      <div className="relative flex-1 min-h-0 overflow-hidden pointer-events-none">
        {isVisible && (
          <canvas
            ref={canvasRef}
            style={{
              width: `${sliceWidthPx}px`,
              height: '100%',
              transform: `translate3d(${rawSliceStart}px, 0, 0)`,
            }}
            className="block will-change-transform"
          />
        )}
      </div>

      {/* Left Trim Handle */}
      <div
        role="presentation"
        title="拖曳修剪片段開頭"
        onPointerDown={onStartTrimLeft}
        className="absolute top-0 bottom-0 left-0 w-2.5 cursor-ew-resize flex items-center justify-center group/trim-l hover:bg-white/20"
      >
        <span className="w-0.5 h-5 rounded-full bg-white/45 group-hover/trim-l:bg-white" />
      </div>

      {/* Right Trim Handle */}
      <div
        role="presentation"
        title="拖曳修剪片段結尾"
        onPointerDown={onStartTrimRight}
        className="absolute top-0 bottom-0 right-0 w-2.5 cursor-ew-resize flex items-center justify-center group/trim-r hover:bg-white/20"
      >
        <span className="w-0.5 h-5 rounded-full bg-white/45 group-hover/trim-r:bg-white" />
      </div>
    </div>
  );
});
