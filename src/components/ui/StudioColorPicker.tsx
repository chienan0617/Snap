import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { Check, Pipette, X } from 'lucide-react';
import { COPY } from '../../constants/copy.zh-TW';
import { hexToHsv, hsvToHex, normalizeHexInput, type HsvColor } from '../../engine/colorMath';

const HUE_GRADIENT =
  'linear-gradient(to right, hsl(0,100%,50%), hsl(60,100%,50%), hsl(120,100%,50%), hsl(180,100%,50%), hsl(240,100%,50%), hsl(300,100%,50%), hsl(360,100%,50%))';

const WHEEL_RING_GRADIENT =
  'conic-gradient(from 0deg, hsl(0,95%,60%), hsl(60,95%,58%), hsl(120,85%,56%), hsl(185,95%,58%), hsl(245,95%,66%), hsl(310,95%,62%), hsl(360,95%,60%))';

export interface StudioColorPickerModalProps {
  open: boolean;
  value: string;
  title?: string;
  onChange: (hex: string) => void;
  onClose: () => void;
  onRequestEyedropper?: () => void;
}

/**
 * Custom Obsidian Darkroom HSV + HEX color picker (zero native browser color inputs).
 * Pointer-captured 2D saturation/brightness pad + full-spectrum hue bar + HEX editor.
 */
export function StudioColorPickerModal({
  open,
  value,
  title = '自訂顏色',
  onChange,
  onClose,
  onRequestEyedropper,
}: StudioColorPickerModalProps) {
  const normalizedValue = normalizeHexInput(value) ?? '#FFFFFF';

  const [hsv, setHsv] = useState<HsvColor>(() => hexToHsv(normalizedValue));
  const [hexDraft, setHexDraft] = useState(normalizedValue);

  const svRef = useRef<HTMLDivElement | null>(null);
  const hueRef = useRef<HTMLDivElement | null>(null);
  const draggingSvRef = useRef(false);
  const draggingHueRef = useRef(false);

  // Sync external color updates without clobbering hue while dragging across pure gray/black/white
  useEffect(() => {
    if (!open) return;
    setHexDraft(normalizedValue);
    setHsv((prev) => {
      if (hsvToHex(prev.h, prev.s, prev.v) === normalizedValue) {
        return prev;
      }
      const next = hexToHsv(normalizedValue);
      return {
        h: next.s === 0 ? prev.h : next.h,
        s: next.s,
        v: next.v,
      };
    });
  }, [normalizedValue, open]);

  // Close cleanly on Escape without leaking Escape to underlying overlays
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, onClose]);

  const emitHsv = useCallback(
    (next: HsvColor) => {
      setHsv(next);
      const hex = hsvToHex(next.h, next.s, next.v);
      setHexDraft(hex);
      onChange(hex);
    },
    [onChange],
  );

  const updateSvFromPointer = useCallback(
    (clientX: number, clientY: number) => {
      const el = svRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const s = Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100));
      const v = Math.max(0, Math.min(100, (1 - (clientY - rect.top) / rect.height) * 100));
      emitHsv({ h: hsv.h, s: Math.round(s), v: Math.round(v) });
    },
    [emitHsv, hsv.h],
  );

  const updateHueFromPointer = useCallback(
    (clientX: number) => {
      const el = hueRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0) return;
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const h = Math.min(359, Math.round(ratio * 360));
      emitHsv({ h, s: hsv.s, v: hsv.v });
    },
    [emitHsv, hsv.s, hsv.v],
  );

  if (!open || typeof document === 'undefined') return null;

  const activeHex = hsvToHex(hsv.h, hsv.s, hsv.v);

  const handleSvPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    draggingSvRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    updateSvFromPointer(e.clientX, e.clientY);
  };

  const handleSvPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!draggingSvRef.current) return;
    e.preventDefault();
    updateSvFromPointer(e.clientX, e.clientY);
  };

  const handleSvPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!draggingSvRef.current) return;
    draggingSvRef.current = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handleHuePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    draggingHueRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    updateHueFromPointer(e.clientX);
  };

  const handleHuePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!draggingHueRef.current) return;
    e.preventDefault();
    updateHueFromPointer(e.clientX);
  };

  const handleHuePointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!draggingHueRef.current) return;
    draggingHueRef.current = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handleSvKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 10 : 2;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      emitHsv({ ...hsv, s: Math.min(100, hsv.s + step) });
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      emitHsv({ ...hsv, s: Math.max(0, hsv.s - step) });
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      emitHsv({ ...hsv, v: Math.min(100, hsv.v + step) });
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      emitHsv({ ...hsv, v: Math.max(0, hsv.v - step) });
    }
  };

  const handleHueKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 15 : 5;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      e.preventDefault();
      emitHsv({ ...hsv, h: (hsv.h + step) % 360 });
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      e.preventDefault();
      emitHsv({ ...hsv, h: (hsv.h - step + 360) % 360 });
    }
  };

  const handleHexChange = (raw: string) => {
    const sanitized = raw.replace(/[^#0-9a-fA-F]/g, '').slice(0, 7).toUpperCase();
    setHexDraft(sanitized);
    const valid = normalizeHexInput(sanitized);
    if (valid) {
      const next = hexToHsv(valid);
      setHsv((prev) => ({ h: next.s === 0 ? prev.h : next.h, s: next.s, v: next.v }));
      onChange(valid);
    }
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center p-3 sm:p-4 bg-black/55 animate-backdrop-in"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[336px] rounded-2xl glass-panel p-4 space-y-3.5 animate-modal-in safe-bottom"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span
              style={{ backgroundColor: activeHex }}
              className="w-5 h-5 rounded-full border border-white/30 shrink-0"
              aria-hidden="true"
            />
            <h3 className="text-sm font-semibold text-[#F4F5F7] truncate">{title}</h3>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {onRequestEyedropper && (
              <button
                type="button"
                aria-label={COPY.background.eyedropper}
                title={COPY.background.eyedropper}
                onClick={() => {
                  onClose();
                  onRequestEyedropper();
                }}
                className="w-8 h-8 rounded-full glass-capsule flex items-center justify-center text-[#F4F5F7] cursor-pointer"
              >
                <Pipette className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              aria-label="關閉選色器"
              onClick={onClose}
              className="w-8 h-8 rounded-full glass-capsule flex items-center justify-center text-[#C5C9D4] hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" strokeWidth={1.9} aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* 2D Saturation × Brightness Field */}
        <div
          ref={svRef}
          role="slider"
          tabIndex={0}
          aria-label="飽和度與明度"
          aria-valuetext={`飽和度 ${hsv.s}%，明度 ${hsv.v}%`}
          onPointerDown={handleSvPointerDown}
          onPointerMove={handleSvPointerMove}
          onPointerUp={handleSvPointerUp}
          onPointerCancel={handleSvPointerUp}
          onKeyDown={handleSvKeyDown}
          style={{
            backgroundColor: `hsl(${hsv.h}, 100%, 50%)`,
            backgroundImage:
              'linear-gradient(to top, #000000, transparent), linear-gradient(to right, #FFFFFF, transparent)',
          }}
          className="relative w-full h-[176px] rounded-xl border border-white/15 overflow-hidden touch-none cursor-crosshair select-none"
        >
          <div
            style={{
              left: `${hsv.s}%`,
              top: `${100 - hsv.v}%`,
              backgroundColor: activeHex,
            }}
            className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 w-5 h-5 rounded-full border-2 border-white shadow-[0_2px_8px_rgba(0,0,0,0.75)] ring-1 ring-black/45"
          />
        </div>

        {/* Full-Spectrum Hue Slider */}
        <div className="space-y-1.5">
          <div
            ref={hueRef}
            role="slider"
            tabIndex={0}
            aria-label="色相"
            aria-valuemin={0}
            aria-valuemax={360}
            aria-valuenow={hsv.h}
            onPointerDown={handleHuePointerDown}
            onPointerMove={handleHuePointerMove}
            onPointerUp={handleHuePointerUp}
            onPointerCancel={handleHuePointerUp}
            onKeyDown={handleHueKeyDown}
            style={{ backgroundImage: HUE_GRADIENT }}
            className="relative w-full h-4 rounded-full border border-white/15 touch-none cursor-pointer select-none"
          >
            <div
              style={{
                left: `${(hsv.h / 360) * 100}%`,
                backgroundColor: `hsl(${hsv.h}, 100%, 50%)`,
              }}
              className="pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-5 h-5 rounded-full border-2 border-white shadow-[0_2px_8px_rgba(0,0,0,0.75)]"
            />
          </div>
        </div>

        {/* HEX Code Input + Confirm */}
        <div className="flex items-center gap-2">
          <div className="flex-1 min-h-[40px] px-3 rounded-xl bg-white/[0.06] border border-white/12 flex items-center gap-2">
            <span className="text-[11px] font-medium text-[#A6ABB8] shrink-0">HEX</span>
            <input
              type="text"
              aria-label="色碼 HEX"
              value={hexDraft}
              onChange={(e) => handleHexChange(e.target.value)}
              onBlur={() => setHexDraft(activeHex)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  onClose();
                }
              }}
              spellCheck={false}
              autoComplete="off"
              className="w-full bg-transparent font-numeric text-xs font-medium text-[#F4F5F7] outline-none uppercase"
            />
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-4 rounded-xl btn-primary-ivory text-xs font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <Check className="w-3.5 h-3.5" strokeWidth={2.2} aria-hidden="true" />
            <span>完成</span>
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

interface StudioColorTriggerProps {
  value: string;
  title?: string;
  ariaLabel?: string;
  variant?: 'circle' | 'pill';
  sizeClass?: string;
  onChange: (hex: string) => void;
  onRequestEyedropper?: () => void;
}

/**
 * Self-contained custom color picker trigger button + floating Obsidian HSV picker modal.
 * Drop-in replacement for native browser color inputs across Text, Background, and Draw UIs.
 */
export function StudioColorTrigger({
  value,
  title = '自訂顏色',
  ariaLabel,
  variant = 'circle',
  sizeClass = 'w-8 h-8',
  onChange,
  onRequestEyedropper,
}: StudioColorTriggerProps) {
  const [open, setOpen] = useState(false);
  const displayHex = normalizeHexInput(value) ?? '#FFFFFF';

  return (
    <>
      {variant === 'pill' ? (
        <button
          type="button"
          aria-label={ariaLabel ?? title}
          onClick={(e) => {
            e.stopPropagation();
            setOpen(true);
          }}
          className="flex-1 min-h-[40px] px-2.5 rounded-xl glass-capsule flex items-center gap-2 cursor-pointer"
        >
          <span
            style={{ background: WHEEL_RING_GRADIENT }}
            className="w-5 h-5 p-[2px] rounded-full shrink-0 flex items-center justify-center"
            aria-hidden="true"
          >
            <span
              style={{ backgroundColor: displayHex }}
              className="w-full h-full rounded-full border border-[#0B0C10]/60"
            />
          </span>
          <span className="font-numeric text-[11px] text-[#F4F5F7] truncate">{displayHex}</span>
        </button>
      ) : (
        <button
          type="button"
          aria-label={ariaLabel ?? title}
          title={title}
          onClick={(e) => {
            e.stopPropagation();
            setOpen(true);
          }}
          style={{ background: WHEEL_RING_GRADIENT }}
          className={`shrink-0 ${sizeClass} p-[2.5px] rounded-full shadow-[0_2px_10px_rgba(0,0,0,0.5)] hover:scale-105 active:scale-95 transition-transform flex items-center justify-center cursor-pointer`}
        >
          <span
            style={{ backgroundColor: displayHex }}
            className="w-full h-full rounded-full border-2 border-[#0B0C10]"
          />
        </button>
      )}

      <StudioColorPickerModal
        open={open}
        value={displayHex}
        title={title}
        onChange={onChange}
        onClose={() => setOpen(false)}
        onRequestEyedropper={onRequestEyedropper}
      />
    </>
  );
}
