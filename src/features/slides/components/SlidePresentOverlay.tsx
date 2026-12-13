import { useCallback, useEffect, useMemo, useRef, useState, type JSX } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Crosshair,
  ListChecks,
  StickyNote,
  X,
} from 'lucide-react';
import { computeFitStageScale, getSlideLogicalSize } from '../engine/slideGeometry';
import { useSlidesStore } from '../store/useSlidesStore';
import type { SlideTransitionType } from '../types/slides.types';
import { SlideStaticStageView } from './SlideCanvasStage';

export interface SlidePresentOverlayProps {
  isOpen: boolean;
  onClose: () => void;
}

function getTransitionClass(transition: SlideTransitionType): string {
  if (transition === 'fade') return 'slide-transition-fade';
  if (transition === 'slide-left') return 'slide-transition-slide-left';
  if (transition === 'zoom') return 'slide-transition-zoom';
  return '';
}

export function SlidePresentOverlay(props: SlidePresentOverlayProps): JSX.Element | null {
  if (!props.isOpen) return null;
  return <SlidePresentSession onClose={props.onClose} />;
}

function SlidePresentSession({ onClose }: { onClose: () => void }): JSX.Element | null {
  const projectId = useSlidesStore((s) => s.projectId);
  const slides = useSlidesStore((s) => s.slides);
  const activeSlideId = useSlidesStore((s) => s.activeSlideId);
  const aspectRatio = useSlidesStore((s) => s.aspectRatio);
  const watermarkEnabled = useSlidesStore((s) => s.watermarkEnabled);
  const clickToReveal = useSlidesStore((s) => s.presentClickToReveal);
  const setClickToReveal = useSlidesStore((s) => s.setPresentClickToReveal);
  const selectSlide = useSlidesStore((s) => s.selectSlide);

  const initialIdx = Math.max(
    0,
    slides.findIndex((s) => s.id === activeSlideId),
  );
  const [slideIndex, setSlideIndex] = useState(initialIdx);
  const [revealStep, setRevealStep] = useState(-1);
  const [laserEnabled, setLaserEnabled] = useState(false);
  const [laserPos, setLaserPos] = useState<{ x: number; y: number } | null>(null);
  const [showNotes, setShowNotes] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [scale, setScale] = useState(0.75);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const currentSlide = slides[slideIndex] ?? slides[0];
  const logicalSize = useMemo(() => getSlideLogicalSize(aspectRatio), [aspectRatio]);

  // Distinct sorted animation orders on the current slide (for Click-to-Reveal stepping)
  const animOrders = useMemo(() => {
    if (!currentSlide) return [];
    const set = new Set<number>();
    for (const el of currentSlide.elements) {
      if (!el.hidden && el.animation.type !== 'none') {
        set.add(el.animation.order);
      }
    }
    return Array.from(set).sort((a, b) => a - b);
  }, [currentSlide]);

  const revealOrderLimit = useMemo(() => {
    if (!clickToReveal || animOrders.length === 0) return null;
    if (revealStep < 0) return -1;
    return animOrders[Math.min(revealStep, animOrders.length - 1)] ?? null;
  }, [clickToReveal, animOrders, revealStep]);

  const exitPresent = useCallback(() => {
    // Pause any active media elements immediately (EC-07)
    if (rootRef.current) {
      const mediaNodes = rootRef.current.querySelectorAll('video, audio');
      mediaNodes.forEach((node) => {
        if (node instanceof HTMLMediaElement) {
          node.pause();
          node.currentTime = 0;
        }
      });
    }
    if (document.fullscreenElement && typeof document.exitFullscreen === 'function') {
      void document.exitFullscreen().catch(() => undefined);
    }
    onClose();
  }, [onClose]);

  const goNext = useCallback(() => {
    if (clickToReveal && animOrders.length > 0 && revealStep < animOrders.length - 1) {
      setRevealStep((prev) => prev + 1);
      return;
    }
    if (slideIndex < slides.length - 1) {
      const nextIdx = slideIndex + 1;
      setSlideIndex(nextIdx);
      setRevealStep(-1);
      if (slides[nextIdx]) selectSlide(slides[nextIdx].id);
    }
  }, [animOrders.length, clickToReveal, revealStep, selectSlide, slideIndex, slides]);

  const goPrev = useCallback(() => {
    if (slideIndex > 0) {
      const prevIdx = slideIndex - 1;
      setSlideIndex(prevIdx);
      setRevealStep(-1);
      if (slides[prevIdx]) selectSlide(slides[prevIdx].id);
    }
  }, [selectSlide, slideIndex, slides]);

  // Attempt native Fullscreen on enter & sync ESC exit cleanly
  useEffect(() => {
    const el = rootRef.current;
    if (el && typeof el.requestFullscreen === 'function') {
      void el.requestFullscreen().catch(() => undefined);
    }

    let enteredFullscreen = false;
    const onFullscreenChange = () => {
      if (document.fullscreenElement) {
        enteredFullscreen = true;
      } else if (enteredFullscreen) {
        onClose();
      }
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFullscreenChange);
    };
  }, [onClose]);

  // Responsive stage scale for viewport
  useEffect(() => {
    const updateScale = () => {
      setScale(computeFitStageScale(window.innerWidth, window.innerHeight, logicalSize, 0));
    };
    updateScale();
    window.addEventListener('resize', updateScale);
    return () => window.removeEventListener('resize', updateScale);
  }, [logicalSize]);

  // Keyboard navigation
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        exitPresent();
        return;
      }
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown' || e.key === ' ' || e.key === 'PageDown') {
        e.preventDefault();
        goNext();
        return;
      }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowUp' || e.key === 'PageUp') {
        e.preventDefault();
        goPrev();
        return;
      }
      if (e.key.toLowerCase() === 'l') {
        setLaserEnabled((prev) => !prev);
      }
      if (e.key.toLowerCase() === 'n') {
        setShowNotes((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [exitPresent, goNext, goPrev]);

  // Auto-hide controls after 3s pointer inactivity
  const bumpControlsVisibility = useCallback(() => {
    setControlsVisible(true);
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    hideTimerRef.current = setTimeout(() => {
      setControlsVisible(false);
    }, 3000);
  }, []);

  useEffect(() => {
    hideTimerRef.current = setTimeout(() => setControlsVisible(false), 3000);
    return () => {
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    };
  }, []);

  if (!currentSlide) return null;

  return (
    <div
      ref={rootRef}
      role="dialog"
      aria-modal="true"
      aria-label="全螢幕簡報放映模式"
      onPointerMove={(e) => {
        bumpControlsVisibility();
        if (laserEnabled) {
          setLaserPos({ x: e.clientX, y: e.clientY });
        }
      }}
      onClick={() => goNext()}
      className={`fixed inset-0 z-50 bg-[#050609] flex items-center justify-center overflow-hidden select-none ${
        laserEnabled ? 'cursor-none' : 'cursor-default'
      }`}
    >
      {/* Scaled Live Presentation Stage */}
      <div
        key={currentSlide.id}
        style={{
          width: `${Math.round(logicalSize.width * scale)}px`,
          height: `${Math.round(logicalSize.height * scale)}px`,
        }}
        className={`relative overflow-hidden shadow-2xl ${getTransitionClass(currentSlide.transition)}`}
      >
        <div
          style={{
            width: `${logicalSize.width}px`,
            height: `${logicalSize.height}px`,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
          }}
        >
          <SlideStaticStageView
            slide={currentSlide}
            aspectRatio={aspectRatio}
            watermarkEnabled={watermarkEnabled}
            projectId={projectId}
            isPresentMode
            isStaticPreview={false}
            revealOrderLimit={revealOrderLimit}
          />
        </div>
      </div>

      {/* Laser Pointer Dot */}
      {laserEnabled && laserPos && (
        <div
          aria-hidden="true"
          data-laser-dot="true"
          style={{
            left: `${laserPos.x}px`,
            top: `${laserPos.y}px`,
          }}
          className="fixed -translate-x-1/2 -translate-y-1/2 w-3.5 h-3.5 rounded-full bg-[#EF4444] shadow-[0_0_16px_4px_rgba(239,68,68,0.85)] pointer-events-none z-50"
        />
      )}

      {/* Optional Floating Speaker Notes Drawer */}
      {showNotes && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="fixed bottom-20 left-5 max-w-md w-[90vw] rounded-2xl glass-panel p-4 z-50"
        >
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-semibold text-[#D4A373]">
              第 {slideIndex + 1} 頁講者備忘稿
            </span>
            <button
              type="button"
              onClick={() => setShowNotes(false)}
              aria-label="隱藏備忘稿"
              className="w-6 h-6 rounded-full hover:bg-white/12 flex items-center justify-center text-[#C5C9D4] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
          <p className="text-xs text-[#F4F5F7] leading-relaxed whitespace-pre-wrap">
            {currentSlide.speakerNotes.trim() || '此頁未撰寫講者備忘稿。'}
          </p>
        </div>
      )}

      {/* Auto-Hiding Bottom Floating Present Control Bar */}
      <div
        onClick={(e) => e.stopPropagation()}
        className={`fixed bottom-5 left-1/2 -translate-x-1/2 px-3 py-2 rounded-full glass-bar flex items-center gap-1.5 sm:gap-2 transition-opacity duration-200 z-50 ${
          controlsVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        <button
          type="button"
          disabled={slideIndex === 0}
          onClick={goPrev}
          aria-label="上一頁"
          className="w-9 h-9 rounded-full hover:bg-white/16 flex items-center justify-center text-[#F4F5F7] disabled:opacity-30 cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" aria-hidden="true" />
        </button>

        <span className="px-2 font-numeric text-xs font-medium text-[#F4F5F7]">
          {slideIndex + 1} / {slides.length}
        </span>

        <button
          type="button"
          disabled={
            slideIndex === slides.length - 1 &&
            (!clickToReveal || revealStep >= animOrders.length - 1)
          }
          onClick={goNext}
          aria-label="下一頁"
          className="w-9 h-9 rounded-full hover:bg-white/16 flex items-center justify-center text-[#F4F5F7] disabled:opacity-30 cursor-pointer"
        >
          <ChevronRight className="w-4 h-4" aria-hidden="true" />
        </button>

        <span className="w-px h-5 bg-white/18 mx-0.5" />

        <button
          type="button"
          onClick={() => setLaserEnabled((prev) => !prev)}
          aria-pressed={laserEnabled}
          title="雷射指示點 (L)"
          className={`h-9 px-3 rounded-full text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
            laserEnabled
              ? 'bg-[#EF4444]/28 text-[#FECACA] border border-[#EF4444]/55'
              : 'text-[#C5C9D4] hover:text-white hover:bg-white/12'
          }`}
        >
          <Crosshair className="w-3.5 h-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">雷射點</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setClickToReveal(!clickToReveal);
            setRevealStep(-1);
          }}
          aria-pressed={clickToReveal}
          title="切換自動播放或點擊逐項顯示入場動畫"
          className={`h-9 px-3 rounded-full text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
            clickToReveal
              ? 'bg-white/20 text-white border border-white/35'
              : 'text-[#C5C9D4] hover:text-white hover:bg-white/12'
          }`}
        >
          <ListChecks className="w-3.5 h-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">點擊逐項顯示</span>
        </button>

        <button
          type="button"
          onClick={() => setShowNotes((prev) => !prev)}
          aria-pressed={showNotes}
          title="檢視講者備忘稿 (N)"
          className={`h-9 px-3 rounded-full text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
            showNotes
              ? 'bg-white/20 text-white border border-white/35'
              : 'text-[#C5C9D4] hover:text-white hover:bg-white/12'
          }`}
        >
          <StickyNote className="w-3.5 h-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">備忘稿</span>
        </button>

        <span className="w-px h-5 bg-white/18 mx-0.5" />

        <button
          type="button"
          onClick={exitPresent}
          aria-label="結束放映"
          className="h-9 px-3 rounded-full bg-white/14 hover:bg-white/24 text-xs font-semibold text-[#F4F5F7] inline-flex items-center gap-1 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
          <span>離開</span>
        </button>
      </div>
    </div>
  );
}
