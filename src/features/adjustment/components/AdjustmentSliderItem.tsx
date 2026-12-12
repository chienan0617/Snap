import {
  useCallback,
  useRef,
  useState,
  type JSX,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import {
  Aperture,
  Circle,
  CircleDot,
  CloudFog,
  Contrast,
  Droplets,
  Focus,
  Grip,
  Moon,
  Pipette,
  RotateCcw,
  Sparkles,
  Sun,
  Sunrise,
  Thermometer,
  Triangle,
  type LucideIcon,
} from 'lucide-react';
import { clampParam, formatParamValue } from '../engine/mathUtils';
import { useDoubleTapReset } from '../hooks/useAdjustmentGestures';
import type {
  AdjustmentParamIconName,
  AdjustmentParamMeta,
  SliderTrackTone,
} from '../types/adjustment.types';

export const ADJUSTMENT_ICON_MAP: Record<AdjustmentParamIconName, LucideIcon> = {
  Sun,
  Contrast,
  Sunrise,
  Moon,
  Circle,
  CircleDot,
  Thermometer,
  Pipette,
  Sparkles,
  Droplets,
  Focus,
  Triangle,
  Aperture,
  Grip,
  CloudFog,
};

interface AdjustmentSliderItemProps {
  meta: AdjustmentParamMeta;
  value: number;
  variant?: 'desktop' | 'mobile';
  onChange: (value: number) => void;
  onCommit: () => void;
  onReset: () => void;
}

const MAGNETIC_ZERO_SNAP = 2;
const RULER_TICKS = Array.from({ length: 25 }, (_, i) => i);

function getTrackBackground(tone: SliderTrackTone): string {
  if (tone === 'temperature') {
    return 'linear-gradient(90deg, rgba(96, 165, 250, 0.45) 0%, rgba(244, 245, 247, 0.16) 50%, rgba(251, 191, 36, 0.5) 100%)';
  }
  if (tone === 'tint') {
    return 'linear-gradient(90deg, rgba(52, 211, 153, 0.42) 0%, rgba(244, 245, 247, 0.16) 50%, rgba(244, 114, 182, 0.45) 100%)';
  }
  return 'rgba(255, 255, 255, 0.16)';
}

export function AdjustmentSliderItem({
  meta,
  value,
  variant = 'desktop',
  onChange,
  onCommit,
  onReset,
}: AdjustmentSliderItemProps): JSX.Element {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);
  const [isScrubbing, setIsScrubbing] = useState(false);

  const isBidirectional = meta.min < 0;
  const isModified = value !== meta.defaultValue;
  const formatted = formatParamValue(meta.key, value);
  const Icon = ADJUSTMENT_ICON_MAP[meta.iconName];

  const doubleTapHandlers = useDoubleTapReset(onReset);

  const range = meta.max - meta.min;
  const normalizedPct = ((value - meta.min) / range) * 100;
  const originPct = isBidirectional ? ((0 - meta.min) / range) * 100 : 0;
  const fillLeft = Math.min(originPct, normalizedPct);
  const fillWidth = Math.abs(normalizedPct - originPct);

  const computeValueFromClientX = useCallback(
    (clientX: number, allowSnap: boolean): number => {
      const el = trackRef.current;
      if (!el) return value;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0) return value;
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      let next = Math.round(meta.min + ratio * (meta.max - meta.min));
      if (allowSnap && isBidirectional && Math.abs(next) <= MAGNETIC_ZERO_SNAP) {
        next = 0;
      }
      return clampParam(meta.key, next);
    },
    [isBidirectional, meta.key, meta.max, meta.min, value],
  );

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    draggingRef.current = true;
    setIsScrubbing(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic capture failures
    }
    const next = computeValueFromClientX(e.clientX, true);
    onChange(next);
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    const next = computeValueFromClientX(e.clientX, !e.shiftKey);
    onChange(next);
  };

  const endScrub = (e: PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    setIsScrubbing(false);
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore release failures
      }
    }
    onCommit();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 10 : meta.step;
    let next: number | null = null;

    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      next = clampParam(meta.key, value + step);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      next = clampParam(meta.key, value - step);
    } else if (e.key === 'PageUp') {
      next = clampParam(meta.key, value + 10);
    } else if (e.key === 'PageDown') {
      next = clampParam(meta.key, value - 10);
    } else if (e.key === 'Home') {
      next = meta.min;
    } else if (e.key === 'End') {
      next = meta.max;
    } else if (e.key === '0' || e.key === 'Backspace' || e.key === 'Delete') {
      e.preventDefault();
      onReset();
      return;
    }

    if (next !== null) {
      e.preventDefault();
      onChange(next);
    }
  };

  const handleKeyUp = (e: KeyboardEvent<HTMLDivElement>) => {
    if (
      e.key === 'ArrowRight' ||
      e.key === 'ArrowUp' ||
      e.key === 'ArrowLeft' ||
      e.key === 'ArrowDown' ||
      e.key === 'PageUp' ||
      e.key === 'PageDown' ||
      e.key === 'Home' ||
      e.key === 'End'
    ) {
      onCommit();
    }
  };

  // Mobile Precision Tick-Ruler Scrubber
  if (variant === 'mobile') {
    return (
      <div className="space-y-1.5 select-none">
        <div className="flex items-center justify-between gap-2 px-1">
          <button
            type="button"
            data-testid={`adjustment-label-${meta.key}`}
            onDoubleClick={doubleTapHandlers.onDoubleClick}
            onTouchEnd={doubleTapHandlers.onTouchEnd}
            title="雙擊歸零"
            className="flex items-center gap-1.5 text-left cursor-pointer"
          >
            <Icon
              className={`w-4 h-4 shrink-0 ${isModified ? 'text-[#F4F5F7]' : 'text-[#C5C9D4]'}`}
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span className="text-[13px] font-semibold text-[#F4F5F7]">{meta.labelZh}</span>
            {isModified && (
              <span
                data-testid={`adjustment-modified-dot-${meta.key}`}
                aria-hidden="true"
                className="w-1.5 h-1.5 rounded-full bg-[#F59E0B]"
              />
            )}
          </button>

          <div className="flex items-center gap-2">
            {isModified && (
              <button
                type="button"
                data-testid={`adjustment-reset-single-${meta.key}`}
                aria-label={`重設${meta.labelZh}`}
                onClick={onReset}
                className="px-2 py-0.5 rounded-full bg-white/[0.08] border border-white/14 text-[11px] text-[#C5C9D4] hover:text-white flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" strokeWidth={1.75} aria-hidden="true" />
                <span>歸零</span>
              </button>
            )}
            <span
              data-testid={`adjustment-value-${meta.key}`}
              onDoubleClick={doubleTapHandlers.onDoubleClick}
              onTouchEnd={doubleTapHandlers.onTouchEnd}
              className={`font-numeric text-sm font-semibold min-w-[3ch] text-right cursor-pointer ${
                isModified ? 'text-[#F4F5F7]' : 'text-[#A6ABB8]'
              }`}
            >
              {formatted}
            </span>
          </div>
        </div>

        {/* Precision 48px Touch Tick-Ruler */}
        <div
          ref={trackRef}
          role="slider"
          tabIndex={0}
          data-testid={`adjustment-slider-${meta.key}`}
          aria-label={meta.labelZh}
          aria-valuemin={meta.min}
          aria-valuemax={meta.max}
          aria-valuenow={value}
          aria-valuetext={formatted}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={endScrub}
          onPointerCancel={endScrub}
          onDoubleClick={doubleTapHandlers.onDoubleClick}
          onKeyDown={handleKeyDown}
          onKeyUp={handleKeyUp}
          className="relative h-12 px-2 flex items-center touch-none cursor-ew-resize rounded-xl bg-white/[0.04] border border-white/10 focus-visible:outline-2 focus-visible:outline-[#F4F5F7]"
        >
          {/* Floating Live Value HUD Pill while actively scrubbing */}
          {isScrubbing && (
            <div
              aria-hidden="true"
              style={{ left: `clamp(26px, ${normalizedPct}%, calc(100% - 26px))` }}
              className="pointer-events-none absolute -top-9 -translate-x-1/2 px-2.5 py-1 rounded-full bg-[#F4F5F7] text-[#0B0C10] font-numeric text-xs font-semibold shadow-[0_6px_18px_rgba(0,0,0,0.65)]"
            >
              {formatted}
            </div>
          )}

          {/* Tick ruler graduation marks */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-3 inset-y-0 flex items-center justify-between"
          >
            {RULER_TICKS.map((idx) => {
              const isCenter = isBidirectional && idx === 12;
              const isMajor = idx % 6 === 0;
              return (
                <span
                  key={idx}
                  className={`w-px rounded-full transition-colors ${
                    isCenter
                      ? 'h-5 bg-white/60'
                      : isMajor
                        ? 'h-3.5 bg-white/30'
                        : 'h-2 bg-white/15'
                  }`}
                />
              );
            })}
          </div>

          {/* Optical color axis underline / active range segment */}
          <div
            aria-hidden="true"
            style={{ background: getTrackBackground(meta.trackTone) }}
            className="pointer-events-none relative w-full h-[3px] rounded-full overflow-hidden"
          >
            {meta.trackTone === 'neutral' && (
              <div
                style={{ left: `${fillLeft}%`, width: `${fillWidth}%` }}
                className="absolute top-0 bottom-0 bg-[#F4F5F7] rounded-full"
              />
            )}
          </div>

          {/* Luminous precision needle thumb */}
          <div
            aria-hidden="true"
            style={{ left: `${normalizedPct}%` }}
            className={`pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-[5px] rounded-full bg-[#F4F5F7] shadow-[0_0_12px_rgba(244,245,247,0.55)] transition-[height] duration-100 ${
              isScrubbing ? 'h-8' : 'h-6'
            }`}
          />
        </div>
      </div>
    );
  }

  // Desktop Bidirectional Precision Track Slider
  return (
    <div className="py-1.5 select-none">
      <div className="flex items-center justify-between gap-2 mb-1">
        <button
          type="button"
          data-testid={`adjustment-label-${meta.key}`}
          onDoubleClick={doubleTapHandlers.onDoubleClick}
          title="雙擊歸零"
          className="flex items-center gap-2 text-left group cursor-pointer"
        >
          <Icon
            className={`w-3.5 h-3.5 shrink-0 transition-colors ${
              isModified
                ? 'text-[#F4F5F7]'
                : 'text-[#A6ABB8] group-hover:text-[#F4F5F7]'
            }`}
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <span
            className={`text-[12.5px] font-medium transition-colors ${
              isModified
                ? 'text-[#F4F5F7]'
                : 'text-[#C5C9D4] group-hover:text-[#F4F5F7]'
            }`}
          >
            {meta.labelZh}
          </span>
          {isModified && (
            <span
              data-testid={`adjustment-modified-dot-${meta.key}`}
              aria-hidden="true"
              className="w-1.5 h-1.5 rounded-full bg-[#F59E0B]"
            />
          )}
        </button>

        <button
          type="button"
          data-testid={`adjustment-value-${meta.key}`}
          onDoubleClick={doubleTapHandlers.onDoubleClick}
          title={isModified ? '雙擊歸零' : undefined}
          className={`font-numeric text-[12px] min-w-[3.2ch] text-right transition-colors cursor-pointer ${
            isModified ? 'text-[#F4F5F7] font-semibold' : 'text-[#A6ABB8]'
          }`}
        >
          {formatted}
        </button>
      </div>

      <div
        ref={trackRef}
        role="slider"
        tabIndex={0}
        data-testid={`adjustment-slider-${meta.key}`}
        aria-label={meta.labelZh}
        aria-valuemin={meta.min}
        aria-valuemax={meta.max}
        aria-valuenow={value}
        aria-valuetext={formatted}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endScrub}
        onPointerCancel={endScrub}
        onDoubleClick={doubleTapHandlers.onDoubleClick}
        onKeyDown={handleKeyDown}
        onKeyUp={handleKeyUp}
        className="relative h-7 flex items-center touch-none cursor-pointer group rounded-md focus-visible:outline-2 focus-visible:outline-[#F4F5F7]"
      >
        <div
          aria-hidden="true"
          style={{ background: getTrackBackground(meta.trackTone) }}
          className="relative w-full h-[4px] rounded-full"
        >
          {/* Center 0 notch mark on bidirectional sliders */}
          {isBidirectional && (
            <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[2px] h-2.5 rounded-full bg-white/35" />
          )}

          {/* Active fill segment (monochrome ivory for neutral sliders) */}
          {meta.trackTone === 'neutral' && (
            <div
              style={{ left: `${fillLeft}%`, width: `${fillWidth}%` }}
              className="absolute top-0 bottom-0 rounded-full bg-[#F4F5F7]"
            />
          )}
        </div>

        {/* Precision circular thumb */}
        <div
          aria-hidden="true"
          style={{ left: `${normalizedPct}%` }}
          className={`pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-[#F4F5F7] border-2 border-[#0B0C10] shadow-[0_2px_10px_rgba(0,0,0,0.65)] transition-transform duration-120 ${
            isScrubbing ? 'scale-115' : 'group-hover:scale-110'
          }`}
        />
      </div>
    </div>
  );
}
